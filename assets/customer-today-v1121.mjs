// V11.21 — read-only Customer Today, using account-owned dashboard and request snapshots.
import { preparationCandidates810 } from './customer-visit-preparation-v810.mjs';
import { torontoToday809 } from './customer-booking-self-service-v809.mjs';
export function customerToday11121(dashboard,requests,today=torontoToday809()){
 if(dashboard?.ok!==true||dashboard?.authenticated!==true||!dashboard.customer?.id)return {kind:'unavailable'};
 const next=preparationCandidates810(dashboard.bookings,requests,today)[0];
 if(!next)return {kind:'empty',href:'/book',action:'Explore booking'};
 const source=dashboard.bookings.find(row=>row.id===next.id);
 const vehicle=(Array.isArray(dashboard.vehicles)?dashboard.vehicles:[]).find(v=>v.id===source.customer_vehicle_id);
 const vehicleLabel=vehicle?[vehicle.vehicle_name,vehicle.year,vehicle.make,vehicle.model].filter(Boolean).join(' · '):source.vehicle_size||'Vehicle details not available';
 const address=typeof source.service_address==='string'&&source.service_address.trim()?source.service_address.trim():null;
 const needsReview=!!next.request||!next.confirmed||!address;
 return {kind:'appointment',id:next.id,date:next.service_date,slot:next.start_slot||'Exact time not on file',service:next.package_code||'Detailing',vehicle:vehicleLabel,address,status:next.request?'Change requested — original appointment remains on record':next.label,href:next.request?'#build742RequestHistory':needsReview?'/contact':'#build810Preparation',action:next.request?'Review change request':needsReview?'Confirm details with Rosie':'Prepare for appointment'};
}
export function renderCustomerToday11121(model){
 if(typeof document==='undefined')return;
 const status=document.getElementById('today11121Status'), details=document.getElementById('today11121Details'), link=document.getElementById('today11121Action');
 if(!status||!details||!link)return;
 details.replaceChildren(); link.hidden=true; link.removeAttribute('href');
 status.textContent=model.kind==='unavailable'?'Sign in and load your current appointment history.':model.kind==='empty'?'No upcoming appointment is recorded.':model.status;
 if(model.kind==='appointment'){
  for(const [label,value] of [['Date',model.date],['Time / slot',model.slot],['Service',model.service],['Vehicle',model.vehicle],['Recorded service address',model.address||'Not available — contact Rosie to confirm'],['Preparation','Check safe driveway or permitted parking, site access, and water/power arrangements or restrictions. Rosie brings standard detailing water and power.']]){
   const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;details.append(dt,dd);
  }
 }
 if(model.href){link.href=model.href;link.textContent=model.action;link.hidden=false;}
}
