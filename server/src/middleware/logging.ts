import {randomUUID} from 'node:crypto';
import type {RequestHandler} from 'express';
type Level='info'|'warn'|'error';
export function log(level:Level,event:string,fields:Record<string,string|number|boolean>={}){console[level](JSON.stringify({time:new Date().toISOString(),level,event,...fields}));}
export const requestLog:RequestHandler=(req,res,next)=>{const id=randomUUID(),start=performance.now();res.locals.requestId=id;res.setHeader('X-Request-ID',id);res.on('finish',()=>{if(process.env.NODE_ENV!=='test')log(res.statusCode>=500?'error':'info','http_request',{requestId:id,method:req.method,status:res.statusCode,durationMs:Math.round(performance.now()-start)});});next();};
