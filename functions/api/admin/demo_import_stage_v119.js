import {requireStaffAccess,json,serviceHeaders} from '../_lib/staff-auth.js';
import {validatePlan,verifyPng} from '../../../assets/rosie-demo-import-v119.mjs';
import {validatePngData} from '../../../assets/rosie-demo-png-v119.mjs';
const BUCKET='rosie-demo-private-v119',STAGE='rosie_demo_stage_v119',RECEIPT='rosie_demo_receipt_v119';
const hex=/^[a-f0-9]{64}$/,slotRe=/^RD-V[0-9]{3}__[a-z_]+__[a-z_]+$/;
const MAX=20*1024*1024;
class Stop extends Error{constructor(message,status=400){super(message);this.status=status;}}
const need=(ok,msg,status)=>{if(!ok)throw new Stop(msg,status);};
const digest=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',x)),n=>n.toString(16).padStart(2,'0')).join('');
const enc=new TextEncoder();
async function bounded(response,limit){
 const r=response.body?.getReader();need(r,'Missing body');let n=0,parts=[];
 try{for(;;){const x=await r.read();if(x.done)break;n+=x.value.length;need(n<=limit,'Body exceeds size limit',413);parts.push(x.value);}}finally{await r.cancel().catch(()=>{});}
 const b=new Uint8Array(n);let off=0;for(const p of parts){b.set(p,off);off+=p.length;}return b;
}
async function jsonBody(request){try{return JSON.parse(new TextDecoder().decode(await bounded(request,12*1024*1024)));}catch(e){if(e instanceof Stop)throw e;throw new Stop('Invalid JSON');}}
function context(env){
 const url=String(env.SUPABASE_URL||'').replace(/\/$/,'');const headers=serviceHeaders(env);
 need(url.startsWith('https://')&&headers.apikey,'Private staging unavailable',503);
 const storageHeaders={apikey:headers.apikey,Authorization:headers.Authorization};
 async function db(path,init={}){
  const res=await fetch(url+'/rest/v1/'+path,{...init,headers:{...headers,...init.headers}});
  need(res.ok,'Private staging database unavailable',503);return res.json();
 }
 async function assertBucket(){
  const r=await fetch(url+'/storage/v1/bucket/'+BUCKET,{headers:storageHeaders});
  need(r.ok,'Dedicated private demo bucket not configured',503);const b=await r.json();
  need(b.id===BUCKET&&b.public===false&&Array.isArray(b.allowed_mime_types)&&b.allowed_mime_types.length===1&&b.allowed_mime_types[0]==='image/png'&&Number(b.file_size_limit)===MAX,'Demo bucket safety configuration mismatch',503);
 }
 async function provisionBucket(){
  const endpoint=url+'/storage/v1/bucket';
  const existing=await fetch(endpoint+'/'+BUCKET,{headers:storageHeaders});
  if(existing.ok){await existing.body?.cancel();await assertBucket();return false;}
  const detail=await existing.json().catch(()=>({}));
  need(existing.status===404||(existing.status===400&&(String(detail.statusCode)==='404'||detail.error==='Bucket not found'||detail.code==='NoSuchBucket')),'Storage configuration could not be safely determined',503);
  const created=await fetch(endpoint,{method:'POST',headers:{...storageHeaders,'Content-Type':'application/json'},body:JSON.stringify({id:BUCKET,name:BUCKET,public:false,file_size_limit:MAX,allowed_mime_types:['image/png']})});
  await created.body?.cancel().catch(()=>{});
  // A concurrent creation or lost response is accepted only after exact readback.
  await assertBucket();return created.ok;
 }
 function objectURL(key){return url+'/storage/v1/object/'+BUCKET+'/'+key.split('/').map(encodeURIComponent).join('/');}
 return {db,assertBucket,provisionBucket,storageHeaders,objectURL};
}
export async function onRequestPost({request,env}){
 const access=await requireStaffAccess({request,env,body:{},capability:'manage_staff',allowLegacyAdminFallback:false});
 if(!access.ok)return access.response;
 if(access.auth_mode!=='session'||!access.actor?.is_admin||!access.actor?.id)return json({error:'Authenticated administrator required'},403);
 const url=new URL(request.url);if(request.headers.get('Origin')!==url.origin)return json({error:'Same-origin request required'},403);
 try{
  const actor=String(access.actor.id),action=url.searchParams.get('action'),ctx=context(env);
  if(action==='provision'){
   const body=await jsonBody(request);need(body?.confirm==='create_private_demo_bucket','Explicit storage setup confirmation required');
   await ctx.db(STAGE+'?select=plan_id&limit=1');await ctx.db(RECEIPT+'?select=slot_id&limit=1');
   const created=await ctx.provisionBucket();
   return json({ok:true,created,bucket:BUCKET,private:true,staging_only:true});
  }
  if(action==='resume'){
   const body=await jsonBody(request);const manifest_sha256=body?.manifest_sha256;
   need(typeof manifest_sha256==='string'&&hex.test(manifest_sha256),'Invalid manifest digest');
   const plan_id=await digest(enc.encode(actor+':'+manifest_sha256));
   const rows=await ctx.db(STAGE+'?select=plan_id,manifest_sha256,dataset,summary&plan_id=eq.'+plan_id+'&actor_id=eq.'+encodeURIComponent(actor));
   need(rows.length===1&&rows[0].manifest_sha256===manifest_sha256,'Plan not found',404);
   const plan=validatePlan(rows[0].dataset,rows[0].summary);await ctx.assertBucket();
   return json({ok:true,plan_id,manifest_sha256,ready_media:plan.ready_media,private_demo_only:true,staging_only:true});
  }
  if(action==='open'){
   const body=await jsonBody(request);const plan=validatePlan(body.dataset,body.summary);await ctx.assertBucket();
   const manifest_sha256=await digest(enc.encode(JSON.stringify([body.dataset,body.summary])));const plan_id=await digest(enc.encode(actor+':'+manifest_sha256));
   const record={plan_id,actor_id:actor,manifest_sha256,dataset:body.dataset,summary:body.summary};
   await ctx.db(STAGE+'?on_conflict=plan_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify(record)});
   const rows=await ctx.db(STAGE+'?select=plan_id,manifest_sha256&plan_id=eq.'+plan_id+'&actor_id=eq.'+encodeURIComponent(actor));
   need(rows.length===1&&rows[0].manifest_sha256===manifest_sha256,'Plan readback failed',503);
   return json({ok:true,plan_id,manifest_sha256,ready_media:plan.ready_media,private_demo_only:true,staging_only:true});
  }
  const plan_id=url.searchParams.get('plan');need(hex.test(plan_id||''),'Invalid plan ID');
  const rows=await ctx.db(STAGE+'?select=dataset,summary&plan_id=eq.'+plan_id+'&actor_id=eq.'+encodeURIComponent(actor));
  need(rows.length===1,'Plan not found',404);const plan=validatePlan(rows[0].dataset,rows[0].summary);
  const receipts=async()=>{const result=[];for(let offset=0;offset<1102;offset+=250){const page=await ctx.db(RECEIPT+'?select=slot_id,sha256,object_key,byte_length&plan_id=eq.'+plan_id+'&order=slot_id.asc&limit=250&offset='+offset);need(Array.isArray(page)&&page.length<=250,'Invalid receipt page',503);result.push(...page);if(page.length<250)break;}return result;};
  if(action==='status'){
   await ctx.assertBucket();
   const records=await receipts(),lookup=new Map(plan.files.map(f=>[f.slot_id,f.sha256]));
   need(new Set(records.map(r=>r.slot_id)).size===records.length&&records.every(r=>lookup.get(r.slot_id)===r.sha256&&r.object_key===plan_id+'/'+r.slot_id+'/'+r.sha256+'.png'&&Number.isInteger(r.byte_length)&&r.byte_length>=57&&r.byte_length<=MAX),'Invalid persisted receipt',503);
   return json({ok:true,plan_id,expected:plan.ready_media,verified:records.length,receipts:records,all_staged:records.length===plan.ready_media,staging_only:true});
  }
  need(action==='upload','Unknown action');await ctx.assertBucket();
  const slot=url.searchParams.get('slot');need(slotRe.test(slot||''),'Invalid slot');
  const f=plan.files.find(x=>x.slot_id===slot);need(f,'Slot outside plan',404);
  need(request.headers.get('Content-Type')==='image/png','PNG upload required',415);
  const bytes=await bounded(request,MAX);await verifyPng(bytes,f);await validatePngData(bytes,f.width,f.height);
  const object_key=plan_id+'/'+slot+'/'+f.sha256+'.png';
  const h=ctx.storageHeaders,u=ctx.objectURL(object_key);
  // Immutable object key, no upsert: retry after response loss reads the exact existing object.
  let read=await fetch(u,{headers:h});
  if(read.status===404||read.status===400){
   await read.body?.cancel().catch(()=>{});
   const put=await fetch(u,{method:'POST',headers:{...h,'Content-Type':'image/png','x-upsert':'false'},body:bytes});
   await put.body?.cancel().catch(()=>{});
   read=await fetch(u,{headers:h});
  }
  need(read.ok,'Private object readback unavailable',503);
  const stored=await bounded(read,MAX);need(stored.length===bytes.length,'Storage size mismatch',409);
  await verifyPng(stored,f);
  const record={plan_id,slot_id:slot,sha256:f.sha256,object_key,byte_length:stored.length};
  await ctx.db(RECEIPT+'?on_conflict=plan_id,slot_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify(record)});
  const confirmed=await ctx.db(RECEIPT+'?select=slot_id,sha256,object_key,byte_length&plan_id=eq.'+plan_id+'&slot_id=eq.'+encodeURIComponent(slot));
  need(confirmed.length===1&&confirmed[0].sha256===f.sha256&&confirmed[0].object_key===object_key&&confirmed[0].byte_length===stored.length,'Receipt readback mismatch',503);
  return json({ok:true,receipt:confirmed[0],staging_only:true});
 }catch(e){return json({ok:false,error:e instanceof Stop?e.message:'Validation or private staging failed; no publication occurred'},e instanceof Stop?e.status:400);}
}
