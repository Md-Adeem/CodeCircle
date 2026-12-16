import {readFileSync,writeFileSync} from 'node:fs';
const url=new URL(process.argv[2]??'');
if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!url.hostname.endsWith('.onrender.com'))throw new Error('Supply the actual HTTPS Render service origin (onrender.com)');
const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));config.rewrites[0].destination=`${url.origin}/api/:path*`;
writeFileSync(new URL('../vercel.json',import.meta.url),JSON.stringify(config,null,2)+'\n');console.log('Vercel API proxy configured; review and commit vercel.json.');
