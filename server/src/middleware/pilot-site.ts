import express, {type Express} from 'express';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {RELEASE_VERSION} from '../version.js';
import {notFound} from './errors.js';

// From server/{src,dist}/middleware to the one public build directory.
export function mountPilotSite(app:Express,root=fileURLToPath(new URL('../../../client/dist/',import.meta.url))){
 const html=readFileSync(join(root,'index.html'),'utf8');
 if(!html.includes('name="codecircle-version" content="'+RELEASE_VERSION+'"'))throw new Error('Build the matching frontend before starting the pilot');
 // A missing API route must never return the HTML shell. Do not publish the repository.
 app.use('/api',notFound);
 app.use(express.static(root,{dotfiles:'ignore',index:false,redirect:false,fallthrough:true,maxAge:0}));
 app.get(/.*/,(req,res,next)=>{
  if(req.path.includes('.')||req.path.startsWith('/assets/')||!req.accepts('html')){next();return;}
  res.set('Cache-Control','no-store').type('html').send(html);
 });
}
