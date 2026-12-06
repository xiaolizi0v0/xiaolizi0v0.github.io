import { news } from './content.js';

export const categories = {
  featured: '赛季精选',
  all: '最新',
  news: '新闻',
  announcement: '公告',
  event: '活动'
};

export function newsInCategory(category) {
  if (category === 'all') return news;
  if (category === 'featured') return news.filter(item => item.featured);
  return news.filter(item => item.kind === category);
}

export function makeNewsCard(item, site, category) {
  const card = document.createElement('a');
  const query = new URLSearchParams({ id: item.id, category });
  card.href = site + 'news/?' + query;
  card.className = 'news-card';

  const image = document.createElement('img');
  image.src = site + 'assets/' + item.image;
  image.alt = '';
  image.width = 480;
  image.height = 270;
  image.loading = 'lazy';

  const text = document.createElement('div');
  const label = document.createElement('span');
  const title = document.createElement('h3');
  const summary = document.createElement('p');
  label.textContent = item.label;
  title.textContent = item.title;
  summary.textContent = item.summary;
  text.append(label, title, summary);
  card.append(image, text);
  return card;
}
