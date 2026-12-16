import express from 'express';
import {requestLog} from './middleware/logging.js';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import type { Config } from './config/env.js';
import { databaseState, type DatabaseState } from './config/database.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { errorHandler,notFound } from './middleware/errors.js';
export function createApp(config:Config,getState:()=>DatabaseState=()=>databaseState(Boolean(config.mongoUri)),probe?:()=>Promise<boolean>){
 const app=express();
 app.disable('x-powered-by');
 app.use(requestLog);
 if(config.trustProxyHops) app.set('trust proxy',config.trustProxyHops);
 app.use(helmet());
 app.use(cors({origin:(origin,cb)=>{
  if(!origin||config.allowedOrigins.includes(origin)){cb(null,true);return;}
  cb(new Error('ORIGIN_DENIED'));
 },methods:['GET','HEAD','POST','PUT','OPTIONS'],credentials:true,allowedHeaders:['Content-Type','X-CodeCircle-Request']}));
 // Public infrastructure endpoints need no auth. Account routes apply additional limits.
 app.use('/api/v1',healthRoutes(getState,probe));
 app.use('/api/v1',rateLimit({windowMs:60_000,limit:1800,standardHeaders:'draft-7',legacyHeaders:false,message:{error:{code:'RATE_LIMITED',message:'Too many requests'}}}));
 const json=express.json({limit:'64kb'});
 app.use((req,res,next)=>{if(req.method==='POST'&&/^\/api\/v1\/admin\/rewards\/[^/]+\/file\/?$/i.test(req.path)){next();return;}json(req,res,next);});
 app.use('/api/v1',authRoutes(config,getState));
 app.use(notFound);
 app.use(errorHandler);
 return app;
}
