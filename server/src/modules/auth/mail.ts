import { sendResend } from './resend.js';
import nodemailer from 'nodemailer';
import type { Config } from '../../config/env.js';
export function verificationMailer(config: Config) {
  const transport =
    config.mailMode === 'smtp'
      ? nodemailer.createTransport({
          host: config.smtp.host,
          port: config.smtp.port,
          secure: config.smtp.secure,
          requireTLS: !config.smtp.secure,
          auth: { user: config.smtp.user, pass: config.smtp.password },
          disableFileAccess: true,
          disableUrlAccess: true,
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 15000,
        })
      : null;
  return async (email: string, token: string, purpose: 'verify' | 'reset' = 'verify') => {
    const url = `${config.appOrigin}/${purpose === 'reset' ? 'reset-password' : 'verify-email'}#token=${token}`;
    const subject = purpose === 'reset' ? 'Reset your CodeCircle password' : 'Verify your CodeCircle account';
    const text =
      purpose === 'reset'
        ? `Open this link within 30 minutes to reset your password:\n\n${url}\n\nIf you did not request this, ignore it. Never share this link.`
        : `Welcome to CodeCircle! Open the following link within 30 minutes and enter your account password to verify your email:\n\n${url}\n\nIf you did not register, ignore this message. Never share this link.`;
    if (config.mailMode === 'resend-api') {
      return sendResend(config.resendApiKey, { from: config.smtp.from, to: email, subject, text }, purpose);
    }
    if (config.mailMode === 'brevo-api') {
      try {
        const result = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
          headers: {
            'api-key': config.brevoApiKey,
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify({
            sender: { name: 'CodeCircle', email: config.smtp.from },
            to: [{ email }],
            subject,
            textContent: text,
          }),
        });
        await result.body?.cancel();
        if (!result.ok) throw new Error('Delivery refused');
      } catch {
        throw new Error('Email delivery unavailable');
      }
      return {};
    }
    if (transport) {
      await transport.sendMail({ from: config.smtp.from, to: email, subject, text });
      return {};
    }
    if (config.nodeEnv === 'production' || config.mailMode !== 'dev')
      throw new Error('Real email transport required');
    return purpose === 'reset' ? { devResetUrl: url } : { devVerificationUrl: url };
  };
}
