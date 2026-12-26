import { Schema, model } from 'mongoose';
import { createHash } from 'node:crypto';
import { log } from '../../middleware/logging.js';

// 96 x 31 = 2,976. Keep some headroom and reserve the final 12 for recovery.
// Reservations count ambiguous network outcomes and survive process restarts.
export const DAILY_LIMIT = 96,
  VERIFY_LIMIT = 84;
export const MailDay = model(
  'MailDay',
  new Schema(
    {
      _id: { type: String, required: true },
      total: { type: Number, required: true },
      verify: { type: Number, required: true },
      expiresAt: { type: Date, expires: 0 },
    },
    { versionKey: false },
  ),
);
export type Purpose = 'verify' | 'reset';
export const utcDay = (now: Date) => now.toISOString().slice(0, 10);
export async function reserveMail(purpose: Purpose, now = new Date()) {
  const _id = utcDay(now);
  const limit = purpose === 'verify' ? VERIFY_LIMIT : DAILY_LIMIT;
  const take = () =>
    MailDay.updateOne(
      { _id, total: { $lt: limit } },
      { $inc: { total: 1, verify: purpose === 'verify' ? 1 : 0 } },
    );
  if ((await take()).modifiedCount) return true;
  if (!(await MailDay.exists({ _id }))) {
    try {
      await MailDay.create({ _id, total: 0, verify: 0, expiresAt: new Date(now.getTime() + 40 * 86400000) });
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
    }
    return (await take()).modifiedCount === 1;
  }
  // Another sender could have initialized the day since our first attempt.
  return (await take()).modifiedCount === 1;
}
type Request = { from: string; to: string; subject: string; text: string };
export async function sendResend(key: string, mail: Request, purpose: Purpose, reserve = reserveMail) {
  if (!(await reserve(purpose))) {
    log('warn', 'mail_budget_exhausted', { purpose });
    throw Error('Email delivery unavailable');
  }
  const body = JSON.stringify({
    from: 'CodeCircle <' + mail.from + '>',
    to: [mail.to],
    subject: mail.subject,
    text: mail.text,
  });
  const id = createHash('sha256').update(body).digest('hex');
  // Reuse one provider key and one reservation on an uncertain outcome.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
          'Idempotency-Key': id,
        },
        body,
      });
      await result.body?.cancel();
      if (result.ok) return {};
      log('warn', 'mail_provider_rejected', { status: result.status, purpose });
      if (result.status < 500) break;
    } catch {
      log('warn', 'mail_provider_unreachable', { purpose });
    }
    if (!attempt) await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw Error('Email delivery unavailable');
}
