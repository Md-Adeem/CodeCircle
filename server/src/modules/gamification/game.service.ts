import { runWorker } from '../health/workers.js';
import mongoose from 'mongoose';
import { Quiz } from '../quizzes/content.models.js';
import { Attempt } from '../attempts/attempt.model.js';
import { User } from '../users/user.model.js';
import { istDay } from '../quizzes/content.validation.js';
import { rulesSchema } from './game.config.js';
import { CoinTransaction, DailyStanding, XpEvent } from './game.models.js';
import {
  allocateCoins,
  nextRun,
  placementCoins,
  rankRows,
  runCoins,
  streakNext,
  weekStart,
  shiftDay,
  type GameRules,
} from './game.rules.js';
/** One atomic, ordered settlement per closed quiz. All balances, standings and event records
 * commit together. No external effects within a transaction callback (driver may retry it).
 * Pilot-sized cohorts only: benchmark before scaling the transaction to larger competitions. */
export async function settleNextQuiz(defaults: GameRules): Promise<boolean> {
  const session = await mongoose.startSession();
  try {
    return (
      (await session.withTransaction(
        async () => {
          const now = new Date();
          const q = await Quiz.findOne({
            status: 'published',
            gameSettledAt: null,
            closesAt: { $lte: now },
            $expr: { $lte: ['$closesAt', '$$NOW'] },
          })
            .sort({ opensAt: 1, _id: 1 })
            .select('+gameRules')
            .session(session)
            .lean();
          if (!q) return false;
          // A closed competition can still have active attempts while the expiry worker catches up.
          if (await Attempt.exists({ quizId: q._id, status: 'active' }).session(session)) return false;
          const day = q.publishedDay ?? istDay(q.opensAt),
            week = weekStart(day);
          const rules = rulesSchema.parse(q.gameRules ?? defaults);
          // Claim the same earliest quiz inside the transaction; concurrent workers conflict and retry.
          const claim = await Quiz.updateOne(
            { _id: q._id, gameSettledAt: null, $expr: { $lte: ['$closesAt', '$$NOW'] } },
            { $set: { gameSettledAt: now, gameRules: rules } },
            { session },
          );
          if (claim.modifiedCount !== 1) throw new Error('Settlement claim conflict');
          const attempts = await Attempt.find({
            quizId: q._id,
            status: { $in: ['submitted', 'expired'] },
            eligible: true,
            answeredCount: { $gt: 0 },
            score: { $gte: 0 },
            elapsedMs: { $gte: 0 },
          })
            .session(session)
            .lean();
          const users = await User.find({ _id: { $in: attempts.map((a) => a.userId) } })
            .session(session)
            .lean();
          const byId = new Map(users.map((u) => [String(u._id), u]));
          const valid = attempts.flatMap((a) => {
            const user = byId.get(String(a.userId));
            return user && typeof a.score === 'number' && typeof a.elapsedMs === 'number'
              ? [{ a, user, score: a.score, elapsedMs: a.elapsedMs }]
              : [];
          });
          const ranked = rankRows(valid);
          const ids = ranked.map((r) => r.user._id);
          // Do not run concurrent operations on the same MongoDB transaction session.
          const previousRows = await DailyStanding.find({ userId: { $in: ids }, day: shiftDay(day, -1) })
            .session(session)
            .lean();
          const earnings = await CoinTransaction.find({
            userId: { $in: ids },
            week,
            amount: { $gt: 0 },
            reason: { $in: ['quiz_completion', 'placement', 'consecutive_bonus'] },
          })
            .select('userId amount day')
            .session(session)
            .lean();
          const previousByUser = new Map(previousRows.map((r) => [String(r.userId), r]));
          const earnedByUser = new Map<string, { day: number; week: number }>();
          for (const e of earnings) {
            const key = String(e.userId),
              sum = earnedByUser.get(key) ?? { day: 0, week: 0 };
            sum.week += e.amount;
            if (e.day === day) sum.day += e.amount;
            earnedByUser.set(key, sum);
          }
          // Bulk operations keep the beta cohort's transaction short even with a remote Atlas cluster.
          const coinEvents = [],
            xpEvents = [],
            standings = [],
            updates = [];
          for (const row of ranked) {
            const { a, user, rank, score, elapsedMs } = row;
            const previous = previousByUser.get(String(user._id));
            const qualifies = ranked.length >= rules.minimumCohort;
            const top3Run = nextRun(previous?.day, day, previous?.top3Run ?? 0, qualifies && rank <= 3);
            const winRun = nextRun(previous?.day, day, previous?.winRun ?? 0, qualifies && rank === 1);
            const earned = earnedByUser.get(String(user._id)) ?? { day: 0, week: 0 };
            const [completion, placement, bonus] = allocateCoins(
              [
                rules.completionCoins,
                placementCoins(rank, ranked.length, rules),
                runCoins(top3Run, winRun, rules),
              ],
              earned.day,
              earned.week,
              rules,
            );
            const xp = rules.completionXp + rules.correctXp * score;
            const common = { userId: user._id, quizId: q._id, attemptId: a._id, day };
            const reasons = ['quiz_completion', 'placement', 'consecutive_bonus'] as const;
            const coins = completion + placement + bonus;
            coinEvents.push(
              ...[completion, placement, bonus].flatMap((amount, i) =>
                amount > 0
                  ? [
                      {
                        ...common,
                        week,
                        amount,
                        reason: reasons[i],
                        idempotencyKey: `${a._id}:${reasons[i]}`,
                      },
                    ]
                  : [],
              ),
            );
            xpEvents.push({
              ...common,
              amount: xp,
              reason: 'quiz_completion',
              idempotencyKey: `${a._id}:xp`,
            });
            standings.push({
              ...common,
              week,
              username: user.username,
              rank,
              score,
              total: q.questionIds.length,
              elapsedMs,
              xp,
              completionCoins: completion,
              placementCoins: placement,
              bonusCoins: bonus,
              top3Run,
              winRun,
            });
            updates.push({
              updateOne: {
                filter: { _id: user._id },
                update: {
                  $inc: { xp, coins },
                  $set: { lastQuizDay: day, streak: streakNext(user.lastQuizDay, user.streak ?? 0, day) },
                },
              },
            });
          }
          if (coinEvents.length) await CoinTransaction.insertMany(coinEvents, { session });
          if (xpEvents.length) await XpEvent.insertMany(xpEvents, { session });
          if (standings.length) await DailyStanding.insertMany(standings, { session });
          if (updates.length) {
            const result = await User.bulkWrite(updates, { session });
            if (result.matchedCount !== updates.length)
              throw new Error('Student disappeared during settlement');
          }
          return true;
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
      )) ?? false
    );
  } finally {
    await session.endSession();
  }
}
export function startGameWorker(rules: GameRules) {
  return runWorker('settlement', 10000, async () => {
    // Avoid starting an Atlas transaction on every idle poll. The transaction
    // still rechecks the earliest quiz and all ownership/eligibility conditions.
    if (!(await Quiz.exists({ status: 'published', gameSettledAt: null, closesAt: { $lte: new Date() } })))
      return false;
    for (let i = 0; i < 5; i++) if (!(await settleNextQuiz(rules))) break;
    return Boolean(
      await Quiz.exists({
        status: 'published',
        gameSettledAt: null,
        closesAt: { $lte: new Date(Date.now() - 120000) },
      }),
    );
  });
}
