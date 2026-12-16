import 'dotenv/config';
import { readConfig } from '../config/env.js';
import { connectDatabase,disconnectDatabase } from '../config/database.js';
import { User } from '../modules/users/user.model.js';
import { emailSchema } from '../modules/auth/auth.validation.js';
async function main(){
 const email=emailSchema.parse(process.argv[2]);const config=readConfig(process.env);
 if(config.nodeEnv==='production'&&!config.adminTotpSecrets?.has(email))throw new Error('Configure unique administrator TOTP secret before promotion');
 if(!config.mongoUri)throw new Error('Configure MongoDB first');
 await connectDatabase(config.mongoUri);
 try{const result=await User.updateOne({email,verifiedAt:{$ne:null}},{$set:{role:'admin'},$inc:{authVersion:1}});if(!result.matchedCount)throw new Error('No verified account found');console.log('Verified account granted admin access. Existing sessions revoked; sign in again.');}
 finally{await disconnectDatabase();}
}
main().catch(()=>{console.error('Admin grant failed. Provide a verified email and valid database configuration.');process.exitCode=1;});
