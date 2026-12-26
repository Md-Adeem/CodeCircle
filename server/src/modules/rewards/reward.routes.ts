import {Types} from 'mongoose';
import {FileBudgetExceeded} from './pilot-files.js';
import express,{Router,type RequestHandler,type Response} from 'express';
import {z} from 'zod';
import {quota,actorKey} from '../../middleware/rate-limits.js';
import { User } from '../users/user.model.js';
import { Reward,Redemption,Entitlement } from './reward.models.js';
import { redeemReward,RewardError } from './reward.service.js';
import { inspectResource,MAX_RESOURCE_BYTES } from './reward.rules.js';
import type {ResourceStorage,StoredResource} from './resource.storage.js';
const objectId=z.string().regex(/^[a-f0-9]{24}$/i);
const pageSchema=z.object({page:z.coerce.number().int().min(1).max(10000).default(1)}).strict();
const price=z.number().int().min(1).max(100000),revision=z.number().int().min(1),size=20;
const fields=z.object({title:z.string().trim().min(3).max(120),description:z.string().trim().min(10).max(2000),category:z.string().trim().min(2).max(60),coinCost:price,stock:z.number().int().min(0).max(100000)});
const messages:Record<string,string>={INVALID_INPUT:'Check the supplied fields.',NOT_FOUND:'Resource not found.',STALE_REWARD:'Reward changed. Reload before editing.',REWARD_UNAVAILABLE:'This reward is not available.',PRICE_CHANGED:'Price changed. Refresh and confirm the new price.',SOLD_OUT:'This reward is sold out.',INSUFFICIENT_COINS:'You do not have enough coins.',REWARD_CHANGED:'Reward changed. Refresh and try again.',FORBIDDEN:'Student access required.',FILE_REQUIRED:'Upload a resource before publishing.',FILE_LOCKED:'A resource can only be uploaded once to a draft.',STORAGE_UNAVAILABLE:'Resource storage is temporarily unavailable.',INVALID_FILE:'Invalid resource file.'};
function fail(res:Response,status:number,code:string,message=messages[code]??'Request failed.'){res.status(status).json({error:{code,message}});}
const validId:RequestHandler=(req,res,next)=>{
 const id=objectId.safeParse(req.params.id);
 if(!id.success){fail(res,400,'INVALID_INPUT');return;}
 res.locals.resourceId=new Types.ObjectId(id.data);
 next();
};
const student:RequestHandler=(_req,res,next)=>{if(res.locals.account?.role!=='student'){fail(res,403,'FORBIDDEN');return;}next();};
function listPage(query:unknown,res:Response){const p=pageSchema.safeParse(query);if(!p.success){fail(res,400,'INVALID_INPUT');return null;}return p.data.page;}
function publicReward(r:{_id:unknown;title:string;description:string;category:string;coinCost:number;stock:number;resource?:StoredResource|null}){return {id:String(r._id),title:r.title,description:r.description,category:r.category,coinCost:r.coinCost,stock:r.stock,filename:r.resource?.filename??null,bytes:r.resource?.bytes??null,mime:r.resource?.mime??null};}
function adminReward(r:Parameters<typeof publicReward>[0]&{revision:number;status:string;redeemedCount:number;history?:unknown}){return {...publicReward(r),revision:r.revision,status:r.status,redeemedCount:r.redeemedCount,history:r.history??[]};}
function change(actor:unknown,action:string,detail:string){return {actor,action,at:new Date(),detail};}
export function rewardsRoutes(){const r=Router();r.use(student);
 r.get('/',async(req,res)=>{const page=listPage(req.query,res);if(page===null)return;const filter={status:'published' as const};const [rows,total,user]=await Promise.all([Reward.find(filter).sort({createdAt:-1,_id:-1}).skip((page-1)*size).limit(size).lean(),Reward.countDocuments(filter),User.findById(res.locals.actorId).select('coins').lean()]);if(!user){fail(res,401,'FORBIDDEN');return;}const owned=await Entitlement.find({userId:res.locals.actorId,rewardId:{$in:rows.map(x=>x._id)}}).select('rewardId').lean();const ids=new Set(owned.map(x=>String(x.rewardId)));res.json({items:rows.map(x=>({...publicReward(x),owned:ids.has(String(x._id))})),balance:user.coins??0,total,page,pageSize:size});});
 r.post('/:id/redeem',validId,async(req,res)=>{const parsed=z.object({expectedCost:price}).strict().safeParse(req.body);if(!parsed.success){fail(res,400,'INVALID_INPUT');return;}try{const result=await redeemReward(res.locals.actorId,res.locals.resourceId.toHexString(),parsed.data.expectedCost);res.status(result.replayed?200:201).json(result);}catch(e){if(e instanceof RewardError){fail(res,e.status,e.code);return;}throw e;}});return r;}
export function libraryRoutes(storage:ResourceStorage){const r=Router();r.use(['/library','/redemptions'],student);
 r.get('/library',async(req,res)=>{const page=listPage(req.query,res);if(page===null)return;const filter={userId:res.locals.actorId};const [rows,total]=await Promise.all([Entitlement.find(filter).sort({createdAt:-1,_id:-1}).skip((page-1)*size).limit(size).lean(),Entitlement.countDocuments(filter)]);res.json({items:rows.map(x=>({id:String(x._id),rewardId:String(x.rewardId),title:x.title,filename:x.resource.filename,mime:x.resource.mime,bytes:x.resource.bytes,createdAt:x.createdAt})),total,page,pageSize:size});});
 r.get('/redemptions',async(req,res)=>{const page=listPage(req.query,res);if(page===null)return;const filter={userId:res.locals.actorId};const [rows,total]=await Promise.all([Redemption.find(filter).sort({createdAt:-1,_id:-1}).skip((page-1)*size).limit(size).lean(),Redemption.countDocuments(filter)]);res.json({items:rows.map(x=>({id:String(x._id),entitlementId:String(x.entitlementId),title:x.title,coinCost:x.coinCost,createdAt:x.createdAt})),total,page,pageSize:size});});
 r.get('/library/:id/download',validId,quota(60000,180),quota(60000,20,actorKey),async(req,res)=>{const entitlement=await Entitlement.findOne({_id:res.locals.resourceId,userId:res.locals.actorId}).lean();if(!entitlement){fail(res,404,'NOT_FOUND');return;}let data:Buffer;try{data=await storage.get(entitlement.resource);}catch{fail(res,503,'STORAGE_UNAVAILABLE');return;}res.set({'Cache-Control':'private, no-store','Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff'});res.attachment(entitlement.resource.filename);res.type('application/octet-stream');res.send(data);});return r;}
export function adminRewardRoutes(storage:ResourceStorage){const r=Router();
 r.get('/rewards',async(req,res)=>{const page=listPage(req.query,res);if(page===null)return;const [rows,total]=await Promise.all([Reward.find().sort({createdAt:-1,_id:-1}).skip((page-1)*size).limit(size).lean(),Reward.countDocuments()]);res.json({items:rows.map(adminReward),total,page,pageSize:size});});
 r.post('/rewards',async(req,res)=>{const p=fields.strict().safeParse(req.body);if(!p.success){fail(res,400,'INVALID_INPUT');return;}const reward=await Reward.create({...p.data,history:[change(res.locals.actorId,'created',JSON.stringify(p.data))]});res.status(201).json(adminReward(reward));});
 r.put('/rewards/:id',validId,async(req,res)=>{const p=fields.extend({revision}).strict().safeParse(req.body);if(!p.success){fail(res,400,'INVALID_INPUT');return;}const fieldsToSave=p.data;
  const expected=fieldsToSave.revision;
  const update={
   title:String(fieldsToSave.title),description:String(fieldsToSave.description),
   category:String(fieldsToSave.category),coinCost:Number(fieldsToSave.coinCost),stock:Number(fieldsToSave.stock)
  };
  const reward=await Reward.findOneAndUpdate({_id:res.locals.resourceId,revision:{$eq:Number(expected)},status:{$in:['draft','published']}},{$set:update,$inc:{revision:1},$push:{history:change(res.locals.actorId,'edited',JSON.stringify(update))}},{returnDocument:'after',runValidators:true});if(!reward){fail(res,409,'STALE_REWARD');return;}res.json(adminReward(reward));});
 // The larger body parser is scoped to authenticated admin uploads only.
 r.post('/rewards/:id/file',validId,quota(60000,60),quota(60000,8,actorKey),express.json({limit:'7mb',inflate:false}),async(req,res)=>{const p=z.object({revision,filename:z.string().max(120),base64:z.string().max(Math.ceil(MAX_RESOURCE_BYTES/3)*4)}).strict().safeParse(req.body);if(!p.success){fail(res,400,'INVALID_INPUT');return;}
  const reward=await Reward.findOne({_id:res.locals.resourceId,revision:{$eq:Number(p.data.revision)},status:'draft',resource:{$exists:false}}).lean();if(!reward){fail(res,409,'FILE_LOCKED');return;}
  let file:ReturnType<typeof inspectResource>;try{file=inspectResource(p.data.filename,p.data.base64);}catch(e){fail(res,400,'INVALID_FILE',e instanceof Error?e.message:messages.INVALID_FILE);return;}
  const {data,...meta}=file;
  try{
   const saved=await storage.attach(data,meta.mime,async(key,session)=>Reward.findOneAndUpdate(
    {_id:reward._id,revision:reward.revision,status:'draft',resource:{$exists:false}},
    {$set:{resource:{...meta,key}},$inc:{revision:1},$push:{history:change(res.locals.actorId,'file_uploaded',`${meta.filename} (${meta.bytes} bytes)`)}},
    {session,returnDocument:'after',runValidators:true}));
   if(!saved){fail(res,409,'STALE_REWARD');return;}
   res.json(adminReward(saved));
  }catch(error){
   if(error instanceof FileBudgetExceeded){fail(res,409,'FILE_BUDGET_REACHED','This pilot has reached its 25 MiB file allowance. Existing library downloads remain available.');return;}
   fail(res,503,'STORAGE_UNAVAILABLE');
  }
 });
 r.post('/rewards/:id/publish',validId,async(req,res)=>{const p=z.object({revision}).strict().safeParse(req.body);if(!p.success){fail(res,400,'INVALID_INPUT');return;}const reward=await Reward.findOne({_id:res.locals.resourceId,revision:{$eq:Number(p.data.revision)},status:'draft'}).lean();if(!reward){fail(res,409,'STALE_REWARD');return;}if(!reward.resource){fail(res,409,'FILE_REQUIRED');return;}try{await storage.get(reward.resource);}catch{fail(res,503,'STORAGE_UNAVAILABLE');return;}const saved=await Reward.findOneAndUpdate({_id:reward._id,revision:reward.revision,status:'draft'},{$set:{status:'published'},$inc:{revision:1},$push:{history:change(res.locals.actorId,'published','Published catalog item')}},{returnDocument:'after'});if(!saved){fail(res,409,'STALE_REWARD');return;}res.json(adminReward(saved));});
 r.post('/rewards/:id/archive',validId,async(req,res)=>{const p=z.object({revision}).strict().safeParse(req.body);if(!p.success){fail(res,400,'INVALID_INPUT');return;}const saved=await Reward.findOneAndUpdate({_id:res.locals.resourceId,revision:{$eq:Number(p.data.revision)},status:{$in:['draft','published']}},{$set:{status:'archived'},$inc:{revision:1},$push:{history:change(res.locals.actorId,'archived','Retired from catalog; prior entitlements preserved')}},{returnDocument:'after'});if(!saved){fail(res,409,'STALE_REWARD');return;}res.json(adminReward(saved));});return r;}
