import { fighters, lessons, parts, world } from './content.js';
import { makeNewsCard, news, newsInCategory } from './news-ui.js';

const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const asset = name => './assets/' + name;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
document.documentElement.classList.add('interactive');

function choose(group, attr, selected) {
  group.querySelectorAll('[data-' + attr + ']').forEach(button => {
    button.setAttribute('aria-pressed', String(button.getAttribute('data-' + attr) === selected));
  });
}

function bindSwitch(selector, attr, onChange) {
  const group = $(selector);
  const items = () => [...group.querySelectorAll('[data-' + attr + ']')];
  group.addEventListener('click', event => {
    const button = event.target.closest('[data-' + attr + ']');
    if (!button) return;
    const value = button.getAttribute('data-' + attr);
    choose(group, attr, value);
    onChange(value);
  });
  group.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const buttons = items();
    const current = buttons.indexOf(document.activeElement);
    if (current < 0) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (current + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
    buttons[next].click();
  });
}

function togglePanels(group, attr, values, suffix) {
  bindSwitch(group, attr, selected => {
    for (const value of values) $('#' + value + suffix).hidden = value !== selected;
    if (attr === 'collection' && selected === 'parts') pauseFighterPreview();
  });
}
togglePanels('.view-switch:has([data-collection])', 'collection', ['heroes', 'parts'], '-panel');
togglePanels('.view-switch:has([data-media])', 'media', ['films', 'gallery'], '-panel');
togglePanels('[data-guide-switch]', 'guide', ['controls', 'training', 'matches'], '-guide');

const menu = $('.menu-toggle');
const playerNav = $('.services-nav');
function closeNav() {
  menu.setAttribute('aria-expanded', 'false');
  playerNav.open = false;
}
menu.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') !== 'true';
  menu.setAttribute('aria-expanded', String(open));
  if (!open) playerNav.open = false;
});
$('#navigation').addEventListener('click', event => {
  if (event.target.closest('a')) closeNav();
});
document.addEventListener('click', event => {
  if (!event.target.closest('.topbar')) closeNav();
});

const pageLinks = all('#navigation > a');
const sections = pageLinks.map(link => document.querySelector(link.hash));
let tracking = false;
function trackSection() {
  if (tracking) return;
  tracking = true;
  requestAnimationFrame(() => {
    const line = innerHeight * 0.4;
    let active = sections[0];
    for (const section of sections) if (section.getBoundingClientRect().top <= line) active = section;
    pageLinks.forEach(link => {
      if (link.hash === '#' + active.id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    tracking = false;
  });
}
addEventListener('scroll', trackSection, { passive: true });
addEventListener('resize', trackSection);
trackSection();

const desktopWheel = matchMedia('(min-width: 851px) and (hover: hover) and (pointer: fine)');
const scrollSections = all('main > section, body > .footer');
const topbar = $('.topbar');
let lastSectionWheel = -Infinity;
let sectionScrollUntil = 0;

addEventListener('wheel', event => {
  if (!desktopWheel.matches || event.ctrlKey || event.shiftKey || event.deltaY === 0 ||
      Math.abs(event.deltaX) > Math.abs(event.deltaY) || $('dialog[open]') ||
      event.target.closest?.('input, textarea, select, .services-nav[open]')) return;

  const now = performance.now();
  if (now < sectionScrollUntil || now - lastSectionWheel < 155) {
    if (event.cancelable) event.preventDefault();
    lastSectionWheel = now;
    return;
  }

  const headerHeight = topbar.getBoundingClientRect().height;
  const current = scrollSections.findLastIndex(section => section.getBoundingClientRect().top <= headerHeight + 4);
  if (current < 0) return;
  const direction = Math.sign(event.deltaY);
  const rect = scrollSections[current].getBoundingClientRect();
  const room = direction > 0 ? rect.bottom - innerHeight : headerHeight - rect.top;
  if (room > 4) {
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? innerHeight
      : event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    if (Math.abs(event.deltaY) * unit >= room && event.cancelable) {
      event.preventDefault();
      lastSectionWheel = now;
      scrollBy({ top: room * direction, behavior: 'instant' });
    }
    return;
  }

  const next = scrollSections[current + direction];
  if (!next || !event.cancelable) return;
  event.preventDefault();
  lastSectionWheel = now;
  sectionScrollUntil = now + (reduceMotion.matches ? 140 : 480);
  next.scrollIntoView({ block: 'start', behavior: reduceMotion.matches ? 'instant' : 'smooth' });
}, { passive: false });

const params = new URLSearchParams(location.search);
const deepLink = params.get('news');
if (news.some(item => item.id === deepLink)) {
  location.replace('./news/?id=' + encodeURIComponent(deepLink));
}

const newsPaging = $('#home-news-paging');
const newsPrev = $('#home-news-prev');
const newsNext = $('#home-news-next');
const newsPageSize = 4;
let newsCategory = 'featured';
let newsPage = 0;
function renderNews() {
  const entries = newsInCategory(newsCategory);
  const pageCount = Math.ceil(entries.length / newsPageSize);
  $('#news-items').replaceChildren(...entries
    .slice(newsPage * newsPageSize, (newsPage + 1) * newsPageSize)
    .map(item => makeNewsCard(item, './', newsCategory)));
  $('#news-archive-link').href = './news/?category=' + newsCategory;
  newsPrev.disabled = newsPage === 0;
  newsNext.disabled = newsPage + 1 >= pageCount;
  newsPaging.hidden = pageCount <= 1;
  $('#home-news-count').textContent = (newsPage + 1) + ' / ' + pageCount;
}
bindSwitch('[data-filter-group=news]', 'filter', selected => {
  newsCategory = selected;
  newsPage = 0;
  renderNews();
});
newsPrev.addEventListener('click', () => { newsPage--; renderNews(); });
newsNext.addEventListener('click', () => { newsPage++; renderNews(); });
renderNews();

const background = $('#hero-video');
const backgroundToggle = $('#background-toggle');
const soundToggle = $('#sound-toggle');
let backgroundWanted = !reduceMotion.matches && !navigator.connection?.saveData;
let heroVisible = false;

function updateFilmControls() {
  backgroundToggle.textContent = background.paused ? '播放背景' : '暂停背景';
  soundToggle.textContent = background.muted ? '打开声音' : '关闭声音';
  soundToggle.hidden = background.paused;
}

function syncBackground() {
  if (!backgroundWanted || !heroVisible || document.hidden || $('dialog[open]')) {
    background.pause();
    return;
  }
  if (!background.getAttribute('src')) background.src = background.dataset.src;
  void background.play().catch(updateFilmControls);
}

backgroundToggle.hidden = false;
backgroundToggle.addEventListener('click', () => {
  backgroundWanted = background.paused;
  syncBackground();
});
soundToggle.addEventListener('click', () => {
  background.muted = !background.muted;
  updateFilmControls();
});
background.addEventListener('playing', () => {
  background.classList.add('is-playing');
  updateFilmControls();
});
background.addEventListener('pause', updateFilmControls);
background.addEventListener('error', () => {
  background.classList.remove('is-playing');
  backgroundWanted = false;
  updateFilmControls();
});
new IntersectionObserver(([entry]) => {
  heroVisible = entry.intersectionRatio >= 0.35;
  syncBackground();
}, { threshold: 0.35 }).observe($('#home'));
reduceMotion.addEventListener('change', event => {
  if (event.matches) {
    backgroundWanted = false;
    background.classList.remove('is-playing');
    syncBackground();
  }
});
document.addEventListener('visibilitychange', syncBackground);
all('dialog').forEach(dialog => dialog.addEventListener('close', () => {
  syncBackground();
  playFighterPreview();
}));

$('#share-home').addEventListener('click', async () => {
  const url = new URL('./', location.href).href;
  const status = $('#share-status');
  try {
    if (navigator.share) {
      await navigator.share({ title: document.title, url });
    } else {
      await navigator.clipboard.writeText(url);
      status.textContent = '官网链接已复制';
    }
  } catch (error) {
    if (error.name !== 'AbortError') status.textContent = url;
  }
});

const worldTabs = $('#world-tabs');
worldTabs.innerHTML = world.map((place, index) => '<button type="button" data-world="' + index + '" aria-pressed="' + (index === 0) + '"><img src="' + asset(place.image) + '" width="132" height="74" alt="" loading="lazy"><span>' + place.name + '</span></button>').join('');
bindSwitch('#world-tabs', 'world', value => {
  const place = world[Number(value)];
  $('#world-title').textContent = place.name;
  $('#world-tag').textContent = place.tag;
  $('#world-description').textContent = place.description;
  $('#world-image').src = asset(place.image);
  $('#world-image').alt = place.alt;
});

const fighterList = $('#fighter-list');
const fighterRail = $('#fighter-rail');
const rosterStage = $('.roster-stage');
const fighterPreview = $('#fighter-preview');
const fighterLossless = $('#fighter-preview-lossless');
const fighterPreviewToggle = $('#fighter-preview-toggle');
const fighterPreviews = [fighterPreview, fighterLossless];
const losslessFighterClips = 'https://github.com/xiaolizi0v0/xiaolizi0v0.github.io/releases/download/s0-roster-motion-4x/';
let selectedFighter;
let rosterVisible = false;
let fighterMotionWanted = !reduceMotion.matches;
let fighterLosslessRetryTimer;
let fighterLosslessRetried = false;

fighterList.innerHTML = fighters.map(fighter =>
  '<button type="button" data-fighter="' + fighter.id + '"><img src="' + asset(fighter.id + '-thumb.webp') + '" alt="" width="320" height="180" loading="lazy"><span>' + fighter.name + '</span></button>'
).join('');
fighterRail.innerHTML = fighters.map(fighter =>
  '<button type="button" data-fighter="' + fighter.id + '"><span>' + fighter.name + '</span><small>' + fighter.role + '</small></button>'
).join('');
const fighterThumbs = [...fighterList.children];

function motionCanPlay() {
  return fighterMotionWanted && selectedFighter && rosterVisible && !rosterStage.hidden &&
    !document.hidden && !$('dialog[open]');
}

function pauseFighterPreview() {
  for (const video of fighterPreviews) video.pause();
  fighterPreviewToggle.textContent = '播放片段';
}

function startFighterVideo(video) {
  if (!video.paused || video.error) return;
  void video.play().catch(() => {});
}

function startLosslessPreview() {
  if (!motionCanPlay() || fighterLossless.readyState < HTMLMediaElement.HAVE_ENOUGH_DATA ||
      !fighterLossless.paused || fighterLossless.error) return;
  const time = fighterPreview.currentTime;
  const ranges = fighterLossless.buffered;
  for (let index = 0; index < ranges.length; index++) {
    if (time >= ranges.start(index) && time < ranges.end(index)) {
      fighterLossless.currentTime = time;
      break;
    }
  }
  startFighterVideo(fighterLossless);
}

function playFighterPreview() {
  if (!motionCanPlay()) return;
  if (!fighterPreview.getAttribute('src')) {
    fighterPreview.src = asset(selectedFighter.id + '-preview.mp4?v=poster-motion');
  }
  if (fighterLossless.paused) startFighterVideo(fighterPreview);
  if (!navigator.connection?.saveData && !fighterLossless.getAttribute('src')) {
    fighterLossless.preload = 'auto';
    const retryQuery = fighterLosslessRetried ? '?retry=1' : '';
    fighterLossless.src = losslessFighterClips + selectedFighter.id + '-preview-lossless.mp4' + retryQuery;
  }
  startLosslessPreview();
}

function showOriginalPreview() {
  const wasShowingLossless = fighterLossless.classList.contains('is-playing');
  fighterLossless.classList.remove('is-playing');
  if (!motionCanPlay()) return;
  const duration = fighterPreview.duration;
  if (wasShowingLossless && fighterPreview.paused && Number.isFinite(duration) && duration > 0) {
    fighterPreview.currentTime = fighterLossless.currentTime % duration;
  }
  startFighterVideo(fighterPreview);
}

function retryLosslessPreview(delay) {
  if (fighterLosslessRetried || fighterLosslessRetryTimer || !motionCanPlay()) return;
  fighterLosslessRetryTimer = setTimeout(() => {
    fighterLosslessRetryTimer = undefined;
    if (!motionCanPlay() || fighterLossless.readyState >= HTMLMediaElement.HAVE_METADATA) return;
    fighterLosslessRetried = true;
    fighterLossless.removeAttribute('src');
    fighterLossless.load();
    playFighterPreview();
  }, delay);
}

function showFighter(id) {
  const fighter = fighters.find(item => item.id === id);
  if (!fighter) return;
  clearTimeout(fighterLosslessRetryTimer);
  fighterLosslessRetryTimer = undefined;
  fighterLosslessRetried = false;
  pauseFighterPreview();
  for (const video of fighterPreviews) {
    video.classList.remove('is-playing');
    if (video.hasAttribute('src')) {
      video.removeAttribute('src');
      video.load();
    }
  }
  selectedFighter = fighter;
  const index = fighters.indexOf(fighter);
  const previous = (index + fighters.length - 1) % fighters.length;
  const next = (index + 1) % fighters.length;
  const focused = fighterList.contains(document.activeElement);
  fighterList.replaceChildren(fighterThumbs[previous], fighterThumbs[index], fighterThumbs[next]);
  choose(fighterList, 'fighter', id);
  choose(fighterRail, 'fighter', id);
  if (focused) fighterThumbs[index].focus({ preventScroll: true });
  const image = $('#fighter-image');
  image.src = asset(id + '-poster.webp');
  image.alt = fighter.name + ' 角色海报';
  rosterStage.style.setProperty('--fighter-accent', fighter.color);
  $('#fighter-role').textContent = fighter.role + ' · ' + fighter.yoyo;
  $('#fighter-name').textContent = fighter.name.toUpperCase();
  $('#fighter-description').textContent = fighter.description;
  $('#fighter-finisher').textContent = fighter.finisher;
  $('#fighter-kits').textContent = fighter.kits;
  const film = $('#fighter-film');
  film.href = asset(id + '-cg.mp4');
  film.dataset.film = id;
  film.setAttribute('aria-label', '观看 ' + fighter.name + ' 完整 CG《' + fighter.film + '》');
  $('#fighter-details').open = false;
  playFighterPreview();
}
bindSwitch('#fighter-list', 'fighter', showFighter);
bindSwitch('#fighter-rail', 'fighter', showFighter);
all('[data-fighter-step]').forEach(button => button.addEventListener('click', () => {
  const step = Number(button.dataset.fighterStep);
  const index = (fighters.indexOf(selectedFighter) + fighters.length + step) % fighters.length;
  showFighter(fighters[index].id);
}));
fighterPreviewToggle.hidden = false;
fighterPreviewToggle.onclick = () => {
  fighterMotionWanted = !fighterMotionWanted;
  if (fighterMotionWanted) playFighterPreview();
  else pauseFighterPreview();
};
fighterPreview.addEventListener('playing', () => {
  fighterPreview.classList.add('is-playing');
  fighterPreviewToggle.textContent = '暂停片段';
});
fighterPreview.addEventListener('error', () => {
  fighterPreview.classList.remove('is-playing');
  if (fighterLossless.paused) fighterPreviewToggle.textContent = '播放片段';
});
fighterLossless.addEventListener('loadedmetadata', () => {
  clearTimeout(fighterLosslessRetryTimer);
  fighterLosslessRetryTimer = undefined;
});
fighterLossless.addEventListener('canplaythrough', startLosslessPreview);
fighterLossless.addEventListener('playing', () => {
  fighterLossless.classList.add('is-playing');
  fighterPreview.pause();
  fighterPreviewToggle.textContent = '暂停片段';
});
fighterLossless.addEventListener('waiting', showOriginalPreview);
fighterLossless.addEventListener('stalled', () => retryLosslessPreview(16000));
fighterLossless.addEventListener('error', () => {
  showOriginalPreview();
  retryLosslessPreview(1800);
});
new IntersectionObserver(([entry]) => {
  rosterVisible = entry.intersectionRatio >= .45;
  if (rosterVisible) playFighterPreview();
  else pauseFighterPreview();
}, { threshold: .45 }).observe(rosterStage);
reduceMotion.addEventListener('change', event => {
  fighterMotionWanted = !event.matches;
  if (fighterMotionWanted) playFighterPreview();
  else pauseFighterPreview();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseFighterPreview();
  else playFighterPreview();
});
showFighter('starweave');
$('#part-grid').innerHTML = parts.map(part =>
  '<article><img src="' + asset(part.image) + '" width="128" height="128" alt="" loading="lazy"><h3>' + part.title + '</h3><p>' + part.copy + '</p></article>'
).join('');
$('#lesson-list').innerHTML = lessons.map(lesson => '<li><strong>' + lesson[0] + '</strong><span>' + lesson[1] + '</span></li>').join('');

const features = [
  { name: '轮换对决', title: '六人轮换，三场交锋', image: 'arena.webp', alt: '六人轮换赛的擂台', copy: '六名选手两两配对。结束自己的对局后，可以观战本轮还在进行的场地，等各场对决结束再统一结算。', action: '查看对局规则', href: '?guide=matches#guide', guide: 'matches' },
  { name: '球具改装', title: '在工坊换一套打法', image: 'workshop.webp', alt: '竞技部件与维修工具陈列在工坊中', copy: '球体、轴承、球线和回收垫改变出手和回收节奏。组合两件或四件同系列部件，激活套装效果。', action: '查看改装部件', href: '#collection' },
  { name: '好友同场', title: '约好友来同场较量', image: 'waiting.webp', alt: '带观赛屏的候场室', copy: '同服好友可通过 UID 添加。用房间码或邀请加入自定义房，由房主开始比赛。', action: '查看联机与账号指南', href: '#support' },
  { name: '新手训练', title: '从第一抛练到终结技', image: 'stage.webp', alt: '空旷的训练球台', copy: '从抛球、搭线与收球学起。八节课程可以重复练习，最后在人机赛里跑完一场六人对局。', action: '查看训练课程', href: '?guide=training#guide', guide: 'training' }
];
const featureTabs = $('#feature-tabs');
featureTabs.innerHTML = features.map((feature, index) => '<button type="button" data-feature="' + index + '" aria-pressed="' + (index === 0) + '">' + feature.name + '</button>').join('');
let activeFeature = 0;
function showFeature(index) {
  activeFeature = (index + features.length) % features.length;
  const feature = features[activeFeature];
  choose(featureTabs, 'feature', String(activeFeature));
  $('#feature-image').src = asset(feature.image);
  $('#feature-image').alt = feature.alt;
  $('#feature-title').textContent = feature.title;
  $('#feature-description').textContent = feature.copy;
  const link = $('#feature-link');
  link.firstChild.textContent = feature.action + ' ';
  link.href = feature.href;
  link.dataset.jumpGuide = feature.guide || '';
  $('#feature-count').textContent = (activeFeature + 1) + ' / ' + features.length;
}
bindSwitch('#feature-tabs', 'feature', index => showFeature(Number(index)));
all('[data-feature-step]').forEach(button => {
  button.addEventListener('click', () => showFeature(activeFeature + Number(button.dataset.featureStep)));
});
showFeature(0);
$('#feature-link').addEventListener('click', event => {
  const link = event.currentTarget;
  if (link.dataset.jumpGuide) {
    event.preventDefault();
    openGuide(link.dataset.jumpGuide);
  } else if (link.hash === '#collection') {
    $('[data-collection=parts]').click();
  }
});

const guideTitles = { controls: '基本操作', training: '八节训练', matches: '对局规则' };
function openGuide(topic) {
  const button = all('[data-guide]').find(item => item.dataset.guide === topic);
  if (!button) return;
  button.click();
  if (location.hash !== '#guide') location.hash = 'guide';
  button.focus({ preventScroll: true });
}
const initialGuide = all('[data-guide]').find(button => button.dataset.guide === params.get('guide'));
if (initialGuide) initialGuide.click();
$('#guide-search').addEventListener('input', event => {
  const query = event.target.value.trim().toLocaleLowerCase();
  const results = $('#guide-results');
  results.hidden = !query;
  if (!query) {
    results.replaceChildren();
    return;
  }
  const matching = Object.entries(guideTitles).filter(([id, title]) =>
    (title + $('#' + id + '-guide').textContent).toLocaleLowerCase().includes(query));
  results.replaceChildren(...matching.map(([id, title]) => {
    const button = document.createElement('button');
    button.className = 'text-link';
    button.type = 'button';
    button.textContent = title;
    button.addEventListener('click', () => openGuide(id));
    return button;
  }));
  if (!matching.length) results.textContent = '未找到相关攻略。';
});

const films = [
  { id: 'login', title: 'S0 初旋 · 登录 CG', image: 'cinematic.webp', video: 'first-spin.mp4', caption: '50 秒 · 原创主题曲 First Spin' },
  ...fighters.map(fighter => ({ id: fighter.id, title: '《' + fighter.film + '》', image: fighter.id + '-cg.webp', video: fighter.id + '-cg.mp4', caption: fighter.name + ' · 角色短片' }))
];
const pictures = world.map(place => ({ title: place.name, image: place.image })).concat([{ title: '初旋主视觉', image: 'first-spin-key-art.webp' }, { title: '赛季大厅', image: 'lobby.webp' }]);
$('#films-panel').innerHTML = films.map(film =>
  '<a class="media-card" href="' + asset(film.video) + '" data-film="' + film.id + '"><div><img src="' + asset(film.image) + '" loading="lazy" width="640" height="360" alt=""><span class="video-mark" aria-hidden="true"><span class="play-mark"></span></span></div><strong>' + film.title + '</strong><span>' + film.caption + '</span></a>'
).join('');
$('#gallery-panel').innerHTML = pictures.map((picture, index) =>
  '<a class="media-card" href="' + asset(picture.image) + '" data-picture="' + index + '"><div><img src="' + asset(picture.image) + '" loading="lazy" width="640" height="360" alt=""></div><strong>' + picture.title + '</strong></a>'
).join('');

const media = $('#media-dialog');
const video = $('#dialog-video');
const mediaImage = $('#dialog-image');
const gallery = $('#gallery-toolbar');
let picture = 0;
function viewPicture(index) {
  picture = (index + pictures.length) % pictures.length;
  const item = pictures[picture];
  $('#media-dialog-title').textContent = item.title;
  mediaImage.src = asset(item.image);
  mediaImage.alt = item.title;
  $('#gallery-download').href = asset(item.image);
  mediaImage.hidden = gallery.hidden = false;
  video.hidden = true;
  if (!media.open) media.showModal();
  pauseFighterPreview();
  syncBackground();
}
function watch(id) {
  const film = films.find(item => item.id === id);
  if (!film) return;
  $('#media-dialog-title').textContent = film.title;
  if (id === 'login' && background.getAttribute('src')) {
    background.pause();
    background.removeAttribute('src');
    background.load();
    background.classList.remove('is-playing');
  }
  video.poster = asset(film.image);
  video.src = asset(film.video);
  video.hidden = false;
  mediaImage.hidden = gallery.hidden = true;
  media.showModal();
  pauseFighterPreview();
  syncBackground();
  if (!reduceMotion.matches) void video.play().catch(() => {});
}
media.addEventListener('close', () => {
  if (media.open) return;
  video.pause();
  video.removeAttribute('src');
  video.load();
  mediaImage.removeAttribute('src');
});
all('[data-gallery-step]').forEach(button => button.addEventListener('click', () => viewPicture(picture + Number(button.dataset.galleryStep))));
media.addEventListener('keydown', event => {
  if (gallery.hidden || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  viewPicture(picture + (event.key === 'ArrowRight' ? 1 : -1));
});

document.addEventListener('click', event => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const item = event.target.closest('[data-film], [data-picture], [data-dialog], [data-close]');
  if (!item) {
    if (event.target instanceof HTMLDialogElement) {
      const rect = event.target.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close();
    }
    return;
  }
  event.preventDefault();
  if (item.hasAttribute('data-close')) item.closest('dialog').close();
  else if (item.dataset.dialog) {
    $('#' + item.dataset.dialog + '-dialog').showModal();
    pauseFighterPreview();
    syncBackground();
  }
  else if (item.dataset.film) watch(item.dataset.film);
  else viewPicture(Number(item.dataset.picture));
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !document.querySelector('dialog[open]')) closeNav();
});
all('a[href="#install-guide"]').forEach(link => link.addEventListener('click', () => { $('#install-guide').open = true; }));

const form = $('#feedback-form');
function feedbackText() {
  const fields = new FormData(form);
  return ['YOYO ARENA 问题反馈', '客户端版本  ' + (fields.get('version').trim() || '未填写'),
    '设备和系统  ' + (fields.get('device').trim() || '未填写'), '', '复现步骤', fields.get('issue').trim(), ''].join('\n');
}
form.addEventListener('submit', event => {
  event.preventDefault();
  if (!fieldsPresent()) return;
  const url = URL.createObjectURL(new Blob([feedbackText()], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'yoyo-arena-feedback.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('#feedback-status').textContent = '反馈草稿已生成。';
});
function fieldsPresent() {
  const issue = form.elements.issue;
  if (issue.value.trim()) return true;
  issue.focus();
  $('#feedback-status').textContent = '请填写可复现的步骤。';
  return false;
}
$('#copy-feedback').addEventListener('click', async () => {
  if (!form.reportValidity() || !fieldsPresent()) return;
  try {
    await navigator.clipboard.writeText(feedbackText());
    $('#feedback-status').textContent = '已复制反馈。';
  } catch {
    $('#feedback-status').textContent = '可以下载文字草稿。';
  }
});

function externalHttps(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
async function applyDistribution() {
  const response = await fetch('./distribution.json', { cache: 'no-cache' });
  if (!response.ok) return;
  const config = await response.json();
  const launcher = externalHttps(config.launcherUrl);
  const account = externalHttps(config.accountUrl);
  const store = externalHttps(config.storeUrl);
  if (launcher) {
    const link = $('#download-action');
    link.href = launcher;
    link.textContent = '下载 Windows 启动器';
    $('#hero-download').href = launcher;
    $('#download-status').textContent = config.launcherVersion ? '当前启动器版本 ' + config.launcherVersion : 'Windows 64 位启动器';
  }
  if (account) {
    $('#account-action').href = account;
    $('#account-action').textContent = '打开账号中心';
  }
  if (store) {
    $('#store-action').href = store;
    $('#store-action').textContent = '前往官方充值中心';
    $('#store-status').textContent = '在官方充值中心查看可用项目和支付方式。';
  }
}
void applyDistribution().catch(() => {});
