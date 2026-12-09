import {requireStaffAccess,json,serviceHeaders} from '../_lib/staff-auth.js';
import {validatePlan} from '../../../assets/rosie-demo-import-v119.mjs';
import {createBacktestFixtures} from '../../../assets/rosie-demo-backtest-v1110.mjs';
const hex=/^[0-9a-f]{64}$/;
export async function onRequestPost({request,env}){
 const access=await requireStaffAccess({request,env,body:{},capability:'manage_staff',allowLegacyAdminFallback:false});
 if(!access.ok)return access.response;
 if(access.auth_mode!=='session'||!access.actor?.is_admin||!access.actor?.id)return json({error:'Authenticated administrator required'},403);
 const u=new URL(request.url);if(request.headers.get('Origin')!==u.origin)return json({error:'Same-origin request required'},403);
 const plan=u.searchParams.get('plan');if(!hex.test(plan||''))return json({error:'Invalid plan'},400);
 const base=String(env.SUPABASE_URL||'').replace(/\/$/,'');const h=serviceHeaders(env);
 if(!base.startsWith('https://')||!h.apikey)return json({error:'Private demo storage unavailable'},503);
 try{
  const r=await fetch(base+'/rest/v1/rosie_demo_stage_v119?select=dataset,summary&plan_id=eq.'+plan+'&actor_id=eq.'+encodeURIComponent(access.actor.id),{headers:h});
  if(!r.ok)return json({error:'Private plan unavailable'},503);
  const rows=await r.json();if(!Array.isArray(rows)||rows.length!==1)return json({error:'Plan not found'},404);
  const {dataset,summary}=rows[0],validated=validatePlan(dataset,summary);
  const fixtures=createBacktestFixtures(dataset.vehicles);
  return json({ok:true,preview_only:true,synthetic:true,private_demo_only:true,plan_id:plan,counts:{customers:validated.customers,vehicles:validated.vehicles,locations:validated.locations,selected_photographs:validated.ready_media,history:fixtures.history.length,booking_scenarios:fixtures.bookings.length,exception_scenarios:fixtures.scenarios.length},fixtures});
 }catch{return json({error:'Private demo preview unavailable'},503);}
}
