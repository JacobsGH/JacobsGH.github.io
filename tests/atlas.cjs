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
        check(panel.querySelectorAll('article p').length === 4 && p.context && p.story, 'text ' + p.label);
        check(panel.querySelector('.facts')?.innerText.includes('Осмотр ≈'), 'guide ' + p.label);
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
  assert.equal(times.length, 23);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  await page.click('[data-mode=palace]');
  await page.click('nav .primary');
  await page.click('.preview');
  await page.locator('#lightbox img').evaluate(img => img.decode());
  assert.match(await page.locator('#photo-body a').getAttribute('href'), /^https:\/\/commons\.wikimedia\.org\/\?curid=\d+$/);
  await page.keyboard.press('Escape');
  await page.locator('#lightbox').waitFor({state: 'hidden'});
  assert.equal(await page.evaluate(() => currentPlace().id), 22);
  await page.fill('#query', 'Кузнечный рынок');
  await page.click('.row[data-walk=full][data-nearby]');
  assert.equal(await page.locator('article h2').innerText(), 'Кузнечный рынок');
  const results = await page.evaluate(async () => {
    const problems = [];
    const ids = new Set();
    for (const v of Object.values(variants)) {
      for (const stop of v.stops) {
        ids.add(String(stop.id));
        stop.nearby.forEach((_, i) => ids.add(stop.id + '.' + (i + 1)));
      }
    }
    if (ids.size !== 177 || Object.keys(guide).length !== ids.size ||
        [...ids].some(key => !guide[key])) problems.push('catalog');
    for (const id of Object.keys(photos)) if (!ids.has(id)) problems.push('orphan ' + id);
    for (const [name, variant] of Object.entries(variants)) {
      if (!variant.keys) continue;
      showHome();
      switchMode(name);
      actions.querySelector('.primary').click();
      for (const [i, stop] of variant.stops.entries()) {
        if (currentPlace() !== stop || !panel.querySelector('.facts')) problems.push(name + ' at ' + i);
        if (stop.id >= 92) {
          const key = String(stop.id);
          if (!photos[key]?.length || !guide[key]?.address || !guide[key]?.metro ||
              !stop.context || !stop.story || !stop.source.startsWith('https://') ||
              panel.querySelectorAll('article p').length !== 4 ||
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
    const pictures = Object.values(photos).flat();
    for (const photo of pictures) {
      if (!['CC0', 'Общественное достояние'].includes(photo.license)) {
        const match = /^CC (BY(?:-SA)?) (\d\.\d)$/.exec(photo.license);
        if (!match || !photo.author || !photo.licenseUrl ||
            photo.licenseUrl.replace(/\/$/, '') !== 'https://creativecommons.org/licenses/' +
            match[1].toLowerCase() + '/' + match[2]) problems.push(photo.id);
      }
      await picture(photo).decode();
    }
    return {problems, pictures: pictures.length};
  });
  assert.deepEqual(results.problems, []);
  assert.equal(results.pictures, 181);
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
      return a.getAttribute('href') === (name === 'short' ? '/' : '/?walk=' + name) &&
        a.textContent === v.title && item.querySelector('p').textContent === v.summary &&
        stats === 'С осмотром ≈ ' + minutesText(v.visit) + ' · Пешком ' + minutesText(v.walking) +
          ' · ' + km(v.total) + ' · ' + v.stops.length + ' ' + endings[plural.select(v.stops.length)];
    });
  }, catalog);
  assert.deepEqual(cards, Array(23).fill(true));
  for (const name of ['bay', 'students', 'phys', 'chesme', 'islandwest', 'moika', 'nevsky', 'fontanka', 'izmailovsky', 'lavra']) {
    await page.goto(url + '?walk=' + name);
    assert.equal(await page.evaluate(() => mode), name);
    assert.equal(await page.locator('h1').textContent(), await page.evaluate(() => route.title));
    if (name === 'bay' || name === 'islandwest') {
      await page.fill('#query', 'Газпром Арена');
      assert.equal(await page.locator('.row[data-index]').count(), 1);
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

async function run() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
  try {
    const page = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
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
      const districtIssues = await page.evaluate(() => {
        const issues = [];
        for (const name of ['bay', 'islandwest', 'students', 'phys', 'chesme']) {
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
    assert.deepEqual(errors, []);
    console.log('Controls, tile recovery and responsive layouts passed.');
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
