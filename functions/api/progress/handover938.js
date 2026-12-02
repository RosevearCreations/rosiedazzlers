import {reply,rows,latest,customerReport,reportType,choiceType,save942,writeFailure942,choiceFields942,publicChoices942} from '../_lib/handover938.js';
export async function onRequestPost({request,env}) {
  try {
    if(request.headers.get('origin')!==new URL(request.url).origin)return reply({error:'Open your private progress page.'},403);
    const body=await request.json();
    if(typeof body.token!=='string'||!body.token.trim()||body.token.length>300)return reply({error:'Invalid progress link.'},400);
    const [booking]=await rows(env,'bookings',{select:'id',progress_enabled:'eq.true',progress_token:'eq.'+body.token,limit:'1'});
    if(!booking)return reply({error:'Private link unavailable.'},404);
    if(body.action==='save'){
      if(!choiceFields942.every(k=>typeof body[k]==='boolean'))return reply({error:'Review each choice.'},409);
      const result=await save942(env,{booking:booking.id,type:choiceType,expectedReport:body.report,expectedChoice:body.expectedChoice,
        requestId:body.requestId,payload:{report:body.report,...Object.fromEntries(choiceFields942.map(k=>[k,body[k]]))},actor:'Private booking link holder',token:body.token});
      const failure=writeFailure942(result);if(failure)return failure;
    }else if(body.action!=='read')return reply({error:'Unknown action.'},400);
    const report=await latest(env,booking.id,reportType);
    if(!report||report.payload.withdrawn)return reply({available:false});
    const event=await latest(env,booking.id,choiceType),choices=publicChoices942(event,report);
    const choiceRevision=event?.payload?.report===report.id?event.id:null;
    const views=choices.viewPhotos?await customerReport(env,booking.id,report):null;
    // Never return newly signed URLs after a concurrent withdrawal/revision change.
    const [current,latestChoice,link]=await Promise.all([latest(env,booking.id,reportType),latest(env,booking.id,choiceType),rows(env,'bookings',{select:'id',id:'eq.'+booking.id,progress_enabled:'eq.true',progress_token:'eq.'+body.token,limit:'1'})]);
    if(!link.length)return reply({error:'Private link unavailable.'},404);
    if(current?.id!==report.id||current.payload.withdrawn||(latestChoice?.payload?.report===report.id?latestChoice.id:null)!==choiceRevision)
      return reply({error:'The report changed. Reload before reviewing.',code:'stale_report'},409);
    return reply({available:true,report:report.id,choiceRevision,choices,views});
  }catch{return reply({error:'Private report unavailable. Retry the exact same request or reload.'},503);}
}
