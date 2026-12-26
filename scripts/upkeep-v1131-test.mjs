import assert from 'node:assert/strict';
import {upkeep1131,showUpkeep1131} from '../assets/upkeep-v1131.mjs';
const booking={id:'demo',service_date:'2024-02-28',current_workflow_stage:'completed',package_code:'detail_full',customer_name:'Demo Private',price_total_cents:111};
const summary={booking_id:'demo',customer_visible:true,maintenance_recommendations:[{interval_days:1}]};
const data={booking,completed_job_summary:summary};
const at=(changes={},time='2024-02-29T05:01:00Z')=>upkeep1131({...data,...changes},new Date(time));
assert.deepEqual(at(),{due:'2024-02-29',dueNow:true,href:'/book?rebook_package=detail_full&rebook_date=2024-02-28'});
assert.equal(at({},'2024-02-29T04:59:00Z').dueNow,false);
for(const patch of [{status:'cancelled'},{job_status:'refunded'},{current_workflow_stage:'paused'},{service_date:'2024-02-30'},{service_date:'2025-01-01'}])
  assert.equal(at({booking:{...booking,...patch}}),null);
for(const patch of [{booking_id:'another'},{customer_visible:false}])
  assert.equal(at({completed_job_summary:{...summary,...patch}}),null);
for(const x of [{interval_days:-2},{interval_days:'3'},{interval_days:1.2},{interval_days:30,decision:'declined'},{}])
  assert.equal(at({completed_job_summary:{...summary,maintenance_recommendations:[x]}}).due,null);
assert.equal(at({booking:{...booking,package_code:'wash&price=1'}}).href,null);
const root={children:[],replaceChildren(){this.children=[]},append(node){this.children.push(node)}};
globalThis.document={createElement:tag=>({tag})};
showUpkeep1131(root,data);
assert.equal(root.children.filter(x=>x.tag==='a').length,1);
showUpkeep1131(root,{});
assert(root.hidden&&!root.children.length);
console.log('V11.31 Toronto rollover, leap day, booking isolation, visibility, invalid intervals, repeat link and stale view reset passed.');
