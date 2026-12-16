const origin=new URL(process.argv[2]??process.env.SMOKE_ORIGIN??'');if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw new Error('Supply a canonical HTTPS frontend origin');
async function get(path){return fetch(new URL(path,origin),{redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});}
function check(ok,message){if(!ok)throw new Error(message);}
const page=await get('/dashboard');check(page.ok&&/text\/html/i.test(page.headers.get('content-type')??''),'SPA deep-link failed');check(page.headers.get('x-frame-options')==='DENY','Frontend security headers missing');
const health=await get('/api/v1/health');check(health.ok,'API health failed');const h=await health.json();check(h.service==='codecircle-api'&&h.version==='0.8.0','Unexpected API deployment/version');
const ready=await get('/api/v1/ready');check(ready.ok&&(await ready.json()).status==='ready','API readiness failed');
for(const path of ['/api/v1/me','/api/v1/admin/pilot','/api/v1/me/library']){const r=await get(path);check(r.status===401,`Anonymous access not rejected: ${path}`);check(/no-store/i.test(r.headers.get('cache-control')??''),'Private endpoint missing no-store');}
console.log('PASS: HTTPS, SPA deep link, frontend headers, API version, DB readiness, anonymous authorization and cache-control. Authenticated journeys remain separate release gates.');
