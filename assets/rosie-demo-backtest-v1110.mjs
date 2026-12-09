// Deterministic private demo fixtures. Never submit to operational booking/payment APIs.
import {canonicalVehicle} from './rosie-demo-import-v119.mjs';
export const AS_OF='2026-12-08';
const day=86400000;
const date=(offset)=>new Date(Date.parse(AS_OF+'T00:00:00Z')+offset*day).toISOString().slice(0,10);
const meter=(x)=>Number.isSafeInteger(x)&&x>=0?x:null;
const safe={synthetic:true,operational_evidence:false,send_notifications:false,payment_enabled:false};
export function createBacktestFixtures(vehicles=[]){
 const source=new Map(vehicles.map(v=>[v.seed_id,v])), profiles=[], history=[], bookings=[];
 for(let i=1;i<=30;i++){
  const k=canonicalVehicle(i),v=source.get(k.vehicle_id)||{},year=Number(k.name.slice(0,4)),age=2026-year;
  const unit=i===30?'engine_hours':'km';
  const supplied=i===30?meter(v.engine_hours):meter(v.mileage_km)??meter(v.odometer_km);
  const current=supplied??(i===30?180+age*34:i===29?38000+age*82000:age*(11500+(i%7)*1800)+i*431);
  const interval=i===30?180:i===29?30:60+(i%4)*30;
  profiles.push({...safe,vehicle_id:k.vehicle_id,customer_id:k.customer_id,location_id:k.location_id,model_year:year,vehicle_name:k.name,age_years:age,as_of:AS_OF,meter_unit:unit,meter_value:current,meter_source:supplied===null?'generated_demo_fixture':'supplied_demo_metadata',colour:v.colour??v.color??['white','black','silver','grey','blue','red'][i%6],colour_source:v.colour!=null||v.color!=null?'supplied_demo_metadata':'generated_demo_fixture_verify_against_photo',usage:i===30?'seasonal recreation':i===29?'commercial highway':['commuting','family use','recreation','mixed personal use'][i%4],condition:['fair','good','very good'][i%3],maintenance_interval_days:interval,next_maintenance_date:date(interval-5)});
  const tasks=i===30?['storage inspection','spring prep quote','hull wash','interior clean','upholstery care','protective treatment','seasonal inspection','winterization clean']:i===29?['fleet inspection','cab detail quote','exterior wash','cab clean','wheel and trim','protective treatment','fleet inspection','maintenance wash']:['condition inspection','complete detail quote','maintenance wash','interior detail','paint and trim care','protective treatment','seasonal inspection','follow-up detail'];
  for(let j=0;j<8;j++){
   const state=j===1&&i%4===0?'quote_declined':j===4&&i%5===0?'cancelled':'completed';
   history.push({...safe,id:k.vehicle_id+'-H'+(j+1),vehicle_id:k.vehicle_id,customer_id:k.customer_id,location_id:k.location_id,date:date(-((7-j)*43+5+i%11)),meter_unit:unit,meter_value:Math.max(0,current-(8-j)*(i===30?9:i===29?2800:530+(i%6)*85)),service:tasks[j],state,simulated_total_cents:state==='completed'?(i===29?18000:i===30?13500:8500)+j*1250+(i%5)*700:0,detailer_id:'DEMO-DETAILER-'+String(1+(i+j)%4).padStart(2,'0'),notes:'Fictional training history; not original service evidence',invoice_status:state==='completed'?(j%4===0?'simulated_outstanding':'simulated_paid'):'not_applicable',simulated_payment_cents:state==='completed'&&j%4!==0?(i===29?18000:i===30?13500:8500)+j*1250+(i%5)*700:0});
  }
  const specialty=i>=29;
  const addons=specialty?(i===29?['cab interior','wheel cleaning']:['upholstery care','hull protection']):i%3===0?['interior protection','odour treatment']:i%3===1?['wax']:['wheel cleaning','trim protection'];
  const base={...safe,vehicle_id:k.vehicle_id,customer_id:k.customer_id,location_id:k.location_id,package:specialty?'specialty quote':i%3===0?'complete detail':i%3===1?'premium wash':'interior detail',add_ons:addons};
  bookings.push({...base,id:k.vehicle_id+'-B1',scenario:specialty?'quote_first':'standard_booking',date:date(2+i),start:'09:00',duration_minutes:240,expected:specialty?'staff_quote_required':'confirm_if_capacity_available'});
  bookings.push({...base,id:k.vehicle_id+'-B2',scenario:'cancellation',date:date(40+i),start:'09:00',duration_minutes:240,expected:'cancel_and_release_capacity_no_real_refund'});
  bookings.push({...base,id:k.vehicle_id+'-B3',scenario:'maintenance_follow_up',date:date(interval-5),start:'13:00',duration_minutes:120,expected:'review_due_service_no_auto_send'});
 }
 const a=bookings.find(b=>b.id==='RD-V001-B1'), b=bookings.find(b=>b.id==='RD-V002-B1');
 const scenarios=[
 {...a,id:'CASE-CONFLICT-BASE',scenario:'capacity_baseline',resource:'DEMO-DETAILER-01',expected:'confirm_first'},
 {...b,id:'CASE-CONFLICT-OVERLAP',scenario:'overlapping_booking',resource:'DEMO-DETAILER-01',date:a.date,start:'10:00',expected:'reject_overlap'},
 {...a,id:'CASE-RESCHEDULE',scenario:'reschedule',replacement_date:date(90),expected:'release_old_slot_reserve_new_slot'},
 {...a,id:'CASE-ADDON-CAPACITY',scenario:'add_on_duration_conflict',add_ons:['interior protection','odour treatment','paint protection'],extra_minutes:240,expected:'recalculate_duration_price_and_capacity'},
 {...a,id:'CASE-WEATHER',scenario:'weather_cancellation',expected:'release_capacity_offer_reschedule'},
 {...a,id:'CASE-MISSING-UTILITIES',scenario:'missing_water_or_power',water_available:false,power_available:false,expected:'request_review_no_confirmation'},
 {...a,id:'CASE-DUPLICATE',scenario:'duplicate_submission',idempotency_key:'DEMO-RETRY-1',expected:'one_booking_only'},
 {...a,id:'CASE-PAYMENT',scenario:'simulated_deposit_failure',expected:'no_paid_status_release_expired_hold'}
 ];
 return {synthetic:true,private_demo_only:true,as_of:AS_OF,profiles,history,bookings,scenarios};
}
