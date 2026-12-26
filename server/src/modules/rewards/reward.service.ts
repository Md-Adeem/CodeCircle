import mongoose,{Types} from 'mongoose';
import { User } from '../users/user.model.js';
import { CoinTransaction } from '../gamification/game.models.js';
import { weekStart } from '../gamification/game.rules.js';
import { istDay } from '../quizzes/content.validation.js';
import { Reward,Redemption,Entitlement } from './reward.models.js';
import { redemptionCheck } from './reward.rules.js';
export class RewardError extends Error{constructor(public code:string,public status=409){super(code);}}
export async function redeemReward(userId:Types.ObjectId,rewardId:string,expectedCost:number){
 const session=await mongoose.startSession();
 try{const result=await session.withTransaction(async()=>{
  const user=await User.findOne({_id:userId,role:'student',verifiedAt:{$ne:null}}).session(session).lean();if(!user)throw new RewardError('FORBIDDEN',403);
  const prior=await Redemption.findOne({userId,rewardId}).session(session).lean();if(prior)return {id:String(prior._id),entitlementId:String(prior.entitlementId),coinCost:prior.coinCost,balance:user.coins??0,replayed:true};
  const reward=await Reward.findById(rewardId).session(session).lean();if(!reward||!reward.resource)throw new RewardError('REWARD_UNAVAILABLE',404);
  const rejection=redemptionCheck(reward.status,reward.stock,reward.coinCost,expectedCost,user.coins??0);if(rejection)throw new RewardError(rejection);
  const redemptionId=new Types.ObjectId(),entitlementId=new Types.ObjectId();
  const inventory=await Reward.updateOne({_id:reward._id,status:'published',revision:reward.revision,coinCost:{$eq:reward.coinCost},stock:{$gte:1}},{$inc:{stock:-1,redeemedCount:1,revision:1}},{session});if(inventory.modifiedCount!==1)throw new RewardError('REWARD_CHANGED');
  const debit=await User.updateOne({_id:userId,role:'student',verifiedAt:{$ne:null},coins:{$gte:reward.coinCost}},{$inc:{coins:-reward.coinCost}},{session});if(debit.modifiedCount!==1)throw new RewardError('INSUFFICIENT_COINS');
  const day=istDay(new Date());
  await Redemption.create([{_id:redemptionId,userId,rewardId:reward._id,title:reward.title,coinCost:reward.coinCost,entitlementId}],{session});
  await Entitlement.create([{_id:entitlementId,userId,rewardId:reward._id,redemptionId,title:reward.title,resource:reward.resource}],{session});
  await CoinTransaction.create([{userId,rewardId:reward._id,redemptionId,day,week:weekStart(day),amount:-reward.coinCost,reason:'reward_redemption',idempotencyKey:`redeem:${userId}:${reward._id}`,actor:'system:reward-redemption'}],{session});
  return {id:String(redemptionId),entitlementId:String(entitlementId),coinCost:reward.coinCost,balance:(user.coins??0)-reward.coinCost,replayed:false};
 },{readConcern:{level:'snapshot'},writeConcern:{w:'majority'}});if(!result)throw new Error('Missing redemption result');return result;
 }finally{await session.endSession();}
}
