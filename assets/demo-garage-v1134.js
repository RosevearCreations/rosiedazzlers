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
    try{
      const r=await read({mode:source.mode==='combined'?'imported':source.mode,plan:item.plan??source.plan,slot:item.slot_id,vehicle:item.vehicle_id});
      if(r.headers.get('content-type')!=='image/png')throw Error('Unexpected photo response.');
      const blob=await r.blob();
      if(stamp!==revision)return;
      photoURL=URL.createObjectURL(blob);
      el('picture').append(Object.assign(document.createElement('img'),{src:photoURL,alt:item.slot_id.replaceAll('_',' ')}));
      el('status').textContent='Verified private demo photograph.';
    }catch(e){if(stamp===revision)el('status').textContent=e.message;}
  }
  function select(){
    clearPhoto();
    const id=el('vehicle').value,f=current.fixtures;
    const same=x=>x.vehicle_id===id,v=f.profiles.find(same);
    el('profile').textContent=[v.vehicle_name,v.colour,v.condition,v.meter_value+' '+v.meter_unit.replaceAll('_',' '),'Next service '+v.next_maintenance_date].join(' · ');
    const photos=current.photos.filter(same);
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
