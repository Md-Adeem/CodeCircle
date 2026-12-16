import {describe,it,expect} from 'vitest';
import {inspectResource,redemptionCheck,MAX_RESOURCE_BYTES} from '../src/modules/rewards/reward.rules.js';
import {readStorageConfig,createStorage} from '../src/modules/rewards/resource.storage.js';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const enc=(s:string)=>Buffer.from(s).toString('base64');
describe('reward rule validation',()=>{
 it('accepts PDF and UTF-8 text, validates length and hash',()=>{expect(inspectResource('Guide.pdf',enc('%PDF-1.7\nfixture')).mime).toBe('application/pdf');const x=inspectResource('Guide.txt',enc('Hello developer'));expect(x.mime).toBe('text/plain');expect(x.bytes).toBe(15);expect(x.sha256).toMatch(/^[a-f0-9]{64}$/);});
 it('rejects traversal, executable extensions, invalid bytes, encoding and oversized upload',()=>{for(const [n,b] of [['../x.pdf',enc('%PDF-x')],['x.exe',enc('exe')],['x.pdf',enc('not a PDF')],['x.txt','abc!'],['x.txt',enc('\0')],['x.txt',Buffer.from([255]).toString('base64')],['x.txt',Buffer.alloc(MAX_RESOURCE_BYTES+1,65).toString('base64')]])expect(()=>inspectResource(n,b)).toThrow();});
 it('requires availability, confirmed price, stock and sufficient balance',()=>{expect(redemptionCheck('draft',1,60,60,60)).toBe('REWARD_UNAVAILABLE');expect(redemptionCheck('archived',1,60,60,60)).toBe('REWARD_UNAVAILABLE');expect(redemptionCheck('published',1,61,60,100)).toBe('PRICE_CHANGED');expect(redemptionCheck('published',0,60,60,60)).toBe('SOLD_OUT');expect(redemptionCheck('published',1,60,60,59)).toBe('INSUFFICIENT_COINS');expect(redemptionCheck('published',1,60,60,60)).toBeNull();});
 it('fails closed for production local storage and incomplete S3 config',()=>{expect(()=>readStorageConfig({NODE_ENV:'production'})).toThrow();expect(()=>readStorageConfig({RESOURCE_STORAGE:'s3'})).toThrow();expect(readStorageConfig({RESOURCE_STORAGE:'s3',RESOURCE_S3_BUCKET:'private-bucket',RESOURCE_S3_REGION:'ap-south-1'}).mode).toBe('s3');});
 it('stores private files under random keys and rejects corrupt content',async()=>{const dir=await mkdtemp(join(tmpdir(),'cc-resource-'));try{const storage=createStorage(readStorageConfig({NODE_ENV:'test',RESOURCE_LOCAL_DIR:dir}));const {data,...meta}=inspectResource('Guide.txt',enc('Learning matters'));const key=await storage.put(data,meta.mime);expect(key).not.toContain('Guide');expect(await storage.get({...meta,key})).toEqual(data);await writeFile(join(dir,key),'tampered');await expect(storage.get({...meta,key})).rejects.toThrow();await expect(storage.get({...meta,key:'../secret'})).rejects.toThrow();}finally{await rm(dir,{recursive:true,force:true});}});
});
