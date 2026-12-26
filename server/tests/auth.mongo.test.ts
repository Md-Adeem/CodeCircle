import {testDatabase} from './test-db.js';
import { beforeAll,afterAll,describe,it,expect } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
import { User } from '../src/modules/users/user.model.js';
import { Session } from '../src/modules/auth/session.model.js';
const uri=testDatabase();
// Run only with an explicit TEST_MONGODB_URI pointing to a disposable test server/cluster.
// A uniquely named test database is created and deleted; the URI's database is never dropped.
const suite=uri?describe:describe.skip;
suite('Mongo-backed account lifecycle',()=>{
 const name='codecircle_test_'+randomUUID().replace(/-/g,'');
 const app=createApp(readConfig({NODE_ENV:'test'}),()=>mongoose.connection.readyState===1?'connected':'disconnected');
 const agent=request.agent(app),origin='http://localhost:5173';
 const post=(path:string,body:object)=>agent.post('/api/v1'+path).set('Origin',origin).set('X-CodeCircle-Request','1').send(body);
 const credentials={email:'student@example.com',password:'VeryLongPassword123!'};
 beforeAll(async()=>{await mongoose.connect(uri!,{dbName:name,serverSelectionTimeoutMS:10000});await Promise.all([User.init(),Session.init()]);},20000);
 afterAll(async()=>{try{if(mongoose.connection.readyState===1&&mongoose.connection.name===name)await mongoose.connection.dropDatabase();}finally{await mongoose.disconnect();}},20000);
 it('registers, verifies, authorizes, expires and revokes sessions',async()=>{
  const registered=await post('/auth/register',{...credentials,username:'ByteNinja'});expect(registered.status).toBe(201);const token=new URLSearchParams(new URL(registered.body.devVerificationUrl).hash.slice(1)).get('token');expect(token).toBeTruthy();
  expect((await post('/auth/register',{...credentials,email:'other@example.com',username:'byteninja'})).status).toBe(409);
  expect((await post('/auth/login',credentials)).status).toBe(403);
  expect((await post('/auth/verify',{token,password:'wrong'})).status).toBe(400);
  expect((await post('/auth/verify',{token,password:credentials.password})).status).toBe(200);
  expect((await post('/auth/verify',{token,password:credentials.password})).status).toBe(400);
  const login=await post('/auth/login',credentials);expect(login.status).toBe(200);expect(String(login.headers['set-cookie'])).toContain('HttpOnly');expect(String(login.headers['set-cookie'])).toContain('SameSite=Lax');
  const me=await agent.get('/api/v1/me');expect(me.body.user).toEqual({username:'ByteNinja',role:'student',verified:true,xp:0,coins:0,streak:0});expect((await agent.get('/api/v1/admin/status')).status).toBe(403);
  await User.updateOne({email:credentials.email},{$set:{role:'admin'}});expect((await agent.get('/api/v1/admin/status')).status).toBe(200);
  expect((await post('/auth/logout',{})).status).toBe(204);expect((await agent.get('/api/v1/me')).status).toBe(401);expect(await Session.countDocuments()).toBe(0);
  expect((await post('/auth/login',credentials)).status).toBe(200);await Session.updateMany({},{$set:{expiresAt:new Date(Date.now()-1000)}});expect((await agent.get('/api/v1/me')).status).toBe(401);
 },30000);
});
