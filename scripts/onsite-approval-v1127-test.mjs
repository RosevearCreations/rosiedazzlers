import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
// Synthetic booking only. Replace all external adapters, including notification delivery.
const source=readFileSync(new URL('../functions/api/progress/recommendation_decide.js',import.meta.url),'utf8');
const helper=new URL('../functions/api/_lib/onsite-quote-v1127.js',import.meta.url);
const {onsiteQuote,fitsReservation}=await import(helper);
const {torontoDate738}=await import(new URL('./booking-capacity-v738.js',helper));
const slot={service_date:torontoDate738(),start_slot:'AM',duration_slots:1,current_workflow_stage:'detailing'};
const header=onsiteQuote(slot,20,30);
assert.equal(onsiteQuote(slot,31,30),null);
assert.equal(fitsReservation({...slot,start_slot:'PM'},header),false);
assert.equal(fitsReservation(slot,header,Date.now()+660000),false);
const handler='import {fitsReservation} from "'+helper.href+'";\n'+source.replace(/^import .*$/gm,'')+
  '\nfunction liveCommunicationState(b){return {open:b.status==="active"}} async function queueStaffLiveAlert(){}';
const {onRequestPost}=await import('data:text/javascript;base64,'+Buffer.from(handler).toString('base64'));
const env={SUPABASE_URL:'https://synthetic.invalid',SUPABASE_SERVICE_ROLE_KEY:'synthetic'};
const quote={amount:4500,title:'Seat treatment',note:header+'\nFront seats only',status:'awaiting_customer'};
const offer={id:'x',booking_id:'b',stage:'recommendation',visibility:'customer',review_status:'approved',
  customer_action_required:true,recommendation_title:quote.title,recommendation_amount_cents:quote.amount,
  note:quote.note,recommendation_status:quote.status};
let current=offer,claimed=false,drafts=0,writes=0,status='active';
globalThis.fetch=async (url,init)=>{
  const {hostname,pathname,searchParams:q}=new URL(url);
  assert.equal(hostname,'synthetic.invalid');
  if(!init.method)return Response.json([pathname.endsWith('/bookings')?
    {...slot,id:'b',progress_token:'demo',progress_enabled:true,status}:current]);
  writes++;
  const data=JSON.parse(init.body);
  if(data.recommendation_status){
    for(const key of ['booking_id','review_status','recommendation_status','recommendation_amount_cents','recommendation_title','note'])
      assert.equal(q.get(key),'eq.'+current[key]);
    assert.equal(q.get('linked_payment_request_id'),'is.null');
    if(claimed)return Response.json([]);
    claimed=true;
  }
  if(pathname.endsWith('/final_balance_payment_requests')){
    assert.ok(claimed);
    assert.equal(data[0].amount_cents,4500);
    drafts++;
    return Response.json([{id:'draft'}]);
  }
  return Response.json([data]);
};
async function decide(extra={}){
  const request=new Request('https://synthetic.invalid',{method:'POST',body:JSON.stringify({
    token:'demo',update_id:'x',decision:'approved',quote,acknowledgement_name:'Synthetic Customer',
    acknowledgement_confirmed:true,...extra})});
  return (await onRequestPost({request,env})).status;
}
for(const change of [{thread_status:'hidden'},{review_status:'pending'},{recommendation_status:'customer_approved'},
  {linked_payment_request_id:'old'},{customer_action_required:false},{recommendation_amount_cents:4600},
  {note:'All seats'},{recommendation_title:'Other'}]){
  current={...offer,...change};
  assert.equal(await decide(),409);
}
current=offer;
status='closed';
assert.equal(await decide(),403);
status='active';
assert.equal(await decide({acknowledgement_confirmed:false}),400);
assert.equal(await decide({quote:null}),409);
assert.equal(writes,0);
assert.deepEqual((await Promise.all([decide(),decide()])).sort(),[200,409]);
assert.equal(drafts,1);
for(const decision of ['declined','needs_discussion']){
  claimed=false;
  assert.equal(await decide({decision,note:'How long?'}),200);
  assert.equal(drafts,1);
}
console.log('Synthetic approval, stale quote, moderation, closed job, duplicate and non-payment paths PASS');
