// HEIC conversion uses a pinned, same-origin decoder; never sends source files to an external service.
export const MAX_BYTES=25*1024*1024, MAX_PIXELS=48_000_000;
const brands=new Set(['heic','heix','hevc','hevx','heim','heis','hevm','hevs','mif1','msf1']);
const four=(v,o)=>String.fromCharCode(v.getUint8(o),v.getUint8(o+1),v.getUint8(o+2),v.getUint8(o+3));
const hint=f=>/\.hei[cf]$/i.test(f.name||'')||/^image\/hei[cf](-sequence)?$/i.test(f.type||'');
export function inspectHeif(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let tags=[],dims=[],count=0;
 function scan(start,end,depth){
 if(depth>5)throw Error('HEIF nesting too deep');
 for(let o=start;o<end;){if(++count>20000||end-o<8)throw Error('Invalid HEIF box');
 let n=v.getUint32(o),header=8;const kind=four(v,o+4);
 if(n===1){if(end-o<16)throw Error('Invalid HEIF box');const z=v.getBigUint64(o+8);if(z>BigInt(end-o))throw Error('Invalid HEIF length');n=Number(z);header=16;}
 if(!n)n=end-o;if(n<header||n>end-o)throw Error('Invalid HEIF length');const p=o+header,e=o+n;
 if(kind==='ftyp'&&depth===0){if(e-p<8||(e-p)%4)throw Error('Invalid HEIF type');tags.push(four(v,p));for(let i=p+8;i<e;i+=4)tags.push(four(v,i));}
 if(kind==='ispe'){if(e-p<12)throw Error('Invalid HEIF dimensions');const w=v.getUint32(p+4),h=v.getUint32(p+8);if(!w||!h||w>12000||h>12000||w*h>MAX_PIXELS)throw Error('Photo dimensions exceed safe limits');dims.push([w,h]);}
 if(['meta','iprp','ipco'].includes(kind)){const q=p+(kind==='meta'?4:0);if(q>e)throw Error('Invalid HEIF metadata');scan(q,e,depth+1);}o=e;
 }}
 scan(0,v.byteLength,0);if(tags.some(b=>['avif','avis'].includes(b))||!tags.some(b=>brands.has(b))||!dims.length)throw Error('Not a supported HEIC/HEIF photo');return dims;
}
async function encode(bitmap){try{const w=bitmap.width,h=bitmap.height;if(!w||!h||w*h>MAX_PIXELS||w>12000||h>12000)throw Error('Photo exceeds safe dimensions');const scale=Math.min(1,4096/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.round(w*scale);c.height=Math.round(h*scale);try{const x=c.getContext('2d');if(!x)throw Error('Canvas unavailable');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(bitmap,0,0,c.width,c.height);return await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('JPEG encoding failed')),'image/jpeg',0.9));}finally{c.width=c.height=1;}}finally{bitmap.close?.();}}
async function convert(file,{native=async f=>createImageBitmap(f,{imageOrientation:'from-image'}),fallback=async f=>{const {heicTo}=await import('./vendor/heic-to-1.6.7.mjs');return heicTo({blob:f,type:'bitmap'});},jpeg=encode}={}){
 const h=new Uint8Array(await file.slice(0,64).arrayBuffer());const header=h.length>=12&&String.fromCharCode(...h.slice(4,8))==='ftyp'&&Array.from({length:Math.floor((h.length-8)/4)},(_,i)=>String.fromCharCode(...h.slice(8+4*i,12+4*i))).some(x=>brands.has(x));
 if(!hint(file)&&!header)return file;if(!file.size||file.size>MAX_BYTES)throw Error('HEIC/HEIF photos must be under 25 MB.');inspectHeif(new Uint8Array(await file.arrayBuffer()));
 let b;try{b=await native(file);}catch{try{b=await fallback(file);}catch{throw Error('Could not decode this HEIC/HEIF photo. Try a different photo or export as JPEG.');}}
 const result=await jpeg(b),sig=new Uint8Array(await result.slice(0,3).arrayBuffer());if(result.type!=='image/jpeg'||sig[0]!==255||sig[1]!==216||sig[2]!==255||result.size>MAX_BYTES)throw Error('Invalid converted JPEG');return new File([result],(file.name||'garage-photo').replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg',lastModified:file.lastModified});
}
const cache=new WeakMap();export function prepareGarageFile(file,deps){if(deps)return convert(file,deps);if(!cache.has(file)){const p=convert(file);cache.set(file,p);p.catch(()=>cache.delete(file));}return cache.get(file);}
