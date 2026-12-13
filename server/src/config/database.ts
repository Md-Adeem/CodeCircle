import mongoose from 'mongoose';
export type DatabaseState = 'connected' | 'disconnected' | 'not_configured';
export async function connectDatabase(uri:string):Promise<void>{
 if(!uri) return;
 mongoose.set('bufferCommands',false);
 await mongoose.connect(uri,{serverSelectionTimeoutMS:8000,maxPoolSize:10});
}
export function databaseState(configured:boolean):DatabaseState {
 return !configured?'not_configured':mongoose.connection.readyState===1?'connected':'disconnected';
}
export async function disconnectDatabase():Promise<void>{await mongoose.disconnect();}
