import { useQuery } from '@tanstack/react-query';
import { authRequest } from '../auth/api';
import { fmt } from '../arena/arena.api';

type Worker = { lastSuccess: number; failures: number; overdue: boolean };
type Summary = {
  healthy: boolean;
  workers: { expiry: Worker; settlement: Worker };
  expired: number;
  unsettled: number;
  mail: { day: string; used: number; limit: number; verificationCutoff: number };
};
export function WorkerStatus({ owner }: { owner?: string }) {
  const query = useQuery({
    queryKey: ['operations', owner],
    queryFn: () => authRequest<Summary>('admin/operations'),
    retry: false,
    refetchInterval: 30000,
  });
  const s = query.data;
  if (query.isError)
    return (
      <p className="mt-4" role="alert">
        Service checks unavailable.{' '}
        <button className="btn-secondary" onClick={() => void query.refetch()}>
          Retry
        </button>
      </p>
    );
  if (!s)
    return (
      <p className="mt-4" role="status">
        Checking background tasks…
      </p>
    );
  return (
    <section className="surface mt-6 p-5">
      <h2 className="text-xl font-bold">Background tasks</h2>
      <p className="mt-1 text-sm" role="status">
        {s.healthy
          ? 'Both tasks are running.'
          : 'Check worker logs and pending quizzes before opening another round.'}
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {(['expiry', 'settlement'] as const).map((kind) => {
          const w = s.workers[kind];
          return (
            <div key={kind} className="rounded-xl border border-line p-4">
              <h3 className="font-semibold">{kind === 'expiry' ? 'Attempt expiry' : 'Reward settlement'}</h3>
              <p className="my-2 font-mono text-2xl">{kind === 'expiry' ? s.expired : s.unsettled} pending</p>
              <p className="text-sm text-muted">
                {w.lastSuccess
                  ? 'Last check ' + fmt(new Date(w.lastSuccess).toISOString())
                  : 'Waiting for first check'}
              </p>
              <p className="text-sm text-muted">
                {w.failures} failed checks since restart {w.overdue ? '· Overdue work' : ''}
              </p>
            </div>
          );
        })}
        <div className="rounded-xl border border-line p-4">
          <h3 className="font-semibold">Resend budget</h3>
          <p className="my-2 font-mono text-2xl">
            {s.mail.used} / {s.mail.limit}
          </p>
          <p className="text-sm text-muted">Reserved sends on {s.mail.day} UTC</p>
          <p className="text-sm text-muted">
            {s.mail.used >= s.mail.verificationCutoff
              ? 'Verification paused until UTC midnight.'
              : 'Verification stops after ' + s.mail.verificationCutoff + ' total sends.'}
          </p>
        </div>
      </div>
    </section>
  );
}
