// Run isolated customer/detailer regressions. No live credentials or network providers.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const groups=[
  ['wizard recovery','--experimental-vm-modules','scripts/build737_full_wizard_recovery_test.mjs'],
  ['quality and signoff','scripts/build749_detail_quality_signoff_exception_test.mjs'],
  ['on-site extras','scripts/onsite-approval-v1127-test.mjs'],
  ['interruption recovery','scripts/interruption-v1128-test.mjs'],
  ['private handover','scripts/private-handover-v1130-test.mjs'],
  ['maintenance','scripts/upkeep-v1131-test.mjs'],
  ['booking messages','scripts/booking-thread-v1132-test.mjs'],
  ['keyboard and bandwidth','scripts/access-v1133-test.mjs'],
  ['private photos, capacity, cancellations and payment holds','--test','tests/build938_handover.test.mjs','tests/rosie_demo_backtest_v1110.test.mjs','tests/demo-garage-v1134.test.mjs']
];
let passed=0;
const start=performance.now();
for(const [label,...args] of groups){
  const run=spawnSync(process.execPath,args,{cwd:root,timeout:60000,encoding:'utf8',
    env:{PATH:process.env.PATH,TZ:'America/Toronto'}});
  if(run.status===0)passed++;
  else console.error(run.error||run.stderr,run.stdout);
  console.log(run.status===0?'PASS':'FAIL',label);
}
console.log('V11.35 simulated suites',passed+'/'+groups.length,Math.round(performance.now()-start)+' ms');
if(passed!==groups.length)process.exitCode=1;
