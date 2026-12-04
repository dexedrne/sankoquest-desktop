'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { switchTimer, timerStatus, compareEquipment, shortage } = require('../app/model.js');

test('timer stores up to five recent manual observations and uses their median', () => {
  const idle = { estimate: 20, samples: [10, 15, 20, 25, 30], startedAt: null };
  const active = switchTimer(idle, 100000);
  assert.equal(timerStatus(active, 109000), '0:11');
  assert.equal(timerStatus(active, 121000), 'Check spawn');
  const ended = switchTimer(active, 140000);
  assert.deepEqual(ended.samples, [15, 20, 25, 30, 40]);
  assert.deepEqual(ended.previousMeasurement, { samples: [10, 15, 20, 25, 30], estimate: 20 });
  assert.equal(switchTimer(ended, 150000).previousMeasurement, null);
  assert.equal(ended.estimate, 25);
  assert.equal(timerStatus(ended, 141000), 'Estimate 0:25');
});
test('optional protection compares to zero and unread stats stay unknown', () => {
  assert.deepEqual(compareEquipment({ 'Magic damage': '5%' }, { 'Magic damage': '2.5%', 'Dragon protection': '20%' }),
    [['Dragon protection', '0%', '20%', '-20 pp'], ['Magic damage', '5%', '2.5%', '+2.5 pp']]);
  assert.equal(compareEquipment(null, { 'Magic attack': '5' })[0][3], '—');
});
test('an abbreviated inventory stack gives a bounded shortfall', () => {
  assert.equal(shortage(2500, { count: 2000, minimum: true }), 'Up to 500');
  assert.equal(shortage(1500, { count: 2000, minimum: true }), 'Ready');
  assert.equal(shortage(3, null), '—');
});
