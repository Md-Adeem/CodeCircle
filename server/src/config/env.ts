import { z } from 'zod';
const schema = z.object({
  NODE_ENV: z.enum(['development','test','production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173,http://localhost:4173'),
  MONGODB_URI: z.string().trim().default('').refine(v=>v===''||/^mongodb(?:\+srv)?:\/\//.test(v),'Must be a MongoDB connection URI'),
  REQUIRE_DATABASE: z.enum(['true','false']).default('false').transform(v=>v==='true'),
});
export type Config = { nodeEnv:'development'|'test'|'production'; port:number; allowedOrigins:string[]; mongoUri:string; requireDatabase:boolean };
export function readConfig(input:NodeJS.ProcessEnv):Config {
 const r=schema.safeParse(input);
 if(!r.success) throw new Error(`Invalid environment configuration: ${r.error.issues.map(i=>i.path.join('.')).join(', ')}`);
 const d=r.data;
 const allowedOrigins=d.CLIENT_ORIGIN.split(',').map(v=>v.trim()).filter(Boolean).map(v=>{
   try { const u=new URL(v); if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/'||u.search||u.hash) throw new Error(); if(d.NODE_ENV==='production'&&u.protocol!=='https:') throw new Error(); return u.origin; } catch {throw new Error('CLIENT_ORIGIN must contain valid HTTP(S) origins (HTTPS in production)');}
 });
 const requireDatabase=d.REQUIRE_DATABASE||d.NODE_ENV==='production';
 if(requireDatabase&&!d.MONGODB_URI) throw new Error('MONGODB_URI is required when database access is mandatory');
 return {nodeEnv:d.NODE_ENV,port:d.PORT,allowedOrigins,mongoUri:d.MONGODB_URI,requireDatabase};
}
