const feed = await fetch(new URL('./news/feed.json', import.meta.url))
  .then(response => response.ok ? response.json() : null)
  .catch(() => null);

export const news = feed?.schema === 1 && Array.isArray(feed.items) ? feed.items : [];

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

  const cover = document.createElement('div');
  cover.className = 'news-card-art';

  const image = document.createElement('img');
  image.className = 'news-cover-image';
  image.src = site + 'assets/' + (item.cover || item.image);
  image.alt = '';
  image.width = 480;
  image.height = 270;
  image.loading = 'lazy';
  cover.append(image);

  if (item.character) {
    const character = document.createElement('img');
    character.className = 'news-cover-character';
    character.src = site + 'assets/' + item.character;
    character.alt = '';
    character.loading = 'lazy';
    cover.append(character);
  }

  const text = document.createElement('div');
  text.className = 'news-card-copy';
  const label = document.createElement('span');
  const title = document.createElement('h3');
  const summary = document.createElement('p');
  label.textContent = item.label;
  title.textContent = item.title;
  summary.textContent = item.summary;
  text.append(label, title, summary);
  card.append(cover, text);
  return card;
}
