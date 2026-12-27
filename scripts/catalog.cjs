// Сборка текстового каталога для GitHub Pages. Скрипт запускается вручную
// при изменениях маршрутов. Для чтения и работы самой карты сборка не нужна.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const atlas = path.resolve(__dirname, '../petersburg-atlas');
const read = file => fs.readFileSync(path.join(atlas, file), 'utf8');
const write = (file, data) => fs.writeFileSync(path.join(atlas, file), data);

// Тот же расчёт, что в Leaflet. Так в списке и на карте совпадают округления.
function latLng([x,y]) {
  return {distanceTo([a,b]) {
    const d = Math.PI / 180;
    const chord = Math.sin((x-a)*d/2)**2 +
      Math.cos(x*d)*Math.cos(a*d)*Math.sin((y-b)*d/2)**2;
    return 12742000 * Math.atan2(Math.sqrt(chord), Math.sqrt(1-chord));
  }};
}
const files = ['places','routes','walks','guide','photos','atlas','app'];
const model = files.map(name => read(name+'.js').split('const atlas = indexAtlas(')[0]).join('\n');
const {variants, km, minutesText, photos} = vm.runInNewContext(
  model + '\n;({variants,km,minutesText,photos})',
  {document:{getElementById(){}},L:{latLng}}
);
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const endings = {one:'остановка', few:'остановки', many:'остановок'};
const plural = new Intl.PluralRules('ru');
const sorted = Object.entries(variants).sort(([,a],[,b])=>a.visit-b.visit || a.total-b.total);
const list = sorted.map(([key,v]) => {
  const link = '/?walk=' + key;
  const count = v.stops.length;
  const stops = v.stops.map((p, i) =>
    '              <a href="' + link + '&amp;place=' + p.id + '"><span>' + (i+1) +
    '</span>' + escape(p.name) + '</a>').join('\n');
  return [
    '        <li>',
    '          <h3><a href="' + link + '">' + escape(v.title) + '</a></h3>',
    '          <small>С осмотром ≈ ' + minutesText(v.visit) + ' · Пешком ' +
       minutesText(v.walking) + ' · ' + km(v.total) + ' · ' + count + ' ' +
       endings[plural.select(count)] + '</small>',
    '          <p>' + escape(v.summary) + '</p>',
    '          <details>',
    '            <summary>Остановки на карте</summary>',
    '            <div class="stops">',
    stops,
    '            </div>',
    '          </details>',
    '        </li>'
  ].join('\n');
}).join('\n');
const html = read('marshrut.html');
const range = /<ol class="walks">[\s\S]*?<\/ol>/;
if (!range.test(html)) throw Error('Не найден список прогулок');
const catalog = html.replace(range, () => '<ol class="walks">\n' + list + '\n      </ol>');
if (process.argv.includes('--check')) {
  if (catalog !== html) throw Error('Обновите каталог командой node scripts/catalog.cjs');
} else {
  write('marshrut.html', catalog);
}
console.log(sorted.length, 'walks,', sorted.reduce((n,[,v])=>n+v.stops.length,0), 'links');

// Список показывает один снимок на карточку размером 60 × 52 CSS-пикселя.
// Копия двойной плотности позволяет не скачивать галерею при каждом поиске.
async function buildListImages() {
  const sharp = require('sharp');
  const dest = path.join(atlas,'list');
  fs.mkdirSync(dest,{recursive:true});
  const covers = new Set(Object.values(photos)
    .map(group => group.find(p => !p.related)?.id).filter(Boolean));
  let large = 0, small = 0;
  for (const id of covers) {
    const name = id + '.webp';
    const input = path.join(atlas,'thumbs',name);
    const output = path.join(dest,name);
    const resized = await sharp(input).resize(128,112,{fit:'cover',withoutEnlargement:true})
      .webp({quality:74}).toBuffer();
    const bytes = fs.statSync(input).size;
    large += bytes;
    if (resized.length < bytes) fs.writeFileSync(output,resized);
    else fs.copyFileSync(input,output);
    small += fs.statSync(output).size;
  }
  console.log(covers.size,'list images,',large,'->',small,'bytes');
}
if (process.argv.includes('--covers')) buildListImages().catch(e => {console.error(e);process.exitCode=1;});
