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

const lightbox = document.getElementById('lightbox');
lightbox.querySelector('button').onclick = () => lightbox.close();
lightbox.addEventListener('close', () => document.getElementById('photo-body').replaceChildren());

function picture(photo) {
  const img = document.createElement('img');
  if (photo.contain) img.className = 'portrait';
  img.alt = photo.caption;
  img.src = 'photos/' + photo.id + '.webp';
  img.decoding = 'async';
  return img;
}

function gallery(items) {
  const frame = document.createElement('div');
  frame.className = 'gallery';
  for (const photo of items) {
    const open = document.createElement('button');
    open.className = 'preview';
    open.setAttribute('aria-label', 'Увеличить · ' + photo.caption);
    const img = picture(photo);
    img.onerror = () => open.remove();
    const caption = document.createElement('span');
    caption.textContent = photo.period || 'Увеличить';
    open.append(img, caption);
    open.onclick = () => {
      const body = document.getElementById('photo-body');
      const title = document.createElement('h3');
      title.id = 'photo-title';
      title.textContent = photo.caption;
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
      body.replaceChildren(picture(photo), title, credit);
      lightbox.showModal();
    };
    frame.append(open);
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
  const paragraphs = [p.name, p.history, p.context, p.detail, p.headline, p.story].filter(Boolean);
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
  metro.textContent = 'Метро «' + info.metro + '» · Осмотр ≈ ' + info.minutes + ' мин';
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
    article.querySelector('h3').before(listen);
  }
}
window.addEventListener('pagehide', stopReading);
