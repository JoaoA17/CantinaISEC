import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, available, deadline, defaultSelection, isClosed, localTime, nextMeal, remainingSeconds, startOfWeek } from '../site/time.mjs';

const item = { items: [{ label: 'Sopa', text: 'Sopa' }] };
const schedule = { almoco: item, jantar: item };
const days = {
  '2026-12-11': schedule, '2026-12-12': schedule, '2026-12-14': schedule, '2026-12-15': schedule,
  '2026-12-21': schedule, '2027-01-04': schedule, '2027-03-26': schedule,
};
const at = value => new Date(value + 'Z');

test('hoje de manhã, durante o almoço, à tarde e depois do jantar', () => {
  for (const [time, result] of [['09:00:00', 'almoco'], ['12:20:00', 'almoco'], ['14:29:59', 'almoco'],
    ['14:30:00', 'jantar'], ['19:10:00', 'jantar'], ['21:29:59', 'jantar']]) {
    assert.deepEqual(nextMeal(days, at('2026-12-14T' + time)), { day: '2026-12-14', meal: result });
  }
  assert.deepEqual(nextMeal(days, at('2026-12-14T21:30:00')), { day: '2026-12-15', meal: 'almoco' });
});

test('fim de semana e fecho do Natal respeitam a próxima data publicada', () => {
  assert.deepEqual(nextMeal(days, at('2026-12-12T15:00:00')), { day: '2026-12-14', meal: 'almoco' });
  assert.deepEqual(nextMeal(days, at('2026-12-21T09:00:00')), { day: '2027-01-04', meal: 'almoco' });
  assert.equal(available(days, '2027-03-26', 'jantar'), null);
  assert.equal(isClosed('2027-03-29'), true);
});

test('dias de semanas, meses e anos diferentes e passagem de fevereiro', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2027-01-31', 1), '2027-02-01');
  assert.equal(startOfWeek('2027-01-01'), '2026-12-28');
  assert.equal(startOfWeek('2027-01-03'), '2026-12-28');
});

test('data de Lisboa e prazos distintos em hora de inverno e de verão', () => {
  assert.deepEqual(localTime(at('2027-07-01T23:15:00')), { day: '2027-07-02', time: '00:15:00' });
  assert.equal(new Date(deadline('2027-07-02', '11:00')).toISOString(), '2027-07-02T10:00:00.000Z');
  assert.equal(new Date(deadline('2026-12-14', '16:00')).toISOString(), '2026-12-14T16:00:00.000Z');
  assert.equal(remainingSeconds('2026-12-14', 'almoco', at('2026-12-14T10:59:59')), 1);
  assert.equal(remainingSeconds('2026-12-14', 'almoco', at('2026-12-14T11:00:00')), 0);
  assert.equal(remainingSeconds('2026-12-14', 'jantar', at('2026-12-14T11:00:00')), 18000);
});

test('datas passadas nunca entram na seleção automática', () => {
  assert.equal(nextMeal(days, at('2028-01-01T08:00:00')), null);
  assert.deepEqual(defaultSelection(days, at('2028-01-01T08:00:00')), { day: '2028-01-01', meal: 'almoco' });
});
