import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {privateViews1130} from '../assets/handover938.mjs';
const photo={url:'https://fixture.invalid/private'};
const pair={before:photo,after:photo};
const report={available:true,choices:{viewPhotos:true},views:[pair]};
assert.deepEqual(privateViews1130(report),[pair]);
for(const choices of [null,{}, {viewPhotos:false},{viewPhotos:'false'},{promotionContact:true}])
  assert.deepEqual(privateViews1130({...report,choices}),[]);
assert.deepEqual(privateViews1130({...report,available:false}),[]);
for(const after of [null,{}, {url:'data:text/html,x'},{url:'http://fixture.invalid'},{url:'https://u:p@fixture.invalid'}])
  assert.deepEqual(privateViews1130({...report,views:[{before:photo,after}]}),[]);
const skipped={skipped:'No access'};
assert.deepEqual(privateViews1130({...report,views:[skipped]}),[skipped]);
const page=readFileSync(new URL('../progress.html',import.meta.url),'utf8');
assert.equal(page,readFileSync(new URL('../progress/index.html',import.meta.url),'utf8'));
for(const id of ['handover938','completedSummarySection','commentNote','signoffForm']){
  assert.equal(page.split('id="'+id+'"').length,2);
}
assert(page.indexOf('id="handover938"')<page.indexOf('id="signoffForm"'));
assert.match(page,/signing1130 \|\| btn.disabled \|\| refreshBusy/);
console.log('V11.30 consent, incomplete pairs, unsafe URLs, page parity and signoff guards passed');
