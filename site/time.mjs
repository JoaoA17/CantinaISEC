import { calendar, lunchEndsAt } from './config.mjs';

export const zone = 'Europe/Lisbon';
const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
export function localTime(instant) {
  const [day, time] = clock.format(instant).split(' ');
  return { day, time };
}

export function asDate(day) {
  return new Date(day + 'T12:00:00Z');
}

export function addDays(day, offset) {
  const date = asDate(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function startOfWeek(day) {
  return addDays(day, -((asDate(day).getUTCDay() + 6) % 7));
}

export function weekdays(day) {
  const monday = startOfWeek(day);
  return Array.from({ length: 5 }, (_, index) => addDays(monday, index));
}

export function isWeekend(day) {
  const weekday = asDate(day).getUTCDay();
  return weekday === 0 || weekday === 6;
}

export function isClosed(day) {
  return isWeekend(day) || calendar.closed.some(([from, to = from]) => day >= from && day <= to);
}

export function available(days, day, meal) {
  const entry = days[day]?.[meal];
  return entry?.items.length && !entry.closed && !isClosed(day) ? entry : null;
}

export function initialMeal(days, instant) {
  const { day, time } = localTime(instant);
  const weekend = isWeekend(day);
  const date = weekend ? addDays(startOfWeek(day), 7) : day;
  const preferred = !weekend && time >= lunchEndsAt + ':00' ? 'jantar' : 'almoco';
  const other = preferred === 'almoco' ? 'jantar' : 'almoco';
  const meal = !available(days, date, preferred) && available(days, date, other) ? other : preferred;
  return { day: date, meal };
}
