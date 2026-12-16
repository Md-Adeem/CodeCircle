import { createHash } from 'node:crypto';
export const MAX_RESOURCE_BYTES=5*1024*1024;
export type ResourceMime='application/pdf'|'text/plain';
export function inspectResource(filename:string,base64:string){
 if(!/^[A-Za-z0-9][A-Za-z0-9 _.-]{0,119}$/.test(filename)||filename.includes('..'))throw new Error('Use a simple filename of up to 120 characters');
 if(!base64||base64.length>Math.ceil(MAX_RESOURCE_BYTES/3)*4||base64.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))throw new Error('Invalid resource encoding or size');
 const data=Buffer.from(base64,'base64');if(!data.length||data.length>MAX_RESOURCE_BYTES||data.toString('base64')!==base64)throw new Error('Resource must be between 1 byte and 5 MiB');
 let mime:ResourceMime;
 if(/\.pdf$/i.test(filename)&&data.subarray(0,5).toString()==='%PDF-')mime='application/pdf';
 else if(/\.txt$/i.test(filename)&&!data.includes(0)){try{new TextDecoder('utf-8',{fatal:true}).decode(data);}catch{throw new Error('Text file must use UTF-8');}mime='text/plain';}
 else throw new Error('Upload a PDF or UTF-8 text file');
 return {filename,mime,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex'),data};
}
export function redemptionCheck(status:string,stock:number,cost:number,expectedCost:number,balance:number){
 if(status!=='published')return 'REWARD_UNAVAILABLE';if(cost!==expectedCost)return 'PRICE_CHANGED';if(stock<1)return 'SOLD_OUT';if(balance<cost)return 'INSUFFICIENT_COINS';return null;
}
