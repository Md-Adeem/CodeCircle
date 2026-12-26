import {readFileSync} from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
const version:string=JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8')).version;
export default defineConfig(({mode})=>{
  const env=loadEnv(mode,process.cwd(),'VITE_');
  if((process.env.CC_FREE_PILOT==='true'||process.env.CC_DEPLOY_ENV==='production'||process.env.VERCEL)&&env.VITE_API_ORIGIN)throw new Error('Pilot must use a same-origin API');
  return {
  define: {'import.meta.env.VITE_APP_VERSION':JSON.stringify(version)},
  plugins: [react(),{name:'codecircle-release',transformIndexHtml:()=>[{tag:'meta',attrs:{name:'codecircle-version',content:version},injectTo:'head'}]}],
  server: { port: 5173, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:5000', changeOrigin: true } } },
  preview: { port: 4173, strictPort:true, proxy: { '/api': { target: 'http://127.0.0.1:5000', changeOrigin: true } } },
};
});
