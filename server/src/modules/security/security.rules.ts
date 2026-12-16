/** Pure policy helpers shared by request handlers and tests. Legacy session epoch is zero. */
export const ADMIN_MAX_AGE_MS=12*60*60*1000;
export const MAX_CORRECTION=1000;
export function epochMatches(userVersion?:number|null,sessionVersion?:number|null){return (userVersion??0)===(sessionVersion??0);}
export function adminSessionFresh(createdAt:Date,now:Date){const age=now.getTime()-createdAt.getTime();return Number.isFinite(age)&&age>=0&&age<ADMIN_MAX_AGE_MS;}
export function validCorrection(amount:number){return Number.isSafeInteger(amount)&&amount!==0&&Math.abs(amount)<=MAX_CORRECTION;}
