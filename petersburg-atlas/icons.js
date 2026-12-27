'use strict';

// Геометрия общая для всех экранов. Кнопки сохраняют текст или aria-label,
// поэтому сами пиктограммы скрыты от программ чтения с экрана.
const pictograms = {
  previous: 'M14.5 5.5 8 12l6.5 6.5',
  next: 'm9.5 5.5 6.5 6.5-6.5 6.5',
  back: 'M9 5 3.5 10.5 9 16M4 10.5h11a5 5 0 0 1 5 5V19',
  launch: 'M14 4h6v6m0-6-9 9M10 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4',
  focus: 'M3.5 9V5A1.5 1.5 0 0 1 5 3.5h4m6 0h4A1.5 1.5 0 0 1 20.5 5v4m0 6v4a1.5 1.5 0 0 1-1.5 1.5h-4m-6 0H5A1.5 1.5 0 0 1 3.5 19v-4',
  route: 'M7 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm15 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM7 6h9a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h9',
  start: 'M4.5 20.5v-17M5 4c6-4 8 4 14 0v10c-6 4-8-4-14 0',
  finish: 'M4.5 20.5V4h15v11h-15M5 9.5h14M12 4v11',
  check: 'm5 12 4.5 4.5L19 7',
  locate: 'M12 2v3m0 14v3M2 12h3m14 0h3M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM13.5 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
  nearby: 'M10 4 3 7v13l7-3 5 3 6-3V4l-6 3-5-3Zm0 0v13m5-10v13',
  directions: 'M3 20 11.7 3l8.6 17-8.6-4.6L3 20Z',
  walk: 'M15 4a1.55 1.55 0 1 1-3.1 0A1.55 1.55 0 1 1 15 4ZM6 13l1-4 5-2 3 4 4 1m-7-5-2 7 4 2 2 5m-6-7-1 4-4 3',
  listen: 'M3 15v-3a9 9 0 0 1 18 0v3M3 14a2 2 0 0 1 2-2h2v8H5a2 2 0 0 1-2-2Zm18 0a2 2 0 0 0-2-2h-2v8h2a2 2 0 0 0 2-2Z',
  stop: 'M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
  sliders: 'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  water: 'M2 12h20M4 12V6m16 6V6M4 9q8-7 16 0M3 18q2 2 4 0t4 0 4 0 4 0l2 1',
  tree: 'M12 3 5 12h3l-4 5h16l-4-5h3L12 3Zm0 14v4',
  dome: 'M12 2v4m-2-2h4m-7 9c-2-3 2-4 5-7 3 3 7 4 5 7M5 13h14M6 13v7m12-7v7M4 20h16m-10 0v-2a2 2 0 0 1 4 0v2',
  palace: 'M2 9h20L12 3 2 9Zm3 3v5m5-5v5m4-5v5m5-5v5M3 20h18',
  museum: 'M4 4h16v16H4ZM7 15l3-3 2 2 3-4 2 3M8 8h.2',
  memorial: 'M4 21h16m-14 0v-4h12v4m-10-4V9h8v8M12 3a3 3 0 1 1-.1 0Z',
  city: 'M3 20h18M5 20V8l7-5 7 5v12m-9 0v-6h4v6M9 10h.3m5.4 0h.3'
};

function glyph(name) {
  return '<svg class="glyph glyph-' + name + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' +
    pictograms[name] + '"/></svg>';
}

function placeGlyph(category) {
  return glyph(({
    'Мосты и вода':'water', 'Сады и парки':'tree', 'Храмы':'dome',
    'Дворцы и особняки':'palace', 'Музеи и культура':'museum', 'Памятники':'memorial'
  })[category] || 'city');
}
