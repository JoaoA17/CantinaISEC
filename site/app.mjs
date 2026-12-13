import { meals, sources } from './config.mjs';
import { localTime, asDate, addDays, startOfWeek, isClosed, available, selectToday, zone } from './time.mjs';

const $ = selector => document.querySelector(selector);
const svg = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon: '<path d="M20.7 14A9 9 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  soup: '<path d="M3 13h18a7 7 0 0 1-7 6h-4a7 7 0 0 1-7-6Zm5 8h8M8 9c-2-2 2-2 0-5m4 5c-2-2 2-2 0-5m4 5c-2-2 2-2 0-5"/>',
  fish: '<path d="M18 10l3-3v10l-3-3c-3 5-11 5-15-2 4-7 12-7 15-2Z"/><path d="M7.5 11.8h.1"/>',
  meat: '<path d="m9 15-3 3m0 0c-2-1-3 1-2 2s3 0 2-2c2 1 3-1 2-2s-3 0-2 2Z"/><path d="M9 15c-5-4 0-11 6-12 5-1 8 4 5 8-3 4-7 7-11 4Z"/>',
  leaf: '<path d="M20 4c0 12-4 15-9 15a6 6 0 0 1-6-6c0-5 5-8 15-9ZM4 21l10-10"/>',
  fruit: '<path d="M12 8c-5-4-10 0-8 6s4 8 8 5c4 3 6 1 8-5s-3-10-8-6Zm0 0c0-3 2-5 5-5"/>',
  plate: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/>',
  file: '<path d="M6 3h7l5 5v13H6V3Zm7 0v6h5M9 13h6m-6 4h6"/>',
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + svg[name] + '</svg>';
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

function updateThemeButton() {
  const isDark = (document.documentElement.dataset.theme ?? (dark.matches ? 'dark' : 'light')) === 'dark';
  $('#theme').innerHTML = icon(isDark ? 'sun' : 'moon');
  $('#theme').setAttribute('aria-label', isDark ? 'Ativar modo claro' : 'Ativar modo escuro');
  $('meta[name="theme-color"]').content = isDark ? '#59172e' : '#731931';
  return isDark;
}

$('#theme').addEventListener('click', () => {
  const value = updateThemeButton() ? 'light' : 'dark';
  document.documentElement.dataset.theme = value;
  try { localStorage.setItem('cantina-theme', value); } catch { /* Optional persistence. */ }
  updateThemeButton();
});
dark.addEventListener('change', updateThemeButton);
updateThemeButton();

$('#week-prev').innerHTML = icon('left');
$('#week-next').innerHTML = icon('right');

function choose(day, meal = selection.meal) {
  selection = { day, meal };
  manual = true;
  render(new Date());
}

$('#today').addEventListener('click', () => {
  const now = new Date();
  manual = false;
  selection = selectToday(data.days, now);
  render(now);
  $('#meal-name').focus({ preventScroll: true });
});

for (const [id, delta] of [['week-prev', -7], ['week-next', 7]]) {
  $('#' + id).addEventListener('click', () => {
    const offsetDay = addDays(selection.day, delta);
    const monday = startOfWeek(offsetDay);
    const dates = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
    const preferred = selection.meal;
    const first = [offsetDay, ...dates].find(day => available(data.days, day, preferred));
    if (first) {
      choose(first, preferred);
      return;
    }
    const other = preferred === 'almoco' ? 'jantar' : 'almoco';
    const alternate = [offsetDay, ...dates].find(day => available(data.days, day, other));
    choose(alternate ?? offsetDay, alternate ? other : preferred);
  });
}
for (const button of document.querySelectorAll('[data-meal]')) {
  button.innerHTML = icon(button.dataset.meal === 'almoco' ? 'sun' : 'moon') + meals[button.dataset.meal].name;
  button.addEventListener('click', () => choose(selection.day, button.dataset.meal));
}

function renderWeek(today) {
  const start = startOfWeek(selection.day);
  const existingFocus = document.activeElement?.dataset.day;
  const buttons = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(start, index);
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

function dishStyle(label) {
  if (/^Sopa/i.test(label)) return 'soup';
  if (/^Peixe/i.test(label)) return 'fish';
  if (/^Carne/i.test(label)) return 'meat';
  if (/^(Vegetari|Vegano|Salada)/i.test(label)) return 'leaf';
  if (/^(Sobremesa|Fruta|Doce)/i.test(label)) return 'fruit';
  return 'plate';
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
      const kind = dishStyle(item.label);
      row.querySelector('.dish-icon').innerHTML = icon(kind);
      row.querySelector('.dish-icon').dataset.kind = kind;
      row.querySelector('.dish-label').textContent = item.label;
      row.querySelector('dd').textContent = item.text;
      dishes.append(row);
    }
    content.append(dishes);
  }
  const meta = node('div', '', 'menu-meta');
  if (entry || menu?.closed) {
    const doc = link('PDF original', (entry ?? menu).source, 'pdf-link');
    doc.insertAdjacentHTML('afterbegin', icon('file'));
    meta.append(doc);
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
  $('#today').hidden = selection.day === today;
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
  if (!manual || !selection) selection = selectToday(data.days, now);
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
    const current = selectToday(data.days, now);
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
