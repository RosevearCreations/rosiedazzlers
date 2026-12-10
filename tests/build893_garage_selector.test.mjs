import assert from 'node:assert/strict';
import test from 'node:test';
import { garageSelection893, uniqueGarageVehicles1113 } from '../assets/booking-vehicle-selector.js';

const id = '00112233-4455-4677-8899-aabbccddeeff';
const signedInGarage = [{ id }, { id: 'not-a-uuid' }, { name: 'missing identifier' }];

test('only a valid saved vehicle in the authenticated dashboard may be selected', () => {
  assert.equal(garageSelection893(signedInGarage, '0'), id);
  for (const input of ['', '-1', '0.0', '01', '1e0', 'Infinity', '1', '2', '3', '9999999999999999999999', '__proto__']) {
    assert.equal(garageSelection893(signedInGarage, input), null, input);
  }
});
test('missing dashboard, invalid ids and tampered indices fail closed', () => {
  for (const rows of [null, undefined, {}, [], [{id:'abc'}], [{id:123}], [{id:'  '+id+'  '}]]) {
    assert.equal(garageSelection893(rows, '0'), null);
  }
  assert.equal(garageSelection893(signedInGarage, 0), null);
});
test('booking vehicle selector never treats the client cookie as an ownership proof', async () => {
  const { readFile } = await import('node:fs/promises');
  const text = await readFile(new URL('../assets/booking-vehicle-selector.js', import.meta.url),'utf8');
  assert.match(text, /credentials: "include"/);
  assert.match(text, /cache: "no-store"/);
  assert.match(text, /clearSelectorCookie\(\);\s*const vehicles = await vehiclesPromise/);
  assert.match(text, /garageSelection893\(vehicles, rawIndex\)/);
  assert.match(text, /checkout endpoint must independently verify/);
  assert.doesNotMatch(text, /localStorage|sessionStorage/);
});

test('V11.13 garage list deduplicates canonical IDs, not similar cars',()=>{const other='10112233-4455-4677-8899-aabbccddeeff';const rows=[{id,make:'Ford'},{id:id.toUpperCase(),make:'Ford'},{id:other,make:'Ford'},{id:'invalid'},{}];assert.deepEqual(uniqueGarageVehicles1113(rows),[rows[0],rows[2]]);assert.deepEqual(uniqueGarageVehicles1113(null),[]);});
test('V11.13 accessible planner selection and editable details',async()=>{const {readFile}=await import('node:fs/promises');const page=await readFile(new URL('../booking-planner.html',import.meta.url),'utf8');assert.match(page,/uniqueGarageVehicles1113\(out.vehicles\)/);assert.match(page,/id="garageSelectionStatus1113" role="status" aria-live="polite"/);assert.match(page,/aria-pressed="false"/);assert.match(page,/vehicle.mileage_km \?\? ""/);assert.match(page,/state.activeGarageVehicleId !== vehicle.id/);});
