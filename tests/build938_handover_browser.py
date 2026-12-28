import subprocess
from playwright.sync_api import sync_playwright
from pathlib import Path
from shutil import which
module=Path('assets/handover938.mjs').read_text()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=which('google-chrome') or which('chromium'),args=['--no-sandbox'])
 for width in [390,768,1440]:
  page=browser.new_page(viewport={'width':width,'height':900})
  state={'available':True,'report':'r','choices':{},'views':None}
  def endpoint(route):
   b=route.request.post_data_json
   if b['action']=='save':
    state['choices']={k:b[k] for k in ['viewPhotos','maintenance','reminders','promotionContact']}
    state['views']=[{'view':'Cargo area','skipped':'Spare tire installed'}] if b['viewPhotos'] else None
   route.fulfill(json=state)
  page.route('https://fixture.test/',lambda r:r.fulfill(content_type='text/html',body='<section id="handover938"></section><script type="module">import {customerHandover} from "./module.mjs";customerHandover("sample")</script>'))
  page.route('**/module.mjs',lambda r:r.fulfill(content_type='text/javascript',body=module))
  page.route('**/api/progress/handover938',endpoint)
  page.goto('https://fixture.test/'); page.get_by_text('Review my private handover').click()
  box=page.get_by_label('Show the private photos',exact=False)
  box.check();page.get_by_text('Save my choices').click();page.get_by_text('Skipped — Spare tire installed').wait_for()
  assert state['choices']==dict(viewPhotos=True,maintenance=False,reminders=False,promotionContact=False)
  box.uncheck();page.get_by_text('Save my choices').click();page.get_by_text('Skipped — Spare tire installed').wait_for(state='detached')
  print(width,'px: optional photo consent and withdrawal passed');page.close()
 # Exercise the new local custody module using real browser WebCrypto and IndexedDB.
 page=browser.new_page()
 vault=Path('assets/offline-original-v941.mjs').read_text()
 page.route('https://vault.test/',lambda r:r.fulfill(content_type='text/html',body='<title>Isolated custody fixture</title>'))
 page.route('https://vault.test/vault.mjs',lambda r:r.fulfill(content_type='text/javascript',body=vault))
 page.goto('https://vault.test/')
 page.evaluate("""async () => {
   const v=await import('/vault.mjs');
   const staff='11111111-1111-4111-8111-111111111111', booking='22222222-2222-4222-8222-222222222222';
   const input={staff,booking,passphrase:'fixture secret phrase',file:new File([new Uint8Array([1,2,3,4])],'original.png',{type:'image/png'}),
     metadata:{stage:'arrival',caption:'Private fixture',retention_policy:'standard_365_days',
       capture_details:{captured_at:'2026-01-10T14:00:00.000Z',viewpoint:'footwell'},
       privacy_review:{faces_plates_addresses_checked:true,finding:'clear'},
       consent_receipt_id:'33333333-3333-4333-8333-333333333333',consent_revision:'2026-01-10T13:00:00.000Z'}};
   await v.purgeOriginals941();
   await v.retainOriginal941(input);
   let duplicate=false;try{await v.retainOriginal941(input);}catch{duplicate=true;}
   if(!duplicate)throw Error('Unresolved original was overwritten');
   const ids=[3,4,5,6].map(n=>`22222222-2222-4222-8222-22222222222${n}`);
   const results=await Promise.allSettled(ids.map(booking=>v.retainOriginal941({...input,booking})));
   if(results.filter(r=>r.status==='fulfilled').length!==3)throw Error('Concurrent browser capacity exceeded or valid storage rejected');
   const saved=ids.filter((_,i)=>results[i].status==='fulfilled');
   await v.discardOriginal941(staff,saved[0]);
   let discarded=false;try{await v.recoverOriginal941({...input,booking:saved[0]});}catch{discarded=true;}
   if(!discarded)throw Error('Discarded original remains accessible');
   await v.retainOriginal941({...input,booking:ids.find((_,i)=>results[i].status==='rejected')});
 }""")
 page.reload()
 page.evaluate("""async () => {
   const v=await import('/vault.mjs'),staff='11111111-1111-4111-8111-111111111111',booking='22222222-2222-4222-8222-222222222222';
   const input={staff,booking,passphrase:'fixture secret phrase'};
   const original=await v.recoverOriginal941(input);
   if(String(new Uint8Array(await original.file.arrayBuffer()))!=='1,2,3,4'||
     original.metadata.capture_details.viewpoint!=='footwell'||original.metadata.capture_details.captured_at!=='2026-01-10T14:00:00.000Z')throw Error('Original recovery mismatch');
   for(const changed of [{staff:'44444444-4444-4444-8444-444444444444'},{booking:'55555555-5555-4555-8555-555555555555'},{passphrase:'wrong secret phrase'}]){
     let denied=false;try{await v.recoverOriginal941({...input,...changed});}catch{denied=true;}
     if(!denied)throw Error('Wrong scope or phrase accepted');
   }
   await v.expireOriginals941(Date.now()+25*60*60*1000);
   let expired=false;try{await v.recoverOriginal941(input);}catch{expired=true;}
   if(!expired)throw Error('Expired local original retained');
   await v.purgeOriginals941();
   let blocked=false;try{await v.retainOriginal941({...input,file:original.file,metadata:original.metadata,isCurrent:()=>false});}catch{blocked=true;}
   if(!blocked)throw Error('Invalidated staff context retained an original');
   let absent=false;try{await v.recoverOriginal941(input);}catch{absent=true;}
   if(!absent)throw Error('Invalidated original survived');
 }""")
 print('Build 941 isolated custody: reload, original bytes and capture details, duplicate refusal, scope and passphrase denial, expiry passed')
 page.close()
 from access_v1133 import exercise_access
 exercise_access(browser)
 from journey_v1135 import exercise_booking, exercise_garage
 exercise_booking(browser)
 exercise_garage(browser)
 from specialty_1214 import exercise_specialty
 exercise_specialty(browser)
 browser.close()
subprocess.run(['node','scripts/journey-v1135-test.mjs'],check=True)
subprocess.run(['node','scripts/specialty-photo-1214-test.mjs'],check=True)
subprocess.run(['node','scripts/specialty-scope-1214-test.mjs'],check=True)
