const kinds=['weather','water','power','damage','delay','reassignment','other'];
export function interruptionRecord(action,body){
  const note=typeof body.reason==='string'?body.reason.trim():'';
  if(!note||note.length>500||!['pause','resume'].includes(action))return null;
  if(action==='resume')return {resolution:note};
  const kind=body.interruption_kind;
  if(!kinds.includes(kind))return null;
  return {kind,review_requested:body.request_review===true||['damage','reassignment'].includes(kind),note};
}
