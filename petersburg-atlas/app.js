'use strict';

const byId = id => document.getElementById(id);
const panel = byId('panel');
const query = byId('query');
const actions = byId('actions');
const sections = [
  [1, 'Смольный и набережные', '#007567'],
  [9, 'От «Авроры» до Стрелки', '#235eaa'],
  [19, 'Васильевский остров', '#8c3d69', 'full'],
  [21, 'Дворцовая и Исаакиевская', '#a34b19'],
  [31, 'Мойка и Коломна', '#74429c'],
  [37, 'Измайловская слобода и канал Грибоедова', '#186881', 'full'],
  [41, 'Казанский собор и Летний сад', '#38702f'],
  [52, 'Театры и Фонтанка', '#b22f59'],
  [60, 'Петербург Достоевского и Лавра', '#006c88']
];
const km = m => (m / 1000).toFixed(1).replace('.', ',') + ' км';
const walk = m => m >= 1000 ? km(m) : Math.round(m / 5) * 5 + ' м';
const duration = m => {
  const minutes = Math.round(m / 75);
  return (minutes >= 60 ? Math.floor(minutes / 60) + ' ч ' : '') + minutes % 60 + ' мин';
};
const external = (url, label) => '<a target="_blank" rel="noopener" href="' + url + '">' + label + ' ↗</a>';

// Derive numbering, section boundaries and mileage from the same polylines as the map.
function makeRoute(mode) {
  const keys = routes[mode];
  let total = 0;
  let group = 0;
  const stops = [];
  const stages = sections
    .filter(([, , , only]) => !only || only === mode)
    .map(([id, name, color]) => ({id, name, color, path: [], meters: 0}));
  function append(id, point, leg = 0) {
    stops.push({id, point, leg, group, at: total, ...places[id]});
    total += leg;
  }
  keys.forEach(key => {
    const id = parseInt(key, 10);
    if (stages[group + 1]?.id === id) group++;
    const stage = stages[group];
    const path = tracks[key];
    const meters = path.slice(1).reduce((s, p, i) => s + L.latLng(p).distanceTo(path[i]), 0);
    stage.start ??= stops.length;
    stage.end = stops.length + 1;
    stage.path.push(...path);
    stage.meters += meters;
    append(id, path[0], meters);
  });
  const last = keys.at(-1);
  append(parseInt(last.split('-')[1], 10), tracks[last].at(-1));
  return {total, stops, stages};
}
const variants = {short: makeRoute('short'), full: makeRoute('full')};
let mode = 'short';
let route = variants[mode];
let selected = -1;
let section = -1;
let preview = false;
const expand = byId('expand');
function setExpanded(active) {
  document.querySelector('main').classList.toggle('expanded', active);
  expand.setAttribute('aria-pressed', active);
  expand.title = active ? 'Свернуть карту' : 'Развернуть карту';
  expand.setAttribute('aria-label', expand.title);
}
expand.onclick = () => setExpanded(expand.getAttribute('aria-pressed') !== 'true');

const map = L.map('map', {
  minZoom: 10, maxZoom: 19, zoomSnap: 0.25, zoomControl: false,
  maxBounds: [[59.8, 30.0], [60.1, 30.65]], zoomAnimation: false,
  attributionControl: false, keyboard: true
});
L.control.attribution({prefix: false}).addTo(map);
L.control.zoom({position: 'topright', zoomInTitle: 'Приблизить', zoomOutTitle: 'Отдалить'}).addTo(map);
L.control.scale({imperial: false, maxWidth: 95}).addTo(map);
const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19, keepBuffer: 2, updateWhenIdle: true,
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
});
let failures = 0;
tiles.on('loading', () => { failures = 0; });
tiles.on('tileerror', () => { failures++; });
tiles.on('load', () => { byId('warning').hidden = !failures; });
byId('retry').onclick = () => { byId('warning').hidden = true; tiles.redraw(); };
tiles.addTo(map);
const lines = L.layerGroup().addTo(map);
const markers = L.layerGroup().addTo(map);

function drawLines() {
  lines.clearLayers();
  for (const outline of [true, false]) {
    route.stages.forEach((s, i) => {
      const muted = preview || (section >= 0 && i !== section);
      L.polyline(s.path, {
        color: outline ? '#fff' : s.color, weight: outline ? 8 : 4.5,
        opacity: muted ? 0.32 : 0.98, interactive: !outline
      }).on('click', () => showStage(i)).addTo(lines);
    });
  }
  if (preview) {
    for (const color of ['white', '#005e55']) {
      L.polyline(tracks[routes[mode][selected]], {
        color, weight: color === 'white' ? 10 : 6, interactive: false
      }).addTo(lines);
    }
  }
}

function fit(path, maxZoom = 17) {
  const width = map.getSize().x;
  const small = map.getSize().y < 260;
  map.fitBounds(L.latLngBounds(path), {
    paddingTopLeft: [width < 500 ? 24 : 45, small ? 28 : 58],
    paddingBottomRight: [width < 500 ? 30 : 45, small ? 26 : 38], animate: false, maxZoom
  });
}

// Group overlapping stops in screen pixels. A group always zooms in, even for
// points on different sections of the walk that happen to be on the same street.
function drawMarkers() {
  markers.clearLayers();
  const groups = [];
  route.stops.forEach((s, i) => {
    const xy = map.latLngToLayerPoint(s.point);
    groups.push({xy, ids: [i]});
  });
  const limit = map.getZoom() >= 19 ? 0 : 37;
  for (let i = 0; i < groups.length; i++) {
    const a = groups[i];
    const j = groups.findIndex((b, k) => k > i && a.xy.distanceTo(b.xy) < limit);
    if (j < 0) continue;
    const [b] = groups.splice(j, 1);
    a.xy = a.xy.multiplyBy(a.ids.length).add(b.xy.multiplyBy(b.ids.length))
      .divideBy(a.ids.length + b.ids.length);
    a.ids.push(...b.ids);
    i = -1; // New centre may overlap a previously checked group.
  }
  for (const {xy, ids} of groups) {
    const many = ids.length > 1;
    const first = route.stops[ids[0]];
    const active = ids.includes(selected);
    const inStage = ids.some(i => route.stops[i].group === section || i === route.stages[section]?.end);
    const muted = preview ? !active && !ids.includes(selected + 1) : section >= 0 && !inStage && !active;
    const title = many ? 'Приблизить группу · ' + placeCount(ids.length) : (ids[0] + 1) + '. ' + first.name;
    const color = route.stages[first.group].color;
    const label = many ? '×' + ids.length : ids[0] + 1;
    const css = 'pin' + (many ? ' cluster' : '') + (active ? ' active' : '') + (muted ? ' muted' : '');
    const icon = L.divIcon({
      className: css, iconSize: [34, 34],
      html: '<span style="--color:' + color + '">' + label + '</span>'
    });
    const marker = L.marker(many ? map.layerPointToLatLng(xy) : first.point, {
      title, icon, keyboard: true, riseOnHover: true, zIndexOffset: active ? 2000 : muted ? -1000 : 0
    }).addTo(markers);
    const element = marker.getElement();
    element.setAttribute('aria-label', title);
    if (selected < 0 && section < 0 && map.getZoom() <= 15) {
      if (ids.includes(0)) element.dataset.landmark = 'Старт';
      if (ids.includes(route.stops.length - 1)) element.dataset.landmark = 'Финиш';
    }
    marker.on('click', () => {
      if (!many) return showPlace(ids[0]);
      const bounds = L.latLngBounds(ids.map(i => route.stops[i].point));
      const z = Math.max(map.getZoom() + 1, map.getBoundsZoom(bounds, false, [90, 115]));
      map.setView(bounds.getCenter(), Math.min(19, z), {animate: false});
    });
  }
}


function render(html, buttons = '') {
  panel.innerHTML = html;
  panel.scrollTop = 0;
  actions.innerHTML = buttons;
  actions.hidden = !buttons;
}
function setView(i = -1, j = -1) {
  setExpanded(false);
  preview = false;
  selected = i;
  section = j;
  query.value = '';
  query.blur();
  drawLines();
}
function placeCount(n) {
  const last = n % 10;
  const ending = n % 100 >= 11 && n % 100 <= 14 ? 'мест' :
    last === 1 ? 'место' : last >= 2 && last <= 4 ? 'места' : 'мест';
  return n + ' ' + ending;
}
function stats(count, meters) {
  return '<div class="stats"><b>' + placeCount(count) + '</b><span>' + km(meters) + '</span><span>≈ ' +
    duration(meters) + '</span></div>';
}
function showHome() {
  setView();
  const list = route.stages.map((s, i) =>
    '<button class="row" data-stage="' + i + '" style="--color:' + s.color + '">' +
      '<span class="num">' + (i + 1) + '</span><span>' + s.name +
      '<small>№ ' + (s.start + 1) + '–' + (s.end + 1) + ' · ' + km(s.meters) + '</small></span><i>›</i></button>'
  ).join('');
  render('<div class="intro"><h2>Маршрут прогулки</h2>' + stats(route.stops.length, route.total) +
    '<p>Время без остановок при 4,5 км/ч. Нажмите на участок или приблизьте группу меток ×2, ×3…</p></div>' +
    list + '<div class="foot">' +
    (mode === 'short' ? 'В расширенном варианте можно пройти по линиям Васильевского острова, увидеть сфинксов у Академии художеств и выйти к Фонтанке через Коломну.' :
      'Прогулку удобно разделить на два дня у Синего моста. На следующий день начните с участка «Мойка и Коломна».') +
    '<p>Метки показывают точки осмотра. Уточните часы работы садов и крепости, разводку мостов и временные ограничения. Подход к Иоанновскому мосту показан приблизительно.</p>' +
    'Пешеходные линии · ' + external('https://routing.openstreetmap.de/about.html', 'OSRM / FOSSGIS') +
    '<br>Данные © ' + external('https://www.openstreetmap.org/copyright', 'OpenStreetMap, ODbL') +
    ' · ' + external('https://leafletjs.com/', 'Leaflet') + '</div>',
    '<button class="primary" data-index="0">Начать у Смольного собора <span>→</span></button>');
  fit(route.stages.flatMap(s => s.path));
  drawMarkers();
}

function row(i, other = false) {
  const r = other ? variants.full : route;
  const p = r.stops[i];
  return '<button class="row" data-index="' + i + '" ' + (other ? 'data-full ' : '') +
    'style="--color:' + r.stages[p.group].color + '"><span class="num">' + (i + 1) +
    '</span><span>' + p.name + '<small>' + (other ? 'Расширенный маршрут' : km(p.at) + ' от старта') +
    '</small></span><i>›</i></button>';
}
function showStage(j) {
  setView(-1, j);
  const s = route.stages[j];
  let html = '<div class="intro"><button class="back" data-home>← Весь маршрут</button>' +
    '<h2>' + s.name + '</h2>' + stats(s.end - s.start + 1, s.meters) + '</div>';
  for (let i = s.start; i <= s.end; i++) html += row(i);
  render(html, '<button data-index="' + s.start + '" class="primary">К началу участка →</button>' +
    (j < route.stages.length - 1 ? '<button data-stage="' + (j + 1) + '">Дальше →</button>' : ''));
  fit(s.path);
  drawMarkers();
}
function showPlace(i) {
  const p = route.stops[i];
  if (!p) return;
  setView(i);
  const s = route.stages[p.group];
  const next = route.stops[i + 1];
  const yandex = 'https://yandex.ru/maps/';
  const coords = p.point.slice().reverse().join(',');
  const location = yandex + '?ll=' + coords + '&amp;z=18&amp;pt=' + coords + ',pm2rdm';
  const walkLink = next ? yandex + '?rtext=' + p.point.join(',') + '~' + next.point.join(',') + '&amp;rtt=pd' : '';
  const domain = new URL(p.source).hostname.replace(/^www\./, '');
  const source = ({
    'xn--c1acndtdamdoc1ib.xn--p1ai': 'Культура Петербурга',
    'mostotrest-spb.krti.gov.spb.ru': 'Мостотрест',
    'culture.ru': 'Культура.РФ',
    'visit-petersburg.ru': 'Visit Petersburg'
  })[domain] || domain;
  const note = mode === 'short' && p.shortNote || p.note;
  render('<article style="--color:' + s.color + '">' +
    '<button class="back" data-stage="' + p.group + '">← Участок ' + (p.group + 1) + ' · ' + s.name + '</button>' +
    '<div class="cap"><b>№ ' + (i + 1) + ' из ' + route.stops.length + '</b> · ' + km(p.at) + ' от старта</div>' +
    '<h2>' + p.name.replace('Ф. М. ', 'Ф. М. ') + '</h2><div class="meta">' + p.kind + ' · ' + p.era + '</div>' +
    '<div class="hint">' + note + (next ? '<button data-leg aria-pressed="false">Показать путь до № ' +
      (i + 2) + ' · ' + walk(p.leg) + ' →</button>' : '') + '</div><h3>История</h3><p>' + p.history +
    '</p><h3>На что обратить внимание</h3><p>' + p.detail + '</p>' +
    '<h3>' + p.headline + '</h3><p>' + p.story + '</p>' +
    '<div class="source">Источник · ' + external(p.source, source) + '</div>' +
    '<div class="links">' + external(location, 'Точка в Яндекс Картах') +
    (next ? external(walkLink, 'Пешком до № ' + (i + 2) + ' · ' + walk(p.leg)) +
      '<small>Внешний навигатор может выбрать другой путь.</small>' : '') + '</div></article>',
    (i ? '<button data-index="' + (i - 1) + '">← Назад</button>' : '') +
    '<button class="primary" ' + (next ? 'data-index="' + (i + 1) + '">Далее · ' + walk(p.leg) + ' →' :
      'data-home>Завершить прогулку') + '</button>');
  map.setView(p.point, Math.max(17, map.getZoom()), {animate: false});
  drawMarkers();
}

function switchMode(name) {
  // The extended walk has different section boundaries and numbering.
  const previous = route;
  const anchor = selected >= 0 ? selected : route.stages[section]?.start;
  mode = name;
  route = variants[name];
  document.querySelectorAll('[data-mode]').forEach(b => {
    b.setAttribute('aria-pressed', b.dataset.mode === name);
  });
  // For an omitted detour, show the section where it starts.
  if (anchor === undefined) return showHome();
  for (let j = anchor; j >= 0; j--) {
    const i = route.stops.findIndex(p => p.id === previous.stops[j].id);
    if (i < 0) continue;
    if (j === selected) return showPlace(i);
    return showStage(route.stops[i].group);
  }
  showHome();
}
document.querySelectorAll('[data-mode]').forEach(b => {
  b.querySelector('b').textContent = km(variants[b.dataset.mode].total);
  b.onclick = () => switchMode(b.dataset.mode);
});

const normalize = text => text.toLowerCase().replace(/ё/g, 'е').replace(/[^а-яa-z0-9]+/g, ' ').trim();
function search() {
  const term = normalize(query.value);
  if (!query.value) {
    const wasFocused = document.activeElement === query;
    showHome();
    if (wasFocused) query.focus();
    return;
  }
  const words = term.split(' ');
  const matches = p => {
    const title = normalize(p.name + ' ' + (p.aliases || ''));
    return words.every(w => title.includes(w) || (w.startsWith('достоевск') && title.includes('достоевск')));
  };
  let result = '';
  const numeric = /^\d+$/.test(term);
  route.stops.forEach((p, i) => {
    if (numeric ? i + 1 === +term : matches(p)) result += row(i);
  });
  if (mode === 'short' && !numeric) {
    variants.full.stops.forEach((p, i) => {
      if (!route.stops.some(s => s.id === p.id) && matches(p)) result += row(i, true);
    });
  }
  render(result || '<div class="intro">Ничего не найдено. Попробуйте часть названия.</div>',
    '<button data-home>Сбросить поиск</button>');
}
query.oninput = search;
query.onkeydown = e => {
  if (e.key === 'Enter') panel.querySelector('[data-index]')?.click();
  if (e.key === 'Escape') { e.preventDefault(); showHome(); }
};
document.querySelector('aside').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if ('leg' in data) {
    preview = !preview;
    button.setAttribute('aria-pressed', preview);
    button.textContent = preview ? 'Вернуться к точке' :
      'Показать путь до № ' + (selected + 2) + ' · ' + walk(route.stops[selected].leg) + ' →';
    if (preview) fit(tracks[routes[mode][selected]], 19);
    else map.setView(route.stops[selected].point, 17, {animate: false});
    drawLines();
    drawMarkers();
  }
  if ('full' in data) switchMode('full');
  if ('index' in data) showPlace(+data.index);
  if ('stage' in data) showStage(+data.stage);
  if ('home' in data) showHome();
});
byId('home').onclick = byId('overview').onclick = showHome;
document.addEventListener('keydown', e => {
  if (e.target === query || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'Escape') showHome();
  if (e.target.closest('#map')) return;
  if (e.key === 'ArrowRight') showPlace(selected + 1);
  if (e.key === 'ArrowLeft') showPlace(selected - 1);
});
switchMode(mode);
map.on('zoomend', drawMarkers);
new ResizeObserver(() => {
  map.invalidateSize({pan: false});
  if (preview) fit(tracks[routes[mode][selected]], 19);
  else if (selected >= 0) map.panTo(route.stops[selected].point, {animate: false});
  else if (section >= 0) fit(route.stages[section].path);
  else fit(route.stages.flatMap(s => s.path));
}).observe(byId('map'));
