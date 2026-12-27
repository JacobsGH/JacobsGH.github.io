// Эпоха описывает характер прогулки. Один маршрут может сочетать несколько периодов.
const walkTags = {
  short: ['centre islands', 'old'],
  full: ['centre islands', 'old'],
  market: ['centre', 'old'],
  english: ['centre', 'old'],
  elagin: ['islands', 'old'],
  forestry: ['north', 'old soviet'],
  victory: ['south', 'old soviet new'],
  threerivers: ['centre islands', 'old soviet'],
  kronstadt: ['suburbs', 'old'],
  tsarskoe: ['suburbs', 'old'],
  peterhof: ['suburbs', 'old'],
  bay: ['gulf islands', 'new'],
  islandwest: ['gulf islands', 'soviet new'],
  phys: ['north', 'old soviet'],
  chesme: ['south', 'old soviet'],
  students: ['islands', 'old'],
  moika: ['centre', 'old'],
  nevsky: ['centre', 'old'],
  fontanka: ['centre', 'old'],
  izmailovsky: ['centre', 'old'],
  lavra: ['centre', 'old soviet'],
  palace: ['centre', 'old'],
  griffins: ['centre', 'old'],
  smolny: ['centre', 'old'],
  peter: ['islands', 'old'],
  theatre: ['centre', 'old'],
  garden: ['centre', 'old'],
  island: ['islands', 'old'],
  kolomna: ['centre', 'old'],
  writer: ['centre', 'old'],
  empire: ['centre', 'old'],
  centre: ['centre islands', 'old']
};

// Один ключ у места во всех прогулках. У соседних точек ключи вида 16.3,
// их номер в конкретном маршруте может быть совершенно другим.
function placeKey(p, r) {
  if (p.key) return p.key;
  return p.parent === undefined ? String(p.id) : r.stops[p.parent].id + '.' + (p.offset + 1);
}

function indexAtlas(variants) {
  const entries = new Map();
  const links = new Map();
  // Для четырёх мест с двумя точками обзора на общей карте берём полный маршрут.
  for (const name of ['full', ...Object.keys(variants).filter(n => n !== 'full')]) {
    const r = variants[name];
    r.stops.forEach((stop, index) => {
      for (const [n, pin] of [stop, ...stop.nearby].entries()) {
        const key = placeKey(pin, r);
        pin.key = key;
        if (!entries.has(key)) {
          const {parent, offset, nearby, ...place} = pin;
          entries.set(key, {...place, key, nearby: [], group: 0});
          links.set(key, []);
        }
        links.get(key).push({name, index, near: n - 1, label: pin.label});
      }
    });
  }
  for (const paths of links.values()) {
    paths.sort((a,b) => variants[a.name].visit - variants[b.name].visit);
  }
  const featured = ['44','29','24','16','107','141','132','137'];
  const rank = p => featured.indexOf(p.key) < 0 ? featured.length : featured.indexOf(p.key);
  const compare = new Intl.Collator('ru').compare;
  const pins = [...entries.values()].sort((a,b) => rank(a) - rank(b) || compare(a.name,b.name));
  pins.forEach((p, i) => {p.atlasIndex = i;});
  return {title:'Все места', pins, stops:pins, stages:[], links, entries};
}

function categoryOf(kind) {
  if (/мост|канал|пристан|водный|гидрограф/i.test(kind)) return 'Мосты и вода';
  if (/сад|парк|пруд|оранжере|павильон|ограда/i.test(kind)) return 'Сады и парки';
  if (/храм|собор|церковь|мечеть|кирха|синагога|монастыр|лавру/i.test(kind)) return 'Храмы';
  if (/дворец|дворцов|особняк|палат|замок/i.test(kind)) return 'Дворцы и особняки';
  if (/музей|театр|цирк|выставочн|концерт|библиотек|мастерская/i.test(kind)) return 'Музеи и культура';
  if (/памятник|мемориал|скульптур|колонн|монумент|некрополь|кладбищ|усыпальница/i.test(kind)) return 'Памятники';
  return 'Другие места';
}

const placeColors = {
  'Мосты и вода':'#22649a', 'Сады и парки':'#3d753b', 'Храмы':'#8b5a21',
  'Дворцы и особняки':'#a04254', 'Музеи и культура':'#64469b',
  'Памятники':'#336173', 'Другие места':'#006b61'
};

// В списке различаем обязательные остановки и необязательные заходы.
// Переход открывает ту же карточку с нумерацией выбранной прогулки.
function memberships(key) {
  const links = atlas.links.get(key);
  const rows = links.map(({name,index,near,label}) => {
    const r = variants[name];
    const status = near < 0 ? 'Остановка № ' + label : 'Рядом с № ' + (index + 1) + ' · ' + label;
    return '<button class="membership" data-jump="' + name + '" data-index="' + index +
      '" data-nearby="' + near + '"' + (mode === name ? ' aria-current="true"' : '') +
      '><span>' + r.title + '<small>' + status + ' · ' + km(r.total) + ' · ' +
      minutesText(r.visit) + '</small></span><span>' + glyph(name === mode ? 'check' : 'route') + '</span></button>';
  });
  return '<section class="members" id="members"><h3>Маршруты с этим местом <b>' + rows.length +
    '</b></h3>' + rows.join('') + '</section>';
}
