import {readFileSync} from 'node:fs';
// Both src/version.ts and dist/version.js resolve the server workspace manifest.
export const RELEASE_VERSION:string=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
