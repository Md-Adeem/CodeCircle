import { randomBytes,createHash,scrypt,timingSafeEqual } from 'node:crypto';
import {passwordWork} from './password-work.js';
const options={N:32768,r:8,p:3,maxmem:64*1024*1024};
function derive(password:string,salt:Buffer):Promise<Buffer>{return passwordWork.run(()=>new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,64,options,(err,key)=>err?reject(err):resolve(key))));}
export async function hashPassword(password:string){const salt=randomBytes(16);const key=await derive(password,salt);return `scrypt-v1:${salt.toString('hex')}:${key.toString('hex')}`;}
export async function checkPassword(password:string,stored:string){
 const [version,salt,key,extra]=stored.split(':');
 if(extra!==undefined||version!=='scrypt-v1'||!/^[a-f0-9]{32}$/.test(salt??'')||!/^[a-f0-9]{128}$/.test(key??''))return false;
 return timingSafeEqual(await derive(password,Buffer.from(salt,'hex')),Buffer.from(key,'hex'));
}
export const newToken=()=>randomBytes(32).toString('hex');
export const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
export const tokenPattern=/^[a-f0-9]{64}$/;
