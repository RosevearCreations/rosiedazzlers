import {isRepeatableBooking,rebookHref} from './customer-rebook-v285.js';

function torontoDay(now){
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}

export function upkeep1131(data,now=new Date()){
  const booking=data?.booking, summary=data?.completed_job_summary;
  if(!booking?.id || summary?.customer_visible!==true || summary.booking_id!==booking.id)return null;
  const stage=String(booking.current_workflow_stage||booking.job_status||booking.status).toLowerCase();
  if(!['completed','awaiting_payment'].includes(stage) ||
     /cancel|void|refund|failed|declin/i.test([booking.status,booking.job_status].join(' ')))return null;
  const day=booking.service_date,today=torontoDay(now);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>today)return null;
  const when=new Date(day+'T00:00:00Z');
  if(!Number.isFinite(+when)||when.toISOString().slice(0,10)!==day)return null;
  const items=summary.maintenance_recommendations;
  const intervals=Array.isArray(items)?items.filter(x=>x?.decision!=='declined')
    .map(x=>x?.interval_days).filter(n=>Number.isSafeInteger(n)&&n>0&&n<=3650):[];
  let due=null;
  if(intervals.length){
    when.setUTCDate(when.getUTCDate()+Math.min(...intervals));
    due=when.toISOString().slice(0,10);
  }
  const href=day<today&&isRepeatableBooking(booking)&&/^[a-z0-9_-]{1,120}$/i.test(booking.package_code||'')
    ?rebookHref(booking):null;
  return {due,dueNow:!!due&&due<=today,href};
}

export function showUpkeep1131(root,data){
  root.replaceChildren();
  root.hidden=true;
  const plan=upkeep1131(data);
  if(!plan)return;
  function add(tag,text){
    const node=document.createElement(tag);
    node.textContent=text;
    root.append(node);
    return node;
  }
  add('h3','Your next detail');
  add('p',plan.due?(plan.dueNow?'Service is due. Suggested return date was ':'Suggested return date is ')+
    new Date(plan.due+'T00:00:00Z').toLocaleDateString('en-CA',{dateStyle:'long',timeZone:'UTC'})+'.':
    'No interval was supplied. Request a maintenance follow-up for a recommendation.');
  add('p','Open the private handover below to request follow-up or change reminder permission. Save your choices to apply changes. No future visit is reserved automatically.');
  if(plan.href){
    const link=add('a','Review a repeat booking');
    link.href=plan.href;
    link.className='btn ghost';
    link.referrerPolicy='no-referrer';
    add('p','Confirm the vehicle, availability and current price before booking.');
  }
  root.hidden=false;
}
