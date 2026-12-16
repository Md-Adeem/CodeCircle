import { describe,it,expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
import { hashPassword,checkPassword,newToken,digest } from '../src/modules/auth/crypto.js';
import { registerSchema } from '../src/modules/auth/auth.validation.js';
const config=readConfig({NODE_ENV:'test'}),origin='http://localhost:5173';
describe('auth foundations',()=>{
 it('uses salted hashes and verifies passwords',async()=>{const a=await hashPassword('ExampleLongPassword123!'),b=await hashPassword('ExampleLongPassword123!');expect(a).not.toBe(b);expect(await checkPassword('ExampleLongPassword123!',a)).toBe(true);expect(await checkPassword('wrong',a)).toBe(false);},15000);
 it('creates opaque 256-bit tokens and separate digests',()=>{const a=newToken();expect(a).toMatch(/^[a-f0-9]{64}$/);expect(digest(a)).not.toBe(a);expect(newToken()).not.toBe(a);});
 it('normalizes email and rejects privilege injection and reserved names',()=>{const data={email:' Test@Example.com ',username:'ByteNinja',password:'LongPassword!123'};expect(registerSchema.parse(data).email).toBe('test@example.com');expect(registerSchema.safeParse({...data,role:'admin'}).success).toBe(false);expect(registerSchema.safeParse({...data,username:'Admin'}).success).toBe(false);});
 it('does not allow auth in UI-only mode',async()=>{const r=await request(createApp(config,()=> 'not_configured')).post('/api/v1/auth/register').set('Origin',origin).set('X-CodeCircle-Request','1').send({});expect(r.status).toBe(503);});
 it('requires origin and custom header for mutating requests',async()=>{const app=createApp(config,()=> 'connected');for(const r of [await request(app).post('/api/v1/auth/login').send({}),await request(app).post('/api/v1/auth/login').set('Origin',origin).send({}),await request(app).post('/api/v1/auth/login').set('Origin','https://evil.example').set('X-CodeCircle-Request','1').send({})])expect(r.status).toBe(403);});
 it('rejects anonymous access to student and admin routes without a DB query',async()=>{const app=createApp(config,()=> 'connected');for(const path of ['/me','/me/dashboard','/admin/status'])expect((await request(app).get('/api/v1'+path)).status).toBe(401);});
 it('blocks development verification on non-loopback origins',()=>expect(()=>readConfig({NODE_ENV:'development',CLIENT_ORIGIN:'https://app.example.com',APP_ORIGIN:'https://app.example.com'})).toThrow('loopback'));
 it('requires SMTP in production',()=>expect(()=>readConfig({NODE_ENV:'production',CLIENT_ORIGIN:'https://app.example.com',APP_ORIGIN:'https://app.example.com',MONGODB_URI:'mongodb://localhost/db'})).toThrow());
});
