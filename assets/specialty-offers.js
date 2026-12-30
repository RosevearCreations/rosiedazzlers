(()=>{
  const load=document.getElementById('loadSpecialty'),out=document.getElementById('specialtyOffers');
  let generation=0;
  function clear(){
    generation++;
    out.replaceChildren();
    load.disabled=false;
  }
  window.addEventListener('pagehide',clear);
  async function request(payload){
    const response=await fetch('/api/client/specialty_offer',{method:'POST',cache:'no-store',redirect:'error',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const data=await response.json();
    if(!response.ok||!data.ok)throw Error();
    return data.offers;
  }
  async function refresh(change){
    const token=++generation;
    load.disabled=true;
    out.textContent='Loading quotes…';
    try{
      if(change)await request(change);
      if(token!==generation)return;
      const offers=await request({action:'list'});
      if(token!==generation)return;
      out.textContent=offers.length?'':'No specialty quotes available.';
      for(const offer of offers){
        const article=document.createElement('article');
        const heading=document.createElement('h3');
        heading.textContent=offer.asset+' — '+offer.status.replace('scope_','');
        article.append(heading);
        for(const line of [offer.scope,offer.total,offer.duration,'Valid until '+new Date(offer.expires).toLocaleString()]){
          const p=document.createElement('p');
          p.textContent=line;
          article.append(p);
        }
        if(offer.status==='scope_offered')for(const action of ['accept','decline']){
          const button=document.createElement('button');
          button.type='button';
          button.className='btn ghost';
          button.textContent=action==='accept'?'Accept quote':'Decline quote';
          button.onclick=()=>{
            if(token===generation&&confirm(button.textContent+' for '+offer.asset+'? This response is final.'))
              refresh({action,id:offer.id,version:offer.version});
          };
          article.append(button);
        }
        out.append(article);
      }
    }catch{
      if(token===generation)out.textContent='Unable to confirm quotes. Sign in with a verified account and refresh before trying again.';
    }finally{if(token===generation)load.disabled=false;}
  }
  load.onclick=()=>refresh();
})();
