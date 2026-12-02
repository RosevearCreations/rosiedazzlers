// Exercise the released Pages functions and UI against the disposable local Supabase service.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {onRequestPost as login} from '../../functions/api/admin/auth_login.js';
import {onRequestGet as me} from '../../functions/api/admin/auth_me.js';
import {onRequestPost as staff} from '../../functions/api/admin/handover938.js';
import {onRequestPost as customer} from '../../functions/api/progress/handover938.js';

import {onRequestGet as jobs} from '../../functions/api/detailer/jobs.js';
import {onRequestGet as progress} from '../../functions/api/progress/view.js';
import {onRequestPost as feed} from '../../functions/api/admin/progress_list.js';
import {onRequestPost as registerOriginal} from '../../functions/api/detailer/media_post.js';
const origin='http://127.0.0.1:8939';
const testURL=new URL(process.env.TEST_SUPABASE_URL||'http://127.0.0.1:54321');
if(testURL.protocol!=='http:'||testURL.hostname!=='127.0.0.1'||!['54321','64321'].includes(testURL.port)||testURL.pathname!=='/'||testURL.search||testURL.username||testURL.password)throw Error('Only a disposable loopback Supabase is allowed');
const env={SUPABASE_URL:testURL.origin,SUPABASE_SERVICE_ROLE_KEY:process.env.TEST_SERVICE_KEY};
if (!env.SUPABASE_SERVICE_ROLE_KEY) throw Error('Local service key required');
const endpoints=new Map([['POST /api/detailer/media_post',registerOriginal],['GET /api/detailer/jobs',jobs],['GET /api/progress/view',progress],['POST /api/admin/progress_list',feed],['POST /api/admin/auth_login',login],['GET /api/admin/auth_me',me],
 ['POST /api/admin/handover938',staff],['POST /api/progress/handover938',customer]]);
const pages=new Set(['admin-login','detailer-jobs','progress']);
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
http.createServer(async(req,res)=>{
 try {
  const url=new URL(req.url,origin),route=endpoints.get(req.method+' '+url.pathname);
  if(route){
   const chunks=[];for await(const c of req)chunks.push(c);
   const request=new Request(url,{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined});
   const result=await route({request,env});res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));return;
  }
  const name=url.pathname.replace(/^\/|\/$/g,'').replace(/\.html$/,'');
  const path=pages.has(name)?name+'/index.html':url.pathname.slice(1);
  if(!pages.has(name)&&!path.startsWith('assets/')){res.writeHead(404).end();return;}
  const file=await readFile(resolve(path));res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream'});res.end(file);
 } catch(err){console.error(err.message);res.writeHead(404).end();}
}).listen(8939,'127.0.0.1');
