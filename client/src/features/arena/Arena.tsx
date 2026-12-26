import { ApiError } from '../auth/api';
import { pendingStore, reconcile, transient, type Pending } from './save-recovery';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Flag,
  History,
  LockKeyhole,
  Timer,
  Trophy,
} from 'lucide-react';
import { arenaApi, fmt, secondsLabel, type Attempt, type QuizState, type HistoryItem } from './arena.api';
const message = (e: unknown) => (e instanceof Error ? e.message : 'Request failed. Check your connection.');
export function Arena() {
  const { quizId } = useParams();
  return quizId ? <QuizArena key={quizId} quizId={quizId} /> : <ArenaHistory />;
}
function QuizArena({ quizId }: { quizId: string }) {
  const [state, setState] = useState<QuizState | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [index, setIndex] = useState(0),
    [confirm, setConfirm] = useState(false),
    [tick, setTick] = useState(0),
    [saved, setSaved] = useState(''),
    [blocked, setBlocked] = useState(false);
  const clock = useRef({ server: 0, received: 0 });
  const lock = useRef(false);
  const alive = useRef(true);
  const lastAuto = useRef(-Infinity);
  const sync = useCallback((serverTime: string) => {
    clock.current = { server: Date.parse(serverTime), received: performance.now() };
    setTick(performance.now());
  }, []);
  const update = useCallback(
    (a: Attempt) => {
      sync(a.serverTime);
      setState((s) => (s ? { ...s, attempt: a, serverTime: a.serverTime } : s));
      if (a.status !== 'active') setConfirm(false);
    },
    [sync],
  );
  const store = useMemo(() => pendingStore(quizId), [quizId]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [retries, setRetries] = useState(0);
  const keep = useCallback(
    (p: Pending | null) => {
      store.set(p);
      setPending(p);
    },
    [store],
  );
  const failed = useCallback(
    (e: unknown) => {
      if (!alive.current) return;
      setBlocked(true);
      if (transient(e)) {
        setRetries((n) => n + 1);
        setError('Connection interrupted. Checking your saved attempt before retrying. The timer continues.');
      } else {
        // Let the student decide when to reload after throttling or a validation error.
        setRetries(0);
        if (e instanceof ApiError && [400, 401, 403, 404].includes(e.status)) keep(null);
        setError(message(e) + ' Reload the saved state before continuing.');
      }
    },
    [keep],
  );
  const reload = useCallback(async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const s = await arenaApi.get(quizId, AbortSignal.timeout(9000));
      if (!alive.current) return;
      const a = s.attempt;
      sync(a?.serverTime ?? s.serverTime);
      setState(s);
      if (a?.status !== 'active') setConfirm(false);
      let label = 'Synced with server';
      const p = a ? store.peek(a) : null;
      if (a && p) {
        setPending(p);
        const action = reconcile(a, p);
        if (action === 'retry') {
          const reply = await arenaApi.save(a, p.index, p.option, AbortSignal.timeout(8000));
          if (!alive.current) return;
          update(reply.attempt);
          label = 'Reconnected. Your answer is saved.';
        } else if (action === 'confirmed') label = 'Answer confirmed on the server.';
        else if (action === 'conflict') {
          label = 'Your attempt changed in another tab. Check the latest saved answer.';
          setIndex(p.index);
        } else if (action === 'ended') label = 'Time ended. Only answers confirmed by the server count.';
      }
      keep(null);
      setRetries(0);
      setBlocked(false);
      setSaved(label);
    } catch (e) {
      failed(e);
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }, [quizId, sync, store, failed, keep, update]);
  async function saveChoice(a: Attempt, index: number, option: number | null) {
    if (lock.current || blocked) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setSaved('');
    keep({ id: a.id, revision: a.revision, index, option, deadlineAt: a.deadlineAt });
    try {
      if (navigator.onLine === false) throw new TypeError('Offline');
      const reply = await arenaApi.save(a, index, option, AbortSignal.timeout(8000));
      if (!alive.current) return;
      update(reply.attempt);
      keep(null);
      setRetries(0);
      setSaved(option === null ? 'Answer cleared' : 'Answer saved');
    } catch (e) {
      failed(e);
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  useEffect(() => {
    const lost = () => setOnline(false);
    const back = () => {
      setOnline(true);
      void reload();
    };
    window.addEventListener('offline', lost);
    window.addEventListener('online', back);
    return () => {
      window.removeEventListener('offline', lost);
      window.removeEventListener('online', back);
    };
  }, [reload]);
  useEffect(() => {
    if (!online || !retries || busy || retries > 6) return;
    const id = window.setTimeout(
      () => void reload(),
      Math.min(15000, 750 * 2 ** (retries - 1)) + Math.random() * 350,
    );
    return () => window.clearTimeout(id);
  }, [retries, busy, online, reload]);
  useEffect(() => {
    alive.current = true;
    void reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);
  useEffect(() => {
    const visible = () => {
      if (document.visibilityState === 'visible' && !lock.current) void reload();
    };
    document.addEventListener('visibilitychange', visible);
    return () => document.removeEventListener('visibilitychange', visible);
  }, [reload]);
  useEffect(() => {
    const t = window.setInterval(() => setTick(performance.now()), 250);
    return () => window.clearInterval(t);
  }, []);
  const now = clock.current.server + Math.max(0, tick - clock.current.received),
    a = state?.attempt,
    q = state?.quiz;
  const remaining = a ? Math.max(0, Date.parse(a.deadlineAt) - now) : 0;
  const due =
    !!state &&
    ((a?.status === 'active' && remaining <= 0) ||
      (a && a.status !== 'active' && !a.reviewAvailable && now >= Date.parse(a.closesAt)) ||
      (!a && q?.status === 'scheduled' && now >= Date.parse(q.opensAt)) ||
      (!a && q?.status === 'open' && now >= Date.parse(q.closesAt)));
  useEffect(() => {
    if (online && due && !blocked && !lock.current && performance.now() - lastAuto.current >= 5000) {
      lastAuto.current = performance.now();
      void reload();
    }
  }, [online, blocked, due, tick, reload]);
  // Warn about navigation during an active quiz. Server deadline never pauses.
  useEffect(() => {
    if (a?.status !== 'active') return;
    const before = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [a?.status]);
  async function action(fn: () => Promise<{ attempt: Attempt }>, label: string) {
    if (lock.current || blocked) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const r = await fn();
      if (!alive.current) return;
      update(r.attempt);
      setSaved(label);
    } catch (e) {
      if (alive.current) {
        failed(e);
      }
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const banner = (
    <div className="space-y-2">
      {!online && (
        <p className="rounded-xl border border-brand p-3 text-sm" role="status">
          Offline. Stay on this page. The timer is still running.
        </p>
      )}
      {pending && (
        <p className="text-sm font-semibold" role="status">
          Question {pending.index + 1} · Waiting for save confirmation
        </p>
      )}
      {error && (
        <div className="rounded-xl border border-red-500/40 p-3 text-sm" role="alert">
          <p>
            {retries > 6
              ? 'Unable to reconnect. Reload your saved state when the connection returns.'
              : error}
          </p>
          <button disabled={busy} className="btn-secondary mt-2" onClick={() => void reload()}>
            Reload saved state
          </button>
        </div>
      )}
      {saved && (
        <p className="text-xs text-muted" role="status">
          {saved}
        </p>
      )}
    </div>
  );
  if (!state || !q)
    return (
      <main id="main-content" className="shell py-12">
        <Link to="/dashboard" className="text-sm text-muted">
          ← Dashboard
        </Link>
        <h1 className="mt-4 text-3xl font-bold">Daily Arena</h1>
        <div className="mt-4">
          {banner}
          {!error && <p role="status">Loading quiz…</p>}
        </div>
      </main>
    );
  const top = (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <Link className="inline-flex items-center gap-2 text-sm text-muted" to="/dashboard">
        <ArrowLeft size={16} /> Dashboard
      </Link>
      <Link className="inline-flex items-center gap-2 text-sm text-muted" to="/arena">
        <History size={16} /> My attempts
      </Link>
    </div>
  );
  if (!a) {
    const open = q.status === 'open' && now < Date.parse(q.closesAt);
    return (
      <main id="main-content" className="shell max-w-3xl py-10">
        {top}
        <section className="surface space-y-4 p-6 sm:p-10">
          <p className="eyebrow">Daily Arena · {q.status}</p>
          <h1 className="font-display text-3xl font-bold">{q.title}</h1>
          <p className="text-muted">
            {q.questionCount} questions · {q.durationMinutes} minutes maximum
          </p>
          <p className="text-sm">
            Opens {fmt(q.opensAt)} IST
            <br />
            Closes {fmt(q.closesAt)} IST
          </p>
          <div className="rounded-xl border border-line p-4 text-sm">
            <h2 className="font-bold">Before you start</h2>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-muted">
              <li>One attempt only. Your timer keeps running if you leave or refresh.</li>
              <li>Starting late shortens your available time to the quiz closing time.</li>
              <li>Selections save immediately to the server. Wait for confirmation before moving on.</li>
              <li>
                At expiry, the server grades the last saved answers. Results and explanations unlock after the
                quiz closes. Rewards are processed shortly afterward.
              </li>
              <li>Work independently; do not share answers or use AI assistance.</li>
            </ul>
          </div>
          {banner}
          <button
            className="btn-primary w-full"
            disabled={!open || busy || blocked}
            onClick={() => void action(() => arenaApi.start(quizId), 'Attempt started')}
          >
            {busy
              ? 'Connecting…'
              : open
                ? 'Start timed quiz'
                : q.status === 'scheduled'
                  ? 'Not open yet'
                  : 'Quiz closed'}
          </button>
          <button disabled={busy} className="btn-secondary w-full" onClick={() => void reload()}>
            Refresh schedule
          </button>
        </section>
      </main>
    );
  }
  if (a.status !== 'active')
    return (
      <main id="main-content" className="shell max-w-4xl py-10">
        {top}
        <section className="surface p-6 sm:p-8">
          <p className="eyebrow">{a.status === 'expired' ? 'Time expired' : 'Submitted'}</p>
          <h1 className="mt-2 font-display text-3xl font-bold">{a.title}</h1>
          <p className="mt-3 text-muted">
            Your attempt is locked. Saved answers: {a.answers.filter((x) => x !== null).length}/{a.total}.
          </p>
          {a.result && a.reviewAvailable ? (
            <>
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { n: 'Score', v: `${a.result.correct}/${a.result.total}` },
                  { n: 'Accuracy', v: `${a.result.accuracy}%` },
                  { n: 'Incorrect', v: a.result.wrong },
                  { n: 'Unanswered', v: a.result.unanswered },
                ].map((s) => (
                  <div key={s.n} className="rounded-xl border border-line p-4">
                    <p className="text-2xl font-bold text-brand-dark dark:text-brand">{s.v}</p>
                    <p className="text-sm text-muted">{s.n}</p>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-sm text-muted">
                Time used: {secondsLabel(a.elapsedMs ?? 0)} · XP, coins and ranks are settled after the
                competition closes.
              </p>
            </>
          ) : (
            <div className="mt-6 rounded-xl border border-line p-5">
              <LockKeyhole className="text-brand" />
              <h2 className="mt-3 font-bold">Results are locked until quiz close</h2>
              <p className="mt-2 text-sm text-muted">
                Available {fmt(a.closesAt)} IST. This page checks automatically at closing time.
              </p>
            </div>
          )}
          <div className="mt-4">
            {banner}
            <button disabled={busy} className="btn-secondary mt-3" onClick={() => void reload()}>
              Refresh result
            </button>
          </div>
        </section>
        {a.reviewAvailable && a.result && (
          <section className="mt-8 space-y-4">
            <h2 className="flex items-center gap-2 text-2xl font-bold">
              <Trophy className="text-brand" /> Answer review
            </h2>
            {a.questions.map((question, i) => (
              <article key={question.index} className="surface p-5">
                <p className="eyebrow">
                  Question {i + 1} · {question.topic}
                </p>
                <h3 className="mt-2 whitespace-pre-wrap font-semibold">{question.prompt}</h3>
                <div className="mt-4 space-y-2">
                  {question.options.map((option, j) => (
                    <div
                      key={j}
                      className={`rounded-lg border p-3 text-sm ${j === question.correctIndex ? 'border-green-600 bg-green-500/10' : a.answers[i] === j ? 'border-red-500 bg-red-500/10' : 'border-line'}`}
                    >
                      <span className="whitespace-pre-wrap">
                        {String.fromCharCode(65 + j)}. {option}
                      </span>
                      {j === question.correctIndex && (
                        <span className="ml-2 font-semibold">✓ Correct answer</span>
                      )}
                      {a.answers[i] === j && <span className="ml-2 font-semibold">(Your answer)</span>}
                    </div>
                  ))}
                </div>
                {a.answers[i] === null && (
                  <p className="mt-3 text-sm font-medium">You left this unanswered.</p>
                )}
                <p className="mt-4 text-sm font-bold">Explanation</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{question.explanation}</p>
              </article>
            ))}
          </section>
        )}
      </main>
    );
  const choice = pending?.index === index ? pending.option : a.answers[index];
  const question = a.questions[index],
    answered = a.answers.filter((x) => x !== null).length,
    disabled = busy || blocked || remaining <= 0;
  if (!question)
    return (
      <main id="main-content" className="shell py-12">
        {top}
        <p role="alert">Quiz content unavailable.</p>
        <button onClick={() => void reload()} className="btn-secondary mt-4">
          Reload
        </button>
      </main>
    );
  return (
    <main id="main-content" className="shell py-8">
      {top}
      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <section className="surface p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Daily Arena</p>
              <h1 className="mt-1 text-xl font-bold sm:text-2xl">{a.title}</h1>
            </div>
            <div
              className={`flex items-center gap-2 rounded-xl border p-3 font-mono text-xl font-bold tabular-nums ${remaining < 60000 ? 'border-red-500 text-red-600 dark:text-red-400' : 'border-line'}`}
              role="timer"
              aria-label="Time remaining"
            >
              <Timer size={20} />
              {secondsLabel(remaining)}
            </div>
          </div>
          {remaining <= 0 && (
            <p className="mt-3 rounded-lg border border-line p-3 text-sm" role="status">
              Time ended. Reconnecting to finalize your saved answers…
            </p>
          )}
          <div
            className="mt-5 h-2 overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-label="Answered questions"
            aria-valuenow={answered}
            aria-valuemax={a.total}
          >
            <div
              className="h-full rounded-full bg-brand"
              style={{ width: `${(answered / a.total) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-muted">
            {answered}/{a.total} saved · Question {index + 1} of {a.total}
          </p>
          <fieldset disabled={disabled} className="mt-7 space-y-3">
            <legend className="mb-3">
              <span className="eyebrow">
                {question.topic} · {question.difficulty}
              </span>
              <span className="mt-3 block whitespace-pre-wrap text-xl font-semibold leading-relaxed">
                {question.prompt}
              </span>
            </legend>
            {question.options.map((option, j) => (
              <label
                key={j}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${choice === j ? 'border-brand bg-orange-500/10' : 'border-line hover:border-brand'}`}
              >
                <input
                  type="radio"
                  className="mt-1 accent-orange-600"
                  name={`question-${index}`}
                  checked={choice === j}
                  onChange={() => void saveChoice(a, index, j)}
                />
                <span className="whitespace-pre-wrap">
                  {String.fromCharCode(65 + j)}. {option}
                </span>
              </label>
            ))}
          </fieldset>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              disabled={disabled || a.answers[index] === null}
              onClick={() => void saveChoice(a, index, null)}
              className="btn-secondary"
            >
              Clear answer
            </button>
            <span className="text-xs text-muted">
              {busy ? 'Saving / syncing…' : blocked ? 'Sync required' : 'Selections saved on server'}
            </span>
          </div>
          <div className="mt-3">{banner}</div>
          <div className="mt-6 flex justify-between gap-3">
            <button
              className="btn-secondary"
              disabled={busy || index === 0}
              onClick={() => setIndex((i) => i - 1)}
            >
              <ArrowLeft size={16} /> Previous
            </button>
            <button
              className="btn-primary"
              disabled={busy || index === a.total - 1}
              onClick={() => setIndex((i) => i + 1)}
            >
              Next <ArrowRight size={16} />
            </button>
          </div>
        </section>
        <aside className="surface h-fit p-5">
          <h2 className="font-bold">Question navigator</h2>
          <div className="mt-4 grid grid-cols-5 gap-2">
            {a.questions.map((x, i) => (
              <button
                key={x.index}
                disabled={busy}
                aria-label={`Question ${i + 1}, ${a.answers[i] === null ? 'unanswered' : 'saved'}`}
                aria-current={i === index ? 'step' : undefined}
                className={`rounded-lg border p-2 text-sm font-bold ${i === index ? 'ring-2 ring-brand' : ''} ${a.answers[i] !== null ? 'border-green-600 bg-green-500/10' : 'border-line'}`}
                onClick={() => setIndex(i)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <p className="mt-4 flex items-center gap-2 text-sm text-muted">
            <CheckCircle2 size={16} className="text-green-600" /> {answered} answered
          </p>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted">
            <Clock3 size={16} /> {a.total - answered} unanswered
          </p>
          <button
            className="btn-primary mt-6 w-full"
            disabled={disabled || !online}
            onClick={() => setConfirm(true)}
          >
            <Flag size={16} /> Finish quiz
          </button>
          {confirm && (
            <div
              className="mt-4 rounded-xl border border-brand p-4"
              role="group"
              aria-label="Confirm submission"
            >
              <p className="text-sm font-semibold">
                Submit {answered}/{a.total} answers? You cannot change them afterward.
              </p>
              <button
                disabled={disabled || !online}
                className="btn-primary mt-3 w-full"
                onClick={() => void action(() => arenaApi.submit(a), 'Submitted successfully')}
              >
                Confirm submit
              </button>
              <button disabled={busy} className="btn-secondary mt-2 w-full" onClick={() => setConfirm(false)}>
                Keep working
              </button>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
export function ArenaHistory() {
  const [page, setPage] = useState(1),
    [rows, setRows] = useState<HistoryItem[]>([]),
    [total, setTotal] = useState(0),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setBusy(true);
    setError('');
    setRows([]);
    arenaApi
      .history(page)
      .then((r) => {
        if (live) {
          setRows(r.items);
          setTotal(r.total);
        }
      })
      .catch((e) => {
        if (live) setError(message(e));
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [page, retry]);
  return (
    <main id="main-content" className="shell max-w-4xl py-10">
      <Link to="/dashboard" className="text-sm text-muted">
        ← Dashboard
      </Link>
      <p className="eyebrow mt-6">Your learning history</p>
      <h1 className="mt-2 text-3xl font-bold">My quiz attempts</h1>
      {busy ? (
        <p className="mt-6" role="status">
          Loading…
        </p>
      ) : error ? (
        <div className="mt-6" role="alert">
          {error}
          <button className="btn-secondary ml-3" onClick={() => setRetry((v) => v + 1)}>
            Retry
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {!rows.length && <p>No attempts yet. Start a quiz from your dashboard.</p>}
          {rows.map((a) => (
            <article key={a.id} className="surface flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <h2 className="font-semibold">{a.title}</h2>
                <p className="mt-1 text-sm text-muted">
                  {fmt(a.startedAt)} IST · {a.status}
                  {a.result ? ` · ${a.result.correct}/${a.result.total}` : ''}
                </p>
              </div>
              <Link className="btn-secondary" to={`/arena/${a.quizId}`}>
                {a.status === 'active' ? 'Resume' : a.reviewAvailable ? 'View result' : 'View status'}
              </Link>
            </article>
          ))}
          <div className="flex items-center justify-between">
            <button className="btn-secondary" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </button>
            <span className="text-sm">Page {page}</span>
            <button
              className="btn-secondary"
              disabled={page * 20 >= total}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
