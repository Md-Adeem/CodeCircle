/** Pure, deterministic pilot rules. Day strings refer to IST quiz publication days. */
export type GameRules={completionCoins:number;top10Coins:number;top5Coins:number;firstCoins:number;top3RunCoins:number;winRunCoins:number;completionXp:number;correctXp:number;dailyCap:number;weeklyCap:number;minimumCohort:number};
export const DEFAULT_RULES:GameRules={completionCoins:2,top10Coins:5,top5Coins:10,firstCoins:15,top3RunCoins:15,winRunCoins:30,completionXp:20,correctXp:10,dailyCap:47,weeklyCap:150,minimumCohort:3};
export function shiftDay(day:string,delta:number){const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);}
export function weekStart(day:string){const d=new Date(day+'T00:00:00Z');return shiftDay(day,-((d.getUTCDay()+6)%7));}
export function validDay(day:string){return /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day;}
export function streakNext(previousDay: string | null | undefined, previous: number, day: string) {
  return previousDay === day ? previous : previousDay === shiftDay(day, -1) ? previous + 1 : 1;
}
export function visibleStreak(lastDay: string | null | undefined, streak: number, today: string) {
  return lastDay === today || lastDay === shiftDay(today, -1) ? streak : 0;
}
export function rankRows<T extends {score:number;elapsedMs:number}>(input:T[]):(T & {rank:number})[]{const sorted=[...input].sort((a,b)=>b.score-a.score||a.elapsedMs-b.elapsedMs);let rank=0;return sorted.map((row,i)=>{const prev=sorted[i-1];if(!prev||prev.score!==row.score||prev.elapsedMs!==row.elapsedMs)rank=i+1;return {...row,rank};});}
export function placementCoins(rank:number,cohort:number,r:GameRules){if(cohort<r.minimumCohort)return 0;return rank===1?r.firstCoins:rank<=5?r.top5Coins:rank<=10?r.top10Coins:0;}
export function nextRun(previousDay:string|undefined,day:string,previous:number,qualifies:boolean){return qualifies?(previousDay===shiftDay(day,-1)?previous+1:1):0;}
export function runCoins(top3:number,wins:number,r:GameRules){return Math.max(top3>0&&top3%3===0?r.top3RunCoins:0,wins>0&&wins%3===0?r.winRunCoins:0);}
export function allocateCoins(requested:number[],dayEarned:number,weekEarned:number,r:GameRules){let remaining=Math.max(0,Math.min(r.dailyCap-dayEarned,r.weeklyCap-weekEarned));return requested.map(amount=>{const grant=Math.min(amount,remaining);remaining-=grant;return grant;});}
