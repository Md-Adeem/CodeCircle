import {testDatabase} from './test-db.js';
import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readStorageConfig} from '../src/modules/rewards/resource.storage.js';
import {preparePilotFiles} from '../src/modules/rewards/pilot-files.js';
import {createApp} from '../src/app.js';
import {readConfig} from '../src/config/env.js';
import {User} from '../src/modules/users/user.model.js';
import {Session} from '../src/modules/auth/session.model.js';
import {CoinTransaction,gameModels} from '../src/modules/gamification/game.models.js';
import {Reward,Redemption,Entitlement,rewardModels} from '../src/modules/rewards/reward.models.js';
import {newToken,digest} from '../src/modules/auth/crypto.js';
const uri=testDatabase(),suite=uri?describe:describe.skip;
for(const mode of ['local','mongo'] as const)suite('Transactional rewards with '+mode+' storage (disposable replica set)',()=>{
 const name='codecircle_rewards_test_'+randomUUID().replace(/-/g,'');let dir:string;let app:ReturnType<typeof createApp>;const users:mongoose.Types.ObjectId[]=[],tokens:string[]=[];
 const fields={title:'Original guide',description:'An original resource for revision.',category:'DSA',coinCost:60,stock:1};
 const get=(i:number,path:string)=>request(app).get('/api/v1'+path).set('Cookie',`cc_session=${tokens[i]}`);
 const post=(i:number,path:string,body:object)=>request(app).post('/api/v1'+path).set('Cookie',`cc_session=${tokens[i]}`).set('Origin','http://localhost:5173').set('X-CodeCircle-Request','1').send(body);
 const put=(i:number,path:string,body:object)=>request(app).put('/api/v1'+path).set('Cookie',`cc_session=${tokens[i]}`).set('Origin','http://localhost:5173').set('X-CodeCircle-Request','1').send(body);
 beforeAll(async()=>{dir=await mkdtemp(join(tmpdir(),'cc-rewards-test-'));const cfg=readConfig({NODE_ENV:'test',RESOURCE_LOCAL_DIR:dir});
  if(mode==='mongo')cfg.storage=readStorageConfig({CC_FREE_PILOT:'true',RESOURCE_STORAGE:'mongo'});
  app=createApp(cfg,()=>mongoose.connection.readyState===1?'connected':'disconnected');await mongoose.connect(uri!,{dbName:name,serverSelectionTimeoutMS:10000});if(mode==='mongo')await preparePilotFiles();await Promise.all([User.init(),Session.init(),...gameModels.map(m=>m.init()),...rewardModels.map(m=>m.init())]);
  for(const [i,n] of ['Alpha','Beta','Poor','Founder','Delta'].entries()){const balance=i===2?10:i===3?0:100;const u=await User.create({email:`${n.toLowerCase()}@example.com`,username:n,usernameKey:n.toLowerCase(),passwordHash:'test-only-fixture',verifiedAt:new Date(),role:i===3?'admin':'student',coins:balance});users.push(u._id);const token=newToken();tokens.push(token);await Session.create({userId:u._id,tokenHash:digest(token),expiresAt:new Date(Date.now()+3600000)});if(balance)await CoinTransaction.create({userId:u._id,quizId:new mongoose.Types.ObjectId(),attemptId:new mongoose.Types.ObjectId(),day:'2026-12-14',week:'2026-12-14',amount:balance,reason:'quiz_completion',idempotencyKey:`fixture:${u._id}`});}
 },30000);
 afterAll(async()=>{try{if(mongoose.connection.readyState===1&&mongoose.connection.name===name)await mongoose.connection.dropDatabase();}finally{await mongoose.disconnect();if(dir)await rm(dir,{recursive:true,force:true});}},20000);
 async function publish(title:string,stock=1){const d=await post(3,'/admin/rewards',{...fields,title,stock});expect(d.status).toBe(201);const id=d.body.id;expect((await post(3,`/admin/rewards/${id}/publish`,{revision:d.body.revision})).body.error.code).toBe('FILE_REQUIRED');const uploaded=await post(3,`/admin/rewards/${id}/file`,{revision:d.body.revision,filename:'Guide.txt',base64:Buffer.from('Original learning material').toString('base64')});expect(uploaded.status).toBe(200);const published=await post(3,`/admin/rewards/${id}/publish`,{revision:uploaded.body.revision});expect(published.status).toBe(200);return published.body as {id:string;revision:number};}
 it('protects uploads, draft visibility, prices, stock, balances, duplicate redemption and private downloads',async()=>{
  expect((await request(app).get('/api/v1/rewards')).status).toBe(401);expect((await get(0,'/admin/rewards')).status).toBe(403);expect((await post(3,'/rewards/000000000000000000000000/redeem',{expectedCost:60})).status).toBe(403);
  const draft=await post(3,'/admin/rewards',fields);expect(draft.status).toBe(201);expect((await get(0,'/rewards')).body.total).toBe(0);expect((await post(0,`/admin/rewards/${draft.body.id}/file`,{revision:1,filename:'x.txt',base64:'YQ=='})).status).toBe(403);
  const draftPath='/admin/rewards/'+draft.body.id;
  for(const revision of [{invalid:true}, [1], '1']){
   expect((await put(3,draftPath,{...fields,revision})).status).toBe(400);
   expect((await post(3,draftPath+'/file',{revision,filename:'x.txt',base64:'YQ=='})).status).toBe(400);
   expect((await post(3,draftPath+'/publish',{revision})).status).toBe(400);
   expect((await post(3,draftPath+'/archive',{revision})).status).toBe(400);
  }
  const unchanged=await Reward.findById(draft.body.id).lean();
  expect(unchanged?.revision).toBe(draft.body.revision);
  expect(unchanged?.status).toBe('draft');
  expect(unchanged?.resource).toBeFalsy();
  const edit={...fields,revision:draft.body.revision,title:'Revised guide',coinCost:55,stock:3};
  expect((await put(3,draftPath,{...edit,status:'published'})).status).toBe(400);
  const edited=await put(3,draftPath,edit);
  expect(edited.status).toBe(200);
  expect(edited.body).toMatchObject({title:edit.title,coinCost:55,stock:3,status:'draft',revision:edit.revision+1});
  const reward=await publish('First guide');const path=`/rewards/${reward.id}/redeem`;
  expect((await get(0,'/rewards')).body.items[0]).not.toHaveProperty('resource');expect((await post(2,path,{expectedCost:60})).body.error.code).toBe('INSUFFICIENT_COINS');expect((await post(0,path,{expectedCost:59})).body.error.code).toBe('PRICE_CHANGED');expect((await post(0,path,{expectedCost:60,amount:1})).status).toBe(400);
  expect((await request(app).post('/api/v1'+path).set('Cookie',`cc_session=${tokens[0]}`).send({expectedCost:60})).status).toBe(403);
  const results=await Promise.all([post(0,path,{expectedCost:60}),post(0,path,{expectedCost:60}),post(1,path,{expectedCost:60})]);expect(results.filter(r=>r.status===201)).toHaveLength(1);const winner=results[0].status===201||results[0].status===200?0:1;const loser=1-winner;const won=results.find(r=>r.status===201)!;const replay=await post(winner,path,{expectedCost:60});expect(replay.status).toBe(200);expect(replay.body.id).toBe(won.body.id);expect(replay.body.replayed).toBe(true);expect((await post(loser,path,{expectedCost:60})).body.error.code).toBe('SOLD_OUT');
  expect(await Redemption.countDocuments({rewardId:reward.id})).toBe(1);expect(await Entitlement.countDocuments({rewardId:reward.id})).toBe(1);expect(await CoinTransaction.countDocuments({rewardId:reward.id,amount:-60})).toBe(1);expect((await Reward.findById(reward.id))?.stock).toBe(0);expect((await User.findById(users[winner]))?.coins).toBe(40);expect((await User.findById(users[loser]))?.coins).toBe(100);
  expect((await put(3,`/admin/rewards/${reward.id}`,{...fields,revision:reward.revision})).body.error.code).toBe('STALE_REWARD');
  const downloadPath=`/me/library/${won.body.entitlementId}/download`;expect((await get(loser,downloadPath)).status).toBe(404);expect((await request(app).get('/api/v1'+downloadPath)).status).toBe(401);const dl=await get(winner,downloadPath);expect(dl.status).toBe(200);expect(dl.headers['content-disposition']).toMatch(/attachment/);expect(dl.headers['cache-control']).toMatch(/no-store/);expect(Buffer.from(dl.body).toString()).toBe('Original learning material');expect((await get(winner,'/me/redemptions')).body.total).toBe(1);
  const current=await Reward.findById(reward.id);expect((await post(3,`/admin/rewards/${reward.id}/archive`,{revision:current!.revision})).status).toBe(200);expect((await get(winner,'/rewards')).body.total).toBe(0);expect((await get(winner,downloadPath)).status).toBe(200);expect((await post(winner,path,{expectedCost:60})).status).toBe(200);
  const r1=await publish('Second guide',2),r2=await publish('Third guide',2);const attempts=await Promise.all([post(4,`/rewards/${r1.id}/redeem`,{expectedCost:60}),post(4,`/rewards/${r2.id}/redeem`,{expectedCost:60})]);expect(attempts.filter(r=>r.status===201)).toHaveLength(1);expect(attempts.filter(r=>r.body.error?.code==='INSUFFICIENT_COINS')).toHaveLength(1);expect((await User.findById(users[4]))?.coins).toBe(40);
  for(const i of [0,1,2,4]){const ledger=await CoinTransaction.find({userId:users[i]}).lean();expect((await User.findById(users[i]))?.coins).toBe(ledger.reduce((s,x)=>s+x.amount,0));}
 },90000);
});
