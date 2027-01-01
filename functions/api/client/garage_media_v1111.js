import {getCurrentCustomerSession,serviceHeaders} from '../_lib/customer-session.js';
import {garageURL,parseGarageURL,objectURL,assertGarageBucket} from '../_lib/garage-private-v1111.js';
const deny=(s,extra={})=>new Response(null,{status:s,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...extra}});
const limit=40*1024*1024;
const uint=s=>/^\d+$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null;
function parseRange(value){
 const m=/^bytes=(\d*)-(\d*)$/.exec(value);
 if(!m||(!m[1]&&!m[2]))return null;
 const start=m[1]?uint(m[1]):null,end=m[2]?uint(m[2]):null;
 if((m[1]&&start===null)||(m[2]&&end===null)||(start===null&&end===0)||(start!==null&&end!==null&&end<start))return null;
 return {start,end};
}
function validPartial(stored,requested){
 const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(stored.headers.get('content-range')||'');
 if(!m||!requested)return false;
 const [start,end,total]=m.slice(1).map(uint);
 if([start,end,total].includes(null)||total<=0||total>limit||start>end||end>=total)return false;
 const expectedStart=requested.start===null?Math.max(0,total-requested.end):requested.start;
 const expectedEnd=requested.start===null||requested.end===null?total-1:Math.min(total-1,requested.end);
 if(start!==expectedStart||end!==expectedEnd)return false;
 return !stored.headers.has('content-length')||uint(stored.headers.get('content-length'))===end-start+1;
}
async function rejectStored(stored,status,headers){await stored.body?.cancel().catch(()=>{});return deny(status,headers);}
export async function onRequestGet({request,env}){try{
 const current=await getCurrentCustomerSession({env,request});if(!current?.customer_profile?.id)return deny(401);
 const owner=String(current.customer_profile.id),url=new URL(request.url),ref=url.pathname+url.search,p=parseGarageURL(ref,owner);if(!p||garageURL(p.key)!==ref)return deny(404);
 const h=serviceHeaders(env),r=await fetch(`${env.SUPABASE_URL}/rest/v1/customer_vehicle_media?select=id&customer_profile_id=eq.${encodeURIComponent(owner)}&vehicle_id=eq.${encodeURIComponent(p.vehicle)}&media_url=eq.${encodeURIComponent(ref)}&is_deleted=eq.false&limit=1`,{headers:h});
 if(!r.ok||!(await r.json()).length)return deny(404);if(!await assertGarageBucket(env,h))return deny(503);
 const range=request.headers.get('Range'),headers={...h};let requested=null;
 if(range!==null){requested=parseRange(range);if(!requested)return deny(416);headers.Range=range;}
 const stored=await fetch(objectURL(env,p.key),{headers,redirect:'error',cache:'no-store'});
 if(stored.status===416&&requested){
   const m=/^bytes \*\/(\d+)$/.exec(stored.headers.get('content-range')||'');
   const total=m?uint(m[1]):null;
   return rejectStored(stored,416,total!==null&&total<=limit?{'Content-Range':'bytes */'+total}:{});
 }
 if(![200,206].includes(stored.status)||stored.headers.get('content-type')?.split(';')[0]!==p.mime)return rejectStored(stored,404);
 if(stored.status===206&&!validPartial(stored,requested))return rejectStored(stored,502);
 if(stored.status===200&&(stored.headers.has('content-range')||(stored.headers.has('content-length')&&(uint(stored.headers.get('content-length'))===null||uint(stored.headers.get('content-length'))>limit))))return rejectStored(stored,502);
 const out=new Headers({'Content-Type':p.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"});
 for(const k of ['content-range','content-length','accept-ranges'])if(stored.headers.has(k))out.set(k,stored.headers.get(k));return new Response(stored.body,{status:stored.status,headers:out});
 }catch{return deny(503);}}
