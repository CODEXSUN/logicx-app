import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGeneralMasterFilterOptions, filterGeneralMasters } from '../frontend/src/general-master-filters.mjs';

const records = [
  { type: 'Colour', active: 1 },
  { type: 'Colour', active: 0 },
  { type: 'Size', active: 1 },
];

test('general master head and status filters combine and build matching option counts', () => {
  assert.deepEqual(filterGeneralMasters(records, 'Colour', 'active'), [records[0]]);
  assert.deepEqual(filterGeneralMasters(records, '', 'inactive'), [records[1]]);

  const options = buildGeneralMasterFilterOptions(records, ['Colour', 'Size'], 'Colour', 'active');
  assert.deepEqual(options.slice(0, 3).map(({ label, count, checked }) => ({ label, count, checked })), [
    { label: 'All heads', count: 2, checked: false },
    { label: 'Colour', count: 1, checked: true },
    { label: 'Size', count: 1, checked: false },
  ]);
  assert.deepEqual(options.slice(3).map(({ label, count, checked }) => ({ label, count, checked })), [
    { label: 'All', count: 2, checked: false },
    { label: 'Active', count: 1, checked: true },
    { label: 'Inactive', count: 1, checked: false },
  ]);
  assert.equal(options.some(option => 'heading' in option), false);
  assert.equal(options[3].dividerBefore, true);
});
