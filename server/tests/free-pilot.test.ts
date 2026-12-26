import {describe,it,expect,vi,afterEach} from 'vitest';
import {readConfig} from '../src/config/env.js';
import {verificationMailer} from '../src/modules/auth/mail.js';
import {readStorageConfig} from '../src/modules/rewards/resource.storage.js';
import {mountPilotSite} from '../src/middleware/pilot-site.js';
import {RELEASE_VERSION} from '../src/version.js';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import express from 'express';
import request from 'supertest';

const env={NODE_ENV:'production',CC_FREE_PILOT:'true',RESOURCE_STORAGE:'mongo',MAIL_MODE:'brevo-api',
 RENDER_EXTERNAL_URL:'https://pilot.codecircle.test',MONGODB_URI:['mongodb+srv://','stub:stub','@cluster.test/pilot'].join(''),
 ADMIN_TOTP_SECRETS_JSON:JSON.stringify({'operator@codecircle.test':'A'.repeat(32)}),BETA_INVITE_CODE:'fixture-only-invite',
 BREVO_API_KEY:'test-mail-key',MAIL_FROM:'operator@codecircle.test'};
afterEach(()=>vi.unstubAllGlobals());
describe('one-service pilot',()=>{
 it('uses a single canonical origin and retains the beta security controls',()=>{
  const cfg=readConfig(env);
  expect(cfg.allowedOrigins).toEqual([env.RENDER_EXTERNAL_URL]);expect(cfg.appOrigin).toBe(env.RENDER_EXTERNAL_URL);
  expect(cfg.storage.mode).toBe('mongo');expect(cfg.freePilot).toBe(true);
  for(const override of [{ADMIN_TOTP_SECRETS_JSON:'{}'},{BREVO_API_KEY:''},{MAIL_MODE:'dev'},{MAIL_FROM:'invalid'},{APP_ORIGIN:'https://other.test'},{CLIENT_ORIGIN:'*'},{RESOURCE_STORAGE:'local'},{RESOURCE_STORAGE:'s3'},{VITE_API_ORIGIN:'https://other.test'},{BETA_INVITE_CODE:''},{RENDER_EXTERNAL_URL:'http://pilot.test'},{NODE_ENV:'development'}]){
   expect(()=>readConfig({...env,...override})).toThrow();
  }
  expect(()=>readStorageConfig({NODE_ENV:'production',RESOURCE_STORAGE:'mongo'})).toThrow();
 });
 it('sends verification and recovery via API with no client token response',async()=>{
  const mock=vi.fn(async (_url:string,_options:RequestInit)=>new Response('{}',{status:201}));
  vi.stubGlobal('fetch',mock);
  const send=verificationMailer(readConfig(env));
  for(const purpose of ['verify','reset'] as const){
   expect(await send('recipient@pilot.test','a'.repeat(64),purpose)).toEqual({});
   const [url,options]=mock.mock.calls.at(-1)!;
   expect(url).toBe('https://api.brevo.com/v3/smtp/email');
   expect(options.method).toBe('POST');expect(options.redirect).toBe('error');
   expect(new Headers(options.headers).get('api-key')).toBe(env.BREVO_API_KEY);
   const msg=JSON.parse(String(options.body));
   expect(msg.sender.email).toBe(env.MAIL_FROM);expect(msg.to).toEqual([{email:'recipient@pilot.test'}]);
   expect(msg.textContent).toContain(env.RENDER_EXTERNAL_URL+'/'+(purpose==='reset'?'reset-password':'verify-email')+'#token='+'a'.repeat(64));
  }
 });
 it('returns a generic failure when the provider rejects a send',async()=>{
  vi.stubGlobal('fetch',async()=>new Response('private provider response',{status:429}));
  await expect(verificationMailer(readConfig(env))('recipient@pilot.test','secret')).rejects.toThrow(/^Email delivery unavailable$/);
 });
 it('supports client deep links without swallowing missing API routes, secret paths or scripts',async()=>{
  const root=await mkdtemp(join(tmpdir(),'pilot-frontend-'));
  try{
   const app=express();
   await writeFile(join(root,'index.html'),'<meta name="codecircle-version" content="'+RELEASE_VERSION+'">');
   await writeFile(join(root,'theme-init.js'),'void 0');
   await writeFile(join(root,'.env'),'should not be exposed');
   mountPilotSite(app,root);
   expect((await request(app).get('/arena/123')).text).toContain(RELEASE_VERSION);
   expect((await request(app).get('/theme-init.js')).status).toBe(200);
   for(const path of ['/api/v1/missing','/api/missing','/.env','/assets/missing.js'])expect((await request(app).get(path)).status).toBe(404);
   expect((await request(app).get('/api/missing')).body.error.code).toBe('NOT_FOUND');
   await writeFile(join(root,'index.html'),'stale release');expect(()=>mountPilotSite(express(),root)).toThrow();
  }finally{await rm(root,{recursive:true,force:true});}
 });
});
