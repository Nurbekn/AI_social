export const RESEARCH_SOURCES = [
  { name: 'Hacker News (Top)', url: 'https://hnrss.org/frontpage', adapter: 'RSS', category: 'INDUSTRY' },
  { name: 'TechCrunch AI', url: 'https://techcrunch.com/category/artificial-intelligence/feed/', adapter: 'RSS', category: 'INDUSTRY' },
  { name: 'The Verge AI', url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml', adapter: 'RSS', category: 'INDUSTRY' },
  { name: 'OpenAI News', url: 'https://openai.com/news/rss.xml', adapter: 'RSS', category: 'INDUSTRY' },
  { name: 'Google AI Blog', url: 'https://blog.google/technology/ai/rss/', adapter: 'RSS', category: 'INDUSTRY' },
  { name: 'GitHub Blog', url: 'https://github.blog/feed/', adapter: 'RSS', category: 'INDUSTRY' },
] as const;
