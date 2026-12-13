import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import type { Config } from './config/env.js';
import { databaseState, type DatabaseState } from './config/database.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { errorHandler,notFound } from './middleware/errors.js';
export function createApp(config:Config,getState:()=>DatabaseState=()=>databaseState(Boolean(config.mongoUri))){
 const app=express();
 app.disable('x-powered-by');
 app.use(helmet());
 app.use(cors({origin:(origin,cb)=>{
  if(!origin||config.allowedOrigins.includes(origin)){cb(null,true);return;}
  cb(new Error('ORIGIN_DENIED'));
 },methods:['GET','HEAD','OPTIONS'],credentials:false}));
 // Public infrastructure endpoints need no auth. Add separate limits and proxy configuration before student endpoints.
 app.use('/api/v1',healthRoutes(getState));
 app.use('/api/v1',rateLimit({windowMs:60_000,limit:120,standardHeaders:'draft-7',legacyHeaders:false,message:{error:{code:'RATE_LIMITED',message:'Too many requests'}}}));
 app.use(express.json({limit:'32kb'}));
 app.use(notFound);
 app.use(errorHandler);
 return app;
}
