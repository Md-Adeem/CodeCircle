import { authRequest } from '../auth/api';
export type QuizMeta={id:string;title:string;opensAt:string;closesAt:string;durationMinutes:number;questionCount:number;status:'scheduled'|'open'|'closed'};
export type QuizQuestion={index:number;prompt:string;topic:string;difficulty:string;options:string[];correctIndex?:number;explanation?:string};
export type Score={correct:number;answered:number;total:number;wrong:number;unanswered:number;accuracy:number};
export type Attempt={id:string;quizId:string;title:string;startedAt:string;deadlineAt:string;closesAt:string;serverTime:string;status:'active'|'submitted'|'expired';revision:number;answers:(number|null)[];questions:QuizQuestion[];total:number;reviewAvailable:boolean;finalizedAt:string|null;elapsedMs:number|null;result:Score|null};
export type QuizState={quiz:QuizMeta;serverTime:string;attempt:Attempt|null};
export type HistoryItem=Pick<Attempt,'id'|'quizId'|'title'|'status'|'startedAt'|'closesAt'|'reviewAvailable'|'result'>;
export const arenaApi={
 get:(id:string)=>authRequest<QuizState>(`quizzes/${id}/attempt`),
 start:(id:string)=>authRequest<{attempt:Attempt}>(`quizzes/${id}/attempts`,{}),
 save:(a:Attempt,index:number,option:number|null)=>authRequest<{attempt:Attempt}>(`attempts/${a.id}/answers`,{revision:a.revision,questionIndex:index,optionIndex:option},'PUT'),
 submit:(a:Attempt)=>authRequest<{attempt:Attempt}>(`attempts/${a.id}/submit`,{revision:a.revision}),
 history:(page:number)=>authRequest<{items:HistoryItem[];total:number;page:number;pageSize:number}>(`attempts?page=${page}`),
};
export const fmt=(s:string)=>new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
export function secondsLabel(ms:number){const seconds=Math.max(0,Math.ceil(ms/1000));return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;}
