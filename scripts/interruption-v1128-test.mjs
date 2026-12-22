import assert from 'node:assert/strict';
import {interruptionRecord as record} from '../functions/api/_lib/interruption-v1128.js';
for(const kind of ['weather','water','power','damage','delay','reassignment','other']){
  const data={interruption_kind:kind,reason:'Synthetic field note'};
  assert.equal(record('pause',data).review_requested,['damage','reassignment'].includes(kind));
  assert.equal(record('pause',{...data,request_review:true}).review_requested,true);
}
for(const data of [{},{reason:' '},{reason:'a'.repeat(501)},{reason:'test',interruption_kind:'unknown'}])
  assert.equal(record('pause',data),null);
assert.equal(record('resume',{reason:' '}),null);
assert.deepEqual(record('resume',{reason:'Water restored',request_review:true}),{resolution:'Water restored'});
assert.equal(record('complete',{reason:'test'}),null);
console.log('Synthetic interruption categories, escalation, invalid input and resolution PASS');
