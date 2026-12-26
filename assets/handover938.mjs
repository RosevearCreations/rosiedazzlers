const labels=['Driver’s footwell','Seat bolster','Cargo area'];
const captureViews={footwell:labels[0],seat_bolster:labels[1],cargo:labels[2],other:'Other view'};
function photoDetails(photo,registeredAt) {
  const capture=photo.captured_at?'Taken '+new Date(photo.captured_at).toLocaleString()+' (staff-entered)':'Capture time unknown';
  const view=captureViews[photo.viewpoint]||'Unspecified';
  return [capture,'Registered '+new Date(registeredAt).toLocaleString(),'Original viewpoint: '+view].join(' · ');
}
const choices={viewPhotos:'Show the private photos in this booking report',maintenance:'Request a maintenance follow-up',reminders:'Allow maintenance reminders',promotionContact:'Allow Rosie Dazzlers to contact me about possible public use of photos'};
const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
function field(parent,label,control) {
  const wrap=el('label',label+' '); wrap.append(control); parent.append(wrap); return control;
}
function select(options,current) {
  const control=el('select');
  for(const [value,label] of options) control.add(new Option(label,value));
  control.value=current||''; return control;
}
function button(parent,label,action) {
  const b=el('button',label); b.type='button'; b.className='btn ghost'; parent.append(b);
  b.onclick=async()=>{b.disabled=true;try{await action();}finally{b.disabled=false;}};
  return b;
}
function panel() {
  const root=document.querySelector('#handover938'), content=el('div');
  root.replaceChildren(el('h2','Private before-and-after handover'),content); return content;
}
export function staffHandover(id,request) {
  const box=panel();
  if(!id) return;
  const call=(action,extra={})=>request('/api/admin/handover938',{method:'POST',body:{booking_id:id,action,...extra}});
  button(box,'Prepare or review handover',async()=>{
    try {
      const data=await call('read'); if(!box.isConnected)return;
      const form=el('div'); box.replaceChildren(form);
      const follow=el('section');follow.append(el('h3','Maintenance follow-up'));
      const followStatus=el('p','Check current customer request.');followStatus.setAttribute('role','status');follow.append(followStatus);form.append(follow);
      let followChoice=null;
      const ack=button(follow,'Mark maintenance request reviewed',async()=>{
        try{await call('maintenance_ack',{expectedChoice:followChoice});await refreshFollow();}catch(e){followStatus.textContent=e.message;ack.hidden=true;}
      });ack.hidden=true;
      async function refreshFollow(){
        ack.hidden=true;followChoice=null;
        try{const f=await call('maintenance_read');followChoice=f.choiceRevision??null;ack.hidden=f.state!=='requested';followStatus.textContent=f.state==='requested'?'Customer requested maintenance follow-up. Review before any contact.':f.state==='reviewed'?'Request reviewed by staff. No contact sent by this action.':'No current maintenance request.';}
        catch(e){followStatus.textContent=e.message;}
      }
      button(follow,'Refresh maintenance request',refreshFollow);void refreshFollow();
      let revision=data.reportRevision??null,pending=null,busy=false;
      const write=async(action,payload)=>{
        const snapshot={expectedReport:revision,...payload};const key=JSON.stringify({action,...snapshot});
        if(pending&&pending.key!==key)throw Error('An earlier save is unconfirmed. Retry its exact values or reload before changing them.');
        pending??={key,requestId:crypto.randomUUID()};
        const result=await call(action,{...snapshot,requestId:pending.requestId});
        revision=result.reportRevision;pending=null;return result;
      };
      const readers=labels.map((name,i)=>{
        const section=el('fieldset'), old=data.views?.[i]||{};
        section.append(el('legend',name));form.append(section);
        const mode=field(section,'Include this view',select([['pair','Before and after'],['skip','Skip with reason']],old.mode||'pair'));
        const photo=(stage,key)=>field(section,key,select([['','Select an original'],...data.media.filter(m=>stage.includes(m.stage)).map(m=>[m.id,[m.stage,m.caption,photoDetails(m,m.created_at),m.id.slice(-6)].filter(Boolean).join(' · ')])],old[key.toLowerCase()]));
        const before=photo(['arrival','pre_existing'],'Before'),after=photo(['final'],'After');
        const note=field(section,'Observation or reason for skipping',el('textarea')),care=field(section,'Finish-specific care advice',el('textarea'));
        note.value=old.note||'';care.value=old.care||'';note.maxLength=care.maxLength=400;
        mode.onchange=()=>{before.disabled=after.disabled=care.disabled=mode.value==='skip';};mode.onchange();
        return ()=>({mode:mode.value,before:before.value,after:after.value,note:note.value,care:care.value});
      });
      const message=el('p');message.setAttribute('role','status');form.append(message);
      if(data.choices) for(const [key,label] of Object.entries(choices)) form.append(el('p',label+' — '+(data.choices[key]?'Yes':'No')));
      const withdraw=button(form,'Withdraw private report',async()=>{
        if(busy)return;busy=true;try{await write('withdraw',{});form.replaceChildren(el('p','Report withdrawn.'));}catch(e){message.textContent=e.message;}finally{busy=false;}
      });
      withdraw.hidden=!data.views;
      button(form,'Save for private customer review',async()=>{
        if(busy)return;busy=true;try {await write('save',{views:readers.map(read=>read())});withdraw.hidden=false;message.textContent='Saved. The customer can review this version from their private progress link.';}
        catch(e){message.textContent=e.message;}finally{busy=false;}
      });
    } catch(e){box.append(el('p',e.message));}
  });
}
export function privateViews1130(report){
  if(report?.available!==true||report.choices?.viewPhotos!==true||!Array.isArray(report.views))return [];
  return report.views.filter(v=>v&&(v.skipped||[v.before,v.after].every(photo=>{
    if(typeof photo?.url!=='string')return false;
    try{
      const url=new URL(photo.url);
      if(url.username||url.password)return false;
      if(url.protocol==='https:')return true;
      // The disposable signed-storage journey runs entirely on loopback.
      return globalThis.location?.origin==='http://127.0.0.1:8939'&&
        ['http://127.0.0.1:54321','http://127.0.0.1:64321'].includes(url.origin)&&
        url.pathname.startsWith('/storage/v1/object/sign/');
    }catch{return false;}
  })));
}

export function customerHandover(token) {
  const box=panel();
  const call=async(action,extra={})=>{
    const r=await fetch('/api/progress/handover938',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,token,...extra})});
    const d=await r.json();if(!r.ok)throw Error(d.error||'Could not load handover.');return d;
  };
  let pending=null;
  function show(d) {
    if(!box.isConnected)return;
    box.replaceChildren();
    if(!d.available){box.append(el('p','A handover has not been prepared yet.'));return;}
    const views=privateViews1130(d);
    for(const v of views){
      const card=el('article');card.append(el('h3',v.view));box.append(card);
      if(v.skipped){card.append(el('p','Skipped — '+v.skipped));continue;}
      const pair=el('div');pair.style.display='grid';pair.style.gridTemplateColumns='repeat(auto-fit,minmax(min(100%, 16rem),1fr))';card.append(pair);
      for(const key of ['before','after']){
        const fig=el('figure'),img=el('img');img.className='img';img.alt=v.view+' '+key;img.referrerPolicy='no-referrer';fig.style.margin='0';img.src=v[key].url;
        fig.append(img,el('figcaption',key+' · '+photoDetails(v[key],v[key].recorded_at)));pair.append(fig);
      }
      card.append(el('p',v.note),el('p','Care advice — '+v.care));
    }
    if(d.choices.viewPhotos&&(!views.length||views.length!==d.views.length))box.append(el('p','A photo needs staff review. Please check back.'));
    box.append(el('h3','Maintenance and reminder preferences'));
    box.append(el('p',[
      d.choices.maintenance===true?'Follow-up requested.':'No follow-up requested.',
      d.choices.reminders===true?'Reminders allowed.':'Reminders off.',
      'These preferences do not confirm delivery of a message.'
    ].join(' ')));
    box.append(el('p','Each choice is optional. Clear a choice and save to withdraw it. Public use requires a separate approval.'));
    const inputs=Object.entries(choices).map(([key,label])=>{
      const c=el('input');c.type='checkbox';c.checked=d.choices[key]===true;field(box,label,c);return [key,c];
    });
    button(box,'Save my choices',async()=>{
      try {
        const snapshot={report:d.report,expectedChoice:d.choiceRevision??null,...Object.fromEntries(inputs.map(([k,c])=>[k,c.checked]))};const key=JSON.stringify(snapshot);
        if(pending&&pending.key!==key)throw Error('An earlier save is unconfirmed. Retry its exact choices or reload before changing them.');
        pending??={key,requestId:crypto.randomUUID()};
        const result=await call('save',{...snapshot,requestId:pending.requestId});pending=null;show(result);box.append(el('p','Choices saved.'));
      }catch(e){box.append(el('p',e.message));}
    });
  }
  button(box,'Review my private handover',async()=>{try{show(await call('read'));}catch(e){box.append(el('p',e.message));}});
}
