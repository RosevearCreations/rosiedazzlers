// Build 936: shared advisory terms and request matching. No reservation or payment authority.
export const exactPositiveCad936=value=>typeof value==='number'&&Number.isFinite(value)&&value>0&&/^\d+(?:\.\d{1,2})?$/.test(String(value))&&Number.isSafeInteger(Math.round(value*100));
export function guidedDepositCents936(pkg){
 if(!pkg)return 0;
 const configured=Math.round((Number(pkg.deposit_cad||0)||0)*100);
 return configured>0?configured:['premium_wash','basic_detail'].includes(pkg.code)?5000:10000;
}
export function guidedEstimate936(pkg,size,addons=[]){
 const base=pkg?.prices_cad?.[size];let subtotal=Number.isFinite(base)?Math.round(base*100):0,quoteOnly=false;
 const seen=new Set();
 for(const a of addons){if(!a||seen.has(a.code))continue;seen.add(a.code);const p=a.prices_cad?.[size];if(a.quote_required===true||!Number.isFinite(p))quoteOnly=true;else subtotal+=Math.round(p*100);}
 return {subtotal_cents:subtotal,deposit_cents:guidedDepositCents936(pkg),quote_only:quoteOnly};
}
export function minimumSlots936(policy){const n=Number(policy?.minimum_duration_slots||1);return [1,2].includes(n)?n:null;}
export function appointmentKey936({date,slot,area}={}){return JSON.stringify([date||'',slot||'',area||'']);}
export function createAvailabilityGate936(){let seq=0;return {begin(request){return {seq:++seq,key:appointmentKey936(request)};},accept(ticket,current){return ticket?.seq===seq&&ticket.key===appointmentKey936(current);}};}
export function slotFits936(data,date,slot,requireRequestedFit=false){
 if(data?.ok!==true||data.date!==date||data.blocked||data.business_hours_conflict===true||data.business_hours?.is_closed===true)return false;
 const open=slot==='FULL'?data.AM===true&&data.PM===true:['AM','PM'].includes(slot)&&data[slot]===true;
 return open&&(!requireRequestedFit||data.capacity_reconciliation_738?.requested_fit===true);
}

// V11.15 advisory basket: exact catalogue cents, never a charge or reservation.
export function manualEstimate1115({addons=[],size,selected=[],quotes=[],policy}={}){
 const rows=Array.isArray(addons)?addons:[],byCode=new Map(),ambiguous=new Set();
 for(const a of rows){if(typeof a?.code!=='string'||!/^[a-z0-9_-]{2,80}$/.test(a.code))continue;if(byCode.has(a.code))ambiguous.add(a.code);byCode.set(a.code,a);}
 const approved=policy?.enabled===true&&policy?.owner_approved===true&&typeof policy?.version==='string'&&!!policy.version.trim()&&exactPositiveCad936(policy.deposit_cad)&&minimumSlots936(policy)!==null;
 const validSize=['small','mid','oversize'].includes(size),items=[],removed=[];
 for(const code of new Set(selected)){const a=byCode.get(code);if(!approved||!validSize||ambiguous.has(code)||a?.standalone_allowed!==true||a?.quote_required===true||!exactPositiveCad936(a?.prices_cad?.[size])){removed.push(code);continue;}items.push({code,label:String(a.name||code),cents:Math.round(a.prices_cad[size]*100)});}
 const payable=new Set(items.map(x=>x.code));const quoteCodes=[...new Set(quotes)].filter(c=>byCode.has(c)&&!ambiguous.has(c)&&!payable.has(c));
 const subtotal=items.reduce((sum,x)=>sum+x.cents,0),deposit=approved?Math.round(policy.deposit_cad*100):null;
 const validTotal=Number.isSafeInteger(subtotal),ready=approved&&validSize&&validTotal&&items.length>0&&items.length<=12&&subtotal>=deposit&&removed.length===0;
 return {items,removed,quoteCodes,subtotal_cents:validTotal?subtotal:null,deposit_cents:deposit,balance_before_tax_cents:ready?subtotal-deposit:null,minimum_duration_slots:approved?minimumSlots936(policy):null,ready,approved};
}

// V11.19: distinguish a catalogue estimate, a verified gift redemption and payment setup.
// The checkout contract has no authoritative tax/travel line; never infer either.
export function checkoutBreakdown1119({subtotal_cents,deposit_cents}={}){
 if(!Number.isSafeInteger(subtotal_cents)||subtotal_cents<=0||!Number.isSafeInteger(deposit_cents)||deposit_cents<0||deposit_cents>subtotal_cents)return null;
 return {subtotal_cents,deposit_cents,balance_before_unconfirmed_adjustments_cents:subtotal_cents-deposit_cents,tax_cents:null,travel_cents:null,gift_credit_cents:null,paid_cents:null};
}
export function checkoutReceipt1119(out){
 if(out?.ok!==true||!['gift_only_confirm','stripe','paypal'].includes(out.mode))return null;
 const {payable_now_cents:due,gift_redeemed_cents:gift,remaining_due_cents:remaining}=out;
 if(![due,gift,remaining].every(v=>Number.isSafeInteger(v)&&v>=0))return null;
 if(out.mode==='gift_only_confirm'&&(out.booking_status!=='confirmed'||due!==0))return null;
 return {due,gift,remaining,state:out.mode==='gift_only_confirm'?'gift_confirmed':'payment_pending',payment_verified:false};
}
