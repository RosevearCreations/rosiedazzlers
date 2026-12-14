// Build 941 draft foundation: private local photo custody only. No network or replay.
// Callers must supply the current authenticated actor and selected booking, and purge
// on sign-out. An explicit recovery passphrase is not persisted with the ciphertext.
const MAX_BYTES=20*1024*1024;
const TTL=24*60*60*1000;
const DB='rosie-private-original-941', STORE='originals', CONTROL='control';
export const CUSTODY_INVALIDATED941='rosie-originals-invalidated-941';
const encoder=new TextEncoder(), decoder=new TextDecoder();
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const stages=new Set(['arrival','pre_existing','during','final','issue','general']);
const views=new Set(['footwell','seat_bolster','cargo','other','front','rear','driver_side','passenger_side','dashboard','wheel','damage_detail']);
const retention=new Set(['temporary_90_days','standard_365_days','permanent_proof','legal_hold']);
const keyFor=(staff,booking)=>{
  if(!uuid.test(staff)||!uuid.test(booking))throw Error('Verified staff and booking identities required.');
  return staff.toLowerCase()+':'+booking.toLowerCase();
};
const bytesOf=v=>new Uint8Array(v);
const hex=v=>Array.from(bytesOf(v),x=>x.toString(16).padStart(2,'0')).join('');
async function key(passphrase,salt){
  if(typeof passphrase!=='string'||passphrase.length<12||passphrase.length>256)throw Error('Use a private recovery passphrase of at least 12 characters.');
  const base=await crypto.subtle.importKey('raw',encoder.encode(passphrase),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function details(meta,now){
  const m=meta||{},p=m.privacy_review||{},c=m.capture_details||{};
  if(!stages.has(m.stage)||!retention.has(m.retention_policy)||typeof m.caption!=='string'||m.caption.length>1000||
    p.faces_plates_addresses_checked!==true||!['clear','sensitive_private'].includes(p.finding))
    throw Error('Complete the original capture and privacy details first.');
  if(c.captured_at!=null&&(!Number.isFinite(Date.parse(c.captured_at))||Date.parse(c.captured_at)>now||
    new Date(c.captured_at).toISOString()!==c.captured_at))throw Error('Invalid capture time.');
  if(c.viewpoint!=null&&!views.has(c.viewpoint))throw Error('Invalid viewpoint.');
  if(!uuid.test(m.consent_receipt_id||'')||typeof m.consent_revision!=='string'||!Number.isFinite(Date.parse(m.consent_revision)))throw Error('Verified original consent required.');
  return {stage:m.stage,caption:m.caption,retention_policy:m.retention_policy,
    capture_details:{captured_at:c.captured_at??null,viewpoint:c.viewpoint??null},
    privacy_review:{faces_plates_addresses_checked:true,finding:p.finding},
    consent_receipt_id:m.consent_receipt_id,consent_revision:m.consent_revision};
}
export function consentMatches941(metadata,receipt){
  return !!metadata&&!!receipt&&uuid.test(receipt.id||'')&&receipt.photo_consent==='internal_job_evidence'&&
    typeof receipt.intake_revision==='string'&&Number.isFinite(Date.parse(receipt.intake_revision))&&
    metadata.consent_receipt_id===receipt.id&&metadata.consent_revision===receipt.intake_revision;
}
const aad=({scope,created_at,expires_at})=>encoder.encode(JSON.stringify([1,scope,created_at,expires_at]));
export async function sealOriginal941({staff,booking,file,metadata,passphrase,now=Date.now()}){
  const scope=keyFor(staff,booking), created_at=now, expires_at=now+TTL;
  if(!file||!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type)||!file.size||file.size>MAX_BYTES||
    typeof file.name!=='string'||!file.name||file.name.length>255)throw Error('Select an original photo of up to 20 MiB.');
  const safe=details(metadata,now);
  const original=await file.arrayBuffer(), hash=hex(await crypto.subtle.digest('SHA-256',original));
  const salt=crypto.getRandomValues(new Uint8Array(16)), meta_iv=crypto.getRandomValues(new Uint8Array(12)), file_iv=crypto.getRandomValues(new Uint8Array(12));
  const record={scope,created_at,expires_at,salt,meta_iv,file_iv};
  const k=await key(passphrase,salt);
  record.metadata=await crypto.subtle.encrypt({name:'AES-GCM',iv:meta_iv,additionalData:aad(record)},k,
    encoder.encode(JSON.stringify({...safe,filename:file.name,content_type:file.type,file_size_bytes:file.size,original_sha256:hash})));
  record.original=await crypto.subtle.encrypt({name:'AES-GCM',iv:file_iv,additionalData:aad(record)},k,original);
  return record;
}
export async function openOriginal941({staff,booking,record,passphrase,now=Date.now()}){
  const scope=keyFor(staff,booking);
  if(!record||record.scope!==scope||!Number.isFinite(record.created_at)||record.expires_at!==record.created_at+TTL||
     now<record.created_at||now>=record.expires_at)throw Error('No current original in this staff and booking scope.');
  if(record.original?.byteLength>MAX_BYTES+16||record.metadata?.byteLength>8192)throw Error('Invalid local original.');
  const k=await key(passphrase,record.salt);
  const metadata=JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:record.meta_iv,additionalData:aad(record)},k,record.metadata)));
  details(metadata,record.created_at);
  const original=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.file_iv,additionalData:aad(record)},k,record.original);
  if(original.byteLength!==metadata.file_size_bytes||hex(await crypto.subtle.digest('SHA-256',original))!==metadata.original_sha256)throw Error('Original verification failed.');
  return {metadata,expires_at:record.expires_at,file:new File([original],metadata.filename,{type:metadata.content_type})};
}
function database(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB,2);
    req.onupgradeneeded=()=>{
      if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:'scope'});
      if(!req.result.objectStoreNames.contains(CONTROL))req.result.createObjectStore(CONTROL);
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('Local original storage is blocked.'));
  });
}
async function transaction(mode,work){
  const db=await database();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction([STORE,CONTROL],mode),store=tx.objectStore(STORE),control=tx.objectStore(CONTROL);
    let value;
    tx.oncomplete=()=>resolve(value);
    tx.onabort=()=>reject(tx.error||Error('Local original storage transaction aborted.'));
    tx.onerror=()=>reject(tx.error||Error('Local original storage failed.'));
    work(store,v=>{value=v;},control);
  });}finally{db.close();}
}
async function generation941(){
  return transaction('readonly',(store,done,control)=>{const req=control.get('generation');req.onsuccess=()=>done(req.result??0);});
}
export async function retainOriginal941(input){
  const generation=await generation941();
  const record=await sealOriginal941(input);
  const current=()=>typeof input.isCurrent!=='function'||input.isCurrent()===true;
  if(!current())throw Error('Staff or job context changed; original not retained.');
  // add rather than put: never silently replace an unresolved original.
  // Enforce a browser-wide bound atomically, including simultaneous tabs.
  // Expired entries are removed in the same transaction before counting.
  await transaction('readwrite',(store,done,control)=>{
    const guard=control.get('generation');
    guard.onsuccess=()=>{
    if((guard.result??0)!==generation||!current()){store.transaction.abort();return;}
    let count=0;
    const req=store.openCursor();
    req.onsuccess=()=>{
      const cursor=req.result;
      if(cursor){
        if(!Number.isFinite(cursor.value.expires_at)||cursor.value.expires_at<=record.created_at)cursor.delete();
        else count++;
        cursor.continue();
        return;
      }
      if(count>=4||!current()){store.transaction.abort();return;}
      store.add(record);
    };
    };
  });
  return {expires_at:record.expires_at};
}
export async function recoverOriginal941(input){
  const scope=keyFor(input.staff,input.booking),generation=await generation941();
  await expireOriginals941(input.now??Date.now());
  const record=await transaction('readonly',(store,done)=>{const req=store.get(scope);req.onsuccess=()=>done(req.result);});
  const opened=await openOriginal941({...input,record});
  if(await generation941()!==generation||(typeof input.isCurrent==='function'&&!input.isCurrent()))throw Error('Staff or job context changed; original not recovered.');
  return opened;
}
export async function discardOriginal941(staff,booking){
  const scope=keyFor(staff,booking);
  return transaction('readwrite',store=>store.delete(scope));
}
export async function expireOriginals941(now=Date.now()){
  return transaction('readwrite',store=>{
    const req=store.openCursor();
    req.onsuccess=()=>{const cursor=req.result;if(!cursor)return;
      if(!Number.isFinite(cursor.value.expires_at)||cursor.value.expires_at<=now)cursor.delete();
      cursor.continue();
    };
  });
}
// Sign-out should purge all local photo custody on this browser, not just active booking.
export async function purgeOriginals941(){
  return transaction('readwrite',(store,done,control)=>{
    const req=control.get('generation');
    req.onsuccess=()=>{control.put((req.result??0)+1,'generation');store.clear();};
  });
}

// V11.25: status is metadata only; no decrypt, provider call or replay.
export function draftStatus1125(record,now=Date.now()){
 if(!record||!Number.isFinite(record.created_at)||record.expires_at!==record.created_at+TTL||now<record.created_at||now>=record.expires_at)return {available:false,expires_at:null};
 return {available:true,expires_at:record.expires_at};
}
export async function inspectOriginal1125({staff,booking,now=Date.now(),isCurrent}){
 const scope=keyFor(staff,booking),generation=await generation941();
 await expireOriginals941(now);
 const record=await transaction('readonly',(store,done)=>{const req=store.get(scope);req.onsuccess=()=>done(req.result);});
 if(await generation941()!==generation||(typeof isCurrent==='function'&&!isCurrent()))throw Error('Staff or job context changed; local status unavailable.');
 return draftStatus1125(record,now);
}
