import {requireStaffAccess,json,serviceHeaders} from '../_lib/staff-auth.js';
import {validatePlan,verifyPng} from '../../../assets/rosie-demo-import-v119.mjs';
import {createBacktestFixtures} from '../../../assets/rosie-demo-backtest-v1110.mjs';
const BUCKET='rosie-demo-private-v119',MAX=20*1024*1024,hex=/^[0-9a-f]{64}$/,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const guard=(x,msg)=>{if(!x)throw Error(msg);};
async function bytes(res){const reader=res.body?.getReader();guard(reader,'Storage response missing');let n=0,parts=[];try{for(;;){const v=await reader.read();if(v.done)break;n+=v.value.length;guard(n<=MAX,'Storage object oversized');parts.push(v.value);}}finally{await reader.cancel().catch(()=>{});}const b=new Uint8Array(n);let o=0;for(const p of parts){b.set(p,o);o+=p.length;}return b;}
export async function onRequestPost({request,env}){
 const access=await requireStaffAccess({request,env,body:{},capability:'manage_staff',allowLegacyAdminFallback:false});
 if(!access.ok)return access.response;
 if(access.auth_mode!=='session'||!access.actor?.is_admin||!access.actor?.id)return json({error:'Authenticated administrator required'},403);
 const u=new URL(request.url);if(request.headers.get('Origin')!==u.origin)return json({error:'Same-origin request required'},403);
 const plan=u.searchParams.get('plan'),run=u.searchParams.get('run'),action=u.searchParams.get('action');
 if(!hex.test(plan||'')||!uuid.test(run||'')||!['verify','finalize'].includes(action))return json({error:'Invalid finalization request'},400);
 try{
 const actor=String(access.actor.id),base=String(env.SUPABASE_URL||'').replace(/\/$/,'');const h=serviceHeaders(env);
 guard(base.startsWith('https://')&&h.apikey,'Private storage unavailable');
 const storageHeaders={apikey:h.apikey,Authorization:h.Authorization};
 async function db(path,init={}){const r=await fetch(base+'/rest/v1/'+path,{...init,headers:{...h,...init.headers}});guard(r.ok,'Private database request failed');return r.json();}
 const rows=await db('rosie_demo_stage_v119?select=dataset,summary,manifest_sha256&plan_id=eq.'+plan+'&actor_id=eq.'+encodeURIComponent(actor));
 if(!Array.isArray(rows)||rows.length!==1)return json({error:'Plan not found'},404);
 const row=rows[0],validated=validatePlan(row.dataset,row.summary);
 const bucket=await fetch(base+'/storage/v1/bucket/'+BUCKET,{headers:storageHeaders});guard(bucket.ok,'Private storage not configured');const b=await bucket.json();
 guard(b.id===BUCKET&&b.public===false&&b.file_size_limit===MAX&&b.allowed_mime_types?.length===1&&b.allowed_mime_types[0]==='image/png','Unsafe storage configuration');
 if(action==='verify'){
 const offset=Number(u.searchParams.get('offset'));guard(Number.isInteger(offset)&&offset>=0&&offset<validated.files.length,'Invalid verification offset');
 const files=validated.files.slice(offset,offset+3);
 for(const f of files){
 const receipts=await db('rosie_demo_receipt_v119?select=slot_id,sha256,object_key,byte_length&plan_id=eq.'+plan+'&slot_id=eq.'+encodeURIComponent(f.slot_id));
 guard(receipts.length===1,'Missing staging receipt');const rec=receipts[0],key=plan+'/'+f.slot_id+'/'+f.sha256+'.png';
 guard(rec.sha256===f.sha256&&rec.object_key===key&&Number.isInteger(rec.byte_length),'Receipt mismatch');
 const res=await fetch(base+'/storage/v1/object/'+BUCKET+'/'+key.split('/').map(encodeURIComponent).join('/'),{headers:storageHeaders});guard(res.ok,'Private photograph unavailable');
 const data=await bytes(res);guard(data.length===rec.byte_length,'Stored byte length mismatch');await verifyPng(data,f);
 const witness={plan_id:plan,run_id:run,slot_id:f.slot_id,sha256:f.sha256,byte_length:data.length};
 await db('rosie_demo_verify_v1110?on_conflict=plan_id,run_id,slot_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify(witness)});
 }
 return json({ok:true,next_offset:offset+files.length,total:validated.ready_media,private_demo_only:true});
 }
 const fixtures=createBacktestFixtures(row.dataset.vehicles);
 const result=await db('rpc/rosie_demo_finalize_v1110',{method:'POST',body:JSON.stringify({p_plan:plan,p_actor:actor,p_manifest:row.manifest_sha256,p_run:run,p_fixtures:fixtures})});
 guard(result.plan_id===plan&&result.photographs===validated.ready_media&&result.history===240,'Final readback mismatch');
 return json({ok:true,result,private_demo_only:true});
 }catch(e){return json({error:e.message||'Private import failed'},503);}
}
