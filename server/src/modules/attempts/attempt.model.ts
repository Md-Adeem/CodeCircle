import { Schema,model } from 'mongoose';
const attemptSchema=new Schema({
 userId:{type:Schema.Types.ObjectId,required:true,immutable:true},
 quizId:{type:Schema.Types.ObjectId,required:true,immutable:true},
 quizRevision:{type:Number,required:true,immutable:true},
 startedAt:{type:Date,required:true,immutable:true},
 deadlineAt:{type:Date,required:true,immutable:true},
 answers:{type:[Number],required:true,default:undefined},
 status:{type:String,enum:['active','submitted','expired'],required:true,default:'active'},
 revision:{type:Number,required:true,default:0},
 finalizedAt:Date,elapsedMs:Number,score:Number,answeredCount:Number,
 eligible:{type:Boolean,required:true,default:true},
 flags:{type:[String],default:[]},
},{timestamps:true});
attemptSchema.index({userId:1,quizId:1},{unique:true});
attemptSchema.index({status:1,deadlineAt:1});
attemptSchema.index({userId:1,startedAt:-1,_id:-1});
attemptSchema.index({quizId:1,status:1,eligible:1,score:-1,elapsedMs:1});
export const Attempt=model('QuizAttempt',attemptSchema);
