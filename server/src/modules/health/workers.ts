import { log } from '../../middleware/logging.js';
type Kind = 'expiry' | 'settlement';
const newStat = () => ({ lastSuccess: 0, failures: 0, consecutiveFailures: 0, overdue: false });
export function createMonitor() {
  const state = { expiry: newStat(), settlement: newStat() };
  return {
    ok(kind: Kind, overdue = false, now = Date.now()) {
      const s = state[kind];
      if (overdue && !s.overdue) log('warn', 'worker_backlog', { kind });
      s.overdue = overdue;
      s.lastSuccess = now;
      s.consecutiveFailures = 0;
    },
    failed(kind: Kind) {
      state[kind].consecutiveFailures++;
      state[kind].failures++;
    },
    healthy(now = Date.now()) {
      return Object.values(state).every(
        (s) => s.lastSuccess > 0 && now - s.lastSuccess < 60000 && s.consecutiveFailures === 0 && !s.overdue,
      );
    },
    snapshot() {
      return structuredClone(state);
    },
  };
}
export const workers = createMonitor();
export function runWorker(kind: Kind, interval: number, job: () => Promise<boolean>, monitor = workers) {
  let active = false,
    stopped = false;
  async function tick() {
    if (stopped || active) return;
    active = true;
    try {
      monitor.ok(kind, await job());
    } catch {
      monitor.failed(kind);
      log('error', kind === 'expiry' ? 'expiry_sweep_failed' : 'reward_settlement_failed');
    } finally {
      active = false;
    }
  }
  const timer = setInterval(() => void tick(), interval);
  timer.unref();
  void tick();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
