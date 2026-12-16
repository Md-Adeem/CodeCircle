import { describe,it,expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
import { questionInput,quizInput,istDay } from '../src/modules/quizzes/content.validation.js';
const question={prompt:'What is the time complexity of binary search?',topic:'DSA',difficulty:'easy',options:['O(n)','O(log n)','O(1)','O(n²)'],correctIndex:1,explanation:'Each step halves the remaining search interval.'};
const quiz={title:'DSA Daily',questionIds:['a'.repeat(24)],opensAt:'2030-01-01T10:00:00+05:30',closesAt:'2030-01-01T11:00:00+05:30',durationMinutes:10};
describe('content validation',()=>{
 it('accepts a valid MCQ and rejects repeated options, answer injection and invalid answer indices',()=>{expect(questionInput.safeParse(question).success).toBe(true);expect(questionInput.safeParse({...question,options:['a','A','c','d']}).success).toBe(false);expect(questionInput.safeParse({...question,correctIndex:4}).success).toBe(false);expect(questionInput.safeParse({...question,history:[]}).success).toBe(false);});
 it('validates question uniqueness, duration and IST boundaries',()=>{expect(quizInput.safeParse(quiz).success).toBe(true);expect(quizInput.safeParse({...quiz,questionIds:['a'.repeat(24),'A'.repeat(24)]}).success).toBe(false);expect(quizInput.safeParse({...quiz,durationMinutes:61}).success).toBe(false);expect(quizInput.safeParse({...quiz,closesAt:'2030-01-02T00:01:00+05:30'}).success).toBe(false);expect(istDay(new Date('2030-01-01T18:30:00Z'))).toBe('2030-01-02');});
 it('protects every new route and requires CSRF headers for writes',async()=>{const app=createApp(readConfig({NODE_ENV:'test'}),()=> 'connected');for(const path of ['/admin/questions','/admin/quizzes','/quizzes/today'])expect((await request(app).get('/api/v1'+path)).status).toBe(401);expect((await request(app).post('/api/v1/admin/questions').send(question)).status).toBe(403);expect((await request(app).put('/api/v1/admin/questions/'+'a'.repeat(24)).set('Origin','http://localhost:5173').set('X-CodeCircle-Request','1').send({})).status).toBe(401);});
});
