import { WorkerStatus } from './WorkerStatus';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { authRequest } from '../auth/api';
import { useSession } from '../auth/session';
type Status = { pending: number; latest: { title: string; day: string; settledAt: string } | null };
type Flags = {
  items: {
    attemptId: string;
    quizId: string;
    username: string;
    flags: string[];
    elapsedMs: number;
    eligible: boolean;
  }[];
  total: number;
  pageSize: number;
};
export function GameAdmin() {
  const { data: user } = useSession();
  const [page, setPage] = useState(1);
  const status = useQuery({
    queryKey: ['game-admin-status', user?.username],
    queryFn: () => authRequest<Status>('admin/game/status'),
    retry: false,
    refetchInterval: 30000,
  });
  const flags = useQuery({
    queryKey: ['game-admin-flags', user?.username, page],
    queryFn: () => authRequest<Flags>(`admin/game/flags?page=${page}`),
    retry: false,
    refetchInterval: 60000,
  });
  return (
    <main id="main-content" className="shell py-10">
      <Link to="/admin" className="text-sm text-muted">
        ← Content Studio
      </Link>
      <p className="eyebrow mt-5">Administration</p>
      <h1 className="mt-2 flex items-center gap-2 text-3xl font-bold">
        <ShieldCheck className="text-brand" /> Game operations
      </h1>
      <WorkerStatus owner={user?.username} />
      <section className="surface mt-6 p-6">
        <h2 className="text-xl font-bold">Settlement status</h2>
        {status.isError ? (
          <p role="alert">
            Status unavailable.{' '}
            <button className="btn-secondary" onClick={() => void status.refetch()}>
              Retry
            </button>
          </p>
        ) : status.data ? (
          <>
            <p className="mt-3 text-3xl font-bold">{status.data.pending}</p>
            <p className="text-sm text-muted">Closed quizzes awaiting settlement</p>
            <p className="mt-3 text-sm">
              {status.data.latest
                ? `Latest: ${status.data.latest.title} · ${status.data.latest.day} IST`
                : 'No settled quiz yet.'}
            </p>
          </>
        ) : (
          <p role="status">Loading status…</p>
        )}
      </section>
      <section className="surface mt-6 p-6">
        <h2 className="text-xl font-bold">Fair-play review queue</h2>
        <Link className="btn-secondary mt-3" to="/admin/moderation">
          Review attempts and correct coins
        </Link>
        <p className="mt-2 text-sm text-muted">
          Review flagged closed attempts. A flag is not evidence of cheating and does not automatically
          exclude a student or remove rewards.
        </p>
        {flags.isError ? (
          <p role="alert">
            Cannot load flags.{' '}
            <button className="btn-secondary" onClick={() => void flags.refetch()}>
              Retry
            </button>
          </p>
        ) : !flags.data ? (
          <p role="status">Loading…</p>
        ) : (
          <>
            <div className="mt-4 divide-y divide-line">
              {flags.data.items.length === 0 && <p>No flagged closed attempts on this page.</p>}
              {flags.data.items.map((row) => (
                <div key={row.attemptId} className="py-3">
                  <p className="font-semibold">
                    {row.username} · {row.flags.join(', ')}
                  </p>
                  <p className="text-sm text-muted">
                    {row.elapsedMs} ms · {row.eligible ? 'Eligible' : 'Ineligible'}
                  </p>
                  <p className="break-all text-xs text-muted">
                    Attempt {row.attemptId} · Quiz {row.quizId}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-between">
              <button className="btn-secondary" disabled={page === 1} onClick={() => setPage((v) => v - 1)}>
                Previous
              </button>
              <span className="self-center text-sm">Page {page}</span>
              <button
                className="btn-secondary"
                disabled={page * flags.data.pageSize >= flags.data.total}
                onClick={() => setPage((v) => v + 1)}
              >
                Next
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
