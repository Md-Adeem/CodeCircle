import { describe,it,expect } from 'vitest';
import request from 'supertest';
import { attemptDeadline,elapsedMs,scoreAnswers } from '../src/modules/attempts/attempt.rules.js';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
const start=new Date('2026-01-01T12:00:00Z');
describe('Arena deterministic rules',()=>{
 it('uses duration when the full window remains',()=>expect(attemptDeadline(start,new Date('2026-01-01T13:00:00Z'),10).toISOString()).toBe('2026-01-01T12:10:00.000Z'));
 it('shortens a late start to quiz close',()=>expect(attemptDeadline(start,new Date('2026-01-01T12:02:00Z'),10).toISOString()).toBe('2026-01-01T12:02:00.000Z'));
 it('scores correct, incorrect and unanswered without guessing',()=>expect(scoreAnswers([1,2,0],[1,3,null])).toEqual({correct:1,answered:2,total:3,wrong:1,unanswered:1,accuracy:33.33}));
 it('does not count option zero as unanswered',()=>expect(scoreAnswers([0],[0]).correct).toBe(1));
 it('clips elapsed time to deadline',()=>expect(elapsedMs(start,new Date('2026-01-01T13:00:00Z'),new Date('2026-01-01T12:02:00Z'))).toBe(120000));
 it('never yields negative elapsed time',()=>expect(elapsedMs(start,new Date(start.getTime()-1),new Date(start.getTime()+1000))).toBe(0));
});
describe('Arena authentication guards',()=>{
 const app=createApp(readConfig({NODE_ENV:'test'}),()=> 'connected');
 it('rejects guest attempt history and result requests',async()=>{expect((await request(app).get('/api/v1/attempts')).status).toBe(401);expect((await request(app).get('/api/v1/attempts/000000000000000000000000/result')).status).toBe(401);});
 it('rejects unauthenticated starts and untrusted mutations',async()=>{const path='/api/v1/quizzes/000000000000000000000000/attempts';expect((await request(app).post(path).set('Origin','http://localhost:5173').set('X-CodeCircle-Request','1').send({})).status).toBe(401);expect((await request(app).post(path).send({})).status).toBe(403);});
});
