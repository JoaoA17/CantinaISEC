import { sources } from './config.mjs';
import { localTime, asDate, addDays, weekdays, isWeekend, isClosed, available, initialMeal, zone } from './time.mjs';

const $ = selector => document.querySelector(selector);
const dark = matchMedia('(prefers-color-scheme: dark)');
const shortDay = new Intl.DateTimeFormat('pt-PT', { weekday: 'short', timeZone: 'UTC' });
const longDay = new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const updateFormat = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'short', timeZone: zone });
const capitalize = text => text[0].toLocaleUpperCase('pt-PT') + text.slice(1);

function node(tag, value, className) {
  const element = document.createElement(tag);
  if (value) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function link(text, href, className) {
  const anchor = node('a', text, className);
  anchor.href = href;
  return anchor;
}

function details(label, ...children) {
  const element = node('details');
  element.append(node('summary', label), ...children);
  return element;
}

let data = { days: {} };
let status = null;
let error = false;
let cached = false;
let selection;
let manual = false;
let lastDay;

function updateThemeSelector() {
  const theme = document.documentElement.dataset.theme ?? (dark.matches ? 'dark' : 'light');
  const option = $('#theme input[value="' + theme + '"]');
  if (option) option.checked = true;
  $('meta[name="theme-color"]').content = theme === 'dark' ? '#59172e' : '#731931';
}

$('#theme').addEventListener('change', event => {
  const value = event.target.value;
  document.documentElement.dataset.theme = value;
  try { localStorage.setItem('cantina-theme', value); } catch { /* Optional persistence. */ }
  updateThemeSelector();
});
dark.addEventListener('change', updateThemeSelector);
updateThemeSelector();

function choose(day, meal = selection.meal) {
  selection = { day, meal };
  manual = true;
  render(new Date());
}

$('#today').addEventListener('click', () => {
  const now = new Date();
  manual = false;
  selection = initialMeal(data.days, now);
  render(now);
  $('#meal-name').focus({ preventScroll: true });
});

for (const [id, delta] of [['week-prev', -7], ['week-next', 7]]) {
  $('#' + id).addEventListener('click', () => {
    const offsetDay = addDays(selection.day, delta);
    const dates = [offsetDay, ...weekdays(offsetDay)];
    const preferred = selection.meal;
    const first = dates.find(day => available(data.days, day, preferred));
    if (first) {
      choose(first, preferred);
      return;
    }
    const other = preferred === 'almoco' ? 'jantar' : 'almoco';
    const alternate = dates.find(day => available(data.days, day, other));
    choose(alternate ?? offsetDay, alternate ? other : preferred);
  });
}
for (const button of document.querySelectorAll('[data-meal]')) {
  button.addEventListener('click', () => choose(selection.day, button.dataset.meal));
}

function renderWeek(today) {
  const existingFocus = document.activeElement?.dataset.day;
  const buttons = weekdays(selection.day).map(day => {
    const date = asDate(day);
    const button = node('button', '', 'day');
    button.type = 'button';
    button.dataset.day = day;
    button.setAttribute('aria-pressed', String(day === selection.day));
    if (day === today) button.setAttribute('aria-current', 'date');
    button.setAttribute('aria-label', longDay.format(date) + (isClosed(day) ? ', cantina encerrada' : ''));
    const weekday = shortDay.format(date).replace(/[.]/g, '').slice(0, 3);
    button.append(node('span', weekday), node('strong', String(date.getUTCDate())));
    button.addEventListener('click', () => choose(day));
    return button;
  });
  const list = $('#days');
  list.replaceChildren(...buttons);
  if (existingFocus && list.querySelector('[data-day="' + existingFocus + '"]')) {
    list.querySelector('[data-day="' + existingFocus + '"]').focus({ preventScroll: true });
  }
}

function renderDishes() {
  const { day, meal } = selection;
  const content = $('#meal-content');
  const menu = data.days[day]?.[meal];
  const entry = available(data.days, day, meal);
  const closed = menu?.closed || isClosed(day);
  const wasOpen = content.querySelector('details')?.open;
  content.replaceChildren();
  if (!entry) {
    const empty = node('div', '', 'empty');
    const title = closed ? 'Cantina encerrada' : error ? 'Ementa indisponível' : 'Sem ementa publicada';
    empty.append(node('h3', title));
    content.append(empty);
  } else {
    const dishes = node('dl', '', 'dishes');
    for (const item of entry.items) {
      const row = $('#dish-row').content.cloneNode(true);
      row.querySelector('dt').textContent = item.label;
      row.querySelector('dd').textContent = item.text;
      dishes.append(row);
    }
    content.append(dishes);
  }
  const meta = node('div', '', 'menu-meta');
  if (entry || menu?.closed) {
    meta.append(link('PDF original', (entry ?? menu).source, 'pdf-link'));
  }
  const info = node('div', '', 'source-info');
  if (entry?.notes.length) {
    const list = node('ul');
    for (const note of entry.notes) list.append(node('li', note));
    info.append(list);
  }
  info.append(node('p', 'Cantina ISEC é um projeto independente e não oficial.'),
    link('Fonte oficial · IPC', sources.food));
  if (data.updatedAt) info.append(node('p', 'Atualizado a ' + updateFormat.format(new Date(data.updatedAt))));
  const source = details(entry?.notes.length ? 'Notas e fonte' : 'Fonte', info);
  source.open = Boolean(wasOpen);
  meta.append(source);
  content.append(meta);
}

function renderFreshness(now) {
  const warning = $('#freshness');
  if (error) warning.textContent = 'Não foi possível carregar as ementas. Consulta a fonte oficial do IPC.';
  else if (status?.ok === false) warning.textContent = 'A última verificação falhou. As ementas guardadas podem estar desatualizadas.';
  else if (!navigator.onLine || cached) warning.textContent = 'Estás a ver a ementa guardada, que pode estar desatualizada.';
  else if (!status || now - Date.parse(status.checkedAt) > 18 * 3600000) warning.textContent = 'A fonte oficial não foi verificada recentemente. A ementa pode estar desatualizada.';
  else warning.textContent = '';
  warning.hidden = !warning.textContent;
}

function render(now) {
  const today = localTime(now).day;
  lastDay = today;
  const selectedDate = asDate(selection.day);
  const dateText = capitalize(longDay.format(selectedDate));
  const year = selection.day.slice(0, 4);
  $('#meal-name').textContent = selection.day.slice(0, 4) === today.slice(0, 4) ? dateText : dateText + ' de ' + year;
  $('#meal-name').tabIndex = -1;
  $('#today').hidden = selection.day === today || isWeekend(today);
  for (const button of document.querySelectorAll('[data-meal]')) {
    button.setAttribute('aria-pressed', String(button.dataset.meal === selection.meal));
  }
  renderWeek(today);
  renderDishes();
  renderFreshness(now);
}

async function json(path) {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error('Dados indisponíveis');
  return { payload: await response.json(), cached: response.headers.has('X-Cantina-Cached') };
}

async function load() {
  const [menu, verification] = await Promise.allSettled([json('menus.json'), json('freshness.json')]);
  error = menu.status === 'rejected' || !menu.value?.payload?.days;
  if (!error) data = menu.value.payload;
  cached = Boolean(menu.value?.cached);
  status = verification.status === 'fulfilled' ? verification.value.payload : null;
  const now = new Date();
  if (!manual || !selection) selection = initialMeal(data.days, now);
  render(now);
}

await load();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

function tick() {
  const now = new Date();
  const { day } = localTime(now);
  if (!manual) {
    const current = initialMeal(data.days, now);
    if (selection.day !== current.day || selection.meal !== current.meal) {
      selection = current;
      render(now);
      return;
    }
  }
  if (day !== lastDay) render(now);
  else renderFreshness(now);
}
setInterval(tick, 30_000);
addEventListener('online', load);
addEventListener('offline', tick);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
