import {normalizedReceipts907,sha256Receipt907,validOriginalUpload907} from './photo-quote-907.js';

export const bucket='rosie-intake-private';
const base=env=>env.SUPABASE_URL.replace(/\/+$/,'');
const headers=env=>({apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY});
export const photoEnabled=env=>env?.SPECIALTY_PRIVATE_PHOTO_ENABLED==='true'&&
  env.PUBLIC_PHOTO_ESTIMATE_UPLOADS_ENABLED==='true'&&env.QUOTE_FIRST_INTAKE_ENABLED==='true'&&
  !!(env.SUPABASE_URL&&env.SUPABASE_SERVICE_ROLE_KEY&&env.QUOTE_FIRST_TURNSTILE_SECRET&&env.QUOTE_FIRST_TURNSTILE_SITE_KEY);

export async function privateBucket(env){
  if(!photoEnabled(env))return false;
  const res=await fetch(base(env)+'/storage/v1/bucket/'+bucket,{headers:headers(env),cache:'no-store',redirect:'error'});
  if(!res.ok)return false;
  const meta=await res.json();
  return meta.id===bucket&&meta.public===false;
}

export async function verifyPhoto(env,receipt,id){
  if(!normalizedReceipts907([receipt])||!await privateBucket(env))return null;
  const digest=await sha256Receipt907(receipt.proof);
  const url=base(env)+'/rest/v1/photo_estimate_uploads?intake_id=eq.'+receipt.intake_id;
  const fields='intake_id,upload_proof_hash,created_at,verified_at,status,lead_id,booking_id,bucket,object_path,content_type,privacy_status,file_size_bytes';
  const lookup=await fetch(url+'&select='+fields,{headers:headers(env),cache:'no-store',redirect:'error'});
  if(!lookup.ok)throw Error();
  const rows=await lookup.json();
  const row=rows?.[0];
  if(rows?.length!==1||!row||row.upload_proof_hash!==digest||row.bucket!==bucket||
    row.content_type!=='image/jpeg'||row.privacy_status!=='pending_review'||
    !Number.isSafeInteger(row.file_size_bytes)||row.file_size_bytes<1||row.file_size_bytes>4194304||
    (row.lead_id&&row.lead_id!==id)||!validOriginalUpload907({...row,lead_id:null},receipt)||
    !/^photo-estimates\/[A-Za-z0-9_-]+\.jpg$/.test(row.object_path)||
    !row.object_path.endsWith('_'+receipt.intake_id+'_specialty-'+id+'.jpg'))return null;
  const head=await fetch(base(env)+'/storage/v1/object/authenticated/'+bucket+'/'+row.object_path,
    {method:'HEAD',headers:headers(env),cache:'no-store',redirect:'error'});
  if(!head.ok||head.headers.get('content-type')!=='image/jpeg'||
    Number(head.headers.get('content-length'))!==row.file_size_bytes)return null;

  // Only the original unclaimed upload can transition. Repeat submissions recheck the same binding.
  return async()=>{
    if(row.lead_id===id)return true;
    const patch=await fetch(url+'&select=intake_id,lead_id&lead_id=is.null&booking_id=is.null&status=eq.uploaded'+
      '&privacy_status=eq.pending_review&bucket=eq.'+bucket+'&upload_proof_hash=eq.'+digest+
      '&object_path=eq.'+encodeURIComponent(row.object_path),{
      method:'PATCH',redirect:'error',headers:{...headers(env),'Content-Type':'application/json',Prefer:'return=representation'},
      body:JSON.stringify({lead_id:id,linked_at:new Date().toISOString(),privacy_note:'Specialty inquiry only. Private staff review consent. No publication.'})
    });
    if(!patch.ok)return false;
    const saved=await patch.json();
    return saved?.length===1&&saved[0].intake_id===receipt.intake_id&&saved[0].lead_id===id;
  };
}
