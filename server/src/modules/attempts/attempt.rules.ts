/** Pure Arena rules, also used by the expiry worker. */
export function attemptDeadline(start:Date, closesAt:Date, durationMinutes:number):Date {
 return new Date(Math.min(start.getTime()+durationMinutes*60_000,closesAt.getTime()));
}
export function scoreAnswers(keys:readonly number[], answers:readonly (number|null)[]) {
 let correct=0,answered=0;
 keys.forEach((key,i)=>{const answer=answers[i];if(answer!==null&&answer!==undefined){answered++;if(answer===key)correct++;}});
 return {correct,answered,total:keys.length,wrong:answered-correct,unanswered:keys.length-answered,accuracy:keys.length?Math.round(correct/keys.length*10000)/100:0};
}
export function elapsedMs(start:Date,end:Date,deadline:Date){return Math.max(0,Math.min(end.getTime(),deadline.getTime())-start.getTime());}
