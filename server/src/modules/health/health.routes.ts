import { Router } from 'express';
import type { DatabaseState } from '../../config/database.js';
export function healthRoutes(getState:()=>DatabaseState){
 const router=Router();
 router.get('/health',(_req,res)=>{res.set('Cache-Control','no-store').json({status:'ok',service:'codecircle-api',version:'0.1.0',database:getState()});});
 router.get('/ready',(_req,res)=>{const database=getState();const ready=database==='connected';res.set('Cache-Control','no-store').status(ready?200:503).json({status:ready?'ready':'not_ready',database});});
 return router;
}
