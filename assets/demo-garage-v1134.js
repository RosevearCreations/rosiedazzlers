(()=>{
  const el=id=>document.getElementById(id);
  let current=null,source=null,revision=0,photoURL=null;
  function clearPhoto(){
    revision++;
    if(photoURL)URL.revokeObjectURL(photoURL);
    photoURL=null;
    el('picture').replaceChildren();
  }
  function reset(){
    clearPhoto();
    current=source=null;
    exercise=null;
    el('trail').replaceChildren();
    el('worker').replaceChildren();
    el('tip').value='0';
    el('job').textContent='';
    el('workspace').hidden=true;
    for(const id of ['total','vehicle','profile','photos','history','bookings','cases'])el(id).replaceChildren();
    el('plan').value='';
    el('status').textContent='Results cleared.';
  }
  async function read(input){
    const r=await fetch('/api/admin/demo_garage_v1134',{method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    if(!r.ok)throw Error([401,403].includes(r.status)?'Sign in with an administrator account.':'Unavailable. Check your private plan or try again.');
    return r;
  }
  function list(id,items,format){
    el(id).replaceChildren(...items.map(x=>Object.assign(document.createElement('li'),{textContent:format(x)})));
  }
  async function picture(item){
    clearPhoto();
    const stamp=revision;
    el('status').textContent='Checking private photograph…';
    let pending=null;
    try{
      const r=await read({mode:source.mode==='combined'?'imported':source.mode,plan:item.plan??source.plan,slot:item.slot_id,vehicle:item.vehicle_id});
      if(r.headers.get('content-type')!=='image/png')throw Error('Unexpected photo response.');
      const blob=await r.blob();
      if(stamp!==revision)return;
      pending=URL.createObjectURL(blob);
      photoURL=pending;
      const image=Object.assign(document.createElement('img'),{src:pending,alt:item.slot_id.replaceAll('_',' ')});
      await image.decode();
      if(stamp!==revision)return;
      if(!image.naturalWidth||!image.naturalHeight)throw Error('Photograph could not be displayed.');
      el('picture').append(image);
      pending=null;
      el('status').textContent='Verified private demo photograph.';
      return true;
    }catch(e){if(stamp===revision)el('status').textContent=e.message==='Sign in with an administrator account.'?e.message:'Unable to display private photograph. Retry this step.';}
    finally{
      if(pending){
        URL.revokeObjectURL(pending);
        if(photoURL===pending)photoURL=null;
      }
    }
  }
  let exercise=null;
  const steps=['Assign detailer','Check worksite safety','Review before photo','Complete service checklist',
    'Review matching after photo','Accept quality review','Simulate customer sign-off','Finish with selected tip'];
  function prepare(v,photos){
    const f=current.fixtures;
    const booking=f.bookings.find(b=>b.vehicle_id===v.vehicle_id&&b.scenario==='standard_booking');
    const staff=[...new Set(f.history.map(x=>x.detailer_id).filter(id=>/^DEMO-DETAILER-0[1-4]$/.test(id)))].sort();
    const worker=el('worker');
    worker.replaceChildren();
    for(const id of staff)worker.add(new Option(id,id));
    const pair={};
    for(const before of photos){
      if(!before.slot_id.startsWith(v.vehicle_id+'__detail_before__'))continue;
      const after=photos.find(x=>x.slot_id===before.slot_id.replace('__detail_before__','__detail_after__'));
      if(after){pair[2]=before;pair[4]=after;break;}
    }
    const sample=source.mode==='synthetic';
    const reason=!booking?'Specialty vehicle. A custom quote is required.':
      booking.outcome!=='Slot fits'||!staff.length?'No eligible training assignment.':
      !sample&&!pair[2]?'Open all demo photos for a matched before and after pair.':'';
    exercise={step:0,pair,sample,staff,reason,events:[],busy:false,
      summary:[v.customer_id,v.vehicle_id,booking?.package,booking?.date].filter(Boolean).join(' · ')};
    el('tip').value='0';
    showExercise();
  }
  function showExercise(){
    const x=exercise,done=x.step===steps.length;
    el('job').textContent=x.summary+' · '+(x.reason||(done?'Practice complete':('Step '+(x.step+1)+' of '+steps.length)));
    el('worker').disabled=!!x.reason||x.step!==0;
    el('tipBox').hidden=x.step!==7;
    el('advance').disabled=x.busy||done||!!x.reason;
    el('advance').textContent=done?'Completed':x.sample&&[2,4].includes(x.step)?'Simulate photo review':steps[x.step];
    list('trail',x.events,event=>event);
  }
  el('advance').onclick=async()=>{
    const x=exercise;
    if(!x||x.reason||x.busy||x.step>=steps.length)return;
    const i=x.step,staff=el('worker').value,tip=el('tip').value;
    if(i===0&&!x.staff.includes(staff))return;
    if(i===7&&!['0','5','10','20'].includes(tip))return;
    let event=steps[i];
    if(i===0)event+=' · '+staff;
    if(i===7)event+=' · CAD $'+tip+' simulated';
    if(i===2||i===4){
      if(x.sample)event+=' · simulation only';
      else{
        x.busy=true;
        showExercise();
        const ok=await picture(x.pair[i]);
        if(x!==exercise)return;
        x.busy=false;
        if(!ok){showExercise();el('job').textContent='Photo unavailable. Retry this step.';return;}
        event+=' · '+x.pair[i].slot_id;
      }
    }
    x.events.push(event);
    x.step++;
    showExercise();
  };
  el('restart').onclick=()=>{if(current)select();};
  function select(){
    clearPhoto();
    const id=el('vehicle').value,f=current.fixtures;
    const same=x=>x.vehicle_id===id,v=f.profiles.find(same);
    el('profile').textContent=[v.vehicle_name,v.colour,v.condition,v.meter_value+' '+v.meter_unit.replaceAll('_',' '),'Next service '+v.next_maintenance_date].join(' · ');
    const photos=current.photos.filter(same);
    prepare(v,photos);
    el('photos').replaceChildren(...photos.map(item=>{
      const b=document.createElement('button');b.className='btn ghost';
      b.textContent=item.slot_id.split('__').slice(1).join(' · ').replaceAll('_',' ');
      b.onclick=()=>picture(item);return b;
    }));
    list('history',f.history.filter(same),x=>[x.date,x.service,x.state.replaceAll('_',' '),x.meter_value+' '+x.meter_unit].join(' · '));
    list('bookings',f.bookings.filter(same),x=>[x.date,x.scenario.replaceAll('_',' '),x.package,x.outcome].join(' · '));
    el('status').textContent=(source.mode!=='synthetic'?'Private import with simulated history':'Synthetic sample')+' · '+photos.length+' private photos · as of '+f.as_of;
  }
  async function run(input){
    reset();
    const stamp=revision;
    el('status').textContent='Preparing isolated exercises…';
    try{
      const result=await (await read(input)).json();
      if(stamp!==revision)return;
      const f=result.fixtures;
      if(!f?.private_demo_only||!f.synthetic||result.source!==input.mode)throw Error('Demo source unavailable.');
      current=result;source=input;
      el('total').textContent=f.profiles.length+' vehicles · '+f.history.length+' visits · '+f.bookings.length+' booking examples · '+result.photos.length+' photos';
      for(const v of f.profiles)el('vehicle').add(new Option(v.vehicle_id+' — '+v.vehicle_name,v.vehicle_id));
      list('cases',f.scenarios,x=>(x.pass?'Passed':'Review')+' · '+x.scenario.replaceAll('_',' ')+' · '+x.expected.replaceAll('_',' '));
      select();el('workspace').hidden=false;
    }catch(e){if(stamp===revision){reset();el('status').textContent=e.message;}}
  }
  el('vehicle').onchange=select;
  el('combined').onclick=()=>run({mode:'combined'});
  el('sample').onclick=()=>run({mode:'synthetic'});
  el('open').onclick=()=>run({mode:'imported',plan:el('plan').value.trim()});
  el('repeat').onclick=()=>{if(source)run(source);};
  el('reset').onclick=reset;
  window.addEventListener('pagehide',reset);
})();
