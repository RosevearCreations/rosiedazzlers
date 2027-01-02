(() => {
  const control=document.getElementById('lowData1133');
  if(!control)return;
  const key='rd.lowData.v1133';
  let saved=null;
  try{saved=sessionStorage.getItem(key);}catch{}
  control.checked=saved===null?navigator.connection?.saveData===true:saved==='on';
  function update(){
    document.documentElement.classList.toggle('low-data1133',control.checked);
    document.getElementById('accessState1133').textContent=control.checked
      ?'Data saver on. New timeline photos and videos load when selected. Use manual refresh for updates.'
      :'Data saver off. Media uses standard loading on the next refresh.';
  }
  control.addEventListener('change',()=>{
    try{sessionStorage.setItem(key,control.checked?'on':'off');}catch{}
    update();
    document.dispatchEvent(new Event('rd-data-change'));
  });
  update();
  // Only caller-generated, escaped timeline markup goes into this inert template.
  window.rdMedia1133=(markup,kind)=>{
    if(!control.checked)return markup;
    const label=kind==='video'?'video':'photo';
    return '<button class="btn ghost" type="button" data-reveal1133>Load '+label+'</button><template>'+markup+'</template>';
  };
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('[data-reveal1133]');
    const template=button?.nextElementSibling;
    if(template?.tagName!=='TEMPLATE')return;
    const media=template.content.firstElementChild;
    if(!media||!['IMG','VIDEO'].includes(media.tagName))return;
    media.tabIndex=0;
    media.addEventListener('error',()=>{
      const message=document.createElement('span');
      message.setAttribute('role','status');
      message.tabIndex=-1;
      const wasFocused=document.activeElement===media;
      message.textContent='Media unavailable. Refresh the booking to get a current link.';
      media.replaceWith(message);
      if(wasFocused)message.focus({preventScroll:true});
    },{once:true});
    button.replaceWith(media);
    template.remove();
    media.focus();
  });
})();
