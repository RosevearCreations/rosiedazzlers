import {createBacktestFixtures} from '../../../assets/rosie-demo-backtest-v1110.mjs';
import {evaluateCapacity738} from './booking-capacity-v738.js';

// No caller-provided booking, payment or identity data. Each run starts empty.
export function replay1134(vehicles=[]){
  const fixtures=createBacktestFixtures(vehicles);
  const nowMs=Date.parse(fixtures.as_of+'T17:00:00Z');
  function check(item,bookings=[],duration=item.duration_minutes){
    const slot=item.start<'12:00'?'AM':'PM';
    return evaluateCapacity738({date:item.date,bookings,nowMs,
      requestedStartSlot:slot,requestedDurationSlots:duration>240?2:1}).requested_fit===true;
  }
  const held={id:'simulated',status:'confirmed',start_slot:'AM',duration_slots:1};
  const release={...held,status:'cancelled'};
  const bookings=fixtures.bookings.map(item=>{
    const fit=check(item);
    let outcome='Capacity unavailable';
    if(item.scenario==='quote_first')outcome='Quote required';
    else if(item.scenario==='maintenance_follow_up')outcome='Review upkeep only';
    else if(item.scenario==='cancellation')outcome=!check(item,[held])&&check(item,[release])?'Capacity released':'Check release';
    else if(fit)outcome='Slot fits';
    return {...item,outcome};
  });
  const scenarios=fixtures.scenarios.map(item=>{
    let pass=false;
    switch(item.scenario){
      case 'capacity_baseline':pass=check(item);break;
      case 'overlapping_booking':pass=!check(item,[held]);break;
      case 'reschedule':pass=check(item,[release])&&check({...item,date:item.replacement_date})&&!check({...item,date:item.replacement_date},[held]);break;
      case 'add_on_duration_conflict':pass=check(item,[{...held,start_slot:'PM'}])&&!check(item,[{...held,start_slot:'PM'}],item.duration_minutes+item.extra_minutes);break;
      case 'weather_cancellation':pass=!check(item,[held])&&check(item,[release]);break;
      case 'missing_water_or_power':pass=item.water_available===false||item.power_available===false;break;
      case 'duplicate_submission':{
        const seen=new Map();
        for(const request of [item,item])if(!seen.has(request.idempotency_key)&&check(request,[...seen.values()]))seen.set(request.idempotency_key,held);
        pass=seen.size===1&&!!item.idempotency_key;break;
      }
      case 'simulated_deposit_failure':pass=!check(item,[{...held,status:'pending'}])&&check(item,[{...held,status:'failed'}]);break;
    }
    return {...item,pass};
  });
  return {...fixtures,bookings,scenarios};
}
