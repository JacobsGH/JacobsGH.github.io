// Browser regression tests. Do not request any tiles from the public server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const atlas = path.resolve(__dirname, '../petersburg-atlas');
const url = pathToFileURL(path.join(atlas, 'index.html')).href;
const placeholder = fs.readFileSync(path.join(atlas, 'vendor/leaflet/images/layers.png'));

async function checkCards(page, name, stops, sections, length) {
  await page.click('#home');
  await page.click('#choose');
  await page.click('[data-mode="' + name + '"]');
  assert.equal(await page.locator('#panel [data-stage]').count(), sections);
  assert.equal(await page.locator('.stats span').first().textContent(), length);
  await page.click('.row[data-stage="0"]');
  for (let j = 0; j < sections; j++) {
    if (j) await page.click('nav [data-stage="' + j + '"]');
    const first = await page.locator('#panel .row').first().getAttribute('data-index');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => selected), Number(first));
    await page.click('article .back');
    assert.equal(await page.evaluate(() => section), j);
  }
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('.row[data-stage]').count(), sections);
  const result = await page.evaluate(() => {
    const issues = [];
    const blockCount = p => panel.querySelectorAll('article .story-block p').length === (p.walkTip ? 6 : p.photoStory ? 5 : 4);
    const check = (ok, label) => { if (!ok) issues.push(label); };
    const fits = () => [panel, actions, document.body].every(el => el.scrollWidth <= el.clientWidth + 1);
    const rect = map.getContainer().getBoundingClientRect();
    const controls = [...document.querySelectorAll('.tools button, .leaflet-control')]
      .map(el => el.getBoundingClientRect());
    const unobstructed = point => {
      const pos = map.latLngToContainerPoint(point);
      const x = rect.left + pos.x;
      const y = rect.top + pos.y;
      return controls.every(r => x < r.left || x > r.right || y < r.top || y > r.bottom);
    };
    const labels = new Set();
    let groups = 0;
    for (const [index, stage] of route.stages.entries()) {
      showStage(index);
      check(panel.querySelectorAll('.row').length === stage.end - stage.start + 1, 'stage ' + index);
      check(fits(), 'stage width ' + index);
      check(route.stops.slice(stage.start, stage.end + 1).every(p => unobstructed(p.point)), 'covered stage ' + index);
    }
    for (const [i, stop] of route.stops.entries()) {
      if (stop.nearby.length) {
        showArea(i);
        groups++;
        check(fits() && panel.querySelectorAll('.row').length === stop.nearby.length, 'area ' + stop.label);
        check(stop.nearby.every(p => map.getBounds().contains(p.point)), 'area bounds ' + stop.label);
        check(stop.nearby.every(p => unobstructed(p.point)), 'covered area ' + stop.label);
      }
      for (const [n, p] of [stop, ...stop.nearby].entries()) {
        showPlace(i, n - 1);
        check(!labels.has(p.label), 'duplicate ' + p.label);
        labels.add(p.label);
        check(panel.querySelector('h2').innerText.replace(/\s/g, ' ') === p.name, 'title ' + p.label);
        check(blockCount(p) && p.context && p.story, 'text ' + p.label);
        check(panel.querySelector('table.facts')?.innerText.match(/Осмотр\s+≈/), 'guide ' + p.label);
        check(fits(), 'width ' + p.label);
        check(document.querySelector('.pin.active:not(.cluster)')?.textContent === p.label, 'marker ' + p.label);
        check(map.getBounds().contains(p.point), 'bounds ' + p.label);
        const links = [...panel.querySelectorAll('article a')].map(a => new URL(a.href));
        check(links.every(u => u.protocol === 'https:'), 'urls ' + p.label);
        const location = new URL(panel.querySelector('.links a').href);
        check(location.searchParams.get('ll') === [...p.point].reverse().join(','), 'coordinates ' + p.label);
        const walks = links.filter(u => u.searchParams.has('rtext'));
        check(walks.every(u => u.searchParams.get('rtt') === 'pd'), 'walking ' + p.label);
        if (n) {
          check(walks[0].searchParams.get('rtext') === stop.point.join() + '~' + p.point.join(), 'near ' + p.label);
        } else if (i < route.stops.length - 1) {
          const line = tracks[routes[mode][i]];
          const next = route.stops[i + 1];
          check(line[0].join() === p.point.join() && line.at(-1).join() === next.point.join(), 'gap ' + p.label);
          check(walks[0].searchParams.get('rtext') === p.point.join() + '~' + next.point.join(), 'leg ' + p.label);
          panel.querySelector('[data-leg]').click();
          check(panel.querySelector('[data-leg] .glyph-locate'), 'leg icon ' + p.label);
          check(preview && line.every(pt => map.getBounds().contains(pt)), 'preview ' + p.label);
          check(unobstructed(p.point) && unobstructed(next.point), 'covered leg ' + p.label);
          panel.querySelector('[data-leg]').click();
          check(!preview && map.getBounds().contains(p.point), 'return ' + p.label);
        } else {
          check(!walks.length && !panel.querySelector('[data-leg]'), 'finish');
        }
        query.value = p.name;
        search();
        check([...panel.querySelectorAll('.num')].some(el => el.textContent === p.label), 'search ' + p.label);
      }
    }
    return {stops: route.stops.length, places: labels.size, groups, issues};
  });
  assert.deepEqual(result, {stops, places: stops + 50, groups: 19, issues: []});
  console.log(name, length, result);
}

async function checkWalks(page) {
  await page.click('#home');
  await page.click('#choose');
  assert.equal(await page.locator('.catalog-head button').count(), 1);
  const times = await page.locator('[data-mode]').evaluateAll(buttons =>
    buttons.map(b => variants[b.dataset.mode].visit));
  assert.equal(times.length, 32);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  // Поиск по остановке, пустой результат и сброс фильтра.
  await page.fill('#walk-filter', 'Якорная площадь');
  assert.equal(await page.locator('#modes button:visible').count(), 1);
  assert.equal(await page.locator('#modes button:visible').getAttribute('data-mode'), 'kronstadt');
  await page.fill('#walk-filter', 'несуществующиймаршрут');
  assert.ok(await page.locator('#no-walks').isVisible());
  await page.fill('#walk-filter', '');
  await page.click('[data-mode=palace]');
  await page.click('nav .primary');
  await page.locator('.preview').first().click();
  await page.locator('#lightbox img').evaluate(img => img.decode());
  assert.match(await page.locator('#photo-body a').getAttribute('href'), /^https:\/\/commons\.wikimedia\.org\/\?curid=\d+$/);
  const original = await page.locator('#lightbox img').getAttribute('src');
  assert.match(await page.locator('.preview img').first().getAttribute('src'), /^thumbs\//);
  for (const control of ['#photo-next', '#photo-prev']) {
    assert.equal(await page.locator(control + ' svg[aria-hidden=true]').count(), 1);
    assert.ok(await page.locator(control).getAttribute('aria-label'));
  }
  await page.click('#photo-next');
  await page.locator('#lightbox img').evaluate(img => img.decode());
  assert.notEqual(await page.locator('#lightbox img').getAttribute('src'), original);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('#lightbox img').getAttribute('src'), original);
  await page.keyboard.press('Escape');
  await page.locator('#lightbox').waitFor({state: 'hidden'});
  assert.equal(await page.evaluate(() => currentPlace().id), 22);
  await page.fill('#query', 'Кузнечный рынок');
  await page.click('.row[data-walk=full][data-nearby]');
  assert.equal(await page.locator('article h2').innerText(), 'Кузнечный рынок');
  const results = await page.evaluate(async () => {
    const problems = [];
    const blockCount = p => panel.querySelectorAll('article .story-block p').length === (p.walkTip ? 6 : p.photoStory ? 5 : 4);
    const ids = new Set();
    for (const v of Object.values(variants)) {
      for (const stop of v.stops) {
        ids.add(String(stop.id));
        stop.nearby.forEach((_, i) => ids.add(stop.id + '.' + (i + 1)));
      }
    }
    if (ids.size !== 212 || Object.keys(guide).length !== ids.size ||
        [...ids].some(key => !guide[key])) problems.push('catalog');
    for (const id of Object.keys(photos)) if (!ids.has(id)) problems.push('orphan ' + id);
    for (const [name, variant] of Object.entries(variants)) {
      if (!variant.keys) continue;
      showHome();
      switchMode(name);
      actions.querySelector('.primary').click();
      for (const [i, stop] of variant.stops.entries()) {
        if (/[←→↗↘⤢✓◆›]/.test(actions.textContent + panel.textContent)) problems.push('text icon ' + name);
        if (currentPlace() !== stop || !panel.querySelector('.facts')) problems.push(name + ' at ' + i);
        if (stop.id >= 92) {
          const key = String(stop.id);
          if (!photos[key]?.length || !guide[key]?.address || !(guide[key]?.metro || guide[key]?.transit) ||
              !panel.querySelector('.facts').innerText.includes(guide[key].transit || guide[key].metro) ||
              !stop.context || !stop.story || !stop.source.startsWith('https://') ||
              !blockCount(stop) ||
              panel.querySelectorAll('.preview').length !== photos[key].length ||
              panel.scrollWidth > panel.clientWidth + 1) problems.push('card ' + key);
        }
        const next = variant.stops[i + 1];
        if (next) {
          const line = tracks[variant.keys[i]];
          if (line[0].join() !== stop.point.join() || line.at(-1).join() !== next.point.join()) problems.push(name + ' gap ' + i);
          panel.querySelector('[data-leg]').click();
          if (!line.every(pt => map.getBounds().contains(pt))) problems.push(name + ' preview ' + i);
        } else if (panel.querySelector('.hint').innerText !== variant.finish) problems.push(name + ' finish');
        actions.querySelector('.primary').click();
      }
      if (selected !== -1) problems.push(name + ' reset');
    }
    for (const id of ids) {
      const [main, number] = id.split('.');
      const card = number ? places[main].nearby[Number(number) - 1] : places[main];
      if (!card.photoStory || !(photos[id]?.length >= 2)) problems.push('missing photo story ' + id);
      if (new Set(photos[id].map(p => p.id)).size !== photos[id].length) problems.push('duplicate ' + id);
    }
    const pictures = Object.values(photos).flat();
    for (const p of pictures) if (!p.id || !p.author || !p.caption) problems.push('photo metadata');
    if (document.querySelectorAll('.leaflet-control-zoom .glyph').length !== 2) problems.push('zoom icons');
    for (const photo of pictures) {
      if (!['CC0', 'Общественное достояние'].includes(photo.license)) {
        const match = /^CC (BY(?:-SA)?) (\d\.\d)$/.exec(photo.license);
        if (!match || !photo.author || !photo.licenseUrl ||
            photo.licenseUrl.replace(/\/$/, '') !== 'https://creativecommons.org/licenses/' +
            match[1].toLowerCase() + '/' + match[2]) problems.push(photo.id);
      }
      if (!photo.caption || !photo.author) problems.push('credit ' + photo.id);
      const thumb = picture(photo, true);
      thumb.loading = 'eager';
      await Promise.all([picture(photo).decode(), thumb.decode()]);
    }
    return {problems, pictures: pictures.length};
  });
  assert.deepEqual(results.problems, []);
  assert.equal(results.pictures, 515);
  // Новые файлы допускаются только с пометкой CC0 или Public domain.
  const used = await page.evaluate(() => {
    const list = Object.values(photos).flat();
    const existing = new Set([1196152,2595584,4894914,5031134,8501395,11474000,15571845,16620116,16700377,17719379,18133802,20427711,20479983,20479989,20505198,21033885,21383475,21480268,21480588,21506424,21506478,21532913,21758069,22212753,26150428,27395868,28602484,28687201,30811599,30811604,34133400,34326746,34632719,35734939,36398201,36827865,42620744,42620829,43310308,46233400,48449172,48781496,48927720,50378421,57855934,57885691,58627943,62518802,69041236,69493376,71078318,83683047,95340202,100251554,109873586,110606782,112093335,112655993,113212370,114957338,123384886,132120074,132165671,139086590,170754464,175071015,197475495,198727021,200170610,202446777,202512371,205398157]);
    return {
      files: [...new Set(list.map(p => p.id + '.webp'))].sort(),
      invalid: list.filter(p => !existing.has(p.id) &&
        !['CC0', 'Общественное достояние'].includes(p.license)).map(p => p.id)
    };
  });
  assert.deepEqual(used.invalid, []);
  for (const folder of ['photos', 'thumbs']) {
    assert.deepEqual(fs.readdirSync(path.join(atlas, folder)).filter(f => f.endsWith('.webp')).sort(), used.files);
  }
  assert.equal(used.files.length, 485);
  // Налистывание в обе стороны, закрытие и подпись у сопутствующих кадров.
  await page.goto(url + '?walk=students');
  await page.fill('#query', 'Ботанический сад Петра');
  await page.press('#query', 'Enter');
  await page.locator('.preview').first().click();
  const swipe = async (start, end) => page.locator('#photo-body').evaluate((el, [from, to]) => {
    const touch = x => new Touch({identifier: 1, target: el, clientX: x, clientY: 100});
    el.dispatchEvent(new TouchEvent('touchstart', {touches: [touch(from)]}));
    el.dispatchEvent(new TouchEvent('touchend', {changedTouches: [touch(to)]}));
  }, [start, end]);
  await swipe(280, 50);
  assert.match(await page.locator('#photo-count').innerText(), /^2 из /);
  await swipe(50, 280);
  assert.match(await page.locator('#photo-count').innerText(), /^1 из /);
  await page.keyboard.press('Escape');
  await page.fill('#query', 'Памятник Анне Ахматовой');
  await page.press('#query', 'Enter');
  assert.match(await page.locator('.photo-note').innerText(), /Гумилёв/);
  await page.fill('#query', 'Иоанновского моста');
  await page.press('#query', 'Enter');
  assert.ok(await page.locator('article .links a[href*="spbmuseum.ru"]').isVisible());

  const catalog = fs.readFileSync(path.join(atlas, 'marshrut.html'), 'utf8');
  const cards = await page.evaluate(html => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const names = [...document.querySelectorAll('[data-mode]')].map(b => b.dataset.mode);
    const plural = new Intl.PluralRules('ru');
    const endings = {one: 'остановка', few: 'остановки', many: 'остановок'};
    return [...doc.querySelectorAll('.walks li')].map((item, i) => {
      const name = names[i];
      const v = variants[name];
      const a = item.querySelector('a');
      const stats = item.querySelector('small').textContent;
      const anchors = [...item.querySelectorAll('.stops a')];
      if (anchors.length !== v.stops.length || anchors.some((link, j) =>
        link.getAttribute('href') !== '/?walk=' + name + '&place=' + v.stops[j].id ||
        link.textContent !== (j+1) + v.stops[j].name)) return false;
      return a.getAttribute('href') === ('/?walk=' + name) &&
        a.textContent === v.title && item.querySelector('p').textContent === v.summary &&
        stats === 'С осмотром ≈ ' + minutesText(v.visit) + ' · Пешком ' + minutesText(v.walking) +
          ' · ' + km(v.total) + ' · ' + v.stops.length + ' ' + endings[plural.select(v.stops.length)];
    });
  }, catalog);
  assert.deepEqual(cards, Array(32).fill(true));
  for (const name of ['market', 'english', 'elagin', 'forestry', 'victory', 'threerivers', 'peterhof', 'kronstadt', 'tsarskoe', 'bay', 'students', 'phys', 'chesme', 'islandwest', 'moika', 'nevsky', 'fontanka', 'izmailovsky', 'lavra']) {
    await page.goto(url + '?walk=' + name);
    assert.equal(await page.evaluate(() => mode), name);
    assert.equal(await page.locator('h1').textContent(), await page.evaluate(() => route.title));
    if (name === 'bay' || name === 'islandwest') {
      await page.fill('#query', 'Газпром Арена');
      // Футбольный стадион в выбранном маршруте выше одноимённой ледовой арены.
      assert.equal(await page.locator('.row[data-index]:not([data-walk])').count(), 1);
      assert.equal(await page.locator('.row[data-index]').count(), 2);
      await page.press('#query', 'Enter');
      assert.equal(await page.evaluate(() => mode), name);
      assert.equal(await page.evaluate(() => currentPlace().id), 110);
    }
  }
  for (const [text, id] of [['Строгановский дворец', 95], ['Пассаж', 100], ['Фонтанный дом', 105],
    ['Лахта центр', 107], ['Сибур Арена', 113], ['Политех Петра', 117], ['ЛЭТИ', 125], ['ГУАП', 118]]) {
    await page.fill('#query', text);
    assert.equal(await page.locator('.row[data-walk]').count(), 1);
    await page.press('#query', 'Enter');
    assert.equal(await page.evaluate(() => currentPlace().id), id);
    await page.locator('.preview').first().click();
    await page.locator('#lightbox img').evaluate(img => img.decode());
    assert.ok(await page.locator('#photo-body a[href^="https://creativecommons.org/"]').isVisible());
    await page.keyboard.press('Escape');
  }
  console.log('Walks, duration sorting and local images passed.', results.pictures);
}

async function checkTypography(page) {
  const weights = await page.evaluate(async () => {
    await document.fonts.ready;
    const result = {};
    for (const selector of ['body', 'h1', '.atlas-row', '.atlas-row small', '#choose', '#query']) {
      const style = getComputedStyle(document.querySelector(selector));
      if (!style.fontFamily.startsWith('"Peshkom Sans"')) throw Error('font family ' + selector);
      const faces = await document.fonts.load(style.fontWeight + ' 16px "Peshkom Sans"', 'Петербург пешком, Ёжик, № 17');
      if (!faces.some(f => f.weight === style.fontWeight && f.status === 'loaded')) throw Error('font ' + selector);
      result[selector] = Number(style.fontWeight);
    }
    return result;
  });
  assert.deepEqual(weights, {body: 400, h1: 700, '.atlas-row': 600, '.atlas-row small': 400, '#choose': 600, '#query': 400});
}

async function checkOverview(page) {
  await checkTypography(page);
  const status = await page.evaluate(() => {
    return [mode, atlas.pins.length, new Set(atlas.pins.map(p => p.key)).size,
      [...document.querySelectorAll('.atlas-pin')].reduce((n, el) => n + Number(el.dataset.places), 0),
      lines.getLayers().length, document.querySelectorAll('.atlas-row').length];
  });
  assert.deepEqual(status, ['all',212,212,212,0,212]);
  // Проверяем сжатые миниатюры списка отдельно от галерей.
  const covers = await page.locator('.atlas-row img').evaluateAll(async images => {
    for (const img of images) {
      img.loading = 'eager';
      await img.decode();
      if (img.naturalWidth > 128 || img.naturalHeight > 112) throw Error(img.src);
    }
    return [...new Set(images.map(img => img.src.split('/').at(-1)))].sort();
  });
  assert.deepEqual(covers, fs.readdirSync(path.join(atlas,'list')).sort());
  assert.ok(covers.length > 0);
  // Compare all links against the actual stop list, including optional visits.
  const errors = await page.evaluate(() => {
    const issues = [];
    for (const p of atlas.pins) {
      showPlace(p.atlasIndex);
      const table = panel.querySelector('table.facts');
      if (/[←→↗↘⤢✓◆›]/.test(document.body.innerText)) issues.push('text symbol ' + p.key);
      if (!actions.querySelector('[data-members] .glyph-route') || !panel.querySelector('.links .glyph-launch')) issues.push('icons ' + p.key);
      if (panel.querySelectorAll('.preview').length !== photos[p.key].length) issues.push('gallery ' + p.key);
      if (!panel.querySelector('.preview .glyph-focus')) issues.push('zoom ' + p.key);
      const actual = [...panel.querySelectorAll('.membership')].map(b =>
        [b.dataset.jump, +b.dataset.index, +b.dataset.nearby].join(':')).sort();
      const expected = [];
      for (const [name, v] of Object.entries(variants)) {
        v.stops.forEach((stop, i) => {
          [stop, ...stop.nearby].forEach((q, n) => {
            if (q.name === p.name) expected.push([name, i, n-1].join(':'));
          });
        });
      }
      if (!actual.length || actual.join() !== expected.sort().join()) issues.push('walks ' + p.key);
      if (['author', 'patron', 'rebuilt', 'built'].some(field => {
        const value = guide[p.key][field];
        return value && !table.textContent.includes(value);
      })) issues.push('facts ' + p.key);
      if (!table?.innerText.includes(guide[p.key].address) || !map.getBounds().contains(p.point) ||
          panel.querySelector('.hint, [data-leg]') || lines.getLayers().length ||
          panel.scrollWidth > panel.clientWidth + 1) issues.push('card ' + p.key);
    }
    resetAtlas();
    return issues;
  });
  assert.deepEqual(errors, []);
  await page.selectOption('#place-filter', {label:'Храмы'});
  await page.fill('#query','Смольный собор');
  assert.equal(await page.locator('.atlas-row').count(), 1);
  await page.click('.atlas-pin:not(.cluster)');
  assert.match(await page.locator('.facts').innerText(), /Елизавета Петровна/);
  await page.click('nav [data-atlas-back]');
  assert.equal(await page.inputValue('#query'), 'Смольный собор');
  await page.click('#all-places');
  await page.fill('#query','Кузнечный рынок');
  await page.press('#query','Enter');
  await page.click('[data-members]');
  await page.click('[data-jump=writer]');
  assert.deepEqual(await page.evaluate(() => [mode,currentPlace().key,lines.getLayers().length > 0]), ['writer','70.1',true]);
  await page.click('#all-places');
  assert.equal(await page.evaluate(() => lines.getLayers().length), 0);
  await page.click('#choose');
  await page.click('#filter-toggle');
  await page.selectOption('#epoch','new');
  await page.selectOption('#area','gulf');
  await page.selectOption('#time','60');
  await page.selectOption('#length','mid');
  assert.deepEqual(await page.locator('#modes button:visible').evaluateAll(a => a.map(b => b.dataset.mode)), ['islandwest']);
  await page.selectOption('#length','day');
  assert.ok(await page.locator('#no-walks').isVisible());
  await page.click('#filter-reset');
  await page.selectOption('#length','mid');
  assert.ok(await page.locator('[data-mode=english]').isVisible(), '2.0 km must appear in the 2–5 km group');
  await page.click('#filter-reset');
  await page.selectOption('#order','long');
  assert.equal(await page.locator('#modes button:visible').first().getAttribute('data-mode'),'full');
  await page.click('#filter-reset');
  await page.keyboard.press('Escape');
  console.log('All 212 standalone cards, reverse walk index, map and filters passed.');
}

async function run() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
  try {
    const page = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.stack));
    const denial = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const ctx = canvas.getContext('2d');
      for (let y = 0; y < 256; y += 8) {
        ctx.fillStyle = y % 16 ? 'black' : 'yellow';
        ctx.fillRect(0, y, 12, 8);
      }
      return canvas.toDataURL().split(',')[1];
    });
    let response = null;
    await page.route('https://tile.openstreetmap.org/**', r => response ? r.fulfill({
      contentType: 'image/png', headers: {'Access-Control-Allow-Origin': '*'}, body: response
    }) : r.abort());
    await page.goto(url);
    await page.waitForFunction(() => !tiles.isLoading() && document.querySelector('.tile-failed'));
    assert.ok(await page.locator('#warning').isVisible());
    response = placeholder;
    await page.click('#retry');
    await page.waitForFunction(() => !tiles.isLoading() && document.getElementById('warning').hidden);

    // A valid image can remain in the browser's decoded image cache until navigation.
    response = Buffer.from(denial, 'base64');
    await page.reload();
    await page.waitForFunction(() => !tiles.isLoading() && document.querySelector('.tile-failed'));
    assert.ok(await page.locator('#warning').isVisible());
    assert.ok(await page.locator('.pin').count() > 0);
    response = placeholder;
    await page.reload();
    await page.waitForFunction(() => !tiles.isLoading() && document.getElementById('warning').hidden);

    await checkOverview(page);
    for (const [search, expected, key] of [
      ['?walk=victory&place=158', 'victory', '158'],
      ['?walk=victory&place=162', 'victory', '162'],
      ['?walk=market&place=142', 'market', '142'],
      ['?walk=threerivers&place=161', 'threerivers', '161'],
      ['?walk=writer&place=70.1', 'writer', '70.1'],
      ['?place=154', 'all', '154'],
      ['?walk=market&place=151', 'all', '151'],
      ['?place=bad', 'all', undefined]
    ]) {
      await page.goto(url+search);
      const actual = await page.evaluate(() => [mode, currentPlace()?.key ?? null]);
      assert.deepEqual(actual, [expected, key ?? null], search);
      assert.ok(await page.evaluate(() => Number.isFinite(map.getZoom()) &&
        (!currentPlace() || map.getBounds().contains(currentPlace().point))), 'initial zoom ' + search);
    }
    await page.goto(url + '?walk=short');
    const enter = async text => {
      await page.fill('#query', text);
      await page.press('#query', 'Enter');
    };
    for (const text of ['№', ' ']) {
      await enter(text);
      assert.equal(await page.locator('.row[data-stage]').count(), 7);
    }
    for (const text of ['70а', '№ 70 А', '70A']) {
      await enter(text);
      assert.equal(await page.locator('.cap b').textContent(), '70А');
    }
    await page.keyboard.press('ArrowRight');
    await page.click('#choose');
    await page.click('[data-mode=full]');
    assert.equal(await page.locator('.cap b').textContent(), '91Б');
    await page.click('.pin.active.nearby');
    await page.click('#expand');
    await page.locator('aside').waitFor({state: 'hidden'});
    await page.click('#expand');
    await page.locator('aside').waitFor();
    await enter('Исаакий');
    assert.equal(await page.locator('#panel h2').innerText(), 'Исаакиевский собор');
    await enter('Владимирская площадь');
    assert.equal(await page.evaluate(() => currentPlace().id), 68);
    await page.fill('#query', 'Египетский мост');
    await page.click('#choose');
    await page.click('[data-mode=short]');
    assert.equal(await page.inputValue('#query'), 'Египетский мост');
    await page.click('.row[data-walk=full]');
    assert.equal(await page.evaluate(() => currentPlace().id), 84);
    assert.equal(await page.getAttribute('[data-mode=full]', 'aria-pressed'), 'true');
    await checkCards(page, 'short', 70, 7, '29,7 км');
    await checkCards(page, 'full', 91, 9, '39,5 км');
    await checkWalks(page);
    await page.click('#choose');
    await page.click('[data-mode=short]');
    for (const [width, height] of [[320,568], [480,320], [568,320], [844,390], [768,1024], [1440,900]]) {
      await page.setViewportSize({width, height});
      await page.click('#all-places');
      assert.ok(await page.evaluate(() => !lines.getLayers().length && atlas.pins.every(p => map.getBounds().contains(p.point))));
      await page.click('#choose');
      await page.click('#filter-toggle');
      assert.ok(await page.evaluate(() => document.querySelector('#catalog').scrollWidth <= document.querySelector('#catalog').clientWidth + 1 && document.querySelector('#modes').clientHeight >= 64));
      await page.keyboard.press('Escape');
      const districtIssues = await page.evaluate(() => {
        const issues = [];
        for (const name of ['market', 'english', 'elagin', 'forestry', 'victory', 'threerivers', 'kronstadt', 'tsarskoe', 'peterhof', 'bay', 'islandwest', 'students', 'phys', 'chesme']) {
          switchMode(name);
          if (route.stops.some(p => !map.getBounds().contains(p.point))) issues.push(name);
          route.stops.forEach((p, i) => {
            showPlace(i);
            if (!map.getBounds().contains(p.point) ||
                [panel, actions, document.body].some(el => el.scrollWidth > el.clientWidth + 1))
              issues.push(p.name);
          });
        }
        switchMode('short');
        return issues;
      });
      assert.deepEqual(districtIssues, [], width + '×' + height);
      await page.click('#choose');
      for (const selector of ['#choose .chevron', '#catalog .close svg']) {
        const centered = await page.locator(selector).evaluate(icon => {
          const button = icon.closest('button').getBoundingClientRect();
          const mark = icon.querySelector('path').getBoundingClientRect();
          return mark.width > 0 && Math.abs(mark.top + mark.bottom - button.top - button.bottom) < 1 &&
            (icon.classList.contains('chevron') || Math.abs(mark.left + mark.right - button.left - button.right) < 1);
        });
        assert.ok(centered, selector + ' at ' + width);
      }
      assert.ok(await page.evaluate(() => ['catalog', 'modes'].every(id => {
        const el = document.getElementById(id);
        return el.scrollWidth <= el.clientWidth + 1 && el.clientHeight >= 100;
      })), 'catalog ' + width);
      await page.click('#catalog .close svg');
      await page.click('#home');
      await page.click('nav .primary');
      await page.click('.discover');
      await page.click('nav .primary');
      const ok = await page.evaluate(() => panel.clientHeight >= 140 &&
        [document.body, panel, actions].every(el => el.scrollWidth <= el.clientWidth + 1));
      assert.ok(ok, width + '×' + height);
    }
    for (const [term, mode, id] of [['футшток', 'kronstadt', 128], ['Золотые ворота', 'tsarskoe', 137], ['фонтан Нептун', 'peterhof', 140]]) {
      await enter(term);
      assert.deepEqual(await page.evaluate(() => [route.title, currentPlace().id]),
        [await page.evaluate(key => variants[key].title, mode), id]);
      await page.locator('.preview img').first().evaluate(img => img.decode());
    }
    assert.deepEqual(errors, []);
    console.log('Controls, tile recovery and responsive layouts passed.');
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
