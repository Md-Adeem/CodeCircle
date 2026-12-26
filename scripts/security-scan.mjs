import {readdirSync,readFileSync,openSync,closeSync,fstatSync,constants} from 'node:fs';
import {relative,resolve} from 'node:path';
const root=process.cwd();
const ignored=new Set(['node_modules','.git','dist','coverage','playwright-report','test-results','.private-resources','.ci-reports']);
const signatures=[
 ['AWS access key',/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
 ['GitHub token',/\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})\b/],
 ['age identity',/AGE-SECRET-KEY-1[A-Z0-9]{20,}/],
 ['Private key',/-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
 ['Resend API key',/\bre_[A-Za-z0-9_-]{24,}\b/],
 ['Brevo API key',/\bxkeysib-[A-Za-z0-9-]{20,}/],
 ['Brevo SMTP key',/\bxsmtpsib-[A-Za-z0-9-]{20,}/],
 ['MongoDB credential URL',/mongodb(?:\+srv)?:\/\/[^\s:'"`@]+:[^\s'"`@]+@[^\s'"`]+/g]
];
const allowMongo=['mongodb+srv://test:test@cluster.test/pilot'];
const failures=[];
function scan(dir){
 for(const e of readdirSync(dir,{withFileTypes:true})){
  if(ignored.has(e.name)||e.isSymbolicLink())continue;
  const path=resolve(dir,e.name),rel=relative(root,path).replaceAll('\\','/');
  if(e.isDirectory()){scan(path);continue;}
  if((/^\.env(?:\.|$)/.test(e.name)||/\.env$/i.test(e.name))&&e.name!=='.env.example'){failures.push(rel+': local secret file present (remove from clean source tree)');continue;}
  if(/\.(?:private\.json|archive\.age(?:\..*)?|agekey|pem)$/i.test(e.name)){failures.push(rel+': private operator file present');continue;}
  if(!e.isFile()||!/\.(?:ts|tsx|js|mjs|cjs|json|yml|yaml|md|html|txt|env|example|ps1|sh)$/i.test(e.name))continue;
  const fd=openSync(path,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  let data;
  try{
   const info=fstatSync(fd);
   if(!info.isFile()||info.size>4*1024*1024)continue;
   data=readFileSync(fd,'utf8');
  }finally{closeSync(fd);}
  if(rel==='scripts/security-scan.mjs')continue; // scanner's own patterns, not application runtime
  for(const [name,pattern] of signatures){
   if(name==='MongoDB credential URL'){
    for(const match of data.matchAll(pattern)){
     if(rel==='server/tests/launch.test.ts'&&allowMongo.includes(match[0]))continue;
     // Documented placeholders only, never application source.
     if(rel.endsWith('.md')&&/mongodb(?:\+srv)?:\/\/(?:<[^>]+>|USER|USERNAME|user|username|DB_USER):(?:<[^>]+>|PASSWORD|password|pass|DB_PASSWORD|ENCODED_PASSWORD)@/.test(match[0]))continue;
     failures.push(rel+': '+name);
    }
   }else if(pattern.test(data))failures.push(rel+': '+name);
  }
  if(/^(?:server|client)\/src\//.test(rel)){
   for(const [name,pattern] of [['dynamic evaluation',/\beval\s*\(|new\s+Function\s*\(/],['unsafe DOM injection',/dangerouslySetInnerHTML\s*=/],['unconditional proxy trust',/\.set\(\s*['"]trust proxy['"]\s*,\s*true\s*\)/],['insecure TLS override',/rejectUnauthorized\s*:\s*false\b/]])if(pattern.test(data))failures.push(rel+': '+name);
  }
 }
}
scan(root);
if(failures.length){console.error([...new Set(failures)].join('\n'));process.exitCode=1;}else console.log('PASS: source-only secret signatures and focused static safety rules (not a comprehensive security scan).');
