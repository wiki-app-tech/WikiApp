import { NextResponse } from 'next/server';
import type { Article, FeedSource } from '@/types';
import { readPublicJson } from '@/utils/publicData';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const BATCH_SIZE = 8;
const FEED_CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutos de caché por sitio RSS
const ITEMS_PER_FEED = 3;
const MAX_XML_BYTES = 34_000;

const feedItemCache = new Map<string, { ts: number; articles: Article[]; ok: boolean }>();

function decodeEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/gi, '"')
    .replace(/&#8216;|&#8217;|&lsquo;|&rsquo;/gi, "'")
    .replace(/&#8211;|&#8212;|&ndash;|&mdash;/gi, '—')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return '';
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return '';
      }
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveUrl(href: string, base: string): string {
  if (!href) return base;
  const clean = href.trim();
  if (clean.startsWith('//')) return `https:${clean}`;
  if (/^https?:\/\//i.test(clean)) return clean;
  try {
    return new URL(clean, base).toString();
  } catch {
    return clean;
  }
}

async function readTextLimited(res: Response, maxBytes = MAX_XML_BYTES): Promise<string> {
  if (!res.body) {
    const t = await res.text();
    return t.length > maxBytes ? t.slice(0, maxBytes) : t;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let result = '';
  let received = 0;
  try {
    while (received < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      result += decoder.decode(value, { stream: true });
    }
    result += decoder.decode();
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
  }
  return result;
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? m[1] : '';
}

function extractImage(block: string, baseUrl: string): string | undefined {
  // YouTube video thumbnail
  const ytId = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i)?.[1]?.trim();
  if (ytId) return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;

  const mediaUrl =
    block.match(/<media:content[^>]+url=["']([^"']+)["']/i)?.[1] ||
    block.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i)?.[1] ||
    block.match(/<enclosure[^>]+type=["']image\/[^"']+["'][^>]+url=["']([^"']+)["']/i)?.[1] ||
    block.match(/<enclosure[^>]+url=["']([^"']+\.(?:jpe?g|png|webp|gif)[^"']*)["']/i)?.[1] ||
    block.match(/<img[^>]+(?:src|data-src)=["']([^"']+)["']/i)?.[1];

  if (!mediaUrl) return undefined;
  const resolved = resolveUrl(mediaUrl.replace(/&amp;/g, '&'), baseUrl);
  if (/logo|pixel|spacer|1x1|favicon|icon/i.test(resolved)) return undefined;
  return resolved;
}

function parseRssOrAtomXml(xml: string, feed: FeedSource, syncedAt: string): Article[] {
  const articles: Article[] = [];
  const isAtom = !/<item[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml);
  const blocks = isAtom
    ? [...xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)].map((m) => m[1])
    : [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);

  for (const block of blocks) {
    if (articles.length >= ITEMS_PER_FEED) break;

    const rawTitle = extractTag(block, 'title');
    const title = decodeEntities(rawTitle);
    if (!title || title.length < 4) continue;

    let link = '';
    if (isAtom) {
      link =
        block.match(/<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["']/i)?.[1] ||
        block.match(/<link[^>]+href=["']([^"']+)["']/i)?.[1] ||
        '';
    } else {
      link = decodeEntities(extractTag(block, 'link')) || decodeEntities(extractTag(block, 'guid'));
    }
    const resolvedLink = resolveUrl(link || feed.url, feed.url);

    const rawDesc =
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      extractTag(block, 'media:description') ||
      extractTag(block, 'content:encoded') ||
      extractTag(block, 'content');
    const cleanDesc = decodeEntities(rawDesc);
    const description =
      cleanDesc.length > 260 ? `${cleanDesc.slice(0, 260).replace(/\s+\S*$/, '')}…` : cleanDesc || title;

    const rawDate =
      extractTag(block, 'pubDate') ||
      extractTag(block, 'published') ||
      extractTag(block, 'updated') ||
      extractTag(block, 'dc:date');
    const parsedTime = rawDate ? Date.parse(decodeEntities(rawDate)) : NaN;
    const pubDate = !Number.isNaN(parsedTime) ? new Date(parsedTime).toISOString() : syncedAt;

    const thumbnail = extractImage(block, resolvedLink);

    articles.push({
      id: `rss-${feed.id}-${resolvedLink.slice(-48).replace(/[^a-zA-Z0-9]/g, '')}-${articles.length}`,
      title,
      description,
      link: resolvedLink,
      originUrl: feed.url,
      originSyncedAt: syncedAt,
      thumbnail,
      pubDate,
      sourceId: feed.id,
      sourceName: feed.name,
      sourceType: 'rss',
      sourceScope: feed.scope,
      sourceCategory: feed.category,
    });
  }

  return articles;
}

async function fetchSingleRssFeed(
  feed: FeedSource,
  force: boolean
): Promise<{ articles: Article[]; ok: boolean }> {
  const now = Date.now();
  const cached = feedItemCache.get(feed.id);
  if (!force && cached && now - cached.ts < FEED_CACHE_TTL_MS) {
    return { articles: cached.articles, ok: cached.ok };
  }

  const syncedAt = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3800);

  try {
    const res = await fetch(feed.url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.8',
      },
    });
    clearTimeout(timer);

    if (!res.ok) {
      feedItemCache.set(feed.id, { ts: now, articles: [], ok: false });
      return { articles: [], ok: false };
    }

    const xml = await readTextLimited(res, MAX_XML_BYTES);
    // Verificar que realmente sea XML RSS/Atom (no una página HTML de error)
    if (!/<(rss|feed|rdf:RDF|channel|item|entry)[\s>]/i.test(xml)) {
      feedItemCache.set(feed.id, { ts: now, articles: [], ok: false });
      return { articles: [], ok: false };
    }

    const articles = parseRssOrAtomXml(xml, feed, syncedAt);
    const ok = articles.length > 0;
    feedItemCache.set(feed.id, { ts: now, articles, ok });
    return { articles, ok };
  } catch {
    clearTimeout(timer);
    feedItemCache.set(feed.id, { ts: now, articles: [], ok: false });
    return { articles: [], ok: false };
  }
}

const SCOPE_ORDER: Record<string, number> = {
  provincial: 0,
  nacional: 1,
  internacional: 2,
};

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const mode = searchParams.get('mode');
    const scopeParam = searchParams.get('scope') || 'all';
    const batchParam = searchParams.get('batch');
    const force = searchParams.get('force') === '1' || searchParams.get('force') === 'true';

    const rawFeeds = await readPublicJson<FeedSource[]>('data/feeds.json', request.url);
    const allRssFeeds = (Array.isArray(rawFeeds) ? rawFeeds : [])
      .filter((f) => f && f.type === 'rss' && typeof f.url === 'string' && f.url.startsWith('http'))
      .filter((f) => (scopeParam === 'all' ? true : f.scope === scopeParam))
      .sort((a, b) => (SCOPE_ORDER[a.scope] ?? 9) - (SCOPE_ORDER[b.scope] ?? 9));

    const totalBatches = Math.ceil(allRssFeeds.length / BATCH_SIZE);

    if (mode === 'index') {
      const response = NextResponse.json({
        success: true,
        totalRssSources: allRssFeeds.length,
        batchSize: BATCH_SIZE,
        totalBatches,
        sources: allRssFeeds.map((f) => ({
          id: f.id,
          name: f.name,
          scope: f.scope,
          category: f.category,
          url: f.url,
        })),
        updatedAt: new Date().toISOString(),
      });
      response.headers.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      return response;
    }

    const batchIndex = batchParam !== null ? Math.max(0, Number(batchParam) || 0) : 0;
    const slice = allRssFeeds.slice(batchIndex * BATCH_SIZE, (batchIndex + 1) * BATCH_SIZE);

    const results = await Promise.all(slice.map((feed) => fetchSingleRssFeed(feed, force)));
    const articles: Article[] = [];
    let okCount = 0;
    for (const r of results) {
      if (r.ok) okCount += 1;
      articles.push(...r.articles);
    }

    articles.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());

    const response = NextResponse.json({
      success: true,
      batch: batchIndex,
      totalBatches,
      batchSources: slice.length,
      activeSourcesInBatch: okCount,
      articles,
      updatedAt: new Date().toISOString(),
    });
    response.headers.set('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=240');
    return response;
  } catch (error: any) {
    console.error('Error in /api/rss-live:', error);
    return NextResponse.json(
      { success: false, error: 'Error al leer los sitios RSS en tiempo real', articles: [] },
      { status: 500 }
    );
  }
}
