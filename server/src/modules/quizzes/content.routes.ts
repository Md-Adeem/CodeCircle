import { Types } from 'mongoose';
import { Router,type Response } from 'express';
import { Question,Quiz } from './content.models.js';
import { questionInput,questionUpdate,quizInput,quizUpdate,objectId,revisionInput,listInput,quizListInput,istDay } from './content.validation.js';
import type { z } from 'zod';
import { DEFAULT_RULES,type GameRules } from '../gamification/game.rules.js';
const PAGE_SIZE=20;
function fail(res:Response,status:number,code:string,message:string){res.status(status).json({error:{code,message}});}
function parse<S extends z.ZodTypeAny>(schema:S,value:unknown,res:Response):z.output<S>|undefined{const p=schema.safeParse(value);if(!p.success){fail(res,400,'INVALID_INPUT',p.error.issues[0].message);return;}return p.data;}
function event(res:Response,action:string,revision:number){return {actorId:res.locals.actorId,action,revision,at:new Date()};}
function conflict(res:Response){fail(res,409,'CONTENT_CONFLICT','Record changed, was archived, or is already published. Reload before continuing.');}
function metadata(q:{_id:unknown;title:string;opensAt:Date;closesAt:Date;durationMinutes:number;questionIds:unknown[]},now:Date){return {id:String(q._id),title:q.title,opensAt:q.opensAt,closesAt:q.closesAt,durationMinutes:q.durationMinutes,questionCount:q.questionIds.length,status:now<q.opensAt?'scheduled':now>=q.closesAt?'closed':'open'};}
async function activeQuestions(ids:string[]){const rows=await Question.find({_id:{$in:ids},status:'active'}).lean();const map=new Map(rows.map(q=>[String(q._id),q]));return ids.map(id=>map.get(id));}
export function adminContentRoutes(gameRules:GameRules=DEFAULT_RULES){const r=Router();
 r.get('/questions',async(req,res)=>{const p=parse(listInput,req.query,res);if(!p)return;const filter={...(p.status?{status:{$eq:p.status}}:{}),...(p.topic?{topic:{$eq:p.topic}}:{}),...(p.difficulty?{difficulty:{$eq:p.difficulty}}:{})};const [items,total]=await Promise.all([Question.find(filter).sort({createdAt:-1,_id:-1}).skip((p.page-1)*PAGE_SIZE).limit(PAGE_SIZE).lean(),Question.countDocuments(filter)]);res.json({items,total,page:p.page,pageSize:PAGE_SIZE});});
 r.post('/questions',async(req,res)=>{const p=parse(questionInput,req.body,res);if(!p)return;const q=await Question.create({...p,history:[event(res,'created',0)]});const {history,...item}=q.toObject();res.status(201).json({item});});
 r.get('/questions/:id',async(req,res)=>{const id=parse(objectId,req.params.id,res);if(!id)return;const item=await Question.findById(id).lean();if(!item){fail(res,404,'NOT_FOUND','Question not found');return;}res.json({item});});
 r.put('/questions/:id',async(req,res)=>{const id=parse(objectId,req.params.id,res);if(!id)return;const p=parse(questionUpdate,req.body,res);if(!p)return;const q=p.question;
  const item=await Question.findOneAndUpdate(
   {_id:new Types.ObjectId(id),revision:{$eq:Number(p.revision)},status:'active'},
   {$set:{
    prompt:String(q.prompt),topic:String(q.topic),difficulty:q.difficulty,
    options:q.options.map(option=>String(option)),correctIndex:Number(q.correctIndex),
    explanation:String(q.explanation)
   },$inc:{revision:1},$push:{history:event(res,'edited',p.revision+1)}},{returnDocument:'after',runValidators:true}).lean();if(!item){conflict(res);return;}res.json({item});});
 r.post('/questions/:id/archive',async(req,res)=>{const id=parse(objectId,req.params.id,res);if(!id)return;const p=parse(revisionInput,req.body,res);if(!p)return;const item=await Question.findOneAndUpdate({_id:id,revision:{$eq:Number(p.revision)},status:'active'},{$set:{status:'archived'},$inc:{revision:1},$push:{history:event(res,'archived',p.revision+1)}},{returnDocument:'after'}).lean();if(!item){conflict(res);return;}res.json({item});});
 r.get('/quizzes',async(req,res)=>{const p=parse(quizListInput,req.query,res);if(!p)return;const [items,total]=await Promise.all([Quiz.find().sort({opensAt:-1,_id:-1}).skip((p.page-1)*PAGE_SIZE).limit(PAGE_SIZE).lean(),Quiz.countDocuments()]);res.json({items,total,page:p.page,pageSize:PAGE_SIZE});});
 r.post('/quizzes',async(req,res)=>{const p=parse(quizInput,req.body,res);if(!p)return;const questions=await activeQuestions(p.questionIds);if(questions.some(q=>!q)){fail(res,400,'QUESTION_UNAVAILABLE','Select only active questions');return;}const q=await Quiz.create({...p,history:[event(res,'created',0)]});const {history,snapshot,...item}=q.toObject();res.status(201).json({item});});
 r.get('/quizzes/:id',async(req,res)=>{const id=parse(objectId,req.params.id,res);if(!id)return;const item=await Quiz.findById(id).lean();if(!item){fail(res,404,'NOT_FOUND','Quiz not found');return;}res.json({item});});
 r.get('/quizzes/:id/review',async(req,res)=>{const id=parse(objectId,req.params.id,res);if(!id)return;const item=await Quiz.findById(id).select('+snapshot').lean();if(!item){fail(res,404,'NOT_FOUND','Quiz not found');return;}
  if(item.status==='published'){res.json({revision:item.revision,status:item.status,questions:item.snapshot});return;}
  const rows=await activeQuestions(item.questionIds.map(String));res.json({revision:item.revision,status:item.status,questions:rows.map((q,i)=>q?{questionId:q._id,prompt:q.prompt,topic:q.topic,difficulty:q.difficulty,options:q.options,correctIndex:q.correctIndex,explanation:q.explanation,questionRevision:q.revision}:{questionId:item.questionIds[i],unavailable:true})});
 });
 r.get('/quizzes/:id/history',async(req,res)=>{const id=parse(objectId,req.params.id,res);if(!id)return;const q=await Quiz.findById(id).select('+history').lean();if(!q){fail(res,404,'NOT_FOUND','Quiz not found');return;}res.json({history:q.history});});
 r.get('/questions/:id/history',async(req,res)=>{const id=parse(objectId,req.params.id,res);if(!id)return;const q=await Question.findById(id).select('+history').lean();if(!q){fail(res,404,'NOT_FOUND','Question not found');return;}res.json({history:q.history});});
 r.put('/quizzes/:id',async(req,res)=>{const id=parse(objectId,req.params.id,res);if(!id)return;const p=parse(quizUpdate,req.body,res);if(!p)return;const questions=await activeQuestions(p.quiz.questionIds);if(questions.some(q=>!q)){fail(res,400,'QUESTION_UNAVAILABLE','Select only active questions');return;}const draft=p.quiz;
  const item=await Quiz.findOneAndUpdate(
   {_id:new Types.ObjectId(id),status:'draft',revision:{$eq:Number(p.revision)}},
   {$set:{
    title:String(draft.title),opensAt:new Date(draft.opensAt),closesAt:new Date(draft.closesAt),
    durationMinutes:Number(draft.durationMinutes),
    questionIds:draft.questionIds.map(value=>new Types.ObjectId(value))
   },$inc:{revision:1},$push:{history:event(res,'edited',p.revision+1)}},{returnDocument:'after',runValidators:true}).lean();if(!item){conflict(res);return;}res.json({item});});
 r.post('/quizzes/:id/publish',async(req,res)=>{const id=parse(objectId,req.params.id,res);if(!id)return;const p=parse(revisionInput,req.body,res);if(!p)return;const quiz=await Quiz.findOne({_id:id,status:'draft',revision:{$eq:Number(p.revision)}}).lean();if(!quiz){conflict(res);return;}const now=new Date();if(quiz.opensAt<=now){fail(res,400,'INVALID_SCHEDULE','Opening time must be in the future. Edit the draft first.');return;}const rows=await activeQuestions(quiz.questionIds.map(String));if(rows.some(q=>!q)){fail(res,400,'QUESTION_UNAVAILABLE','A question was archived or removed. Edit the draft.');return;}
 const snapshot=rows.map(q=>({questionId:q!._id,questionRevision:q!.revision,prompt:q!.prompt,topic:q!.topic,difficulty:q!.difficulty,options:q!.options,correctIndex:q!.correctIndex,explanation:q!.explanation}));
 try{const item=await Quiz.findOneAndUpdate({_id:id,status:'draft',revision:{$eq:Number(p.revision)},opensAt:{$gt:new Date()}},{$set:{status:'published',publishedDay:istDay(quiz.opensAt),publishedAt:new Date(),snapshot,gameRules},$inc:{revision:1},$push:{history:event(res,'published',p.revision+1)}},{returnDocument:'after',runValidators:true}).lean();if(!item){conflict(res);return;}res.json({item});}catch(e){if((e as {code?:number}).code===11000){fail(res,409,'DAY_ALREADY_PUBLISHED','A daily quiz is already published for this IST date');return;}throw e;}
 });
 return r;}
export function studentQuizRoutes(){const r=Router();r.get('/today',async(_req,res)=>{const now=new Date();const q=await Quiz.findOne({status:'published',publishedDay:istDay(now)}).select('title opensAt closesAt durationMinutes questionIds').lean();const next=await Quiz.findOne({status:'published',opensAt:{$gt:now}}).sort({opensAt:1}).select('title opensAt closesAt durationMinutes questionIds').lean();res.json({today:q?metadata(q,now):null,next:next?metadata(next,now):null,serverTime:now});});return r;}
