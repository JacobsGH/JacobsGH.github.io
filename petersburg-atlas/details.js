'use strict';

const accessNotes = {
  'м': 'Время указано для осмотра снаружи. Для экспозиции уточните часы работы и билеты.',
  'х': 'Действующий храм. Уточните правила входа и время богослужений.',
  'ф': 'Для прогулки достаточно осмотра с улицы.',
  'с': 'У сада есть часы работы. Во время просушки и непогоды вход могут закрыть.',
  'к': 'Ориентируйтесь на часы доступа за ворота крепости.',
  'т': 'Чтобы увидеть зал, выберите спектакль, концерт или экскурсию заранее.',
  'ж': 'Жилой дом. Осматривайте его с улицы, без захода во двор и подъезды.',
};

// Заголовки и порядок чтения совпадают с экранной версией.
function storyBlocks(p) {
  return [
    ['История', p.history],
    ['Место в городе', p.context],
    ['На что обратить внимание', p.detail],
    [p.headline, p.story],
    ['В объективе', p.photoStory],
    ['На прогулке', p.walkTip]
  ].filter(([, text]) => text);
}

const lightbox = document.getElementById('lightbox');
const photoBody = document.getElementById('photo-body');
let album = [];
let slide = 0;
document.getElementById('photo-prev').innerHTML = glyph('previous');
document.getElementById('photo-next').innerHTML = glyph('next');
lightbox.querySelector('.close').onclick = () => lightbox.close();
lightbox.addEventListener('close', () => {
  if (lightbox.open) return;
  photoBody.replaceChildren();
  album = [];
});

// Маленькая копия для карточки, полное изображение только по запросу.
// При частичном обновлении кэша допускаем отсутствие новой миниатюры.
function picture(photo, thumbnail = false) {
  const img = document.createElement('img');
  if (photo.contain) img.className = 'portrait';
  img.alt = photo.caption;
  img.decoding = 'async';
  if (thumbnail) img.loading = 'lazy';
  img.src = (thumbnail ? 'thumbs/' : 'photos/') + photo.id + '.webp';
  return img;
}

function showPhoto(index) {
  if (!album.length) return;
  slide = (index + album.length) % album.length;
  const photo = album[slide];
  const title = document.createElement('h3');
  title.id = 'photo-title';
  title.textContent = (photo.related ? 'По теме · ' : '') + photo.caption;
  const credit = document.createElement('small');
  const link = document.createElement('a');
  link.href = 'https://commons.wikimedia.org/?curid=' + photo.id;
  link.innerHTML = 'Wikimedia Commons' + glyph('launch');
  link.target = '_blank';
  link.rel = 'noopener';
  credit.append([photo.author, photo.period].filter(Boolean).join(' · ') + ' · ', link, ' · ');
  if (photo.licenseUrl) {
    const license = document.createElement('a');
    license.href = photo.licenseUrl;
    license.textContent = photo.license;
    license.target = '_blank';
    license.rel = 'noopener';
    credit.append(license, ' · Уменьшено, WebP');
  } else {
    credit.append(photo.license);
  }
  const image = picture(photo);
  image.onerror = () => {
    if (image.parentNode === photoBody) image.replaceWith('Не удалось загрузить фото. Откройте источник ниже.');
  };
  photoBody.replaceChildren(image, title, credit);
  document.getElementById('photo-controls').hidden = album.length < 2;
  document.getElementById('photo-count').textContent = (slide + 1) + ' из ' + album.length;
  if (!lightbox.open) lightbox.showModal();
  lightbox.scrollTop = 0;
}

document.getElementById('photo-prev').onclick = () => showPhoto(slide - 1);
document.getElementById('photo-next').onclick = () => showPhoto(slide + 1);
lightbox.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    showPhoto(slide + (e.key === 'ArrowRight' ? 1 : -1));
  }
});
let touchStart;
photoBody.addEventListener('touchstart', e => {
  touchStart = e.touches.length === 1 ? e.touches[0] : null;
}, {passive: true});
photoBody.addEventListener('touchend', e => {
  if (!touchStart || e.touches.length) return;
  const dx = e.changedTouches[0].clientX - touchStart.clientX;
  const dy = e.changedTouches[0].clientY - touchStart.clientY;
  if (Math.abs(dx) > Math.max(50, Math.abs(dy) * 1.5)) showPhoto(slide + (dx < 0 ? 1 : -1));
  touchStart = null;
});

function gallery(items) {
  const frame = document.createElement('div');
  frame.className = 'gallery';
  items.forEach((photo, index) => {
    const open = document.createElement('button');
    open.className = 'preview';
    open.setAttribute('aria-label', 'Увеличить · ' + photo.caption);
    const img = picture(photo, true);
    img.onerror = () => {
      img.onerror = () => open.remove();
      img.src = 'photos/' + photo.id + '.webp';
    };
    const caption = document.createElement('span');
    caption.textContent = photo.related ? 'По теме' : photo.period || 'Увеличить';
    caption.insertAdjacentHTML('afterbegin', glyph('focus'));
    open.append(img, caption);
    open.onclick = () => {
      album = items;
      showPhoto(index);
    };
    frame.append(open);
  });
  if (items.every(photo => photo.related)) {
    const text = document.createElement('small');
    text.className = 'photo-note';
    text.textContent = items.map(photo => photo.caption).join(' · ');
    frame.append(text);
  }
  return frame;
}

// Use the browser's Russian voice when available. Stop playback on navigation.
let speaking;
function stopReading() {
  if (!speaking) return;
  speaking = null;
  window.speechSynthesis.cancel();
}
function readAloud(button, p) {
  if (speaking) {
    stopReading();
    button.innerHTML = glyph('listen') + 'Слушать рассказ';
    return;
  }
  const synth = window.speechSynthesis;
  const paragraphs = [p.name, ...storyBlocks(p).flat()];
  const voice = synth.getVoices().find(v => /^ru\b/i.test(v.lang) && v.localService);
  function next() {
    if (!paragraphs.length) {
      speaking = null;
      button.innerHTML = glyph('listen') + 'Слушать рассказ';
      return;
    }
    const part = new SpeechSynthesisUtterance(paragraphs.shift());
    part.lang = 'ru-RU';
    if (voice) part.voice = voice;
    part.onend = () => { if (speaking === part) next(); };
    part.onerror = () => {
      if (speaking !== part) return;
      speaking = null;
      button.textContent = 'Озвучка недоступна';
      button.disabled = true;
    };
    speaking = part;
    synth.speak(part);
  }
  button.innerHTML = glyph('stop') + 'Остановить озвучку';
  next();
}

// Список свойств одинаков для обзора, остановки и места «Рядом».
// Неизвестные сведения пропускаем. Не всякая дата в путеводителе — год постройки.
function cardFacts(p, info) {
  const facts = document.createElement('table');
  facts.className = 'facts';
  facts.setAttribute('aria-label', 'Основные сведения');
  const row = (label, value) => {
    if (!value) return;
    const tr = facts.insertRow();
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = label;
    tr.append(th);
    tr.insertCell().textContent = value;
  };
  const building = /собор|палаты|дворец|дом компании|особняк|кирха|мечеть|замок|храм|церковь|павильон|синагога|доходный дом|универмаг/i.test(p.kind);
  const label = info.date || (building && /^\d{4}–\d{4}$/.test(p.era) ? 'Постройка' : 'Период');
  if (info.built) row('Постройка', info.built);
  if (!info.built || info.date) row(label, p.era);
  row('Перестройка', info.rebuilt);
  row('Автор', info.author);
  row('Заказчик', info.patron);
  row('Владелец', info.owner);
  row('Особенности', info.feature);
  row('Адрес', info.address);
  if (info.transit) row('Ориентир', info.transit);
  else row('Метро', info.metro);
  row('Осмотр', '≈ ' + info.minutes + ' мин снаружи');
  return facts;
}

function addGuide(p) {
  const info = guide[p.key];
  const article = panel.querySelector('article');
  const facts = cardFacts(p, info);
  article.querySelector('.meta').after(facts);
  const below = document.createElement('div');
  below.className = 'guide-note';
  if (info.access) below.textContent = accessNotes[info.access];
  if (info.site) {
    const site = document.createElement('a');
    site.href = info.site;
    site.target = '_blank';
    site.rel = 'noopener';
    site.innerHTML = 'Официальный сайт' + glyph('launch');
    below.append(site);
  }
  if (below.hasChildNodes()) facts.after(below);
  if (photos[p.key]) facts.after(gallery(photos[p.key]));
  if ('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window) {
    const listen = document.createElement('button');
    listen.className = 'listen';
    listen.innerHTML = glyph('listen') + 'Слушать рассказ';
    listen.onclick = () => readAloud(listen, p);
    article.querySelector('.story-block').before(listen);
  }
}
window.addEventListener('pagehide', stopReading);
