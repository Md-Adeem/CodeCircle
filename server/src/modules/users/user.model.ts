import { visibleStreak } from '../gamification/game.rules.js';
import { istDay } from '../quizzes/content.validation.js';
import { Schema, model } from 'mongoose';
const userSchema=new Schema({
 email:{type:String,required:true,unique:true},
 username:{type:String,required:true},
 usernameKey:{type:String,required:true,unique:true},
 passwordHash:{type:String,required:true,select:false},
 lastTotpStep:{type:Number,select:false},
 authVersion:{type:Number,default:0},
 resetHash:{type:String,select:false,index:true,sparse:true},resetExpiresAt:{type:Date,select:false},resetSentAt:{type:Date,select:false},
 role:{type:String,enum:['student','admin'],default:'student',required:true},
 verifiedAt:{type:Date,default:null},
 verificationHash:{type:String,select:false,index:true},
 verificationExpiresAt:{type:Date,select:false},
 verificationSentAt:{type:Date,select:false},
 xp:{type:Number,default:0},coins:{type:Number,default:0},streak:{type:Number,default:0},lastQuizDay:String,
},{timestamps:true});
export const User=model('User',userSchema);
export function accountView(u:{username:string;role:string;verifiedAt?:Date|null;xp?:number;coins?:number;streak?:number;lastQuizDay?:string|null}){
 return {username:u.username,role:u.role,verified:Boolean(u.verifiedAt),xp:u.xp??0,coins:u.coins??0,streak:visibleStreak(u.lastQuizDay,u.streak??0,istDay(new Date()))};
}
