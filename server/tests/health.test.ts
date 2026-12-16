import { describe,it,expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
const config=readConfig({NODE_ENV:'test'});
describe('health API',()=>{
 it('reports live without a configured DB',async()=>{const r=await request(createApp(config,()=> 'not_configured')).get('/api/v1/health');expect(r.status).toBe(200);expect(r.body.database).toBe('not_configured');expect(r.headers['x-request-id']).toMatch(/^[a-f0-9-]{36}$/);expect(r.headers['x-content-type-options']).toBe('nosniff');});
 it('returns 503 when DB is unavailable',async()=>{const r=await request(createApp(config,()=> 'disconnected')).get('/api/v1/ready');expect(r.status).toBe(503);});
 it('returns 200 when DB is connected (stub)',async()=>{const r=await request(createApp(config,()=> 'connected')).get('/api/v1/ready');expect(r.status).toBe(200);});
 it('rejects an unapproved browser origin',async()=>{const r=await request(createApp(config)).get('/api/v1/health').set('Origin','https://untrusted.example');expect(r.status).toBe(403);});
 it('allows the local client origin',async()=>{const r=await request(createApp(config)).get('/api/v1/health').set('Origin','http://localhost:5173');expect(r.headers['access-control-allow-origin']).toBe('http://localhost:5173');});
 it('returns a structured 404',async()=>{const r=await request(createApp(config)).get('/api/v1/unknown');expect(r.status).toBe(404);expect(r.body.error.code).toBe('NOT_FOUND');});
});
describe('config',()=>{
 it('fails closed for production without DB',()=>expect(()=>readConfig({NODE_ENV:'production',CLIENT_ORIGIN:'https://app.example.com'})).toThrow('MONGODB_URI'));
 it('rejects invalid ports',()=>expect(()=>readConfig({PORT:'0'})).toThrow());
 it('rejects non-MongoDB URI',()=>expect(()=>readConfig({MONGODB_URI:'https://example.com'})).toThrow());
});
