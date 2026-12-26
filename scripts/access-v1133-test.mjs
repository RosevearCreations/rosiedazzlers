import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const script=read('assets/access-v1133.js');
for(const page of ['progress.html','app/detailer/index.html']){
  const html=read(page);
  const nav=html.match(/<nav class="access1133".*?<\/nav>/s)[0];
  const hrefs=[...nav.matchAll(/href="#([^"]+)"/g)];
  assert.equal(hrefs.length,3);
  for(const [,id] of hrefs)assert.equal(html.split('id="'+id+'"').length,2);
  console.log(page,'gzip HTML bytes',gzipSync(html).length);
}
assert.equal(read('progress.html'),read('progress/index.html'));
const extra=gzipSync(script).length+gzipSync(read('assets/access-v1133.css')).length;
console.log('shared access controls gzip bytes',extra);
const photo='<img src="/one" alt="Job photo">';
for(const saved of [null,'on','off']){
  let change;
  const control={addEventListener:(name,fn)=>{change=fn}};
  const window={},status={};
  const ctx={window,navigator:{connection:{saveData:true}},sessionStorage:{getItem:()=>saved,setItem:()=>{throw Error('Storage unavailable')}},
    document:{documentElement:{classList:{toggle(){}}},addEventListener(){},dispatchEvent(){},getElementById:id=>id==='lowData1133'?control:status},Event};
  vm.runInNewContext(script,ctx);
  assert.equal(control.checked,saved!=='off');
  control.checked=true;change();
  assert.match(window.rdMedia1133(photo,'photo'),/<template><img/);
  assert.match(window.rdMedia1133('<video></video>','video'),/Load video/);
  control.checked=false;change();
  assert.equal(window.rdMedia1133(photo,'photo'),photo);
}
console.log('V11.33 jump targets, save-data default, session override, denied storage and deferred media passed');
