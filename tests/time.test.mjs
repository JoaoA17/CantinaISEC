import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, available, initialMeal, isClosed, localTime, startOfWeek, weekdays } from '../site/time.mjs';

const item = { items: [{ label: 'Sopa', text: 'Sopa' }] };
const schedule = { almoco: item, jantar: item };
const days = {
  '2026-12-11': schedule, '2026-12-12': schedule, '2026-12-14': schedule, '2026-12-15': schedule,
  '2026-12-16': { jantar: item }, '2026-12-17': { almoco: item },
  '2026-12-21': schedule, '2027-01-04': schedule, '2027-03-26': schedule,
};
const at = value => new Date(value + 'Z');

test('hoje de manhã, durante o almoço, à tarde e depois do jantar', () => {
  for (const [time, result] of [['09:00:00', 'almoco'], ['12:20:00', 'almoco'], ['14:29:59', 'almoco'],
    ['14:30:00', 'jantar'], ['19:10:00', 'jantar'], ['23:59:59', 'jantar']]) {
    assert.deepEqual(initialMeal(days, at('2026-12-14T' + time)), { day: '2026-12-14', meal: result });
  }
});

test('ao fim de semana abre na segunda-feira; os fechos nos dias úteis continuam visíveis', () => {
  assert.deepEqual(initialMeal(days, at('2026-12-12T15:00:00')), { day: '2026-12-14', meal: 'almoco' });
  assert.deepEqual(initialMeal(days, at('2026-12-13T23:59:59')), { day: '2026-12-14', meal: 'almoco' });
  assert.deepEqual(initialMeal(days, at('2026-12-21T09:00:00')), { day: '2026-12-21', meal: 'almoco' });
  assert.equal(available(days, '2026-12-12', 'jantar'), null);
  assert.equal(available(days, '2027-03-26', 'jantar'), null);
  assert.equal(isClosed('2027-03-29'), true);
});

test('dias de semanas, meses e anos diferentes e passagem de fevereiro', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2027-01-31', 1), '2027-02-01');
  assert.equal(startOfWeek('2027-01-01'), '2026-12-28');
  assert.equal(startOfWeek('2027-01-03'), '2026-12-28');
  assert.deepEqual(weekdays('2027-01-02'), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
});

test('data e seleção segundo a hora de Lisboa no verão', () => {
  assert.deepEqual(localTime(at('2027-07-01T23:15:00')), { day: '2027-07-02', time: '00:15:00' });
  assert.deepEqual(initialMeal({}, at('2027-07-02T13:29:59')), { day: '2027-07-02', meal: 'almoco' });
  assert.deepEqual(initialMeal({}, at('2027-07-02T13:30:00')), { day: '2027-07-02', meal: 'jantar' });
});

test('quando só existe uma ementa para hoje, essa refeição aparece primeiro', () => {
  assert.deepEqual(initialMeal(days, at('2026-12-16T08:00:00')), { day: '2026-12-16', meal: 'jantar' });
  assert.deepEqual(initialMeal(days, at('2026-12-17T17:00:00')), { day: '2026-12-17', meal: 'almoco' });
  assert.deepEqual(initialMeal(days, at('2028-01-01T08:00:00')), { day: '2028-01-03', meal: 'almoco' });
});
