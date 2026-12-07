// V11.9 exact local staging contract. Validation only; no persistence or operational side effects.
export const DATASET_ID='RD-IMG-001-V11.7-DEMO';
const names=['2020 Hyundai Santa Fe','2018 Honda Civic','2022 Toyota RAV4','2021 Ford F-150','2024 Chevrolet Corvette Stingray C8','2023 Tesla Model Y','2019 Dodge Grand Caravan','2017 Mazda CX-5','2025 Tesla Model 3','2016 BMW 328i','2022 Jeep Wrangler Unlimited','2020 RAM 1500','2021 Kia Soul','2015 Toyota Corolla','2023 Honda CR-V','2019 Ford Escape','2024 GMC Sierra 1500','2020 Subaru Outback','2022 Volkswagen Golf GTI','2018 Chrysler Pacifica','2024 Porsche 911 Carrera','2021 Audi Q5','2020 Nissan Rogue','2025 Toyota Camry','2023 Ford Mustang Mach-E','2018 Chevrolet Silverado 1500','2022 Honda Odyssey','2024 Hyundai Elantra','2021 Kenworth T680','2015 Bayliner 185 Bowrider'];
const id=(type,n)=>'RD-'+type+String(n).padStart(3,'0');
const must=(v,m)=>{if(!v)throw new Error(m);};
const hash=/^[a-f0-9]{64}$/;
const idx=(rows,key,count,label)=>{
 must(Array.isArray(rows)&&rows.length===count,'Invalid '+label+' count');
 const m=new Map();for(const row of rows){must(row&&typeof row[key]==='string'&&!m.has(row[key]),'Invalid or duplicate '+label+' ID');m.set(row[key],row);}return m;
};
export function canonicalVehicle(n){
 const c=n<=12?Math.ceil(n/2):n-6;
 return {vehicle_id:id('V',n),customer_id:id('C',c),location_id:id('L',c),service_id:id('S',n),name:names[n-1]};
}
export function canonicalSlots(n){
 const ev=[6,9,25].includes(n),m=new Set();
 const add=(phase,views)=>{for(const view of views.split(' '))m.add(id('V',n)+'__'+phase+'__'+view);};
 if(n>=29){const v='back carpet dash dashboard_close front front_threequarter left rear_threequarter right seat_close seats_front trim wheel '+(n===29?'engine_close':'trunk');add('specialty_after',v);add('specialty_before',v);add('specialty_during','dash front left seats_front wheel');}
 else{
 add('garage','back dash front front_threequarter left rear_threequarter right seats_front trunk '+(n===5?'seat_close':'seats_rear')+' '+(ev?'frunk':'engine'));
 add('before','back dash front left right seats_front');
 add('during','back dash front left seats_front');
 for(const phase of ['detail_after','detail_before'])add(phase,'carpet dashboard_close seat_close trim wheel '+(ev?'ev_storage':'engine_close'));
 add('detail_during','carpet dashboard_close wheel');
 }return m;
}
export function validatePlan(d,s){
 must(d&&d.dataset_id===DATASET_ID&&d.synthetic===true&&d.publication==='private_demo_only','Wrong or non-private dataset');
 const p=d.import_policy||{};
 for(const k of ['private_demo_only','requires_isolated_demo_workspace','rejected_or_unreviewed_media_excluded','no_claim_of_actual_service','ready_media_only'])must(p[k]===true,'Missing safety policy '+k);
 for(const k of ['live_import_performed','notifications','billing','public_gallery','plate_and_reference_review_required'])must(p[k]===false,'Unsafe or incomplete policy '+k);
 const a=idx(d.accounts,'seed_id',24,'customer'),l=idx(d.locations,'seed_id',24,'location'),v=idx(d.vehicles,'seed_id',30,'vehicle'),h=idx(d.service_scenarios,'seed_id',30,'scenario');
 for(let i=1;i<=24;i++){
 const c=a.get(id('C',i)),loc=l.get(id('L',i));must(c&&loc,'Missing canonical customer/location');
 must(c.synthetic===true&&c.is_synthetic===true&&c.visibility==='private_demo'&&c.email===id('C',i).toLowerCase()+'@example.invalid'&&c.phone==null&&c.service_location_id===loc.seed_id,'Unsafe customer '+i);
 for(const k of ['login_enabled','marketing_opt_in','sms_opt_in','payment_enabled','send_notifications'])must(c[k]===false,'Enabled customer action '+k);
 must(loc.is_synthetic===true&&loc.visibility==='private_demo'&&loc.address==null,'Unsafe location '+i);
 }
 const allowed=new Set(),lookup=new Map();
 for(let i=1;i<=30;i++){
 const k=canonicalVehicle(i),x=v.get(k.vehicle_id),y=h.get(k.service_id);
 must(x&&x.is_synthetic===true&&x.account_id===k.customer_id&&x.location_id===k.location_id&&x.service_id===k.service_id&&x.vehicle_name===k.name,'Vehicle identity or relationship mismatch '+k.vehicle_id);
 must(x.contact_email===k.customer_id.toLowerCase()+'@example.invalid'&&x.contact_phone==null&&x.alternate_service_address==null,'Unsafe vehicle contact');
 for(const key of ['text_updates_opt_in','live_updates_opt_in','save_billing_on_file','auto_schedule_opt_in'])must(x[key]===false,'Enabled vehicle action '+key);
 must(y&&y.vehicle_id===k.vehicle_id&&y.account_id===k.customer_id&&y.synthetic===true&&y.visibility==='private_demo'&&y.price_cad===null&&y.payment_status==='not_applicable_demo'&&y.marketing_approved===false&&y.operational_evidence===false&&y.send_notification===false,'Unsafe service scenario '+k.service_id);
 lookup.set(k.vehicle_id,k);for(const z of canonicalSlots(i))allowed.add(z);
 }
 must(allowed.size===1102,'Canonical slot contract mismatch');
 const n=d.media_selection?.length;
 must(Number.isInteger(n)&&n>=30&&n<=1102,'Invalid selected count');
 must(s&&s.stage_complete===true&&s.private_demo_only===true&&s.live_import_performed===false&&s.file_errors===0&&s.ready_media===n&&s.staged_media===n&&s.customers===24&&s.locations===24&&s.vehicles_assets===30&&s.service_scenarios===30&&s.manifest_slots===1102,'Incomplete or mismatched staging summary');
 const slots=idx(d.slots,'slot_id',n,'slot'),media=idx(d.media_selection,'slot_id',n,'media'),counts=new Map(),seen=new Set(),files=[];
 for(const [slot,m] of media){
 const z=slots.get(slot),k=lookup.get(m.vehicle_id);
 must(allowed.has(slot)&&z&&k&&slot===m.vehicle_id+'__'+m.phase+'__'+m.view,'Unknown canonical media slot');
 must(m.customer_id===k.customer_id&&m.location_id===k.location_id&&m.service_id===k.service_id&&z.account_id===k.customer_id&&z.location_id===k.location_id&&z.service_id===k.service_id&&z.vehicle_id===m.vehicle_id&&z.phase===m.phase&&z.view===m.view,'Media relationship mismatch '+slot);
 must(m.synthetic===true&&m.public===false&&m.status==='verified_private_demo'&&m.owner_visual_acceptance===true&&m.plate_review_required===false&&m.reference_review_required===false,'Uncleared media '+slot);
 must(hash.test(m.sha256||'')&&!seen.has(m.sha256),'Invalid or duplicate image hash '+slot);seen.add(m.sha256);
 const path='photos/'+m.vehicle_id+'/'+slot+'.png';must(m.source_path===path,'Invalid media path '+slot);
 const dim=/^([1-9][0-9]{0,3})x([1-9][0-9]{0,3})$/.exec(m.dimensions||'');
 must(dim&&Number(dim[1])*Number(dim[2])<=16000000,'Invalid image dimensions '+slot);
 counts.set(k.vehicle_id,(counts.get(k.vehicle_id)||0)+1);
 files.push({slot_id:slot,vehicle_id:k.vehicle_id,path,sha256:m.sha256,width:Number(dim[1]),height:Number(dim[2])});
 }
 must(counts.size===30,'A vehicle has no ready images');
 return {dataset_id:DATASET_ID,customers:24,locations:24,vehicles:30,service_scenarios:30,ready_media:n,files,private_demo_only:true,validation_only:true};
}
export async function verifyPng(bytes,file){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
 must(b.length>=45&&b.length<=20*1024*1024,'Invalid PNG size');
 must([137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x),'Not a PNG');
 const dv=new DataView(b.buffer,b.byteOffset,b.byteLength);
 must(dv.getUint32(8)===13&&String.fromCharCode(...b.subarray(12,16))==='IHDR','Missing PNG header');
 must(dv.getUint32(16)===file.width&&dv.getUint32(20)===file.height,'PNG dimensions mismatch');
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
 must(digest===file.sha256,'PNG hash mismatch');
 return true;
}
