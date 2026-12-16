import { z } from 'zod';
import { DEFAULT_RULES,type GameRules } from './game.rules.js';
const amount=z.number().int().min(0).max(100000);
export const rulesSchema=z.object({completionCoins:amount,top10Coins:amount,top5Coins:amount,firstCoins:amount,top3RunCoins:amount,winRunCoins:amount,completionXp:amount,correctXp:amount,dailyCap:amount,weeklyCap:amount,minimumCohort:z.number().int().min(1).max(10000)}).strict().refine(r=>r.firstCoins>=r.top5Coins&&r.top5Coins>=r.top10Coins,{message:'Placement rewards must be nondecreasing'});
export function readGameRules(raw?:string):GameRules{if(!raw)return {...DEFAULT_RULES};try{const overrides:unknown=JSON.parse(raw);if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))throw new Error();return rulesSchema.parse({...DEFAULT_RULES,...overrides});}catch{throw new Error('Invalid GAME_RULES_JSON; see docs/sprint-5.md');}}
