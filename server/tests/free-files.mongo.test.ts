import {testDatabase} from './test-db.js';
import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import mongoose from 'mongoose';
import {randomUUID} from 'node:crypto';
import {createStorage,readStorageConfig} from '../src/modules/rewards/resource.storage.js';
import {inspectResource} from '../src/modules/rewards/reward.rules.js';
import {PilotFile,PilotUsage,preparePilotFiles,PILOT_FILE_BUDGET,FileBudgetExceeded} from '../src/modules/rewards/pilot-files.js';
const uri=testDatabase(),suite=uri?describe:describe.skip;
suite('private MongoDB pilot storage',()=>{
 const name='codecircle_pilot_files_test_'+randomUUID().replace(/-/g,'');
 const cfg=readStorageConfig({CC_FREE_PILOT:'true',RESOURCE_STORAGE:'mongo'});
 const storage=createStorage(cfg);
 const {data,...metadata}=inspectResource('Sample.txt',Buffer.from('Pilot guide').toString('base64'));
 beforeAll(async()=>{await mongoose.connect(uri!,{dbName:name,serverSelectionTimeoutMS:10000});await preparePilotFiles();},30000);
 afterAll(async()=>{try{if(mongoose.connection.readyState===1&&mongoose.connection.name===name)await mongoose.connection.dropDatabase();}finally{await mongoose.disconnect();}},20000);
 it('rolls back stale uploads and enforces integrity after a new storage instance',async()=>{
  expect(await storage.attach(data,metadata.mime,async()=>null)).toBeNull();
  expect(await PilotFile.countDocuments()).toBe(0);expect((await PilotUsage.findById('files'))?.bytes).toBe(0);
  const key=await storage.put(data,metadata.mime);
  await preparePilotFiles();
  expect((await PilotUsage.findById('files'))?.bytes).toBe(data.length);
  const fresh=createStorage(cfg);
  expect(await fresh.get({...metadata,key})).toEqual(data);
  await expect(fresh.get({...metadata,key,sha256:'0'.repeat(64)})).rejects.toThrow(/integrity/);
  await expect(fresh.get({...metadata,key:'../secret'})).rejects.toThrow();
 });
 it('atomically admits only one upload at the end of the file budget',async()=>{
  await PilotUsage.updateOne({_id:'files'},{$set:{bytes:PILOT_FILE_BUDGET-data.length}});
  const outcomes=await Promise.allSettled([storage.put(data,metadata.mime),storage.put(data,metadata.mime)]);
  expect(outcomes.filter(x=>x.status==='fulfilled')).toHaveLength(1);
  const failure=outcomes.find(x=>x.status==='rejected');
  expect(failure?.reason).toBeInstanceOf(FileBudgetExceeded);
  expect((await PilotUsage.findById('files'))?.bytes).toBe(PILOT_FILE_BUDGET);
  const winner=outcomes.find(x=>x.status==='fulfilled')!;
  expect(await storage.get({...metadata,key:winner.value})).toEqual(data);
 });
});
