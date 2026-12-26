import {readFileSync} from 'node:fs';
import {checkVercel} from './deployment-policy.mjs';
checkVercel(JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8')),process.env);
console.log('Vercel environment routing validated.');
