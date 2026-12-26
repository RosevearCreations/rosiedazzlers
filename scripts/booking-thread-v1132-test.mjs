import assert from 'node:assert/strict';
import {onRequestPost} from '../functions/api/progress/comment_post.js';
import {customerRows} from '../functions/api/progress/view.js';
const env={SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture'};
const job={id:'booking-a',current_workflow_stage:'detailing',progress_enabled:true,assigned_staff_email:'test@fixture.invalid'};
const send=(fields={},origin='https://shop.invalid')=>onRequestPost({env,request:new Request('https://shop.invalid/api/progress/comment_post',{method:'POST',headers:{origin},body:JSON.stringify({token:'private',created_by:'Test',note:'Fixture note',booking_id:'wrong',...fields})})});
const original=globalThis.fetch;
let writes=[],fail=false,booking=job;
globalThis.fetch=async(url,options={})=>{
  const u=new URL(url);
  assert.equal(u.origin,env.SUPABASE_URL);
  const table=u.pathname.split('/').pop();
  if(!options.method||options.method==='GET'){
    assert.equal(table,'bookings');
    assert(u.searchParams.get('progress_token')==='eq.private'||u.searchParams.get('id')==='eq.booking-a');
    return Response.json(booking?[booking]:[]);
  }
  const body=JSON.parse(options.body);
  writes.push({table,body});
  if(fail&&table==='notification_events')return new Response('private diagnostic',{status:503});
  return Response.json([]);
};
try{
  assert.equal((await send({},'https://other.invalid')).status,403);
  assert.equal((await send({note:'x'.repeat(4001)})).status,400);
  booking=null;
  assert.equal((await send()).status,404);
  booking={...job,progress_enabled:false};
  assert.equal((await send()).status,403);
  booking={...job,status:'cancelled'};
  assert.equal((await send()).status,409);
  assert.equal(writes.length,0);
  booking=job;
  for(fail of [false,true]){
    writes=[];
    const res=await send();
    assert.deepEqual(await res.json(),{ok:true,saved:true,staff_alert:fail?'unconfirmed':'queued',delivery_confirmed:false});
    const messages=writes.filter(w=>w.table==='job_updates');
    assert.equal(messages.length,1);
    assert.equal(messages[0].body[0].booking_id,job.id);
    const alerts=writes.filter(w=>w.table==='notification_events');
    assert.equal(alerts.length,1);
    assert(!JSON.stringify(alerts).includes('Fixture note'));
  }
  assert.deepEqual(customerRows([{visibility:'internal'},{visibility:'customer',thread_status:'removed'},{visibility:'customer',review_status:'pending'}]),[]);
}finally{globalThis.fetch=original;}
console.log('V11.32 synthetic booking isolation, closed job, alert failure and private history passed');
