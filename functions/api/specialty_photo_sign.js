import {onRequestPost as sign} from './public_photo_estimate_upload_url.js';
import {privateBucket,bucket} from './_lib/specialty-photo.js';
import {validUuid907,validProof907} from './_lib/photo-quote-907.js';
const reply=(data,status)=>Response.json(data,{status,headers:{'Cache-Control':'private,no-store'}});
export async function onRequestPost({env,request}){
  const origin=new URL(request.url).origin;
  if(request.headers.get('origin')!==origin)return reply({ok:false},403);
  if(!/^application\/json\b/i.test(request.headers.get('content-type')||'')||
    Number(request.headers.get('content-length'))>512)return reply({ok:false},400);
  try{
    const raw=await request.text();
    if(raw.length>512)return reply({ok:false},400);
    const data=JSON.parse(raw);
    if(!validUuid907(data.request_id)||data.photo_consent!==true||!Number.isSafeInteger(data.size)||
      data.size<1||data.size>4194304)return reply({ok:false},400);
    if(!await privateBucket(env))return reply({ok:false},503);
    const res=await sign({env:{...env,PHOTO_ESTIMATE_BUCKET:bucket,PHOTO_ESTIMATE_PUBLIC_BASE_URL:'',
      JOB_MEDIA_PUBLIC_BASE_URL:'',SUPABASE_STORAGE_PUBLIC_BASE_URL:''},
      request:new Request(request.url,{method:'POST',headers:{origin,'Content-Type':'application/json'},
        body:JSON.stringify({filename:'specialty-'+data.request_id+'.jpg',content_type:'image/jpeg',file_size_bytes:data.size})})});
    const d=await res.json();
    if(!res.ok||!d.ok||d.bucket!==bucket||!validUuid907(d.intake_id)||!validProof907(d.upload_proof))throw Error();
    const url=new URL(d.upload_url);
    if(url.protocol!=='https:'||url.origin!==new URL(env.SUPABASE_URL).origin||!url.searchParams.get('token'))throw Error();
    if(url.pathname.startsWith('/object/upload/sign/'))url.pathname='/storage/v1'+url.pathname;
    if(url.pathname!=='/storage/v1/object/upload/sign/'+bucket+'/'+d.object_path)throw Error();
    return reply({ok:true,upload_url:url.href,intake_id:d.intake_id,proof:d.upload_proof},200);
  }catch{return reply({ok:false},503);}
}
