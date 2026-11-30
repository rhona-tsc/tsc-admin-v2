import test from 'node:test';
import assert from 'node:assert/strict';
import { originalRoleInstrumentFilter } from './originalsInstrumentFilter.js';

test('long project briefs produce valid instrument filters without changing the invitation role', () => {
  const role = 'Bass guitar – build the pocket with the drums and support the established harmony';
  assert.equal(originalRoleInstrumentFilter(role), 'Bass');
  assert.equal(role, 'Bass guitar – build the pocket with the drums and support the established harmony');
  for (const separator of [' – ', ' — ', ' - ', ': ']) assert.equal(originalRoleInstrumentFilter(`Keys${separator}support guitar and vocals ${'throughout '.repeat(20)}`), 'Keys');
  assert.equal(originalRoleInstrumentFilter('Drums – follow the keys and guitar guide'), 'Drums');
});
test('simple instruments, vocal roles, custom roles and production roles have sensible defaults', () => {
  for (const [role, instrument] of [['Bass guitar','Bass'],['Electric guitar','Guitar'],['Keyboard','Keys'],['Backing vocals','Vocal'],['Lead female vocalist','Vocal'],['Sax','Saxophone'],['Cello — play sustained notes','Cello'],['Mix',''],['Mastering',''],['Click track',''],['','']]) assert.equal(originalRoleInstrumentFilter(role), instrument);
  assert.equal(originalRoleInstrumentFilter('x'.repeat(81)), '');
});
