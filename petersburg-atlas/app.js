'use strict';

const byId = id => document.getElementById(id);
const panel = byId('panel');
const query = byId('query');
const actions = byId('actions');
const routeDescription = byId('route-description')?.outerHTML ?? '';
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
function minutesText(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && hours + ' ч', rest && rest + ' мин'].filter(Boolean).join(' ') || '0 мин';
}
const duration = meters => minutesText(Math.round(meters / 75));
const external = (url, label) => '<a target="_blank" rel="noopener" href="' + url + '">' + label + glyph('launch') + '</a>';

// Один переход встречается в нескольких прогулках. Измеряем его один раз
// по всем точкам пешеходной линии, сохраняя разные варианты подхода (суффикс s).
const legMeters = new Map();
function measureLeg(key) {
  if (!legMeters.has(key)) {
    const path = tracks[key];
    let length = 0;
    for (let i = 1; i < path.length; i++) length += L.latLng(path[i]).distanceTo(path[i - 1]);
    legMeters.set(key, length);
  }
  return legMeters.get(key);
}

// Нумерация, начало участка и километраж зависят от выбранной прогулки.
function makeRoute(mode) {
  const keys = routes[mode];
  let total = 0;
  let group = 0;
  const stops = [];
  const walk = walks[mode];
  const custom = walk.stages || [[parseInt(keys[0], 10), walk.title]];
  const parts = walk.keys ? custom.map(([id, name], i) => [id, name, sections[i].at(2)]) : sections;
  const stages = parts
    .filter(([, , , only]) => !only || only === mode)
    .map(([id, name, color]) => ({id, name, color, path: [], meters: 0}));
  function append(id, point, leg = 0) {
    stops.push({id, point, leg, group, at: total, nearby: [], ...places[id]});
    total += leg;
  }
  keys.forEach(key => {
    const id = parseInt(key, 10);
    if (stages[group + 1]?.id === id) group++;
    const stage = stages[group];
    const path = tracks[key];
    const meters = measureLeg(key);
    stage.start ??= stops.length;
    stage.end = stops.length + 1;
    stage.path.push(...path);
    stage.meters += meters;
    append(id, path[0], meters);
  });
  const last = keys.at(-1);
  append(parseInt(last.split('-')[1], 10), tracks[last].at(-1));
  // Keep optional visits out of the measured legs and main stop numbering.
  const pins = [...stops];
  stops.forEach((stop, i) => {
    stop.label = String(i + 1);
    stop.nearby = stop.nearby.map((place, j) => {
      const pin = {
        ...place, group: stop.group, parent: i, offset: j,
        label: stop.label + 'АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЭЮЯ'[j],
        distance: L.latLng(stop.point).distanceTo(place.point)
      };
      pins.push(pin);
      return pin;
    });
  });
  const walking = Math.round(total / 75);
  const visit = walking + stops.reduce((sum, stop) => sum + guide[stop.id].minutes, 0);
  return {...walk, total, stops, stages, pins, walking, visit};
}
const variants = Object.fromEntries(Object.keys(walks).map(name => [name, makeRoute(name)]));
const atlas = indexAtlas(variants);
const requested = new URLSearchParams(location.search).get('walk');
let mode = Object.hasOwn(variants, requested) ? requested : 'all';
let route = mode === 'all' ? atlas : variants[mode];
let selected = -1;
let section = -1;
let nearbyIndex = -1;
let browsingArea = false;
let directory = false;
function currentPlace() {
  const stop = route.stops[selected];
  return nearbyIndex < 0 ? stop : stop.nearby[nearbyIndex];
}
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
  minZoom: 8, maxZoom: 19, zoomSnap: 0.25, zoomControl: false,
  maxBounds: [[59.61, 29.56], [60.13, 30.69]], zoomAnimation: false,
  attributionControl: false, keyboard: true
});
L.control.attribution({prefix: false}).addTo(map);
L.control.zoom({position: 'topright', zoomInTitle: 'Приблизить', zoomOutTitle: 'Отдалить',
  zoomInText: glyph('plus'), zoomOutText: glyph('minus')}).addTo(map);
L.control.scale({imperial: false, maxWidth: 95}).addTo(map);
const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19, keepBuffer: 2, updateWhenIdle: true, crossOrigin: 'anonymous',
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
});
// An OSM denial page can arrive as a valid PNG. Its left edge has a
// black/yellow caution stripe. Never obscure the route with that image.
const sample = document.createElement('canvas');
sample.width = 1;
sample.height = 64;
const pixels = sample.getContext('2d', {willReadFrequently: true});
function blockedTile(tile) {
  if (!pixels || tile.naturalWidth !== 256) return false;
  pixels.drawImage(tile, 5, 0, 1, 64, 0, 0, 1, 64);
  const data = pixels.getImageData(0, 0, 1, 64).data;
  let yellow = 0, black = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 2] > 40 || data[i + 3] < 250) continue;
    if (data[i] > 215 && data[i + 1] > 215) yellow++;
    if (data[i] < 40 && data[i + 1] < 40) black++;
  }
  return yellow >= 20 && black >= 20 && yellow + black >= 56;
}
function markFailed({tile}) {
  tile.style.visibility = 'hidden';
  tile.classList.add('tile-failed');
  byId('warning').hidden = false;
}
tiles.on('tileerror', markFailed);
tiles.on('tileload', event => {
  if (blockedTile(event.tile)) markFailed(event);
});
tiles.on('load', () => {
  byId('warning').hidden = !tiles.getContainer()?.querySelector('.tile-failed');
});
byId('retry').onclick = () => { byId('warning').hidden = true; tiles.redraw(); };
tiles.addTo(map);
const lines = L.layerGroup().addTo(map);
const markers = L.layerGroup().addTo(map);

function drawLines() {
  lines.clearLayers();
  if (mode === 'all') return;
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
  const {x: width, y: height} = map.getSize();
  // Leave room for the toolbar, zoom buttons and attribution around the pins.
  const top = Math.min(68, Math.floor(height * 0.35));
  const bottom = Math.min(byId('warning').hidden ? 42 : 74, Math.floor(height * 0.35));
  map.fitBounds(L.latLngBounds(path), {
    paddingTopLeft: [width < 500 ? 24 : 45, top],
    paddingBottomRight: [Math.min(60, Math.floor(width * 0.28)), bottom], animate: false, maxZoom
  });
}

// Group overlapping stops in screen pixels. A group always zooms in, even for
// points on different sections of the walk that happen to be on the same street.
function drawMarkers() {
  markers.clearLayers();
  const groups = [];
  const focus = browsingArea ? -1 : route.pins.indexOf(currentPlace());
  const overview = mode === 'all';
  const limit = map.getZoom() >= 19 ? 0 : 37;
  // После объединения сдвигается только центр новой группы. Проверяем его
  // со всеми оставшимися центрами, не пересчитывая расстояния между ними.
  (overview ? filtered : route.pins).forEach((p, i) => {
    if (p.parent !== undefined && (preview || (map.getZoom() < 15 && p.parent !== selected))) return;
    const ids = [overview ? p.atlasIndex : i];
    let xy = map.latLngToLayerPoint(p.point);
    while (limit) {
      const j = groups.findIndex(g => xy.distanceTo(g.xy) < limit);
      if (j < 0) break;
      const [g] = groups.splice(j, 1);
      xy = xy.multiplyBy(ids.length).add(g.xy.multiplyBy(g.ids.length)).divideBy(ids.length + g.ids.length);
      ids.push(...g.ids);
    }
    groups.push({xy, ids});
  });
  for (const {xy, ids} of groups) {
    const many = ids.length > 1;
    const first = route.pins[ids[0]];
    const optional = !many && first.parent !== undefined;
    const active = ids.includes(focus);
    const inStage = ids.some(i => route.pins[i].group === section || i === route.stages[section]?.end);
    const muted = preview ? !active && !ids.includes(selected + 1) : section >= 0 && !inStage && !active;
    const title = many ? 'Приблизить группу · ' + placeCount(ids.length) :
      overview ? first.name : first.label + '. ' + first.name;
    const color = overview ? placeColors[first.category] : route.stages[first.group].color;
    const label = many ? String(ids.length) : overview ?
      '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 22s8-8 8-13a8 8 0 1 0-16 0c0 5 8 13 8 13Z" fill="currentColor"/><circle cx="12" cy="9" r="3" fill="var(--color)"/></svg>' : first.label;
    const css = 'pin' + (overview ? ' atlas-pin' : '') + (optional ? ' nearby' : '') + (many ? ' cluster' : '') + (active ? ' active' : '') + (muted ? ' muted' : '');
    const icon = L.divIcon({
      className: css, iconSize: [34, 34],
      html: '<span style="--color:' + color + '">' + label + '</span>'
    });
    const marker = L.marker(many ? map.layerPointToLatLng(xy) : first.point, {
      title, icon, keyboard: true, riseOnHover: true, zIndexOffset: active ? 2000 : muted ? -1000 : 0
    }).addTo(markers);
    const element = marker.getElement();
    element.setAttribute('aria-label', title);
    if (overview) element.dataset.places = ids.length;
    if (!overview && selected < 0 && section < 0 && map.getZoom() <= 15) {
      if (ids.includes(0)) element.dataset.landmark = 'Старт';
      if (ids.includes(route.stops.length - 1)) element.dataset.landmark = 'Финиш';
    }
    marker.on('click', () => {
      if (optional) return showPlace(first.parent, first.offset);
      if (!many) return showPlace(ids[0]);
      const bounds = L.latLngBounds(ids.map(i => route.pins[i].point));
      const z = Math.max(map.getZoom() + 1, map.getBoundsZoom(bounds, false, [90, 115]));
      map.setView(bounds.getCenter(), Math.min(19, z), {animate: false});
    });
  }
}


// В ссылках используем постоянный ключ карточки. Номер на карте меняется
// при переходе между прогулками, а ключ одинаков для всех вариантов пути.
function updateAddress(place = null) {
  if (!location.protocol.startsWith('http')) return;
  const url = new URL(location.href);
  if (mode === 'all') url.searchParams.delete('walk');
  else url.searchParams.set('walk', mode);
  if (place) url.searchParams.set('place', place.key);
  else url.searchParams.delete('place');
  if (url.href !== location.href) history.replaceState(null, '', url);
}

function openAddress() {
  const key = new URLSearchParams(location.search).get('place');
  const p = atlas.entries.get(key);
  const linked = p && atlas.links.get(key).find(item => item.name === mode);
  // Если маршрут удалён или изменился, знакомое место доступно в обзоре.
  if (!p) return switchMode(mode);
  if (!linked) {
    switchMode('all');
    return showPlace(p.atlasIndex);
  }
  switchMode(mode, true);
  showPlace(linked.index, linked.near);
}

function render(html, buttons = '', place = null) {
  updateAddress(place);
  stopReading();
  panel.innerHTML = html;
  panel.scrollTop = 0;
  actions.innerHTML = buttons;
  actions.hidden = !buttons;
}
function setView(i = -1, j = -1) {
  setExpanded(false);
  preview = false;
  selected = i;
  nearbyIndex = -1;
  browsingArea = false;
  directory = false;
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
  if (mode === 'all') return resetAtlas();
  setView();
  const extras = route.pins.length - route.stops.length;
  const list = route.stages.length === 1 ? route.stops.map((_, i) => row(i)).join('') : route.stages.map((s, i) =>
    '<button class="row" data-stage="' + i + '" style="--color:' + s.color + '">' +
      '<span class="num">' + (i + 1) + '</span><span>' + s.name +
      '<small>№ ' + (s.start + 1) + '–' + (s.end + 1) + ' · ' + km(s.meters) + '</small></span>' + glyph('next') + '</button>'
  ).join('');
  render('<div class="intro"><h2>Маршрут прогулки</h2>' + stats(route.stops.length, route.total) +
    '<p>Время указано без остановок. С осмотром около <strong>' + minutesText(route.visit) + '</strong>.</p>' +
    '<p>' + route.summary + '</p>' +
    (extras ? '<button class="discover" data-directory>Ещё ' + placeCount(extras) +
      ' рядом с маршрутом' + glyph('nearby') + '</button>' : '') + '</div>' +
    list + '<div class="foot">' + routeDescription +
    '<p>Время рассчитано при скорости 4,5 км/ч. На остановках учтён короткий осмотр с улицы. Время в музеях и заходы к местам рядом добавьте отдельно.</p>' +
    '<p>Метки показывают точки осмотра. Уточните часы работы садов и крепости, разводку мостов и временные ограничения.</p>' +
    'Пешеходные линии · ' + external('https://routing.openstreetmap.de/about.html', 'OSRM / FOSSGIS') +
    '<br>Данные © ' + external('https://www.openstreetmap.org/copyright', 'OpenStreetMap, ODbL') +
    ' · ' + external('https://www.openstreetmap.org/fixthemap', 'Исправить карту') +
    ' · ' + external('https://leafletjs.com/', 'Leaflet') + '</div>',
    '<button class="primary" data-index="0">' + glyph('start') + 'Начать прогулку</button>');
  fit(route.stages.flatMap(s => s.path));
  drawMarkers();
}

function row(i, other = null) {
  const r = other ? variants[other] : route;
  const p = r.stops[i];
  return '<button class="row" data-index="' + i + '" ' + (other ? 'data-walk="' + other + '" ' : '') +
    'style="--color:' + r.stages[p.group].color + '"><span class="num">' + (i + 1) +
    '</span><span>' + p.name + '<small>' + (other ? r.title : km(p.at) + ' от старта') +
    (p.nearby.length ? ' · Рядом ещё ' + p.nearby.length : '') +
    '</small></span>' + glyph('next') + '</button>';
}
function showStage(j) {
  setView(-1, j);
  const s = route.stages[j];
  let html = '<div class="intro"><button class="back" data-home>' + glyph('back') + 'Весь маршрут</button>' +
    '<h2>' + s.name + '</h2>' + stats(s.end - s.start + 1, s.meters) + '</div>';
  for (let i = s.start; i <= s.end; i++) html += row(i);
  render(html, '<button data-index="' + s.start + '" class="primary">' + glyph('start') + 'К началу участка</button>' +
    (j < route.stages.length - 1 ? '<button data-stage="' + (j + 1) + '">Дальше' + glyph('next') + '</button>' : ''));
  fit(s.path);
  drawMarkers();
}
function showDirectory() {
  setView();
  directory = true;
  fit(route.stages.flatMap(s => s.path));
  drawMarkers();
  const rows = route.stops.map((stop, i) => stop.nearby.length ?
    '<button class="row" data-area="' + i + '" style="--color:' + route.stages[stop.group].color + '">' +
      '<span class="num">' + stop.label + '</span><span>' + stop.name +
      '<small>' + placeCount(stop.nearby.length) + ' рядом</small></span>' + glyph('next') + '</button>' : '').join('');
  render('<div class="intro"><button class="back" data-home>' + glyph('back') + 'Весь маршрут</button>' +
    '<h2>Рядом с маршрутом</h2><p>Выберите остановку. На карте появятся метки с буквами. ' +
    'Заходы к ним по желанию, в километраж и время прогулки они не входят.</p></div>' + rows,
    '<button class="primary" data-home>К маршруту</button>');
}
function nearbyRow(p, other = null) {
  const r = other ? variants[other] : route;
  const stop = r.stops[p.parent];
  return '<button class="row" data-index="' + p.parent + '" data-nearby="' + p.offset +
    '" ' + (other ? 'data-walk="' + other + '" ' : '') + 'style="--color:' + r.stages[p.group].color + '"><span class="num nearby">' + p.label +
    '</span><span>' + p.name + '<small>' + (other ? r.title : walk(p.distance) + ' по прямой от № ' + stop.label) +
    '</small></span>' + glyph('next') + '</button>';
}
function fitArea() {
  const stop = route.stops[selected];
  fit([stop.point, ...stop.nearby.map(p => p.point)], 18);
}
function showArea(i) {
  setView(i);
  browsingArea = true;
  const stop = route.stops[i];
  render('<div class="intro"><button class="back" data-directory>' + glyph('back') + 'Все подборки</button>' +
    '<h2>' + stop.name + '</h2><p>' + placeCount(stop.nearby.length) + ' рядом с № ' + stop.label +
    '. Расстояния от метки по прямой. Дополнительные переходы в длину маршрута не входят.</p></div>' +
    stop.nearby.map(pin => nearbyRow(pin)).join(''),
    '<button data-index="' + i + '">' + glyph('back') + 'К № ' + stop.label + '</button>' +
    '<button class="primary" data-index="' + i + '" data-nearby="0">' + glyph('walk') + 'Смотреть по порядку</button>');
  fitArea();
  drawMarkers();
}
function sourceLink(url) {
  const domain = new URL(url).hostname.replace(/^www\./, '');
  const name = ({
    'xn--c1acndtdamdoc1ib.xn--p1ai': 'Культура Петербурга',
    'mostotrest-spb.ru': 'Мостотрест',
    'rusmuseum.ru': 'Русский музей',
    'museum.ghpa.ru': 'Музей Академии Штиглица',
    'theatremuseum.ru': 'Музей театрального и музыкального искусства',
    'mostotrest-spb.krti.gov.spb.ru': 'Мостотрест',
    'culture.ru': 'Культура.РФ',
    'ru.wikipedia.org': 'Википедия',
    'spbmuseum.ru': 'Музей истории Петербурга',
    'gmgs.ru': 'Музей городской скульптуры',
    'rusmuseumvrm.ru': 'Виртуальный Русский музей',
    'encspb.ru': 'Энциклопедия Петербурга',
    'igardens.ru': 'Сады Русского музея',
    'visit-petersburg.ru': 'Visit Petersburg',
    'peterhofmuseum.ru': 'ГМЗ «Петергоф»',
    'tzar.ru': 'ГМЗ «Царское Село»',
    'eng.navalmuseum.ru': 'Центральный военно-морской музей',
    'museumpushkin.ru': 'Всероссийский музей А. С. Пушкина'
  })[domain] || domain;
  return external(url, name);
}
// Короткие тематические блоки остаются доступны при выключенной озвучке.
function description(p) {
  return storyBlocks(p).map(([heading, text]) =>
    '<section class="story-block"><h3>' + heading + '</h3><p>' + text + '</p></section>'
  ).join('') +
    '<div class="source">' + (p.contextSource ? 'Источники' : 'Источник') + ' · ' + sourceLink(p.source) +
    (p.contextSource ? ' · ' + sourceLink(p.contextSource) : '') + '</div>';
}

// Время разводки и доступ за ворота меняются. Показываем источник на нужном переходе.
function accessLink(key) {
  if (key === '111-149') return external('https://elaginpark.org/visitors/kak-dobratsya/', 'Вход на Елагин остров');
  if (['158-156', '156-162', '162-157', '157-118'].includes(key))
    return external('https://gupmpp.ru/', 'Режим работы парка');
  if (['13-14', '14-15', '15-16', '16-17'].includes(key))
    return external('https://spbmuseum.ru/themuseum/visitors/regis.php', 'Входы в крепость и часы работы');
  if (['7-9', '20-21', '20-21s', '21-22', '46-160', '160-159', '159-161', '161-17', '18-21'].includes(key))
    return external('https://mostotrest-spb.ru/news/razvodka-mostov-segodnya', 'График разводки мостов');
  return '';
}
function walkingLink(from, to, label) {
  return external('https://yandex.ru/maps/?rtext=' + from.point.join(',') + '~' + to.point.join(',') +
    '&amp;rtt=pd', label);
}
function nearbyActions(i, j) {
  const stop = route.stops[i];
  const previous = j ? '<button data-index="' + i + '" data-nearby="' + (j - 1) + '">' + glyph('previous') + 'Назад</button>' :
    '<button data-area="' + i + '">' + glyph('back') + 'К списку</button>';
  const next = stop.nearby[j + 1];
  return previous + '<button class="primary" data-index="' + i + '"' +
    (next ? ' data-nearby="' + (j + 1) + '">Далее · ' + next.label + glyph('next') : '>' + glyph('route') + 'К маршруту · № ' + stop.label) +
    '</button>';
}
function showPlace(i, j = -1) {
  const stop = route.stops[i];
  if (!stop || (j >= 0 && !stop.nearby[j])) return;
  const overview = mode === 'all';
  if (overview) rememberAtlas();
  byId('atlas-options').hidden = true;
  setView(i);
  nearbyIndex = j;
  const p = currentPlace();
  const s = overview ? {color:placeColors[p.category]} : route.stages[p.group];
  const next = overview ? null : route.stops[i + 1];
  const coords = p.point.slice().reverse().join(',');
  const location = 'https://yandex.ru/maps/?ll=' + coords + '&amp;z=18&amp;pt=' + coords + ',pm2rdm';
  let back, cap, hint, links, buttons;
  if (overview) {
    back = '';
    cap = '';
    hint = links = '';
    buttons = '<button data-atlas-back>' + glyph('back') + 'К списку</button>' +
      '<button class="primary" data-members>' + glyph('route') + 'Маршруты · ' + atlas.links.get(p.key).length + '</button>';
  } else if (j >= 0) {
    back = '<button class="back" data-area="' + i + '">' + glyph('back') + 'Рядом · ' + stop.name + '</button>';
    cap = '<b>' + p.label + '</b> · ' + walk(p.distance) + ' по прямой от № ' + stop.label;
    hint = p.note + '<button data-index="' + i + '">К остановке № ' + stop.label + glyph('locate') + '</button>';
    links = walkingLink(stop, p, 'Пешком от № ' + stop.label) +
      (j ? walkingLink(stop.nearby[j - 1], p, 'Пешком от ' + stop.nearby[j - 1].label) : '') +
      '<small>Дополнительный путь не входит в километраж. Учитывайте входы и часы работы.</small>';
    buttons = nearbyActions(i, j);
  } else {
    back = route.stages.length === 1 ? '<button class="back" data-home>' + glyph('back') + 'Все остановки</button>' :
      '<button class="back" data-stage="' + p.group + '">' + glyph('back') + 'Участок ' + (p.group + 1) + ' · ' + s.name + '</button>';
    cap = '<b>№ ' + (i + 1) + ' из ' + route.stops.length + '</b> · ' + km(p.at) + ' от старта';
    const key = routes[mode][i];
    const note = !next ? route.finish || p.note :
      (i === 0 && route.start) || directions[key] || (routes.short.includes(key) && p.shortNote) || p.note;
    hint = note +
      (next ? '<button data-leg aria-pressed="false">Показать путь до № ' + (i + 2) + ' · ' +
        walk(p.leg) + glyph('directions') + '</button>' : '');
    links = next ? accessLink(key) + walkingLink(p, next, 'Пешком до № ' + (i + 2) + ' · ' + walk(p.leg)) +
      '<small>Внешний навигатор может выбрать другой путь.</small>' : '';
    buttons = (i ? '<button data-index="' + (i - 1) + '">' + glyph('previous') + 'Назад</button>' : '') +
      '<button class="primary" ' + (next ? 'data-index="' + (i + 1) + '">Далее · ' + walk(p.leg) + glyph('next') :
        'data-home>' + glyph('finish') + 'Завершить прогулку') + '</button>';
  }
  let nearby = '';
  if (!overview && p.nearby?.length) {
    nearby = '<button class="discover" data-area="' + i + '">Рядом · ' +
      placeCount(p.nearby.length) + glyph('nearby') + '</button>';
  } else if (p.nextArea && next?.nearby.length) {
    nearby = '<button class="discover" data-area="' + (i + 1) + '">' + p.nextArea +
      ' · ' + placeCount(next.nearby.length) + glyph('nearby') + '</button>';
  }
  render('<article style="--color:' + s.color + '">' + back + (cap ? '<div class="cap">' + cap + '</div>' : '') +
    '<h2>' + p.name.replace('Ф. М. ', 'Ф. М. ') + '</h2><div class="meta">' +
    p.kind + '</div>' + nearby +
    (hint ? '<div class="hint">' + hint + '</div>' : '') + description(p) +
    '<div class="links">' + external(location, 'Точка в Яндекс Картах') + links + '</div>' +
    memberships(p.key) + '</article>', buttons, p);
  addGuide(p);
  focusPlace(p);
  drawMarkers();
}

function focusPlace(p) {
  // Zoom just enough to separate a landmark from its closest neighbours.
  // При открытии по прямой ссылке первый масштаб ещё не задан.
  let zoom = Math.max(17, map.getZoom() ?? 17);
  while (zoom < 19) {
    const centre = map.project(p.point, zoom);
    if (!route.pins.some(pin => pin !== p && centre.distanceTo(map.project(pin.point, zoom)) < 42)) break;
    zoom = Math.min(19, zoom + 1);
  }
  map.setView(p.point, zoom, {animate: false});
}


function switchMode(name, jump = false) {
  const previous = route;
  const term = query.value;
  const anchor = selected >= 0 ? selected : route.stages[section]?.start;
  mode = name;
  route = name === 'all' ? atlas : variants[name];
  syncHeader();
  document.querySelectorAll('[data-mode]').forEach(b => {
    b.setAttribute('aria-pressed', b.dataset.mode === name);
  });
  if (jump) return;
  if (name === 'all') return resetAtlas();
  if (previous === atlas) return showHome();
  if (normalize(term)) {
    showHome();
    query.value = term;
    return search();
  }
  if (route.keys || previous.keys) return showHome();
  // For an omitted detour, show the section where it starts.
  if (directory) return showDirectory();
  if (anchor === undefined) return showHome();
  for (let j = anchor; j >= 0; j--) {
    const i = route.stops.findIndex(p => p.id === previous.stops[j].id);
    if (i < 0) continue;
    if (j === selected) return browsingArea ? showArea(i) : showPlace(i, nearbyIndex);
    return showStage(route.stops[i].group);
  }
  showHome();
}
const catalog = byId('catalog');
function listWalks() {
  byId('modes').innerHTML = Object.entries(variants)
    .sort(([, a], [, b]) => a.visit - b.visit || a.total - b.total)
    .map(([name, r], i) =>
      '<button data-mode="' + name + '" aria-pressed="' + (mode === name) + '">' +
      '<span class="rank">' + (i + 1) + '</span><span>' + r.title +
      '<small>' + km(r.total) + ' · ' + placeCount(r.stops.length) + '</small></span>' +
      '<b>' + minutesText(r.visit) + '</b></button>').join('');
}
byId('choose').onclick = () => {
  walkFilter.value = '';
  filterPanel([epoch,area,distanceFilter,timeFilter].some(el => el.value));
  filterWalks();
  catalog.showModal();
  byId('modes').scrollTop = 0;
};
catalog.onclick = e => {
  const button = e.target.closest('button');
  if (!button || (!button.dataset.mode && !button.classList.contains('close'))) return;
  catalog.close();
  if (button.dataset.mode && button.dataset.mode !== mode) switchMode(button.dataset.mode);
};
listWalks();

const normalize = text => text.toLowerCase().replace(/ё/g, 'е').replace(/[^а-яa-z0-9]+/g, ' ').trim();
// Индекс названий собираем один раз. Сохраняем номер и прогулку первого
// вхождения. У двух длинных прогулок приоритет имеет расширенная.
const placesIndex = new Map();
const walkIndex = new Map();
for (const [name, v] of Object.entries(variants)) {
  v.stops.forEach((p, i) => {
    if (name !== 'short' && !placesIndex.has(p.id)) placesIndex.set(p.id, {name, i, p});
    for (const pin of [p, ...p.nearby]) {
      pin.searchText = normalize(pin.name + ' ' + (pin.aliases || ''));
    }
  });
  walkIndex.set(name, normalize(v.title + ' ' + v.summary + ' ' +
    v.pins.map(p => p.searchText).join(' ')));
}
for (const p of atlas.pins) {
  p.category = categoryOf(p.kind);
  p.cover = photos[p.key]?.find(item => !item.related);
  const info = guide[p.key];
  p.searchText = normalize([p.name,p.aliases,p.kind,info.address,info.metro,info.transit,info.feature,info.author,info.patron].join(' '));
}
// Обзор живёт отдельно от путевых линий. Видимый набор одновременно
// определяет список и метки, даже когда текст поиска даёт пустой результат.
let category = '';
let filtered = atlas.pins;
let returnView = null;
const placeFilter = byId('place-filter');
for (const type of Object.keys(placeColors)) placeFilter.add(new Option(type, type));
placeFilter.onchange = () => { category = placeFilter.value; showAtlas(); };

function atlasFit() {
  if (filtered.length) fit(filtered.map(p => p.point), 17);
}

function showAtlas(restore = false) {
  const prev = restore && returnView;
  const term = prev ? prev.term : query.value;
  const words = normalize(term).split(' ');
  filtered = atlas.pins.filter(p => (!category || p.category === category) &&
    words.every(w => p.searchText.includes(w)));
  selected = section = nearbyIndex = -1;
  preview = directory = browsingArea = false;
  returnView = null;
  lines.clearLayers();
  byId('atlas-options').hidden = false;
  byId('place-total').textContent = placeCount(filtered.length);
  placeFilter.value = category;
  query.value = term;
  // Карточки в списке узкие. Загружаем уменьшенную копию первого вида,
  // полный набор снимков понадобится только после открытия карточки.
  const rows = filtered.map(p => {
    const photo = p.cover;
    const cover = photo ? '<img loading="lazy" decoding="async" width="60" height="52" alt="" src="list/' + photo.id + '.webp">' :
      '<span class="icon-tile" aria-hidden="true">' + placeGlyph(p.category) + '</span>';
    return '<button class="row atlas-row" data-index="' + p.atlasIndex + '" style="--color:' + placeColors[p.category] +
      '">' + cover + '<span>' + p.name + '<small>' + p.kind + ' · ' + guide[p.key].minutes + ' мин</small></span>' + glyph('next') + '</button>';
  }).join('');
  const reset = '<button class="clear-places" data-home>Сбросить поиск и категорию</button>';
  render((rows || '<div class="intro">Мест по этому запросу нет.</div>') +
    (category || normalize(term) ? reset : '') +
    '<div class="foot">' + routeDescription + '<a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Исправить карту' + glyph('launch') + '</a></div>');
  if (prev) {
    map.setView(prev.centre, prev.zoom, {animate:false});
    panel.scrollTop = prev.top;
  } else atlasFit();
  drawMarkers();
}

function rememberAtlas() {
  if (returnView) return;
  returnView = {term:query.value, centre:map.getCenter(), zoom:map.getZoom(), top:panel.scrollTop};
}

function resetAtlas() {
  query.value = '';
  category = '';
  returnView = null;
  setExpanded(false);
  if (mode === 'all') showAtlas();
  else switchMode('all');
}

byId('all-places').onclick = resetAtlas;
function syncHeader() {
  const all = mode === 'all';
  byId('all-places').setAttribute('aria-pressed', all);
  byId('atlas-options').hidden = !all;
  byId('overview').querySelector('span').textContent = all ? 'Вся карта' : 'Весь маршрут';
  byId('overview').title = all ? 'Показать все места' : 'Показать весь маршрут';
  byId('overview').setAttribute('aria-label', byId('overview').title);
  byId('home').title = all ? 'Все места' : 'Все остановки маршрута';
  byId('home').setAttribute('aria-label', byId('home').title);
  query.placeholder = all ? 'Название или адрес' : 'Поиск по названию или №';
  query.setAttribute('aria-label',query.placeholder);
  byId('map').setAttribute('aria-label',all ? 'Достопримечательности Петербурга и пригородов' : route.title);
  document.querySelector('h1').textContent = all ? 'Петербург пешком' : route.title;
  document.querySelector('.eyebrow').textContent = all ? 'Карта достопримечательностей' : 'Петербург пешком';
  document.title = (all ? 'Карта достопримечательностей' : route.title) + ' — Петербург пешком';
}

const walkFilter = byId('walk-filter');
const filterFields = ['epoch','area','length','time','order'].map(byId);
const [epoch,area,distanceFilter,timeFilter,order] = filterFields;
const modes = byId('modes');
function filterWalks() {
  const words = normalize(walkFilter.value).split(' ');
  // Не пересоздаём список на каждую введённую букву. Порядок меняет только сортировка.
  const sorted = [...modes.children];
  const reorder = modes.dataset.order !== order.value;
  if (reorder) sorted.sort((a,b) => {
    const x = variants[a.dataset.mode], y = variants[b.dataset.mode];
    if (order.value === 'long') return y.total - x.total;
    if (order.value === 'short') return x.total - y.total;
    if (order.value === 'stops') return y.stops.length - x.stops.length;
    return x.visit - y.visit || x.total - y.total;
  });
  const time = Number(timeFilter.value);
  let count = 0;
  for (const button of sorted) {
    const name = button.dataset.mode;
    const text = walkIndex.get(name);
    const [areas, periods] = walkTags[name];
    const r = variants[name];
    // Интервал соответствует видимой длине. Например, 1978 м показаны как 2,0 км.
    const displayedKm = Number((r.total / 1000).toFixed(1));
    const band = displayedKm < 2 ? 'brief' : displayedKm < 5 ? 'mid' : displayedKm < 10 ? 'large' : 'day';
    button.hidden = !words.every(w => text.includes(w)) ||
      (epoch.value && !periods.split(' ').includes(epoch.value)) ||
      (area.value && !areas.split(' ').includes(area.value)) ||
      (distanceFilter.value && distanceFilter.value !== band) || (time && r.visit > time);
    if (!button.hidden) button.querySelector('.rank').textContent = ++count;
  }
  if (reorder) {
    modes.replaceChildren(...sorted);
    modes.dataset.order = order.value;
  }
  byId('found').textContent = count + ' из ' + sorted.length;
  const n = filterFields.filter(el => el.value).length;
  byId('filter-toggle').innerHTML = glyph('sliders') + (n ? 'Фильтры · ' + n : 'Фильтры');
  byId('filter-reset').disabled = !n && !walkFilter.value;
  byId('no-walks').hidden = count > 0;
  modes.scrollTop = 0;
}
for (const field of filterFields) field.onchange = filterWalks;
function filterPanel(open) {
  byId('options').hidden = !open;
  byId('filter-toggle').setAttribute('aria-expanded',String(open));
}
byId('filter-toggle').onclick = () => filterPanel(byId('options').hidden);
byId('filter-reset').onclick = () => {
  for (const field of filterFields) field.value = '';
  walkFilter.value = '';
  filterWalks();
};
walkFilter.oninput = filterWalks;
walkFilter.onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing)
    byId('modes').querySelector('button:not([hidden])')?.click();
};
// Accept Latin lookalikes only in marker numbers.
const labelLetters = {a: 'а', b: 'в', e: 'е', k: 'к'};
function search() {
  if (mode === 'all') return showAtlas();
  const term = normalize(query.value);
  if (!term) {
    const raw = query.value;
    const wasFocused = document.activeElement === query;
    showHome();
    query.value = raw;
    if (wasFocused) query.focus();
    return;
  }
  const words = term.split(' ');
  const matches = p => {
    const title = p.searchText;
    return words.every(w => title.includes(w) || (w.startsWith('достоевск') && title.includes('достоевск')));
  };
  let result = '';
  const number = term.match(/^(\d+)\s*([а-яabek]?)$/);
  const label = number && (String(+number[1]) + (labelLetters[number[2]] || number[2]));
  route.stops.forEach((p, i) => {
    if (number && +number[1] !== i + 1) return;
    if (number ? p.label === label : matches(p)) result += row(i);
    for (const pin of p.nearby) {
      if (number ? normalize(pin.label) === label : matches(pin)) result += nearbyRow(pin);
    }
  });
  // Цифры относятся только к текущему маршруту. Названия ищем во всём атласе.
  if (!number) {
    const shown = new Set(route.stops.map(p => p.id));
    for (const [id, {name, i, p}] of placesIndex) {
      if (shown.has(id)) continue;
      if (matches(p)) result += row(i, name);
      for (const pin of p.nearby) if (matches(pin)) result += nearbyRow(pin, name);
    }
  }
  render(result || '<div class="intro">Ничего не найдено. Попробуйте часть названия.</div>',
    '<button data-home>Сбросить поиск</button>');
}
query.oninput = search;
query.onkeydown = e => {
  if (e.isComposing) return;
  if (e.key === 'Enter' && normalize(query.value)) panel.querySelector('[data-index]')?.click();
  if (e.key === 'Escape') { e.preventDefault(); showHome(); }
};
document.querySelector('aside').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if ('atlasBack' in data) return showAtlas(true);
  if ('members' in data) {
    const members = byId('members');
    panel.scrollTop += members.getBoundingClientRect().top - panel.getBoundingClientRect().top - 10;
    members.querySelector('button')?.focus({preventScroll:true});
    return;
  }
  if (data.jump) {
    query.value = '';
    switchMode(data.jump, true);
    return showPlace(+data.index, +data.nearby);
  }
  if ('leg' in data) {
    preview = !preview;
    button.setAttribute('aria-pressed', preview);
    button.innerHTML = preview ? glyph('locate') + 'Вернуться к точке' :
      'Показать путь до № ' + (selected + 2) + ' · ' + walk(route.stops[selected].leg) + glyph('directions');
    if (preview) fit(tracks[routes[mode][selected]], 19);
    else focusPlace(currentPlace());
    drawLines();
    drawMarkers();
  }
  if (data.walk) {
    query.value = '';
    switchMode(data.walk);
  }
  if ('directory' in data) showDirectory();
  if ('area' in data) showArea(+data.area);
  if ('index' in data) showPlace(+data.index, Number(data.nearby ?? -1));
  if ('stage' in data) showStage(+data.stage);
  if ('home' in data) showHome();
});
byId('home').onclick = byId('overview').onclick = showHome;
document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || e.target === query || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'Escape') showHome();
  if (e.target.closest('#map')) return;
  if (directory || query.value) return;
  if (mode === 'all') {
    if (e.key === 'ArrowLeft' && selected >= 0) showAtlas(true);
    return;
  }
  if (section >= 0 || nearbyIndex >= 0 || browsingArea) {
    if (e.key === 'ArrowRight') actions.querySelector('.primary').click();
    if (e.key === 'ArrowLeft') {
      if (section >= 0) showHome();
      else actions.querySelector('button').click();
    }
    return;
  }
  if (e.key === 'ArrowRight') showPlace(selected + 1);
  if (e.key === 'ArrowLeft') showPlace(selected - 1);
});
openAddress();
map.on('zoomend', drawMarkers);
new ResizeObserver(() => {
  map.invalidateSize({pan: false});
  if (preview) fit(tracks[routes[mode][selected]], 19);
  else if (browsingArea) fitArea();
  else if (selected >= 0) map.panTo(currentPlace().point, {animate: false});
  else if (mode === 'all') atlasFit();
  else if (section >= 0) fit(route.stages[section].path);
  else fit(route.stages.flatMap(s => s.path));
}).observe(byId('map'));
