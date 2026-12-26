import {rateLimit} from 'express-rate-limit';
import type {Request,Response} from 'express';
import {normalizedNetwork,opaqueKey} from '../config/proxy-policy.js';
type Key=(req:Request,res:Response)=>string;
const ipKey:Key=req=>opaqueKey(normalizedNetwork(req.ip??req.socket.remoteAddress));
export const identityKey:Key=req=>opaqueKey(typeof req.body?.email==='string'?req.body.email.trim().toLowerCase():'invalid');
export const tokenKey:Key=req=>opaqueKey(typeof req.body?.token==='string'&&/^[a-f0-9]{64}$/.test(req.body.token)?req.body.token:'invalid');
export const actorKey:Key=(_req,res)=>opaqueKey(String(res.locals.actorId??'unknown'));
export function quota(windowMs:number,limit:number,keyGenerator:Key=ipKey){
 return rateLimit({windowMs,limit,keyGenerator,standardHeaders:'draft-7',legacyHeaders:false,
  handler:(_req,res)=>{
   const header=Number(res.getHeader('Retry-After'));
   const retryAfterSeconds=Number.isFinite(header)&&header>0?Math.ceil(header):Math.ceil(windowMs/1000);
   res.set('Retry-After',String(retryAfterSeconds)).status(429).json({error:{code:'RATE_LIMITED',message:'Too many requests. Try again later.',retryAfterSeconds}});
  }
 });
}
