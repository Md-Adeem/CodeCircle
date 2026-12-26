import {isIP} from 'node:net';
import {createHash} from 'node:crypto';

// Express evaluates these from the socket outward. Never trust a hop count.
export function trustedProxyRanges(input:NodeJS.ProcessEnv):string[]{
 if(input.TRUST_PROXY_HOPS!==undefined&&input.TRUST_PROXY_HOPS!=='0')throw new Error('TRUST_PROXY_HOPS must be 0; use verified TRUSTED_PROXY_CIDRS');
 const confirmed=input.TRUST_PROXY_CONFIRMED??'false';
 if(!['true','false'].includes(confirmed))throw new Error('TRUST_PROXY_CONFIRMED must be true or false');
 const ranges=(input.TRUSTED_PROXY_CIDRS??'').split(',').map(s=>s.trim()).filter(Boolean);
 if(ranges.length&&! (confirmed==='true'))throw new Error('Verify the actual ingress chain before setting TRUST_PROXY_CONFIRMED=true');
 if(!ranges.length&&confirmed==='true')throw new Error('Confirmed proxy trust requires explicit CIDRs');
 for(const range of ranges){
  const [address,prefix,...rest]=range.split('/');
  const family=isIP(address);
  if(!family||rest.length||address.includes('%')||(family===6&&address.toLowerCase().includes('ffff:')))throw new Error('Invalid TRUSTED_PROXY_CIDRS address');
  if(prefix!==undefined&&(!/^\d+$/.test(prefix)||Number(prefix)<(family===4?16:32)||Number(prefix)>(family===4?32:128)))throw new Error('Proxy CIDR too broad or invalid');
 }
 return [...new Set(ranges)];
}
export function normalizedNetwork(ip:string|undefined):string{
 if(!ip||ip.includes('%'))return 'unknown';
 if(isIP(ip)===4)return ip;
 if(isIP(ip)!==6)return 'unknown';
 // URL serializes IPv6 to canonical form, including mapped IPv4.
 const canonical=new URL('http://['+ip+']/').hostname.slice(1,-1);
 const halves=canonical.split('::'),left=halves[0]?halves[0].split(':'):[],right=halves[1]?halves[1].split(':'):[];
 const parts=(halves.length===2?[...left,...Array<string>(8-left.length-right.length).fill('0'),...right]:left).map(v=>parseInt(v,16));
 if(parts.slice(0,5).every(n=>n===0)&&parts[5]===65535)return [parts[6]>>8,parts[6]&255,parts[7]>>8,parts[7]&255].join('.');
 return parts.slice(0,4).map(n=>n.toString(16)).join(':')+'::/64';
}
export const opaqueKey=(value:string)=>createHash('sha256').update(value).digest('hex');
