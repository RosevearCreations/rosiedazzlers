import {occupiedSlots738,torontoDate738} from './booking-capacity-v738.js';

// Staff quote only within existing reservation. Spare minutes exclude remaining booked work.
export function onsiteQuote(booking,minutes,spare,now=Date.now()){
  const slots=occupiedSlots738(booking);
  if(!Number.isInteger(minutes)||!Number.isInteger(spare)||minutes<1||minutes>spare||
     spare>1440||!slots.length||booking.service_date!==torontoDate738(now)||
     !['detailing','paused'].includes(booking.current_workflow_stage||booking.job_status))return null;
  const expires=now+(spare-minutes)*60000;
  return 'On-site extra • '+minutes+' min • '+booking.service_date+' '+slots.join('+')+
    ' • approve by '+new Date(expires).toISOString();
}

export function fitsReservation(booking,note,now=Date.now()){
  const header=String(note).split('\n')[0];
  const match=header.match(/^On-site extra • (\d+) min • .* • approve by (\S+)$/);
  if(!match)return false;
  const expires=Date.parse(match[2]);
  return expires>=now && expires-now<=86400000 && header===onsiteQuote(booking,+match[1],+match[1],expires)
    && booking.service_date===torontoDate738(now);
}
