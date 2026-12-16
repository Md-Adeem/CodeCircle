import {readFileSync} from 'node:fs';
const c=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
const route=c.rewrites.find(x=>x.source==='/api/:path*');
if(!route||!/^https:\/\/[a-z0-9-]+\.onrender\.com\/api\/:path\*$/.test(route.destination))throw new Error('Configure actual Render API origin: npm run configure:vercel -- https://YOUR-SERVICE.onrender.com');
if(process.env.VITE_API_ORIGIN)throw new Error('VITE_API_ORIGIN must be empty for production same-origin cookies');
console.log('Vercel production routing validated.');
