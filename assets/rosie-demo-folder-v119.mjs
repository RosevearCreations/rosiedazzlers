import {validatePlan,verifyPng} from './rosie-demo-import-v119.mjs';
import {validatePngData} from './rosie-demo-png-v119.mjs';
const el=id=>document.getElementById(id),folder=el('folder'),planBtn=el('plan'),pilot=el('pilot'),bulk=el('bulk'),stop=el('stop'),status=el('status'),progress=el('progress'),log=el('log');
const provision=el('provision'),finalize=el('finalize');
let files=new Map(),plan=null,planId=null,working=false,halt=false,done=new Set();
function message(s){status.textContent=s;}
function controls(){provision.disabled=working;finalize.disabled=working||!planId||!plan||done.size!==plan.files.length;folder.disabled=working;planBtn.disabled=working||!files.size;pilot.disabled=working||!planId||done.size>=Math.min(3,plan.files.length);bulk.disabled=working||!planId||done.size<Math.min(3,plan.files.length)||done.size>=plan.files.length;stop.disabled=!working;progress.max=plan?.files.length||1;progress.value=done.size;}
async function api(action,params={},body,type='application/json'){
 const query=new URLSearchParams({action,...params});const response=await fetch('/api/admin/demo_import_stage_v119?'+query,{method:'POST',credentials:'same-origin',headers:{'Content-Type':type},body,cache:'no-store'});
 const result=await response.json().catch(()=>null);
 if(!response.ok||!result?.ok){const ray=response.headers.get('cf-ray');const diagnostic='HTTP '+response.status+(ray&&/^[\w-]{1,80}$/.test(ray)?', reference '+ray:'');
 throw Object.assign(Error(action+': '+(result?.error||'Server did not return JSON')+' ('+diagnostic+')'),{status:response.status,nonJson:!result,retryAfter:response.headers.get('retry-after')});}
 return result;
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const retryable=e=>!e.status||e.status===429||e.status>=500;
const maxAttempts=10;
let wakeRetry;
async function retryPause(action,e,attempt){
 if(halt||!retryable(e)||attempt+1>=maxAttempts)throw e;
 const hint=e.retryAfter;
 const requested=hint ? (/^\d+$/.test(hint)?Number(hint)*1000:Date.parse(hint)-Date.now()) : 0;
 if(requested>300000)throw e;
 const ms=Math.max(requested||0,Math.min(30000,2000*2**attempt));
 message('Recovering '+action+' — '+e.message+' · retry '+(attempt+1)+' of '+(maxAttempts-1)+' in '+Math.ceil(ms/1000)+' seconds. Keep this tab open.');
 await new Promise(resolve=>{
  const timer=setTimeout(resolve,ms);
  wakeRetry=()=>{clearTimeout(timer);resolve();};
 });
 wakeRetry=null;
 if(halt)throw Error('Stopped safely');
}
async function recover(action,params,body,type){
 for(let attempt=0;;attempt++){
  if(halt)throw Error('Stopped safely');
  try{return await api(action,params,body,type);}
  catch(e){await retryPause(action,e,attempt);}
 }
}
async function manifestDigest(dataset,summary){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([dataset,summary])))),x=>x.toString(16).padStart(2,'0')).join('');}
function pathMap(list){const m=new Map();let root=null;for(const f of list){const [top,...parts]=f.webkitRelativePath.split('/');if(root!==null&&root!==top)throw Error('Choose one staging directory');root=top;const path=parts.join('/');if(!path||m.has(path)||parts.some(x=>x==='..'||x==='.'))throw Error('Invalid folder paths');m.set(path,f);}return m;}
provision.onclick=async()=>{working=true;controls();try{const r=await api('provision',{},JSON.stringify({confirm:'create_private_demo_bucket'}));message(r.created?'Private PNG storage created and verified.':'Private PNG storage verified.');}catch(e){message(e.message);}finally{working=false;controls();}};
folder.onchange=()=>{try{files=pathMap(folder.files);plan=null;planId=null;done.clear();log.textContent='';message(files.size+' files selected');}catch(e){files.clear();message(e.message);}controls();};
async function sync(){const r=await recover('status',{plan:planId},'{}');const expected=new Map(plan.files.map(f=>[f.slot_id,f.sha256]));if(r.expected!==expected.size||r.receipts.some(x=>expected.get(x.slot_id)!==x.sha256))throw Error('Server receipts do not match current folder');done=new Set(r.receipts.map(x=>x.slot_id));log.textContent=done.size+' / '+expected.size+' verified private receipts';controls();}
async function readJson(path){const f=files.get(path);if(!f||f.size>12*1024*1024)throw Error('Missing or oversized '+path);return JSON.parse(await f.text());}
planBtn.onclick=async()=>{working=true;halt=false;controls();try{
 const dataset=await readJson('ready_demo_dataset.json'),summary=await readJson('summary.json');plan=validatePlan(dataset,summary);
 for(let i=0;i<plan.files.length;i++){if(halt)throw Error('Verification stopped');const f=plan.files[i],file=files.get(f.path);if(!file)throw Error('Missing '+f.path);if(file.size>20*1024*1024)throw Error('Oversized '+f.path);const b=await file.arrayBuffer();await verifyPng(b,f);await validatePngData(b,f.width,f.height);if(i%10===0)message('Checking '+(i+1)+' / '+plan.files.length+' local images');}
 const manifest_sha256=await manifestDigest(dataset,summary);let r;
 try{r=await recover('resume',{},JSON.stringify({manifest_sha256}));}catch(e){if(e.status!==404||e.nonJson)throw e;r=await recover('open',{},JSON.stringify({dataset,summary}));}
 if(r.ready_media!==plan.files.length||r.manifest_sha256!==manifest_sha256)throw Error('Server plan mismatch');planId=r.plan_id;await sync();message('Folder verified. '+done.size+' existing receipts recovered.');
 }catch(e){message(e.message);}finally{working=false;controls();}};
async function run(limit){working=true;halt=false;controls();try{
 await sync();let count=0;
 for(const f of plan.files){if(halt||count>=limit)break;if(done.has(f.slot_id))continue;
  message('Staging '+f.slot_id+' — '+done.size+'/'+plan.files.length);
  const r=await recover('upload',{plan:planId,slot:f.slot_id},files.get(f.path),'image/png');
  if(r.receipt?.slot_id!==f.slot_id||r.receipt.sha256!==f.sha256)throw Error('Receipt mismatch');
  done.add(f.slot_id);count++;log.textContent=done.size+' / '+plan.files.length+' verified private receipts';controls();await delay(350);
 }
 await sync();message(done.size===plan.files.length?'All selected images privately staged. Continue to step 4 to verify and import.':halt?'Stopped safely. Resume with the same folder.':'Pilot / staging pass complete.');
 }catch(e){const original=e.message;message(original+' — saved receipts retained; resume with the same folder.');}finally{working=false;controls();}}
finalize.onclick=async()=>{
 if(!confirm('Import the verified private fictional collection?'))return;
 working=true;halt=false;controls();
 try{
  let run=null;
  const request=async(action,extra={})=>{
   let last;
   for(let attempt=0;attempt<maxAttempts;attempt++){
    if(halt)throw Error('Stopped safely; final verification can resume.');
    try{
     const r=await fetch('/api/admin/demo_import_finalize_v1110?'+new URLSearchParams({action,plan:planId,...(run?{run}:{}),...extra}),{method:'POST',credentials:'same-origin',cache:'no-store'});
     const d=await r.json().catch(()=>null);
     if(!r.ok||!d?.ok){const ray=r.headers.get('cf-ray');throw Object.assign(Error(action+': '+(d?.error||'Server did not return JSON')+' (HTTP '+r.status+(ray&&/^[\w-]{1,80}$/.test(ray)?', reference '+ray:'')+')'),{status:r.status,retryAfter:r.headers.get('retry-after')});}
     return d;
    }catch(e){last=e;await retryPause('final '+action,e,attempt);}
   }
   throw last;
  };
  const resumed=await request('resume');run=resumed.run_id;let offset=resumed.next_offset;
  if(typeof run!=='string'||!Number.isInteger(offset)||offset<0||offset>plan.files.length||resumed.total!==plan.files.length)throw Error('Final verification resume mismatch');
  log.textContent=done.size+' / '+plan.files.length+' staged; '+offset+' / '+plan.files.length+' final storage checks';
  while(offset<plan.files.length){
   if(halt)throw Error('Stopped safely; final verification can resume.');
   message('Rechecking stored photographs '+offset+' / '+plan.files.length);
   const r=await request('verify',{offset:String(offset)});
   if(r.next_offset!==Math.min(offset+3,plan.files.length)||r.total!==plan.files.length)throw Error('Verification mismatch');
   offset=r.next_offset;log.textContent=done.size+' / '+plan.files.length+' staged; '+offset+' / '+plan.files.length+' final storage checks';await delay(350);
  }
  if(halt)throw Error('Import stopped before association');
  const r=await request('finalize');message('Private demo collection imported.');log.textContent=JSON.stringify(r.result,null,2);
 }catch(e){message(e.message+' — saved storage checks retained; resume final verification when available.');}finally{working=false;controls();}
};
pilot.onclick=()=>run(Math.max(0,3-done.size));bulk.onclick=()=>run(Infinity);stop.onclick=()=>{halt=true;wakeRetry?.();message('Stopping after current verification or upload…');};controls();
