import {existsSync,readFileSync} from 'node:fs';
const version=JSON.parse(readFileSync('package.json','utf8')).version;
const html=readFileSync('client/dist/index.html','utf8');
if(!html.includes('name="codecircle-version" content="'+version+'"')||!existsSync('server/dist/server.js'))throw Error('Missing or mismatched client/API build');
if(process.env.VITE_API_ORIGIN)throw Error('Leave VITE_API_ORIGIN empty');
if(existsSync('server/dist/tests')||existsSync('server/dist/e2e-server.js'))throw Error('Test fixtures do not belong in the pilot build');
console.log('Matching frontend and API artifacts compiled for '+version);
