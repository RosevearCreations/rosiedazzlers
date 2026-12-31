export const GARAGE_BUCKET='rosie-intake-private',GARAGE_ROUTE='/api/client/garage_media_v1111';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,formats={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/quicktime':'mov'};
export function garageKey(owner,vehicle,token,mime){if(![owner,vehicle,token].every(x=>uuid.test(x))||!formats[mime])throw Error('Invalid private media identity');return 'garage-v1111/'+owner+'/'+vehicle+'/'+token+'.'+formats[mime];}
export function garageURL(key){return GARAGE_ROUTE+'?key='+encodeURIComponent(key);}
export function parseGarageURL(value,owner,vehicle){try{const u=new URL(value,'https://garage.invalid');if(u.origin!=='https://garage.invalid'||u.pathname!==GARAGE_ROUTE||u.hash||u.searchParams.size!==1)return null;const key=u.searchParams.get('key'),m=/^garage-v1111\/([^/]+)\/([^/]+)\/([^/.]+)\.(jpg|png|webp|mp4|mov)$/.exec(key||'');if(!m||m[1]!==owner||(vehicle&&m[2]!==vehicle)||![m[1],m[2],m[3]].every(x=>uuid.test(x)))return null;return {key,vehicle:m[2],mime:Object.keys(formats).find(x=>formats[x]===m[4])};}catch{return null;}}
export function objectURL(env,key){return String(env.SUPABASE_URL).replace(/\/$/,'')+'/storage/v1/object/authenticated/'+GARAGE_BUCKET+'/'+key.split('/').map(encodeURIComponent).join('/');}
export async function assertGarageBucket(env,headers,mime=null,size=null){const r=await fetch(String(env.SUPABASE_URL).replace(/\/$/,'')+'/storage/v1/bucket/'+GARAGE_BUCKET,{headers});if(!r.ok)return false;const b=await r.json();return b.id===GARAGE_BUCKET&&b.public===false&&Array.isArray(b.allowed_mime_types)&&(!mime||b.allowed_mime_types.includes(mime))&&(!size||Number(b.file_size_limit)>=size);}

// Check an uploaded image's actual container prefix before creating a library
// record. Storage metadata and the client's MIME are insufficient alone.
export function garageImagePrefixMatches(bytes,mime){
 const at=(o,s)=>bytes.length>=o+s.length&&Array.from(s).every((c,i)=>bytes[o+i]===c.charCodeAt(0));
 if(mime==='image/jpeg')return bytes.length>=16&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[3]!==0&&bytes[3]!==216&&bytes[3]!==217;
 if(mime==='image/png')return bytes.length>=24&&[137,80,78,71,13,10,26,10,0,0,0,13].every((b,i)=>bytes[i]===b)&&at(12,'IHDR');
 if(mime==='image/webp')return bytes.length>=16&&at(0,'RIFF')&&at(8,'WEBP')&&['VP8 ','VP8L','VP8X'].some(s=>at(12,s));
 return false;
}
export async function verifyGarageImagePrefix(env,headers,parsed,size){
 if(!Number.isSafeInteger(size)||size<4||size>40*1024*1024)return false;
 const end=Math.min(size,32)-1;
 const response=await fetch(objectURL(env,parsed.key),{headers:{...headers,Range:'bytes=0-'+end},redirect:'error',cache:'no-store'});
 const reader=response.body?.getReader();
 if(!reader)return false;
 try{
   if(![200,206].includes(response.status)||response.headers.get('content-type')?.split(';')[0]!==parsed.mime)return false;
   if(response.status===206&&response.headers.get('content-range')!=='bytes 0-'+end+'/'+size)return false;
   if(response.status===200&&response.headers.has('content-length')&&Number(response.headers.get('content-length'))!==size)return false;
   const bytes=new Uint8Array(end+1);
   let offset=0;
   while(offset<bytes.length){
     const {value,done}=await reader.read();
     if(done)return false;
     const part=value.subarray(0,bytes.length-offset);
     bytes.set(part,offset);offset+=part.length;
   }
   return garageImagePrefixMatches(bytes,parsed.mime);
 }finally{await reader.cancel().catch(()=>{});}
}
