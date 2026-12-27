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
    ['В объективе', p.photoStory]
  ].filter(([, text]) => text);
}

const lightbox = document.getElementById('lightbox');
const photoBody = document.getElementById('photo-body');
let album = [];
let slide = 0;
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
  link.textContent = 'Wikimedia Commons ↗';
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
    button.textContent = 'Слушать рассказ';
    return;
  }
  const synth = window.speechSynthesis;
  const paragraphs = [p.name, ...storyBlocks(p).flat()];
  const voice = synth.getVoices().find(v => /^ru\b/i.test(v.lang) && v.localService);
  function next() {
    if (!paragraphs.length) {
      speaking = null;
      button.textContent = 'Слушать рассказ';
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
  button.textContent = 'Остановить озвучку';
  next();
}

function addGuide(p) {
  const key = p.parent === undefined ? String(p.id) : route.stops[p.parent].id + '.' + (p.offset + 1);
  const info = guide[key];
  const article = panel.querySelector('article');
  const facts = document.createElement('div');
  facts.className = 'facts';
  const location = document.createElement('div');
  location.textContent = info.address;
  const metro = document.createElement('small');
  const origin = info.transit || ('Метро «' + info.metro + '»');
  metro.textContent = origin + ' · Осмотр ≈ ' + info.minutes + ' мин';
  const feature = document.createElement('div');
  feature.textContent = info.feature;
  facts.append(location, metro, feature);
  if (info.access) {
    const access = document.createElement('small');
    access.textContent = accessNotes[info.access];
    facts.append(access);
  }
  if (info.site) {
    const site = document.createElement('a');
    site.href = info.site;
    site.target = '_blank';
    site.rel = 'noopener';
    site.textContent = 'Официальный сайт ↗';
    facts.append(site);
  }
  article.querySelector('.meta').after(facts);
  if (photos[key]) facts.before(gallery(photos[key]));
  if ('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window) {
    const listen = document.createElement('button');
    listen.className = 'listen';
    listen.textContent = 'Слушать рассказ';
    listen.onclick = () => readAloud(listen, p);
    article.querySelector('.story-block').before(listen);
  }
}
window.addEventListener('pagehide', stopReading);
