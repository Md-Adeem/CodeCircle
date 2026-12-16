import {describe,it,expect} from 'vitest';
import request from 'supertest';
import {readConfig} from '../src/config/env.js';
import {createApp} from '../src/app.js';
import {encodeBase32,decodeBase32,matchingStep,totpAt,readAdminSecrets,newTotpSecret} from '../src/modules/security/totp.js';
const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const production={NODE_ENV:'production',CLIENT_ORIGIN:'https://pilot.codecircle.test',APP_ORIGIN:'https://pilot.codecircle.test',MONGODB_URI:'mongodb+srv://test:test@cluster.test/pilot',MAIL_MODE:'smtp',SMTP_HOST:'smtp.test',SMTP_USER:'test',SMTP_PASSWORD:'fixture',MAIL_FROM:'pilot@codecircle.test',RESOURCE_STORAGE:'s3',RESOURCE_S3_BUCKET:'test-private-bucket',RESOURCE_S3_REGION:'ap-south-1',ADMIN_TOTP_SECRETS_JSON:JSON.stringify({'founder@codecircle.test':secret}),BETA_INVITE_CODE:'fixture-only-invite'};
describe('launch controls',()=>{
 it('matches RFC 6238 SHA1 six-digit truncation and checks time window',()=>{expect(totpAt(secret,1)).toBe('287082');expect(matchingStep(secret,'287082',59000)).toBe(1);expect(matchingStep(secret,'287082',120000)).toBeNull();expect(matchingStep(secret,'abc',59000)).toBeNull();});
 it('round-trips secrets and rejects duplicates',()=>{expect(encodeBase32(decodeBase32(secret))).toBe(secret);expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);expect(()=>readAdminSecrets(JSON.stringify({'a@b.co':secret,'b@b.co':secret}))).toThrow();});
 it('requires private beta settings and validates origins',()=>{expect(readConfig(production).adminTotpSecrets?.size).toBe(1);for(const overrides of [{BETA_INVITE_CODE:''},{ADMIN_TOTP_SECRETS_JSON:'{}'},{RESOURCE_STORAGE:'local'},{MONGODB_URI:'mongodb://localhost/test'},{CLIENT_ORIGIN:'https://pilot.codecircle.test,https://other.test'}])expect(()=>readConfig({...production,...overrides})).toThrow();});
 it('returns 503 for a failed DB probe',async()=>{const r=await request(createApp(readConfig({NODE_ENV:'test'}),()=> 'connected',async()=>false)).get('/api/v1/ready');expect(r.status).toBe(503);});
 it('blocks invalid invites before database work and anonymous analytics',async()=>{const app=createApp(readConfig({NODE_ENV:'test',BETA_INVITE_CODE:'fixture-only-invite'}),()=> 'connected');const r=await request(app).post('/api/v1/auth/register').set('Origin','http://localhost:5173').set('X-CodeCircle-Request','1').send({email:'student@example.com',username:'TestUser',password:'LongPassword123!',inviteCode:'wrong'});expect(r.status).toBe(403);expect((await request(app).get('/api/v1/admin/pilot')).status).toBe(401);});
});
