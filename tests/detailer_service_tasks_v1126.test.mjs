import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTasks1126,taskRevision1126,validateTasks1126,parseTaskRecord1126,progress1126,TASK_PREFIX1126} from '../assets/detailer-service-tasks-v1126.mjs';
const catalog={package_map:{wash:{included_services:[{name:'Wash'},{name:'Leather',optional_condition_note:'Where equipped'}]}}};
const booking={package_code:'wash',addons:[{code:'wax',label:'Booked Wax',cents:2000,quote_required:false}]};
test('uses booked package and stored addon label; no live catalogue extras',()=>{
 const p=buildTasks1126(booking,catalog);
 assert.deepEqual(p.tasks.map(x=>x.label),['Wash','Leather','Booked Wax']);
 assert.equal(p.historical_scope_verified,false);assert.equal(p.holds.length,0);
});
test('unknown, duplicate and quote-only selections held, not approved',()=>{
 const p=buildTasks1126({package_code:'unknown',addons:[{code:'wax',label:'Quote wax',quote_required:true},{code:'wax',label:'Duplicate',cents:1,quote_required:false}]},catalog);
 assert.equal(p.tasks.length,0);assert.ok(p.holds.length>=2);
 assert.equal(buildTasks1126({package_code:'ala_carte',addons:booking.addons},catalog).tasks.length,1);
});
test('exact scope, unique task states and reason rules',async()=>{
 const p=buildTasks1126(booking,catalog),revision=await taskRevision1126(p);
 const record={revision,items:[{id:'package:0',state:'done',reason:''},{id:'package:1',state:'not_applicable',reason:'No leather seats'},{id:'addon:wax',state:'blocked',reason:'Weather prevented waxing'}]};
 assert.deepEqual(validateTasks1126(p,revision,record),record);
 assert.deepEqual(progress1126(record),{total:3,done:2,blocked:1});
 assert.equal(validateTasks1126(p,'different',record),null);
 assert.equal(validateTasks1126(p,revision,{...record,items:[{...record.items[0],state:'not_applicable',reason:'Not wanted'},...record.items.slice(1)]}),null);
 assert.equal(validateTasks1126(p,revision,{...record,items:[record.items[0],record.items[0],record.items[2]]}),null);
 assert.deepEqual(parseTaskRecord1126(TASK_PREFIX1126+JSON.stringify(record)),record);
});
