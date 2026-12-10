import test from 'node:test';
import assert from 'node:assert/strict';
import {createBacktestFixtures} from '../assets/rosie-demo-backtest-v1110.mjs';
test('complete deterministic isolated vehicle and service history',()=>{
 const a=createBacktestFixtures(),b=createBacktestFixtures();assert.deepEqual(a,b);
 assert.equal(a.profiles.length,30);assert.equal(a.history.length,240);assert.equal(a.bookings.length,90);assert.equal(a.scenarios.length,8);
 assert.equal(new Set(a.profiles.map(v=>v.customer_id)).size,24);
 for(const v of a.profiles){const h=a.history.filter(x=>x.vehicle_id===v.vehicle_id);assert.equal(h.length,8);assert.ok(h.every(x=>x.meter_unit===v.meter_unit&&x.meter_value<=v.meter_value&&x.synthetic&&!x.payment_enabled&&!x.send_notifications&&!x.operational_evidence));assert.ok(h.every((x,i)=>i===0||x.date>h[i-1].date&&x.meter_value>=h[i-1].meter_value));}
 assert.equal(a.profiles[29].meter_unit,'engine_hours');assert.equal(a.profiles[28].meter_unit,'km');
 assert.ok(a.history.some(x=>x.state==='cancelled'));assert.ok(a.history.some(x=>x.state==='quote_declined'));
 assert.ok(a.bookings.filter(x=>x.vehicle_id==='RD-V029'||x.vehicle_id==='RD-V030').every(x=>x.package==='specialty quote'));
 const [first,second]=a.scenarios;assert.equal(first.date,second.date);assert.equal(first.resource,second.resource);assert.equal(second.expected,'reject_overlap');
});
test('retain source meter and colour when supplied',()=>{const a=createBacktestFixtures([{seed_id:'RD-V001',mileage_km:62500,colour:'white'},{seed_id:'RD-V030',engine_hours:123}]);assert.equal(a.profiles[0].meter_value,62500);assert.equal(a.profiles[0].colour,'white');assert.equal(a.profiles[29].meter_value,123);});

import {verificationResumeOffset1110} from '../functions/api/admin/demo_import_finalize_v1110.js';
test('final storage resume preserves contiguous fresh evidence without bypassing expiration or gaps',()=>{
 const now=Date.parse('2026-12-10T15:00:00Z'),files=[{slot_id:'a',sha256:'a'.repeat(64)},{slot_id:'b',sha256:'b'.repeat(64)},{slot_id:'c',sha256:'c'.repeat(64)}];
 const witness=f=>({...f,byte_length:80,verified_at:new Date(now-60000).toISOString()});
 assert.equal(verificationResumeOffset1110(files,[],now),0);
 assert.equal(verificationResumeOffset1110(files,[witness(files[0]),witness(files[2])],now),1);
 assert.equal(verificationResumeOffset1110(files,files.map(witness),now),3);
 assert.equal(verificationResumeOffset1110(files,[{...witness(files[0]),verified_at:new Date(now-24*3600000).toISOString()}],now),null);
 assert.equal(verificationResumeOffset1110(files,[{...witness(files[0]),sha256:'wrong'}],now),null);
 assert.equal(verificationResumeOffset1110(files,[witness(files[0]),witness(files[0])],now),null);
});
