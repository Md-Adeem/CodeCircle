import { Schema,model } from 'mongoose';
const changeSchema=new Schema({actorId:{type:Schema.Types.ObjectId,required:true},action:{type:String,required:true},at:{type:Date,required:true},revision:{type:Number,required:true}},{_id:false});
const fields={prompt:{type:String,required:true},topic:{type:String,required:true},difficulty:{type:String,enum:['easy','medium','hard'],required:true},options:{type:[String],required:true},correctIndex:{type:Number,required:true},explanation:{type:String,required:true}} as const;
const questionSchema=new Schema({...fields,status:{type:String,enum:['active','archived'],default:'active',required:true},revision:{type:Number,default:0,required:true},history:{type:[changeSchema],default:[],select:false}},{timestamps:true});
questionSchema.index({status:1,topic:1,difficulty:1,createdAt:-1});
export const Question=model('Question',questionSchema);
const snapshotSchema=new Schema({...fields,questionId:{type:Schema.Types.ObjectId,required:true},questionRevision:{type:Number,required:true}},{_id:false});
const quizSchema=new Schema({title:{type:String,required:true},questionIds:{type:[Schema.Types.ObjectId],required:true},opensAt:{type:Date,required:true},closesAt:{type:Date,required:true},durationMinutes:{type:Number,required:true},status:{type:String,enum:['draft','published'],default:'draft',required:true},revision:{type:Number,default:0,required:true},publishedDay:{type:String},publishedAt:{type:Date},gameSettledAt:{type:Date},attemptStartCount:{type:Number,default:0},gameRules:{type:Schema.Types.Mixed,select:false},snapshot:{type:[snapshotSchema],default:[],select:false},history:{type:[changeSchema],default:[],select:false}},{timestamps:true});
// Multiple drafts may share a day, but only one published daily quiz can own it.
quizSchema.index({publishedDay:1},{unique:true,partialFilterExpression:{status:'published'}});
quizSchema.index({status:1,opensAt:1});
quizSchema.index({status:1,gameSettledAt:1,closesAt:1});
export const Quiz=model('Quiz',quizSchema);
