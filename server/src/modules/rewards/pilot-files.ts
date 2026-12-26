import mongoose, {Schema, model, type ClientSession} from 'mongoose';
import {MAX_RESOURCE_BYTES} from './reward.rules.js';

// One small immutable blob per upload, never embedded in catalog or entitlement rows.
export const PILOT_FILE_BUDGET = 25 * 1024 * 1024;
export const PilotFile = model('PilotFile', new Schema({
  _id: {type:String, required:true},
  data: {type:Buffer, required:true, select:false, immutable:true}
}, {versionKey:false, timestamps:{createdAt:true,updatedAt:false}}));
export const PilotUsage = model('PilotUsage', new Schema({
  _id: {type:String, required:true},
  bytes: {type:Number,required:true,min:0}
}, {versionKey:false}));
export class FileBudgetExceeded extends Error {}
class StaleUpload extends Error {}
export async function preparePilotFiles(){
  await Promise.all([PilotFile.init(),PilotUsage.init()]);
  if(!await PilotUsage.exists({_id:'files'})){
    if(await PilotFile.exists({}))throw new Error('Restore the pilot usage counter with the file collection');
    await PilotUsage.updateOne({_id:'files'},{$setOnInsert:{bytes:0}},{upsert:true});
  }
}
// Reserve capacity, insert private bytes and attach to an unmodified draft together.
// A failed edit / duplicate upload rolls back all three database changes.
export async function commitPilotFile<T>(
  key:string, data:Buffer, save:(key:string, session?:ClientSession)=>Promise<T|null>
):Promise<T|null>{
  if(!data.length||data.length>MAX_RESOURCE_BYTES)throw new Error('Invalid resource size');
  try {
    return await mongoose.connection.transaction(async session=>{
      const reservation=await PilotUsage.updateOne(
        {_id:'files',bytes:{$gte:0,$lte:PILOT_FILE_BUDGET-data.length}},
        {$inc:{bytes:data.length}},{session});
      if(reservation.modifiedCount!==1)throw new FileBudgetExceeded();
      await PilotFile.create([{_id:key,data}],{session});
      const result=await save(key,session);
      if(result===null)throw new StaleUpload();
      return result;
    },{readConcern:{level:'snapshot'},writeConcern:{w:'majority'}});
  } catch(error){
    if(error instanceof StaleUpload)return null;
    throw error;
  }
}
export async function getPilotFile(key:string):Promise<Buffer>{
  const row=await PilotFile.findById(key).select('+data');
  if(!row?.data)throw new Error('Private file unavailable');
  return Buffer.from(row.data);
}
