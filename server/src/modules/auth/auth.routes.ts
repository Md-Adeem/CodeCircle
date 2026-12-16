import {timingSafeEqual,createHash} from 'node:crypto';
import {matchingStep} from '../security/totp.js';
import {pilotRoutes} from '../operations/pilot.routes.js';
import {epochMatches,adminSessionFresh} from '../security/security.rules.js';
import { moderationRoutes } from '../security/moderation.routes.js';
import { z } from 'zod';
import { emailSchema,passwordSchema } from './auth.validation.js';
import { log } from '../../middleware/logging.js';
import { Router,type RequestHandler,type Request,type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Config } from '../../config/env.js';
import type { DatabaseState } from '../../config/database.js';
import { User,accountView } from '../users/user.model.js';
import { Session } from './session.model.js';
import { checkPassword,hashPassword,newToken,digest,tokenPattern } from './crypto.js';
import { registerSchema,loginSchema,verifySchema,resendSchema } from './auth.validation.js';
import { adminContentRoutes,studentQuizRoutes } from '../quizzes/content.routes.js';
import { arenaQuizRoutes,attemptRoutes } from '../attempts/attempt.routes.js';
import { gameMeRoutes,leaderboardRoutes,adminGameRoutes } from '../gamification/game.routes.js';
import {rewardsRoutes,libraryRoutes,adminRewardRoutes} from '../rewards/reward.routes.js';
import {createStorage} from '../rewards/resource.storage.js';
import { verificationMailer } from './mail.js';
const SESSION_MS=7*24*60*60*1000, VERIFY_MS=30*60*1000;
const dummyHash=`scrypt-v1:${'0'.repeat(32)}:${'0'.repeat(128)}`;
function fail(res:Response,status:number,code:string,message:string){res.status(status).json({error:{code,message}});}
export function authRoutes(config:Config,getState:()=>DatabaseState){
 const router=Router(),cookieName=config.nodeEnv==='production'?'__Host-cc_session':'cc_session';
 const cookieOptions={httpOnly:true,secure:config.nodeEnv==='production',sameSite:'lax' as const,path:'/'};
 const mail=verificationMailer(config),storage=createStorage(config.storage);
 function sessionToken(req:Request){const value=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(`${cookieName}=`))?.slice(cookieName.length+1);return value&&tokenPattern.test(value)?value:null;}
 const ready:RequestHandler=(_req,res,next)=>{res.set('Cache-Control','no-store');if(getState()!=='connected'){fail(res,503,'DATABASE_UNAVAILABLE','Connect MongoDB before using accounts.');return;}next();};
 const csrf:RequestHandler=(req,res,next)=>{if(req.method!=='GET'&&(!req.headers.origin||!config.allowedOrigins.includes(req.headers.origin)||req.get('X-CodeCircle-Request')!=='1'||!req.is('application/json'))){fail(res,403,'REQUEST_DENIED','Request origin or content type not allowed');return;}next();};
 const limit=rateLimit({windowMs:15*60_000,limit:300,standardHeaders:'draft-7',legacyHeaders:false,message:{error:{code:'RATE_LIMITED',message:'Too many account requests. Try again later.'}}});
 const identityLimit=rateLimit({windowMs:15*60_000,limit:12,keyGenerator:req=>createHash('sha256').update(typeof req.body?.email==='string'?req.body.email.trim().toLowerCase():'invalid').digest('hex'),standardHeaders:'draft-7',legacyHeaders:false,message:{error:{code:'RATE_LIMITED',message:'Too many requests for this account. Try again later.'}}});
 async function current(req:Request){const token=sessionToken(req);if(!token)return null;const session=await Session.findOne({tokenHash:digest(token),expiresAt:{$gt:new Date()}});if(!session)return null;const user=await User.findOne({_id:session.userId,verifiedAt:{$ne:null}});if(!user||!epochMatches(user.authVersion,session.authVersion))return null;if(user.role==='admin'&&(config.nodeEnv==='production'||config.adminTotpSecrets?.has(user.email))){const secret=config.adminTotpSecrets?.get(user.email);if(!secret||!session.adminMfa||session.adminMfaKeyId!==digest(secret))return null;}return {user,session};}
 const accountLimit=rateLimit({windowMs:60_000,limit:120,keyGenerator:(_req,res)=>String(res.locals.actorId),standardHeaders:'draft-7',legacyHeaders:false,message:{error:{code:'RATE_LIMITED',message:'Too many account requests'}}});
 const requireUser:RequestHandler=async(req,res,next)=>{const found=await current(req);if(!found){fail(res,401,'AUTH_REQUIRED','Please sign in');return;}res.locals.actorId=found.user._id;res.locals.authVersion=found.user.authVersion??0;res.locals.sessionCreatedAt=found.session.createdAt;res.locals.account=accountView(found.user);accountLimit(req,res,next);};
 const requireAdmin:RequestHandler=(_req,res,next)=>{if(res.locals.account?.role!=='admin'){fail(res,403,'FORBIDDEN','Administrator access required');return;}if(!adminSessionFresh(new Date(res.locals.sessionCreatedAt),new Date())){fail(res,401,'ADMIN_REAUTH_REQUIRED','Sign out and sign in again for administrator access.');return;}next();};
 router.use(['/auth','/me','/admin','/quizzes','/attempts','/leaderboards','/rewards'],ready,csrf);
 router.post('/auth/register',limit,identityLimit,async(req,res)=>{
  const parsed=registerSchema.safeParse(req.body);if(!parsed.success){fail(res,400,'INVALID_INPUT',parsed.error.issues[0].message);return;}
  if(config.betaInviteCode){const hash=(v:string)=>createHash('sha256').update(v).digest();if(!timingSafeEqual(hash(parsed.data.inviteCode??''),hash(config.betaInviteCode))){fail(res,403,'INVITE_REQUIRED','Enter a valid beta invitation code.');return;}}
  const {email,username,password}=parsed.data,token=newToken();
  const passwordHash=await hashPassword(password);
  try{await User.create({email,username,usernameKey:username.toLowerCase(),passwordHash,verificationHash:digest(token),verificationExpiresAt:new Date(Date.now()+VERIFY_MS),verificationSentAt:new Date()});}
  catch(e){if((e as {code?:number}).code===11000){fail(res,409,'ACCOUNT_EXISTS','Email or username unavailable. Try another username or resend verification for an existing account.');return;}throw e;}
  try{res.status(201).json({message:'Check your email to verify your account.',...await mail(email,token)});}catch{res.status(201).json({message:'Account created, but email delivery failed. Use resend verification.'});}
 });
 router.post('/auth/resend',limit,identityLimit,async(req,res)=>{
  const p=resendSchema.safeParse(req.body);if(!p.success){fail(res,400,'INVALID_INPUT','Enter your email and password');return;}
  const user=await User.findOne({email:p.data.email}).select('+passwordHash');
  const valid=await checkPassword(p.data.password,user?.passwordHash??dummyHash);
  if(!user||!valid||user.verifiedAt){res.json({message:'If your credentials match an unverified account, you can request a new email after 60 seconds.'});return;}
  const token=newToken(),now=new Date();
  const updated=await User.findOneAndUpdate({_id:user._id,verifiedAt:null,verificationSentAt:{$lte:new Date(Date.now()-60_000)}},{$set:{verificationHash:digest(token),verificationExpiresAt:new Date(Date.now()+VERIFY_MS),verificationSentAt:now}});
  if(!updated){res.json({message:'Wait 60 seconds before requesting another verification email.'});return;}
  try{res.json({message:'Verification email requested.',...await mail(p.data.email,token)});}catch{fail(res,503,'MAIL_UNAVAILABLE','Email delivery failed. Try again after 60 seconds.');}
 });
 router.post('/auth/verify',limit,async(req,res)=>{
  const p=verifySchema.safeParse(req.body);if(!p.success){fail(res,400,'INVALID_INPUT','Enter a valid verification token and your password');return;}
  const verificationHash=digest(p.data.token),user=await User.findOne({verificationHash,verificationExpiresAt:{$gt:new Date()},verifiedAt:null}).select('+passwordHash');
  const valid=await checkPassword(p.data.password,user?.passwordHash??dummyHash);
  if(!user||!valid){fail(res,400,'INVALID_VERIFICATION','Link expired, invalid, or password incorrect. Request a new link if needed.');return;}
  const result=await User.updateOne({_id:user._id,verificationHash,verifiedAt:null,verificationExpiresAt:{$gt:new Date()}},{$set:{verifiedAt:new Date()},$unset:{verificationHash:1,verificationExpiresAt:1,verificationSentAt:1}});
  if(!result.modifiedCount){fail(res,400,'INVALID_VERIFICATION','Link expired or already used.');return;}
  res.json({message:'Email verified. You can now sign in.'});
 });
 router.post('/auth/login',limit,identityLimit,async(req,res)=>{
  const p=loginSchema.safeParse(req.body);if(!p.success){fail(res,400,'INVALID_INPUT','Enter your email and password');return;}
  const user=await User.findOne({email:p.data.email}).select('+passwordHash');
  if(!await checkPassword(p.data.password,user?.passwordHash??dummyHash)||!user){fail(res,401,'INVALID_CREDENTIALS','Incorrect email or password');return;}
  if(!user.verifiedAt){fail(res,403,'EMAIL_NOT_VERIFIED','Verify your email before signing in');return;}
  let adminMfa=false,adminMfaKeyId:string|undefined;
  if(user.role==='admin'&&(config.nodeEnv==='production'||config.adminTotpSecrets?.has(user.email))){
   const secret=config.adminTotpSecrets?.get(user.email),step=secret?matchingStep(secret,p.data.totp??''):null;
   if(!secret||step===null){fail(res,401,'ADMIN_MFA_REQUIRED','Enter a valid administrator authenticator code.');return;}
   const consumed=await User.updateOne({_id:user._id,role:'admin',$and:[{$or:[{authVersion:user.authVersion??0},{authVersion:{$exists:false}}]},{$or:[{lastTotpStep:{$exists:false}},{lastTotpStep:{$lt:step}}]}]},{$set:{lastTotpStep:step}});
   if(consumed.modifiedCount!==1){fail(res,401,'ADMIN_MFA_REQUIRED','Code already used or invalid. Wait for the next code.');return;}
   adminMfa=true;adminMfaKeyId=digest(secret);
  }
  const old=sessionToken(req);if(old)await Session.deleteOne({tokenHash:digest(old)});
  const token=newToken();await Session.create({userId:user._id,authVersion:user.authVersion??0,adminMfa,adminMfaKeyId,tokenHash:digest(token),expiresAt:new Date(Date.now()+(user.role==='admin'?12*60*60*1000:SESSION_MS))});
  res.cookie(cookieName,token,{...cookieOptions,maxAge:user.role==='admin'?12*60*60*1000:SESSION_MS});res.json({user:accountView(user)});
 });
 const recoveryLimit=rateLimit({windowMs:15*60_000,limit:180,standardHeaders:'draft-7',legacyHeaders:false,message:{error:{code:'RATE_LIMITED',message:'Try again later.'}}});
 router.post('/auth/forgot-password',recoveryLimit,identityLimit,async(req,res)=>{
  const p=z.object({email:emailSchema}).strict().safeParse(req.body);if(!p.success){fail(res,400,'INVALID_INPUT','Enter a valid email');return;}
  const message='If a verified account exists, a reset link will be sent. Check your inbox.';
  const token=newToken(),now=new Date();
  const user=await User.findOneAndUpdate({email:p.data.email,verifiedAt:{$ne:null},$or:[{resetSentAt:{$exists:false}},{resetSentAt:{$lte:new Date(now.getTime()-60_000)}}]},{$set:{resetHash:digest(token),resetExpiresAt:new Date(now.getTime()+VERIFY_MS),resetSentAt:now}});
  if(!user){res.json({message});return;}
  try{const result=await mail(p.data.email,token,'reset');res.json({message,...result});}catch{log('warn','password_reset_delivery_failed');res.json({message});}
 });
 router.post('/auth/reset-password',recoveryLimit,async(req,res)=>{
  const p=z.object({token:z.string().regex(tokenPattern),password:passwordSchema}).strict().safeParse(req.body);if(!p.success){fail(res,400,'INVALID_INPUT','Enter a valid reset link and a password of at least 12 characters');return;}
  const resetHash=digest(p.data.token),passwordHash=await hashPassword(p.data.password);
  const user=await User.findOneAndUpdate({resetHash,resetExpiresAt:{$gt:new Date()},verifiedAt:{$ne:null}},{$set:{passwordHash},$inc:{authVersion:1},$unset:{resetHash:1,resetExpiresAt:1,resetSentAt:1}},{returnDocument:'after'});
  if(!user){fail(res,400,'INVALID_RESET','Reset link expired, invalid or already used.');return;}
  await Session.deleteMany({userId:user._id,$or:[{authVersion:{$lt:user.authVersion}},{authVersion:{$exists:false}}]}).catch(()=>log('warn','old_session_cleanup_failed'));
  res.clearCookie(cookieName,cookieOptions);res.json({message:'Password reset. Sign in with your new password.'});
 });
 router.post('/auth/logout',async(req,res)=>{const token=sessionToken(req);if(token)await Session.deleteOne({tokenHash:digest(token)});res.clearCookie(cookieName,cookieOptions);res.status(204).end();});
 router.get('/me',requireUser,(_req,res)=>{res.json({user:res.locals.account});});
 router.use('/me',requireUser,gameMeRoutes(),libraryRoutes(storage));
 router.use('/rewards',requireUser,rewardsRoutes());
 router.use('/leaderboards',requireUser,leaderboardRoutes());
 router.get('/admin/status',requireUser,requireAdmin,(_req,res)=>{res.json({status:'authorized',message:'Admin access granted. Manage questions and daily quizzes.'});});
 router.use('/admin',requireUser,requireAdmin,adminContentRoutes(config.gameRules),adminGameRoutes(),moderationRoutes(),adminRewardRoutes(storage),pilotRoutes());
 router.use('/quizzes',requireUser,studentQuizRoutes(),arenaQuizRoutes());
 router.use('/attempts',requireUser,attemptRoutes());
 return router;
}
