import {describe,it,expect} from 'vitest';
import express from 'express';
import request from 'supertest';
import {gzipSync} from 'node:zlib';
import {readConfig} from '../src/config/env.js';
import {createApp} from '../src/app.js';
import {quota,actorKey,identityKey} from '../src/middleware/rate-limits.js';
import {errorHandler} from '../src/middleware/errors.js';
import {PasswordWorkBusyError} from '../src/modules/auth/password-work.js';
import {RELEASE_VERSION} from '../src/version.js';

describe('CC9-03 security boundaries',()=>{
 it('ignores spoofed forwarded IP with default trust; returns uniform 429 and retry guidance',async()=>{
  const app=express();app.set('trust proxy',false);app.get('/',quota(60000,2),(_req,res)=>res.json({ok:true}));
  for(const ip of ['192.0.2.1','192.0.2.2'])expect((await request(app).get('/').set('X-Forwarded-For',ip)).status).toBe(200);
  const denied=await request(app).get('/').set('X-Forwarded-For','192.0.2.3');expect(denied.status).toBe(429);expect(denied.body.error.code).toBe('RATE_LIMITED');expect(Number(denied.headers['retry-after'])).toBeGreaterThan(0);expect(denied.body.error.retryAfterSeconds).toBe(Number(denied.headers['retry-after']));
 });
 it('trusts only verified socket range and stops at nearest untrusted peer',async()=>{
  const config=readConfig({NODE_ENV:'test',TRUSTED_PROXY_CIDRS:'127.0.0.1/32,::1/128',TRUST_PROXY_CONFIRMED:'true'});
  const app=express();app.set('trust proxy',config.trustedProxyCidrs);app.get('/',quota(60000,1),(_req,res)=>res.json({ok:true}));
  expect((await request(app).get('/').set('X-Forwarded-For','192.0.2.1, 198.51.100.2')).status).toBe(200);
  expect((await request(app).get('/').set('X-Forwarded-For','192.0.2.9, 198.51.100.2')).status).toBe(429);
  expect((await request(app).get('/').set('X-Forwarded-For','198.51.100.3')).status).toBe(200);
 });
 it('allows 60 distinct identities behind one NAT and normalizes account email',async()=>{
  const app=express();app.use(express.json());app.post('/',quota(60000,120),quota(60000,1,identityKey),(_req,res)=>res.status(204).end());
  const results=await Promise.all(Array.from({length:60},(_,i)=>request(app).post('/').send({email:'student'+i+'@example.test'})));
  expect(results.every(r=>r.status===204)).toBe(true);
  expect((await request(app).post('/').send({email:' STUDENT0@EXAMPLE.TEST '})).status).toBe(429);
 });
 it('limits actors independently on sensitive routes',async()=>{
  const app=express();app.get('/',(req,res,next)=>{res.locals.actorId=req.get('X-Test-Actor');next();},quota(60000,1,actorKey),(_req,res)=>res.sendStatus(204));
  expect((await request(app).get('/').set('X-Test-Actor','a')).status).toBe(204);
  expect((await request(app).get('/').set('X-Test-Actor','a')).status).toBe(429);
  expect((await request(app).get('/').set('X-Test-Actor','b')).status).toBe(204);
 });
 it('rejects CSRF, CORS, malformed/oversized bodies and caches none of the API failures',async()=>{
  const app=createApp(readConfig({NODE_ENV:'test'}),()=> 'connected');
  const responses=[
   await request(app).get('/api/v1/me'),
   await request(app).get('/api/v1/me').set('Origin','https://untrusted.test'),
   await request(app).post('/api/v1/auth/logout').set('Origin','http://localhost:5173').send({}),
   await request(app).post('/api/v1/auth/login').set('Content-Type','application/json').send('{bad'),
   await request(app).post('/api/v1/auth/login').send({value:'x'.repeat(70000)}),
   await request(app).post('/api/v1/auth/login').set('Content-Type','application/json').set('Content-Encoding','gzip').send(gzipSync('{}'))
  ];
  expect(responses.map(r=>r.status)).toEqual([401,403,403,400,413,415]);
  for(const r of responses)expect(r.headers['cache-control']).toMatch(/private.*no-store/);
  expect(responses[1].headers['access-control-allow-origin']).toBeUndefined();
  const health=await request(app).get('/api/v1/health');expect(health.body.version).toBe(RELEASE_VERSION);
 });
 it('returns retryable 503 for password work overload',async()=>{
  const app=express();app.get('/',()=>{throw new PasswordWorkBusyError();});app.use(errorHandler);
  const r=await request(app).get('/');expect(r.status).toBe(503);expect(r.body.error.code).toBe('PASSWORD_WORK_BUSY');expect(r.headers['retry-after']).toBe('3');
 });
});
