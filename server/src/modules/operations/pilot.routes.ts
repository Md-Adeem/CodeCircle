import {Router} from 'express';
import {User} from '../users/user.model.js';
import {Attempt} from '../attempts/attempt.model.js';
import {Quiz} from '../quizzes/content.models.js';
import {DailyStanding,CoinTransaction} from '../gamification/game.models.js';
import {Redemption} from '../rewards/reward.models.js';
import {istDay} from '../quizzes/content.validation.js';
import {shiftDay,visibleStreak} from '../gamification/game.rules.js';
export function pilotRoutes(){const router=Router();router.get('/pilot',async(_req,res)=>{
 const now=new Date(),today=istDay(now),from=shiftDay(today,-6),older=new Date(`${shiftDay(today,-30)}T00:00:00+05:30`);
 const [users,quizzes,standings,firsts,coins,redemptions,expiryBacklog,settlementBacklog]=await Promise.all([
 User.find({role:'student',verifiedAt:{$ne:null}}).select('_id verifiedAt lastQuizDay streak').lean(),
 Quiz.find({status:'published',publishedDay:{$gte:from,$lte:today},closesAt:{$lte:now}}).select('publishedDay gameSettledAt').lean(),
 DailyStanding.find({day:{$gte:shiftDay(today,-30),$lte:today}}).select('userId day').lean(),
 DailyStanding.aggregate<{_id:unknown;first:string}>([{$group:{_id:'$userId',first:{$min:'$day'}}},{$match:{first:{$gte:shiftDay(today,-30)}}}]),
 CoinTransaction.aggregate<{_id:string;total:number}>([{$match:{day:{$gte:from,$lte:today}}},{$group:{_id:'$reason',total:{$sum:'$amount'}}}]),
 Redemption.countDocuments({createdAt:{$gte:new Date(`${from}T00:00:00+05:30`)}}),
 Attempt.countDocuments({status:'active',deadlineAt:{$lt:new Date(now.getTime()-30_000)}}),
 Quiz.countDocuments({status:'published',gameSettledAt:null,closesAt:{$lt:new Date(now.getTime()-60_000)}})
 ]);
 const ids=new Set(users.map(u=>String(u._id))),days=new Map<string,Set<string>>(),byUser=new Map<string,Set<string>>();
 for(const s of standings){const id=String(s.userId);if(!ids.has(id))continue;const d=days.get(s.day)??new Set<string>();d.add(id);days.set(s.day,d);const u=byUser.get(id)??new Set<string>();u.add(s.day);byUser.set(id,u);}
 const daily=Array.from({length:7},(_,i)=>shiftDay(from,i)).map(day=>{const q=quizzes.find(x=>x.publishedDay===day),eligible=users.filter(u=>u.verifiedAt&&istDay(u.verifiedAt)<=day).length;return {day,eligible,completed:days.get(day)?.size??0,status:q?.gameSettledAt?'settled':q?'pending':'no_closed_quiz'};});
 const settled=new Set(daily.filter(d=>d.status==='settled').map(d=>d.day));
 const active=users.filter(u=>[...(byUser.get(String(u._id))??[])].filter(d=>settled.has(d)).length>=4).length;
 function retention(n:number){const first=shiftDay(today,-n);const cohort=firsts.filter(f=>f.first===first&&ids.has(String(f._id)));const mature=settled.has(today);return {cohortDay:first,cohort:cohort.length,returned:mature?cohort.filter(f=>byUser.get(String(f._id))?.has(today)).length:null,provisional:!mature};}
 const amounts=new Map(coins.map(c=>[c._id,c.total]));
 const avg=users.length?users.reduce((sum,u)=>sum+visibleStreak(u.lastQuizDay,u.streak??0,today),0)/users.length:0;
 res.json({asOf:now,verifiedStudents:users.length,verifiedLast30Days:users.filter(u=>u.verifiedAt&&u.verifiedAt>=older).length,daily,habit:{completedFourOfSeven:active,denominator:users.length,settledDays:settled.size},retention:{d7:retention(7),d30:retention(30)},averageStreak:Math.round(avg*10)/10,coinsEarned:(amounts.get('quiz_completion')??0)+(amounts.get('placement')??0)+(amounts.get('consecutive_bonus')??0),coinsRedeemed:-(amounts.get('reward_redemption')??0),redemptions,expiryBacklog,settlementBacklog});
 });return router;}
