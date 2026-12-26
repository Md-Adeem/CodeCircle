import { describe, it, expect } from 'vitest';
import { validPending, transient, reconcile, pendingStore } from './save-recovery';
import { ApiError } from '../auth/api';
import type { Attempt } from './arena.api';
const a = {
  id: 'a',
  answers: [1, null],
  status: 'active',
  revision: 5,
  deadlineAt: '2026-01-12T12:00:00Z',
  serverTime: '2026-01-12T11:59:55Z',
} as Attempt;
const p = { id: 'a', revision: 5, index: 0, option: 3, deadlineAt: a.deadlineAt };
describe('answer recovery', () => {
  it('replays only against the exact active revision and preserves newer answers', () => {
    expect(reconcile(a, p)).toBe('retry');
    expect(reconcile({ ...a, revision: 6 }, p)).toBe('conflict');
    expect(reconcile({ ...a, revision: 6, answers: [3, null] }, p)).toBe('confirmed');
    expect(reconcile({ ...a, answers: [null, null] }, { ...p, option: null })).toBe('confirmed');
  });
  it('never replays after server deadline or a terminal state', () => {
    expect(reconcile({ ...a, serverTime: a.deadlineAt }, p)).toBe('ended');
    expect(reconcile({ ...a, status: 'submitted' }, p)).toBe('ended');
  });
  it('rejects corrupt, unrelated and out-of-bounds selections', () => {
    for (const data of [
      null,
      {},
      { ...p, id: 'b' },
      { ...p, revision: -1 },
      { ...p, index: 2 },
      { ...p, option: 7 },
      { ...p, deadlineAt: 'changed' },
    ])
      expect(validPending(data, a)).toBe(false);
    const store = pendingStore('id');
    store.set(p);
    expect(store.peek(a)).toEqual(p);
    store.set(null);
    expect(store.peek(a)).toBeNull();
  });
  it('does not automatically replay rate-limited or unauthorized requests', () => {
    for (const status of [400, 401, 403, 429])
      expect(transient(new ApiError(status, 'REJECTED', 'error'))).toBe(false);
    expect(transient(new ApiError(503, 'TEMPORARY', 'error'))).toBe(true);
    expect(transient(new TypeError('offline'))).toBe(true);
  });
});
