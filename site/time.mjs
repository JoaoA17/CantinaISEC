import { calendar, meals } from './config.mjs';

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

export function isClosed(day) {
  const weekday = asDate(day).getUTCDay();
  return weekday === 0 || weekday === 6 || calendar.closed.some(([from, to = from]) => day >= from && day <= to);
}

export function available(days, day, meal) {
  const entry = days[day]?.[meal];
  return entry?.items.length && !entry.closed && !isClosed(day) ? entry : null;
}

export function nextMeal(days, instant) {
  const { day, time } = localTime(instant);
  for (const date of Object.keys(days).filter(date => date >= day).sort()) {
    for (const [meal, slots] of Object.entries(meals)) {
      if ((date > day || time < slots.end + ':00') && available(days, date, meal)) {
        return { day: date, meal };
      }
    }
  }
  return null;
}

export function defaultSelection(days, instant) {
  const { day, time } = localTime(instant);
  return nextMeal(days, instant) ?? { day, meal: time >= meals.almoco.end + ':00' ? 'jantar' : 'almoco' };
}

export function deadline(day, time) {
  // Convert a daytime on the Lisbon calendar into an instant, including the offset on that date.
  const neutral = Date.parse(day + 'T' + time + ':00Z');
  const lisbon = localTime(new Date(neutral));
  return 2 * neutral - Date.parse(lisbon.day + 'T' + lisbon.time + 'Z');
}

export function remainingSeconds(day, meal, instant) {
  return Math.max(0, Math.ceil((deadline(day, meals[meal].reserve) - instant.getTime()) / 1000));
}
