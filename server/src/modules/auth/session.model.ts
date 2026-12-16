import { Schema,model } from 'mongoose';
const sessionSchema=new Schema({
 userId:{type:Schema.Types.ObjectId,ref:'User',required:true,index:true},
 adminMfaKeyId:{type:String},
 adminMfa:{type:Boolean,default:false},
 authVersion:{type:Number,default:0},
 tokenHash:{type:String,required:true,unique:true},
 expiresAt:{type:Date,required:true,index:{expireAfterSeconds:0}},
},{timestamps:true});
export const Session=model('Session',sessionSchema);
