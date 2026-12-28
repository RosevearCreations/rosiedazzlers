import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../assets/rosie-demo-folder-v119.mjs',import.meta.url),'utf8').replace(/^import .*$/gm,'');
function client(fetch,stop=false){
 const ui={},waits=[];
 const ctx={document:{getElementById:id=>ui[id]??={}},fetch,URLSearchParams,clearTimeout,
 setTimeout(fn,ms){waits.push(ms);queueMicrotask(stop?()=>ui.stop.onclick():fn);}};
 vm.runInNewContext(source+'\nthis.call=recover;this.start=()=>{planId="demo";plan={files:[{slot_id:"a",sha256:"1"},{slot_id:"b",sha256:"2"}]};return run(Infinity)}',ctx);
 return {...ctx,ui,waits};
}
test('status and upload recover after repeated non-JSON 503s without resending receipted files',async()=>{
 let status=0,upload=0;
 const receipts=[{slot_id:'a',sha256:'1'}];
 const c=client(async url=>{
  const args=new URL(url,'https://example.invalid').searchParams;
  if(args.get('action')==='status'){
   if(++status<=5)return new Response('busy',{status:503});
   return Response.json({ok:true,expected:2,receipts});
  }
  assert.equal(args.get('slot'),'b');
  if(++upload<=4)return new Response('busy',{status:503});
  const receipt={slot_id:'b',sha256:'2'};receipts.push(receipt);
  return Response.json({ok:true,receipt});
 });
 await c.start();
 assert.equal(upload,5);assert.equal(status,7);assert.equal(c.ui.finalize.disabled,false);
 assert.deepEqual(c.waits.slice(0,5),[2000,4000,8000,16000,30000]);
});
test('authentication failures stop and rate limits respect retry-after',async()=>{
 let n=0;
 const c=client(async()=>++n===1?new Response('',{status:429,headers:{'retry-after':'45'}}):new Response('',{status:401}));
 await assert.rejects(c.call('status'),/401/);assert.deepEqual(c.waits,[45000]);assert.equal(n,2);
});
test('permanent outage has a retry limit and Stop interrupts backoff',async()=>{
 for(const stop of [false,true]){
  let n=0;
  const c=client(async()=>{n++;return new Response('',{status:503});},stop);
  await assert.rejects(c.call('upload'),stop?/Stopped/:/503/);assert.equal(n,stop?1:10);
 }
});
