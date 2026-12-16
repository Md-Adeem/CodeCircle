import { describe,it,expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
import { readGameRules } from '../src/modules/gamification/game.config.js';
import { DEFAULT_RULES,allocateCoins,nextRun,placementCoins,rankRows,runCoins,shiftDay,streakNext,validDay,visibleStreak,weekStart } from '../src/modules/gamification/game.rules.js';
describe('Gamification policy',()=>{
 it('ranks accuracy first then elapsed time and assigns competition ranks to exact ties',()=>{const rows=rankRows([{username:'A',score:3,elapsedMs:500},{username:'B',score:3,elapsedMs:500},{username:'C',score:3,elapsedMs:1000},{username:'D',score:2,elapsedMs:1}]);expect(rows.map(x=>x.rank)).toEqual([1,1,3,4]);expect(rows.map(x=>x.username)).toEqual(['A','B','C','D']);});
 it('uses only the highest placement tier and minimum eligible cohort',()=>{expect([1,2,5,6,10,11].map(r=>placementCoins(r,12,DEFAULT_RULES))).toEqual([15,10,10,5,5,0]);expect(placementCoins(1,2,DEFAULT_RULES)).toBe(0);});
 it('pays the largest simultaneous non-stacking run bonus on every third success',()=>{expect(runCoins(3,3,DEFAULT_RULES)).toBe(30);expect(runCoins(3,0,DEFAULT_RULES)).toBe(15);expect(runCoins(4,4,DEFAULT_RULES)).toBe(0);expect(runCoins(6,6,DEFAULT_RULES)).toBe(30);});
 it('resets runs on missed or nonqualifying days',()=>{expect(nextRun('2026-12-14','2026-12-15',2,true)).toBe(3);expect(nextRun('2026-12-14','2026-12-16',2,true)).toBe(1);expect(nextRun('2026-12-14','2026-12-15',2,false)).toBe(0);});
 it('caps awards in completion, placement, then bonus order',()=>{expect(allocateCoins([2,15,30],0,140,DEFAULT_RULES)).toEqual([2,8,0]);expect(allocateCoins([2,15,30],0,0,DEFAULT_RULES)).toEqual([2,15,30]);expect(allocateCoins([2],47,0,DEFAULT_RULES)).toEqual([0]);expect(allocateCoins([2,15],0,151,DEFAULT_RULES)).toEqual([0,0]);});
 it('handles consecutive days and stale streaks without incrementing twice',()=>{expect(streakNext('2026-12-14',2,'2026-12-15')).toBe(3);expect(streakNext('2026-12-14',2,'2026-12-14')).toBe(2);expect(streakNext('2026-12-14',2,'2026-12-16')).toBe(1);expect(visibleStreak('2026-12-14',2,'2026-12-15')).toBe(2);expect(visibleStreak('2026-12-14',2,'2026-12-16')).toBe(0);});
 it('uses Monday-Sunday week and calendar arithmetic',()=>{expect(weekStart('2026-01-01')).toBe('2025-12-29');expect(weekStart('2026-12-20')).toBe('2026-12-14');expect(shiftDay('2024-03-01',-1)).toBe('2024-02-29');expect(validDay('2026-02-30')).toBe(false);});
 it('validates configurable rules and rejects malformed or negative values',()=>{expect(readGameRules('{"completionXp":30}').completionXp).toBe(30);expect(()=>readGameRules('{"dailyCap":-1}')).toThrow();expect(()=>readGameRules('{"unknown":1}')).toThrow();expect(()=>readGameRules('null')).toThrow();});
 it('guards new student and admin routes',async()=>{const app=createApp(readConfig({NODE_ENV:'test'}),()=> 'connected');for(const path of ['/me/coins','/leaderboards/daily','/leaderboards/weekly','/admin/game/status','/admin/game/flags'])expect((await request(app).get('/api/v1'+path)).status).toBe(401);});
});
