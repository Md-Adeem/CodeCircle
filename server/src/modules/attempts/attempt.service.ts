import {log} from '../../middleware/logging.js';
import { Attempt } from './attempt.model.js';
import { Quiz } from '../quizzes/content.models.js';
import { elapsedMs,scoreAnswers } from './attempt.rules.js';
import type { InferSchemaType } from 'mongoose';
export type AttemptRecord=InferSchemaType<typeof Attempt.schema> & {_id:unknown};
export type PublishedQuiz=InferSchemaType<typeof Quiz.schema> & {_id:unknown};
export async function loadQuiz(id:unknown){return Quiz.findOne({_id:id,status:'published'}).select('+snapshot').lean();}
// Revision CAS prevents concurrent autosave, submit and expiry from overwriting each other.
// MongoDB's clock is also checked at the atomic write, so a queued late request cannot save.
export const beforeDeadline={$expr:{$gt:['$deadlineAt','$$NOW']}};
export const afterDeadline={$expr:{$lte:['$deadlineAt','$$NOW']}};
export async function finalize(a:AttemptRecord,q:PublishedQuiz,mode:'submitted'|'expired'){
 if(a.status!=='active')return null;
 if(a.quizRevision!==q.revision||a.answers.length!==q.snapshot.length)throw new Error('Quiz snapshot mismatch');
 const now=new Date();if(mode==='submitted'&&now>=a.deadlineAt)return null;const end=mode==='expired'?a.deadlineAt:now;
 const elapsed=elapsedMs(a.startedAt,end,a.deadlineAt);
 const scored=scoreAnswers(q.snapshot.map(x=>x.correctIndex),a.answers);
 // Flag only; do not disqualify fast students automatically. Threshold is provisional.
 const flags=mode==='submitted'&&scored.answered>0&&elapsed<scored.answered*500?['fast_completion']:[];
 return Attempt.findOneAndUpdate({_id:a._id,status:'active',revision:a.revision,...(mode==='expired'?afterDeadline:beforeDeadline)},
  {$set:{status:mode,finalizedAt:end,elapsedMs:elapsed,score:scored.correct,answeredCount:scored.answered,flags},$inc:{revision:1}},{returnDocument:'after'}).lean();
}
export async function expireIfDue(a:AttemptRecord,q:PublishedQuiz):Promise<AttemptRecord>{
 for(let i=0;i<5;i++){
  if(a.status!=='active'||a.deadlineAt.getTime()>Date.now())return a;
  const updated=await finalize(a,q,'expired');if(updated)return updated;
  const fresh=await Attempt.findById(a._id).lean();if(!fresh)throw new Error('Attempt missing');a=fresh;
 }
 return a;
}
export function attemptView(a:AttemptRecord,q:PublishedQuiz){
 const now=new Date(),released=now>=q.closesAt&&a.status!=='active';
 return {id:String(a._id),quizId:String(q._id),title:q.title,startedAt:a.startedAt,deadlineAt:a.deadlineAt,closesAt:q.closesAt,serverTime:now,status:a.status,revision:a.revision,answers:a.answers,
 questions:a.status==='active'||released?q.snapshot.map((x,i)=>({index:i,prompt:x.prompt,topic:x.topic,difficulty:x.difficulty,options:x.options,...(released?{correctIndex:x.correctIndex,explanation:x.explanation}:{})})):[],
 total:q.snapshot.length,reviewAvailable:released,finalizedAt:a.finalizedAt??null,elapsedMs:a.elapsedMs??null,
 result:released?scoreAnswers(q.snapshot.map(x=>x.correctIndex),a.answers):null};
}
export async function sweepExpired(limit=100){
 const due=await Attempt.find({status:'active',deadlineAt:{$lte:new Date()}}).sort({deadlineAt:1}).limit(limit).lean();
 for(const a of due){try{const q=await loadQuiz(a.quizId);if(q)await expireIfDue(a,q);else log('warn','expiry_missing_quiz');}catch{log('error','attempt_expiry_failed');}}
}
export function startExpiryWorker(){let running=false;let stopped=false;
 async function tick(){if(running||stopped)return;running=true;try{await sweepExpired();}catch{log('error','expiry_sweep_failed');}finally{running=false;}}
 const timer=setInterval(()=>void tick(),5000);timer.unref();void tick();
 return ()=>{stopped=true;clearInterval(timer);};
}
