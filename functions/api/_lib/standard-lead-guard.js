import {serviceHeaders,isUuid} from './staff-auth.js';

// A missing lead is allowed only for an independently created booking quote.
export async function ordinaryLead(env,id){
  if(id===null||id===undefined)return true;
  if(!isUuid(id))return false;
  const res=await fetch(`${env.SUPABASE_URL}/rest/v1/public_inquiry_leads?select=id,source_path&id=eq.${encodeURIComponent(id)}&limit=2`,{
    cache:'no-store',redirect:'error',headers:serviceHeaders(env)});
  if(!res.ok)return false;
  const rows=await res.json();
  return Array.isArray(rows)&&rows.length===1&&rows[0].id===id&&rows[0].source_path!=="/specialty-detailing/";
}
