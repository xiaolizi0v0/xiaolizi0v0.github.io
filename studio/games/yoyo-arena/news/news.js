import { news } from '../content.js';
import { categories, makeNewsCard, newsInCategory } from '../news-ui.js';

const $ = selector => document.querySelector(selector);
const params = new URLSearchParams(location.search);
const requested = params.get('category');
const category = Object.hasOwn(categories, requested) ? requested : 'all';
const current = news.find(item => item.id === params.get('id'));
const pageSize = 4;

function archiveUrl(page = 1, filter = category) {
  const query = new URLSearchParams({ category: filter });
  if (page > 1) query.set('page', String(page));
  return './?' + query;
}

function renderArchive() {
  const pages = $('#archive-paging');
  const entries = newsInCategory(category);
  const pageCount = Math.max(1, Math.ceil(entries.length / pageSize));
  const page = Math.max(1, Math.min(pageCount, Number.parseInt(params.get('page'), 10) || 1));

  for (const [key, label] of Object.entries(categories)) {
    const link = document.createElement('a');
    link.href = archiveUrl(1, key);
    link.textContent = label;
    if (key === category) link.setAttribute('aria-current', 'page');
    $('#archive-categories').append(link);
  }
  $('#archive-items').replaceChildren(...entries
    .slice((page - 1) * pageSize, page * pageSize)
    .map(item => makeNewsCard(item, '../', category)));
  if (params.has('id')) $('#archive-title').textContent = '该资讯已找不到，查看全部资讯';

  if (pageCount > 1) {
    pages.hidden = false;
    for (let number = 1; number <= pageCount; number++) {
      const link = document.createElement('a');
      link.href = archiveUrl(number);
      link.textContent = String(number);
      link.setAttribute('aria-label', '第 ' + number + ' 页');
      if (page === number) link.setAttribute('aria-current', 'page');
      pages.append(link);
    }
  }
}

function renderArticle(item) {
  $('#archive').hidden = true;
  $('.archive-banner').hidden = true;
  $('#article').hidden = false;
  document.title = item.title + ' · YOYO ARENA';
  $('#article-return').href = archiveUrl();
  $('#article-kind').textContent = item.label;
  $('#article-title').textContent = item.title;
  $('#article-summary').textContent = item.summary;
  $('#article-image').src = '../assets/' + item.image;
  $('#article-body').replaceChildren(...item.paragraphs.map(line => {
    const p = document.createElement('p');
    p.textContent = line;
    return p;
  }));
  const action = $('#article-link');
  action.href = '../' + item.action[1];
  action.textContent = item.action[0];
  $('#article-share').addEventListener('click', async () => {
    const url = new URL(location.href);
    url.search = new URLSearchParams({ id: item.id });
    try {
      await navigator.clipboard.writeText(url.href);
      $('#article-share-status').textContent = '已复制资讯链接。';
    } catch {
      $('#article-share-status').textContent = url.href;
    }
  });
}

if (current) renderArticle(current);
else renderArchive();
