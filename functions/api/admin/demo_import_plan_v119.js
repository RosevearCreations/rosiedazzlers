import {requireStaffAccess,json} from '../_lib/staff-auth.js';
import {validatePlan} from '../../../assets/rosie-demo-import-v119.mjs';
export async function onRequestPost({request,env}){
 const access=await requireStaffAccess({request,env,body:{},capability:'manage_staff',allowLegacyAdminFallback:false});
 if(!access.ok)return access.response;
 if(access.auth_mode!=='session'||!access.actor?.is_admin||!access.actor?.id)return json({error:'Authenticated administrator required'},403);
 if(request.headers.get('Origin')!==new URL(request.url).origin)return json({error:'Same-origin request required'},403);
 try{
 const reader=request.body?.getReader();if(!reader)return json({error:'Missing request'},400);
 let size=0,parts=[];for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>12*1024*1024){await reader.cancel();return json({error:'Manifest too large'},413);}parts.push(r.value);}
 const all=new Uint8Array(size);let at=0;for(const p of parts){all.set(p,at);at+=p.length;}
 const {dataset,summary}=JSON.parse(new TextDecoder().decode(all));
 return json({ok:true,...validatePlan(dataset,summary)});
 }catch(e){return json({ok:false,error:String(e?.message||'Invalid manifest').slice(0,180)},400);}
}
