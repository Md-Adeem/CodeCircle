import { z } from 'zod';
export const objectId=z.string().regex(/^[a-f\d]{24}$/i,'Invalid record ID').transform(v=>v.toLowerCase());
export const difficulty=z.enum(['easy','medium','hard']);
export const questionInput=z.object({
 prompt:z.string().trim().min(10).max(4000),
 topic:z.string().trim().min(2).max(80),
 difficulty,
 options:z.array(z.string().trim().min(1).max(500)).length(4),
 correctIndex:z.number().int().min(0).max(3),
 explanation:z.string().trim().min(5).max(4000),
}).strict().refine(v=>new Set(v.options.map(o=>o.toLowerCase())).size===4,{message:'Options must be distinct',path:['options']});
export const revisionInput=z.object({revision:z.number().int().min(0)}).strict();
export const questionUpdate=z.object({revision:z.number().int().min(0),question:questionInput}).strict();
export function istDay(date:Date){return new Date(date.getTime()+330*60_000).toISOString().slice(0,10);}
export const quizInput=z.object({title:z.string().trim().min(3).max(120),questionIds:z.array(objectId).min(1).max(30),opensAt:z.string().datetime({offset:true}),closesAt:z.string().datetime({offset:true}),durationMinutes:z.number().int().min(1).max(120)}).strict().superRefine((v,ctx)=>{
 if(new Set(v.questionIds).size!==v.questionIds.length)ctx.addIssue({code:z.ZodIssueCode.custom,path:['questionIds'],message:'Select each question only once'});
 const start=new Date(v.opensAt),end=new Date(v.closesAt);
 if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime()))return;
 if(end.getTime()-start.getTime()<v.durationMinutes*60_000)ctx.addIssue({code:z.ZodIssueCode.custom,path:['closesAt'],message:'Quiz window must cover the full attempt duration'});
 if(istDay(start)!==istDay(new Date(end.getTime()-1)))ctx.addIssue({code:z.ZodIssueCode.custom,path:['closesAt'],message:'Quiz must fit within one IST calendar day'});
});
export const quizUpdate=z.object({revision:z.number().int().min(0),quiz:quizInput}).strict();
export const listInput=z.object({page:z.coerce.number().int().min(1).max(10000).default(1),topic:z.string().trim().max(80).optional(),difficulty:difficulty.optional(),status:z.enum(['active','archived']).optional()}).strict();
export const quizListInput=z.object({page:z.coerce.number().int().min(1).max(10000).default(1)}).strict();
