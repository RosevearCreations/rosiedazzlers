import {getCurrentCustomerSession,serviceHeaders} from '../_lib/customer-session.js';
import {garageURL,parseGarageURL,objectURL,assertGarageBucket} from '../_lib/garage-private-v1111.js';
const deny=s=>new Response(null,{status:s,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export async function onRequestGet({request,env}){try{
 const current=await getCurrentCustomerSession({env,request});if(!current?.customer_profile?.id)return deny(401);
 const owner=String(current.customer_profile.id),url=new URL(request.url),ref=url.pathname+url.search,p=parseGarageURL(ref,owner);if(!p||garageURL(p.key)!==ref)return deny(404);
 const h=serviceHeaders(env),r=await fetch(`${env.SUPABASE_URL}/rest/v1/customer_vehicle_media?select=id&customer_profile_id=eq.${encodeURIComponent(owner)}&vehicle_id=eq.${encodeURIComponent(p.vehicle)}&media_url=eq.${encodeURIComponent(ref)}&is_deleted=eq.false&limit=1`,{headers:h});
 if(!r.ok||!(await r.json()).length)return deny(404);if(!await assertGarageBucket(env,h))return deny(503);
 const range=request.headers.get('Range'),headers={...h};if(range){if(!/^bytes=\d*-\d*$/.test(range))return deny(416);headers.Range=range;}
 const stored=await fetch(objectURL(env,p.key),{headers});if(![200,206].includes(stored.status)||stored.headers.get('content-type')?.split(';')[0]!==p.mime)return deny(404);
 const out=new Headers({'Content-Type':p.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"});
 for(const k of ['content-range','content-length','accept-ranges'])if(stored.headers.has(k))out.set(k,stored.headers.get(k));return new Response(stored.body,{status:stored.status,headers:out});
 }catch{return deny(503);}}
