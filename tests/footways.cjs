// node tests/footways.cjs [--online]
// Default checks are offline. --online compares each distinct line with the
// FOSSGIS walking graph. Never run the online mode on every page load or in CI.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {setTimeout: wait} = require('node:timers/promises');
const atlas = path.resolve(__dirname, '../petersburg-atlas');
const {routes, tracks} = vm.runInNewContext(['routes', 'walks']
  .map(f => fs.readFileSync(path.join(atlas, f + '.js'), 'utf8')).join('\n') +
  '\n;({routes, tracks})');

// These walks deliberately pass landmarks that a shortest path can miss.
const via = {
  '64-65': [59.92839, 30.370429], // Полтавская улица
  '95-96': [59.939982, 30.319719] // Певческий мост
};
// OSRM can route around the whole island when a gate has conditional hours.
// Check the rest of the approach separately. The last metres are on OSM
// footways 30279972, 1320016061, 1320016062, 30279143, 1291195121, 373635641.
const bridge = [[59.952824,30.322664],[59.952812,30.322716],[59.952803,30.322781],
  [59.952738,30.322741],[59.952713,30.322725],[59.95263,30.322673],[59.95239,30.322521]];
const metres = (p, q) => Math.hypot((p[0]-q[0])*111200, (p[1]-q[1])*55700);
const length = line => line.slice(1).reduce((s, p, i) => s + metres(p, line[i]), 0);

function validate() {
  const used = new Set();
  // The short walk deliberately views four places from a different side.
  // Each walk must still arrive and leave at exactly the same coordinates.
  const approaches = new Map();
  for (const [walk, keys] of Object.entries(routes)) {
    const stops = new Map();
    let previous;
    for (const key of keys) {
      const line = tracks[key];
      const [a, b] = key.split('-').map(s => parseInt(s, 10));
      assert.ok(line?.length >= 2 && length(line) > 0, key);
      for (const [lat, lon] of line) {
        assert.ok(lat > 59.61 && lat < 60.13 && lon > 29.56 && lon < 30.69, key);
      }
      if (previous) assert.equal(previous, a, walk + ' gap at ' + key);
      previous = b;
      for (const [id, point] of [[a, line[0]], [b, line.at(-1)]]) {
        if (stops.has(id)) assert.equal(point.join(), stops.get(id), key + ' split stop ' + id);
        stops.set(id, point.join());
        if (!approaches.has(id)) approaches.set(id, new Set());
        approaches.get(id).add(point.join());
      }
      used.add(key);
    }
  }
  for (const [id, locations] of approaches) {
    assert.equal(locations.size, [5,20,36,63].includes(id) ? 2 : 1, 'viewpoints ' + id);
  }
  assert.equal(used.size, Object.keys(tracks).length, 'Unused track');
  assert.equal(JSON.stringify(tracks['13-14'].slice(-bridge.length)), JSON.stringify(bridge));
  return used;
}

// Compare polylines in both directions. Comparing the total distance alone
// would miss a detour along the wrong bank of a river.
function deviation(a, b) {
  return Math.max(...a.map(([lat, lon]) => {
    let best = Infinity;
    for (let i = 1; i < b.length; i++) {
      const [y, x] = b[i-1];
      const dx = (b[i][1]-x)*55700, dy = (b[i][0]-y)*111200;
      const px = (lon-x)*55700, py = (lat-y)*111200;
      const t = Math.max(0, Math.min(1, (px*dx + py*dy) / (dx*dx + dy*dy || 1)));
      best = Math.min(best, Math.hypot(px-t*dx, py-t*dy));
    }
    return best;
  }));
}

async function compare(keys) {
  const points = [tracks[keys[0]][0]];
  for (const key of keys) {
    if (via[key]) points.push(via[key]);
    points.push(key === '13-14' ? bridge[0] : tracks[key].at(-1));
  }
  // The routed-foot server selects the pedestrian profile, independent of
  // the compatibility token "driving" in the OSRM v1 endpoint.
  const url = 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/' +
    points.map(([lat, lon]) => lon + ',' + lat).join(';') +
    '?overview=full&geometries=geojson&steps=true';
  await wait(1600);
  const response = JSON.parse(execFileSync('curl', ['-fsS', '--max-time', '45',
    '-A', 'PeterburgPeshkom/1.1 (https://peterburg-peshkom.ru/)', url], {maxBuffer: 8e6}));
  assert.equal(response.code, 'Ok');
  const legs = response.routes[0].legs;
  assert.equal(legs.length, points.length-1);
  let offset = 0;
  for (const key of keys) {
    const count = via[key] ? 2 : 1;
    const fresh = legs.slice(offset, offset + count).flatMap(l =>
      l.steps.flatMap(s => s.geometry.coordinates.map(([lon, lat]) => [lat, lon])));
    offset += count;
    if (key === '13-14') fresh.push(...bridge);
    const line = tracks[key];
    const diff = Math.max(deviation(line, fresh), deviation(fresh, line));
    if (diff > 3 || Math.abs(length(line)-length(fresh)) > 6) {
      console.error(key, 'Review pedestrian route, deviation in metres', Math.round(diff));
      process.exitCode = 1;
    }
  }
}
async function run() {
  const pending = validate();
  console.log(Object.keys(routes).length, 'walks,', pending.size, 'unique connected legs');
  if (!process.argv.includes('--online')) return;
  for (const route of Object.values(routes)) {
    let group = [];
    for (const key of [...route, null]) {
      // Do not merge across the manually checked part of the bridge.
      if (group.length && (!pending.has(key) || group.length === 32 || group.at(-1) === '13-14')) {
        await compare(group);
        group = [];
      }
      if (pending.delete(key)) group.push(key);
    }
  }
  assert.equal(pending.size, 0);
  if (!process.exitCode) console.log('Checked against OSRM foot, including reviewed bridge approach.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });