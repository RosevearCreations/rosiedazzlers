import {requireStaffAccess,json,serviceHeaders} from '../_lib/staff-auth.js';
import {validatePlan,verifyPng} from '../../../assets/rosie-demo-import-v119.mjs';
import {replay1134} from '../_lib/demo-replay-v1134.js';

const bucket='rosie-demo-private-v119';
const cap=20*1024*1024;
async function readBytes(res){
  const reader=res.body.getReader(),parts=[];
  let total=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      total+=value.length;
      if(total>cap)throw Error('Oversize');
      parts.push(value);
    }
  }finally{await reader.cancel().catch(()=>{});}
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
export async function onRequestPost({request,env}){
  if(request.headers.get('Origin')!==new URL(request.url).origin)return json({error:'Private page required'},403);
  const access=await requireStaffAccess({request,env,body:{},capability:'manage_staff',allowLegacyAdminFallback:false});
  if(!access.ok)return access.response;
  if(access.auth_mode!=='session'||!access.actor?.is_admin||!access.actor.id)return json({error:'Administrator session required'},403);
  const input=await request.json().catch(()=>null);
  if(input?.mode==='synthetic')return json({source:'synthetic',fixtures:replay1134(),photos:[]});
  const combined=input?.mode==='combined'&&Object.keys(input).length===1;
  if(!combined&&(input?.mode!=='imported'||typeof input.plan!=='string'||!/^[a-f0-9]{64}$/.test(input.plan)))return json({error:'Use a valid private plan ID'},400);
  const base=String(env.SUPABASE_URL).replace(/\/$/,'');
  const headers=serviceHeaders(env);
  const plan='plan_id=eq.'+input.plan;
  const owner=plan+'&actor_id=eq.'+encodeURIComponent(access.actor.id);
  async function read(path){
    const res=await fetch(base+path,{headers,redirect:'error'});
    if(!res.ok)throw Error('Unavailable');
    return res;
  }
  async function one(table,select,query){
    const rows=await (await read('/rest/v1/rosie_demo_'+table+'?select='+select+'&'+query+'&limit=2')).json();
    if(!Array.isArray(rows)||rows.length!==1)throw Error('Unverified');
    return rows[0];
  }
  try{
    if(combined){
      const actor='actor_id=eq.'+encodeURIComponent(access.actor.id);
      const releases=await (await read('/rest/v1/rosie_demo_release_v1110?select=plan_id,manifest_sha256,media_count&'+actor+'&order=plan_id.asc&limit=3')).json();
      if(!Array.isArray(releases)||!releases.length||releases.length>2)throw Error('Ambiguous collection');
      const photos=[],slots=new Set(),hashes=new Set();
      let identity,vehicles;
      for(const release of releases){
        const id=release.plan_id;
        if(!/^[a-f0-9]{64}$/.test(id))throw Error('Invalid release');
        const row=await one('stage_v119','dataset,summary,manifest_sha256',actor+'&plan_id=eq.'+id);
        const data=row.dataset,{files}=validatePlan(data,row.summary);
        if(!release.manifest_sha256||row.manifest_sha256!==release.manifest_sha256||files.length!==release.media_count)throw Error('Stale');
        const signature=JSON.stringify([data.accounts,data.locations,data.vehicles,data.service_scenarios]);
        if(identity!==undefined&&identity!==signature)throw Error('Different collections');
        identity=signature;
        vehicles=data.vehicles;
        for(const {slot_id,vehicle_id,sha256} of files){
          if(slots.has(slot_id)||hashes.has(sha256))throw Error('Overlapping photos');
          slots.add(slot_id);
          hashes.add(sha256);
          photos.push({slot_id,vehicle_id,plan:id});
        }
      }
      if(photos.length!==1102)throw Error('Incomplete collection');
      photos.sort((a,b)=>a.slot_id.localeCompare(b.slot_id));
      return json({source:'combined',fixtures:replay1134(vehicles),photos});
    }
    const release=await one('release_v1110','manifest_sha256,media_count',owner);
    const stage=await one('stage_v119','dataset,summary,manifest_sha256',owner);
    const {files}=validatePlan(stage.dataset,stage.summary);
    if(!release.manifest_sha256||release.manifest_sha256!==stage.manifest_sha256||files.length!==release.media_count)throw Error('Stale');
    if(!Object.hasOwn(input,'slot'))return json({source:'imported',fixtures:replay1134(stage.dataset.vehicles),
      photos:files.map(({slot_id,vehicle_id})=>({slot_id,vehicle_id}))});
    const file=files.find(f=>f.slot_id===input.slot&&f.vehicle_id===input.vehicle);
    if(!file)return json({error:'Unknown photo for this vehicle'},404);
    const filter=plan+'&slot_id=eq.'+encodeURIComponent(file.slot_id);
    const link=await one('photo_v1110','vehicle_id',filter);
    const receipt=await one('receipt_v119','object_key,sha256,byte_length',filter);
    const key=input.plan+'/'+file.slot_id+'/'+file.sha256+'.png';
    if(link.vehicle_id!==file.vehicle_id||receipt.object_key!==key||receipt.sha256!==file.sha256)throw Error('Mismatched');
    const info=await (await read('/storage/v1/bucket/'+bucket)).json();
    if(info.id!==bucket||info.public!==false)throw Error('Not private');
    const bytes=await readBytes(await read('/storage/v1/object/'+bucket+'/'+key));
    if(bytes.length!==receipt.byte_length)throw Error('Missing');
    await verifyPng(bytes,file);
    return new Response(bytes,{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }catch{return json({error:'Private import or photo unavailable. Verify the finalized plan under this administrator.'},409);}
}
