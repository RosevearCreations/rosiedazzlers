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

// The actual deferred-media interaction must not lose keyboard focus when a
// private image expires, and must not steal focus after the user moves away.
for(const focused of [true,false]){
 let click,fail,replacement,removed=false;
 const control={checked:true,addEventListener(){}},other={};
 const document={activeElement:null,documentElement:{classList:{toggle(){}}},
  addEventListener(name,fn){if(name==='click')click=fn;},getElementById(id){return id==='lowData1133'?control:{};},
  createElement(){return {setAttribute(k,v){this[k]=v;},focus(){document.activeElement=this;}};}};
 const media={tagName:'IMG',addEventListener(name,fn){assert.equal(name,'error');fail=fn;},focus(){document.activeElement=this;},replaceWith(m){replacement=m;}};
 const template={tagName:'TEMPLATE',content:{firstElementChild:media},remove(){removed=true;}};
 const button={nextElementSibling:template,replaceWith(x){assert.equal(x,media);}};
 vm.runInNewContext(script,{window:{},document,navigator:{connection:{saveData:true}},sessionStorage:{getItem:()=>null},Event});
 click({target:{closest:()=>button}});
 assert.equal(document.activeElement,media);assert.equal(removed,true);
 if(!focused)document.activeElement=other;
 fail();assert.equal(replacement.role,'status');assert.equal(replacement.tabIndex,-1);
 assert.equal(document.activeElement,focused?replacement:other);
 assert.match(replacement.textContent,/Refresh the booking/);
}
console.log('V11.43 deferred media failure retains keyboard focus without stealing it');
