import Dashboard from '@/components/Dashboard';
import { promises as fs } from 'fs';
import path from 'path';
import type { FeedSource } from '@/types';

// Prerender estático en build time para servir `/` desde Cloudflare Static Assets con 0 ms de CPU en el Worker.
// Los artículos cacheados (/data/articles.json) se cargan directo desde el CDN en el navegador y se enriquecen en vivo vía API.
export const dynamic = 'force-static';

async function getFeedsAtBuildTime(): Promise<FeedSource[]> {
  try {
    const feedsPath = path.join(process.cwd(), 'public/data/feeds.json');
    const feedsFile = await fs.readFile(feedsPath, 'utf8');
    const parsedFeeds = JSON.parse(feedsFile);
    return Array.isArray(parsedFeeds) ? parsedFeeds : [];
  } catch (err) {
    console.error('Error reading feeds.json:', err);
    return [];
  }
}

export default async function Page() {
  const feeds = await getFeedsAtBuildTime();

  return (
    <Dashboard
      initialArticles={[]}
      feeds={feeds}
    />
  );
}
