import { meals, sources, calendar, prices } from './config.mjs';
import { localTime, asDate, addDays, startOfWeek, isClosed, available, nextMeal, defaultSelection, remainingSeconds, zone } from './time.mjs';

const $ = selector => document.querySelector(selector);
const svg = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon: '<path d="M20.7 14A9 9 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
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
const shortDate = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekDate = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const updateFormat = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'short', timeZone: zone });
const capitalize = text => text[0].toLocaleUpperCase('pt-PT') + text.slice(1);
const timeText = text => text.replace(':', 'h');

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
let installPrompt;
let lastDay;

function updateThemeButton() {
  const isDark = (document.documentElement.dataset.theme ?? (dark.matches ? 'dark' : 'light')) === 'dark';
  $('#theme').innerHTML = icon(isDark ? 'sun' : 'moon');
  $('#theme').setAttribute('aria-label', isDark ? 'Ativar modo claro' : 'Ativar modo escuro');
  $('meta[name="theme-color"]').content = isDark ? '#26191d' : '#781c35';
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
$('#reservation-source').href = sources.booking;
$('#price').textContent = prices[0][1];

function serviceInfo() {
  const schedule = node('dl', '', 'schedule');
  for (const [meal, slot] of Object.entries(meals)) {
    const term = node('dt');
    term.innerHTML = icon(meal === 'almoco' ? 'sun' : 'moon');
    term.append(slot.name);
    schedule.append(term, node('dd', timeText(slot.start) + ' – ' + timeText(slot.end)));
  }
  const priceList = node('dl', '', 'price-list');
  for (const [who, cost] of prices) priceList.append(node('dt', who), node('dd', cost));
  $('#service-content').append(
    schedule,
    link('Calendário oficial ↗', sources.schedule, 'small-link'),
    details('Preçário', priceList, link('Tabela oficial de preços ↗', sources.prices, 'small-link')),
    details('Alergénios', node('p', 'O IPC publica um aviso geral sobre alergénios. Para confirmar os ingredientes de um prato, contacta a cantina.'),
      link('Aviso oficial de alergénios ↗', sources.allergies, 'small-link')),
  );
}
serviceInfo();

function choose(day, meal = selection.meal) {
  selection = { day, meal };
  manual = true;
  render(new Date());
}

$('#today').addEventListener('click', () => {
  const now = new Date();
  const { day, time } = localTime(now);
  const preferred = time >= meals.almoco.end + ':00' ? 'jantar' : 'almoco';
  choose(day, preferred);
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
  const end = addDays(start, 6);
  const otherYear = asDate(end).getUTCFullYear() !== asDate(start).getUTCFullYear();
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const startText = sameMonth ? asDate(start).getUTCDate() : otherYear ? weekDate.format(asDate(start)) + ' de ' + start.slice(0, 4) : weekDate.format(asDate(start));
  $('#week-range').textContent = startText + ' – ' + weekDate.format(asDate(end)) + ' de ' + end.slice(0, 4);
  const existingFocus = document.activeElement?.dataset.day;
  const buttons = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(start, index);
    const date = asDate(day);
    const button = node('button', '', 'day');
    button.type = 'button';
    button.dataset.day = day;
    const served = Object.keys(meals).some(meal => available(data.days, day, meal));
    button.dataset.served = String(served);
    button.setAttribute('aria-pressed', String(day === selection.day));
    if (day === today) button.setAttribute('aria-current', 'date');
    button.setAttribute('aria-label', longDay.format(date) + (served ? ', ementa disponível' : isClosed(day) ? ', encerrada' : ', sem ementa publicada'));
    const weekday = shortDay.format(date).replace(/[.]/g, '');
    button.append(node('span', weekday, 'day-name'), node('span', weekday.slice(0, 3), 'day-abbr'),
      node('strong', String(date.getUTCDate())), node('i'));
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

function renderDishes(today) {
  const { day, meal } = selection;
  const content = $('#meal-content');
  const menu = data.days[day]?.[meal];
  const entry = available(data.days, day, meal);
  const closed = menu?.closed || isClosed(day);
  content.replaceChildren();
  if (!entry) {
    const empty = node('div', '', 'empty');
    const title = closed ? 'Cantina encerrada' : 'Ementa indisponível';
    const reason = closed ? 'Consulta os outros dias ou vê a próxima refeição publicada.' : error ? 'Os dados da ementa estão temporariamente indisponíveis.' : 'Ainda não há uma ementa publicada para esta refeição.';
    empty.append(node('h3', title), node('p', reason));
    if (menu?.closed) empty.append(link('Ver aviso no PDF oficial ↗', menu.source));
    else if (!closed) empty.append(link('Consultar a fonte oficial ↗', sources.food));
    content.append(empty);
    return;
  }
  if (day < today) content.append(node('p', 'Ementa de arquivo', 'archive'));
  const dishes = node('dl', '', 'dishes');
  for (const item of entry.items) {
    const row = $('#dish-row').content.cloneNode(true);
    row.querySelector('.dish-icon').innerHTML = icon(dishStyle(item.label));
    row.querySelector('.dish-icon').dataset.kind = dishStyle(item.label);
    row.querySelector('.dish-label').textContent = item.label;
    row.querySelector('dd').textContent = item.text;
    dishes.append(row);
  }
  const doc = link('PDF original', entry.source, 'pdf-link');
  doc.insertAdjacentHTML('afterbegin', icon('file'));
  doc.append(node('span', '↗', 'out'));
  const meta = node('div', '', 'menu-meta');
  meta.append(doc);
  if (entry.notes.length) {
    const list = node('ul');
    for (const note of entry.notes) list.append(node('li', note));
    meta.append(details('Notas da ementa', list));
  }
  content.append(dishes, meta);
}

function renderBooking(now) {
  const { day, meal } = selection;
  const hasMenu = available(data.days, day, meal);
  const cutoff = meals[meal].reserve;
  const context = $('#reservation-context');
  const today = localTime(now).day;
  const applicable = hasMenu && day >= today && day >= calendar.from && day <= calendar.to;
  const seconds = applicable ? remainingSeconds(day, meal, now) : 0;
  let message = 'Consulta a disponibilidade na plataforma.';
  if (applicable) {
    message = seconds ? 'Prazo indicado · ' + (day === today ? 'Hoje' : capitalize(shortDate.format(asDate(day)))) + ', ' + timeText(cutoff)
      : 'O prazo indicado de ' + timeText(cutoff) + ' terminou.';
  }
  if (context.textContent !== message) context.textContent = message;
  const timer = $('#countdown');
  timer.hidden = !seconds;
  if (seconds) {
    const hours = Math.floor(seconds / 3600);
    timer.textContent = [hours, Math.floor(seconds / 60) % 60, seconds % 60].map(unit => String(unit).padStart(2, '0')).join(' : ');
  }
}

function renderFreshness(now) {
  const warning = $('#freshness');
  if (error) warning.textContent = 'Não foi possível carregar as ementas. Consulta a fonte oficial do IPC.';
  else if (status?.ok === false) warning.textContent = 'A última verificação falhou. As ementas guardadas podem estar desatualizadas.';
  else if (!navigator.onLine || cached) warning.textContent = 'Estás a ver a ementa guardada, que pode estar desatualizada.';
  else if (!status || now - Date.parse(status.checkedAt) > 18 * 3600000) warning.textContent = 'A fonte oficial não foi verificada recentemente. A ementa pode estar desatualizada.';
  else warning.textContent = '';
  warning.hidden = !warning.textContent;
  $('#updated').textContent = data.updatedAt ? 'Ementas atualizadas a ' + updateFormat.format(new Date(data.updatedAt)) : '';
}

function render(now) {
  const today = localTime(now).day;
  lastDay = today;
  const upcoming = nextMeal(data.days, now);
  const isNext = upcoming?.day === selection.day && upcoming.meal === selection.meal;
  const showDate = capitalize(longDay.format(asDate(selection.day)));
  $('#hero-date').textContent = '';
  if (upcoming) {
    const label = upcoming.day === today ? 'Hoje' : capitalize(longDay.format(asDate(upcoming.day)));
    const jump = node('button', 'Próxima refeição', 'hero-jump');
    jump.type = 'button';
    jump.addEventListener('click', () => {
      manual = false;
      selection = defaultSelection(data.days, new Date());
      render(new Date());
      $('#meal-name').scrollIntoView({ block: 'nearest' });
      $('#meal-name').focus({ preventScroll: true });
    });
    $('#hero-date').append(jump, node('span', ' · ' + label + ' · ' + meals[upcoming.meal].name));
  } else {
    $('#hero-date').textContent = 'Sem próxima ementa publicada';
  }
  $('#selection-label').textContent = isNext ? (selection.day === today ? 'Hoje · Próxima refeição' : 'Próxima refeição') : selection.day === today ? 'Hoje' : selection.day < today ? 'Ementa anterior' : 'Ementa';
  $('#meal-name').textContent = showDate;
  $('#meal-name').tabIndex = -1;
  for (const button of document.querySelectorAll('[data-meal]')) {
    button.setAttribute('aria-pressed', String(button.dataset.meal === selection.meal));
  }
  renderWeek(today);
  renderDishes(today);
  renderBooking(now);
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
  if (!manual || !selection) selection = defaultSelection(data.days, now);
  render(now);
}

await load();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

let lastMinute;
function tick() {
  const now = new Date();
  const { day, time } = localTime(now);
  const minute = day + time.slice(0, 5);
  if (!manual) {
    const current = defaultSelection(data.days, now);
    if (selection.day !== current.day || selection.meal !== current.meal) {
      selection = current;
      render(now);
      return;
    }
  }
  if (day !== lastDay || (manual && minute !== lastMinute && Object.values(meals).some(meal => time.startsWith(meal.end)))) {
    render(now);
  } else {
    renderBooking(now);
    if (minute !== lastMinute) renderFreshness(now);
  }
  lastMinute = minute;
}
setInterval(tick, 1000);
addEventListener('online', load);
addEventListener('offline', tick);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });

const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
$('#install').hidden = Boolean(standalone);
addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; });
addEventListener('appinstalled', () => { $('#install').hidden = true; });
$('#install').addEventListener('click', async () => {
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    await prompt.prompt();
  } else {
    $('#install-help').showModal();
  }
});
