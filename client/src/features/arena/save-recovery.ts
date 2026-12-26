import type { Attempt } from './arena.api';
import { ApiError } from '../auth/api';

export type Pending = {
  id: string;
  revision: number;
  index: number;
  option: number | null;
  deadlineAt: string;
};
export function validPending(value: unknown, attempt: Attempt): value is Pending {
  const p = value as Pending | null;
  return (
    !!p &&
    p.id === attempt.id &&
    p.deadlineAt === attempt.deadlineAt &&
    Number.isSafeInteger(p.revision) &&
    p.revision >= 0 &&
    Number.isSafeInteger(p.index) &&
    p.index >= 0 &&
    p.index < attempt.answers.length &&
    (p.option === null || (Number.isInteger(p.option) && p.option >= 0 && p.option <= 3))
  );
}
// One unsent selection per tab. Storage is never a source of scores or deadlines.
export function pendingStore(quizId: string) {
  const key = 'cc:pending:v1:' + quizId;
  let local: Pending | null = null;
  return {
    set(p: Pending | null) {
      local = p;
      try {
        if (p) sessionStorage.setItem(key, JSON.stringify(p));
        else sessionStorage.removeItem(key);
      } catch {
        /* Continue in RAM if browser storage is disabled. */
      }
    },
    peek(a: Attempt) {
      let p: unknown = local;
      try {
        p ??= JSON.parse(sessionStorage.getItem(key) ?? 'null');
      } catch {
        /* Invalid or unavailable storage. */
      }
      return validPending(p, a) ? p : null;
    },
  };
}
export function reconcile(a: Attempt, p: Pending) {
  if (!validPending(p, a)) return 'discard';
  if (a.status !== 'active' || Date.parse(a.serverTime) >= Date.parse(a.deadlineAt)) return 'ended';
  if (a.answers[p.index] === p.option) return 'confirmed';
  return a.revision === p.revision ? 'retry' : 'conflict';
}
export function transient(e: unknown) {
  return (
    e instanceof TypeError ||
    (e instanceof Error && ['TimeoutError', 'AbortError'].includes(e.name)) ||
    (e instanceof ApiError &&
      e.code !== 'MAINTENANCE' &&
      (e.status >= 500 || e.status === 408 || e.code === 'ATTEMPT_CONFLICT' || e.code === 'ATTEMPT_ENDED'))
  );
}
