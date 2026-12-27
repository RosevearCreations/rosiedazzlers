// Build 573: whitelisted quote-first intake mapping into existing public_inquiry_leads.
import {WIZARD_OPTIONS_570} from "./quote-first-wizard-model-v570.js";
const allowed=(type,value)=>WIZARD_OPTIONS_570[type]?.some(x=>x.id===value)===true;
const clean=(v,max)=>String(v??"").replace(/[\u0000-\u001f\u007f<>]/g," ").replace(/\s+/g," ").trim().slice(0,max);
const UUID4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function normalizeQuoteFirstRequest573(input){
  if(!input||typeof input!=="object"||Array.isArray(input))return {ok:false,error:"Invalid request."};
  const id=clean(input.request_id,60);
  if(!UUID4.test(id))return {ok:false,error:"Refresh the request before submitting."};
  if(input.waitlist===true)return normalizeWaitlist1117(input,id);
  if(input.asset_type!==undefined)return normalizeSpecialty1116(input,id);
  const vehicle=clean(input.vehicle,30),goal=clean(input.goal,30),condition=clean(input.condition,30);
  if(!allowed("vehicle",vehicle)||!allowed("goal",goal)||!allowed("condition",condition))
    return {ok:false,error:"Complete your vehicle, goal and condition selections."};
  const extras=Array.isArray(input.extras)?input.extras:[];
  if(extras.length>5||extras.some(x=>!allowed("extras",x))||new Set(extras).size!==extras.length)
    return {ok:false,error:"Invalid additional concerns."};
  const full_name=clean(input.full_name,180),email=clean(input.email,220).toLowerCase(),
    phone=clean(input.phone,50),service_area=clean(input.service_area,120),notes=clean(input.notes,450);
  if(full_name.length<2||full_name.length>180)return {ok:false,error:"Please enter your name."};
  if(!email&&!phone)return {ok:false,error:"Email or telephone is required."};
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return {ok:false,error:"Please check your email address."};
  if(phone&&!/^[+0-9() .-]{7,50}$/.test(phone))return {ok:false,error:"Please check your telephone number."};
  if(input.contact_consent!==true)return {ok:false,error:"Please agree to be contacted about this inquiry."};
  const msg=[
    "Quote-first request (not a quote or booking)",
    "Request reference: "+id,
    "Vehicle: "+vehicle,"Goal: "+goal,"Condition: "+condition,
    "Additional concerns: "+(extras.join(", ")||"none"),
    "Area: "+(service_area||"not specified"),
    "Additional details: "+(notes||"none"),
    "Contact consent: inquiry response only; not marketing"
  ].join("\n");
  return {ok:true,request_id:id,payload:{
    id,topic:"general",full_name,email:email||null,phone:phone||null,
    service_area:service_area||null,vehicle_count:1,preferred_cadence:null,
    source_path:"/preview/quote-first/",message:msg,photo_estimate_links:[],status:"new"
  }};
}
export function sameQuoteFirstRequest573(existing,payload){
  return Boolean(existing&&existing.id===payload.id&&existing.message===payload.message
    &&existing.full_name===payload.full_name&&existing.email===payload.email
    &&existing.phone===payload.phone&&existing.service_area===payload.service_area
    &&existing.source_path===payload.source_path);
}

const specialtyTypes1116=Object.freeze({marine:'Marine — out of water',semi_truck:'Commercial semi-truck',aircraft:'Private aircraft'});
function normalizeSpecialty1116(input,id){
 const type=input.asset_type;
 if(typeof type!=='string'||!Object.hasOwn(specialtyTypes1116,type))return {ok:false,error:'Select a supported specialty asset.'};
 const required=['dimensions','material','requested_work','asset_condition','service_area','site_access','utilities'];
 const vals={};
 for(const k of required){if(typeof input[k]!=='string'||!clean(input[k],200))return {ok:false,error:'Complete asset dimensions, material, work, condition, location, access and utilities.'};vals[k]=clean(input[k],200);}
 if(type==='marine'&&input.out_of_water!==true)return {ok:false,error:'Marine requests require the boat to be out of water.'};
 if(type==='aircraft'&&input.aircraft_review_ack!==true)return {ok:false,error:'Aircraft requests require acknowledgment of staff safety and approved scope review.'};
 if(input.contact_consent!==true)return {ok:false,error:'Inquiry contact permission is required.'};
 const full_name=clean(input.full_name,180),email=clean(input.email,220).toLowerCase(),phone=clean(input.phone,50);
 if(full_name.length<2||(!email&&!phone)||email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||phone&&(!/^[+0-9() .-]{7,50}$/.test(phone)||phone.replace(/\D/g,'').length<7))return {ok:false,error:'Enter a valid name and email or telephone.'};
 const photos=input.photos_available===true?'Private photo review requested; arrange approved private upload with staff. No photos attached here.':'No photos attached.';
 const message=['Specialty quote-first inquiry (not a quote or booking)','Asset: '+specialtyTypes1116[type],...required.map(k=>k.replaceAll('_',' ')+': '+vals[k]),type==='marine'?'Customer confirms out of water; staff verifies safe access.':'',type==='aircraft'?'Staff must verify training, insurance, operator/airport permission, approved products and procedures before offering work.':'',photos,'Contact consent: inquiry response only; not marketing','Staff must confirm scope, capacity, duration and price. No booking or payment authorized.'].filter(Boolean).join('\n');
 return {ok:true,request_id:id,payload:{id,topic:'general',full_name,email:email||null,phone:phone||null,service_area:vals.service_area,vehicle_count:1,preferred_cadence:null,source_path:'/specialty-detailing/',message,photo_estimate_links:[],status:'new'}};
}

function normalizeWaitlist1117(input,id){
 const date=input.preferred_date,slot=input.preferred_slot,area=clean(input.service_area,120),full_name=clean(input.full_name,180),email=clean(input.email,220).toLowerCase(),phone=clean(input.phone,50),notes=clean(input.notes,450);
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||!['AM','PM','FULL','ANY'].includes(slot)||!area)return {ok:false,error:'Choose a valid preferred date, time and service area.'};
 if(full_name.length<2||(!email&&!phone)||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))||(phone&&!/^[+0-9() .-]{7,50}$/.test(phone))||input.contact_consent!==true)return {ok:false,error:'Valid contact details and inquiry consent are required.'};
 const message=['Waitlist staff-review request (no booking or hold)','Preferred date: '+date,'Preferred slot: '+slot,'Service area: '+area,'Notes: '+(notes||'none'),'Explicit permission to contact about this request only; no automatic notifications or marketing.'].join('\n');
 return {ok:true,request_id:id,payload:{id,topic:'general',full_name,email:email||null,phone:phone||null,service_area:area,vehicle_count:1,preferred_cadence:null,source_path:'/booking-waitlist/',message,photo_estimate_links:[],status:'new'}};
}
