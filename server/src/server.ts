import 'dotenv/config';
import { readConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createApp } from './app.js';
async function main(){
 const config=readConfig(process.env);
 if(config.mongoUri){
  await connectDatabase(config.mongoUri);
  console.log('MongoDB connected');
 }else{console.log('MongoDB not configured; running UI-only development mode.');}
 const app=createApp(config);
 const server=app.listen(config.port,()=>console.log(`CodeCircle API listening on port ${config.port}`));
 server.on('error',()=>{console.error('API listener failed. Check whether the port is already in use.');void disconnectDatabase().finally(()=>process.exit(1));});
 let stopping=false;
 function shutdown(){
  if(stopping)return; stopping=true;
  const deadline=setTimeout(()=>process.exit(1),10000);deadline.unref();
  server.close(()=>{void disconnectDatabase().then(()=>process.exit(0),()=>process.exit(1));});
 }
 process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
}
main().catch(()=>{console.error('Startup failed. Check environment settings, MongoDB credentials, network access and database availability.');process.exit(1);});
