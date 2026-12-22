import { NextResponse } from 'next/server';
import type { Article } from '@/types';
import { readPublicJson, tryWritePublicJson } from '@/utils/publicData';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

let lastOriginIgSyncMs = 0;
let cachedLiveSocialArticles: Article[] = [];
const publishedInMemoryPosts: Article[] = [];
const IG_ORIGIN_SYNC_COOLDOWN_MS = 30 * 1000; // 30 segundos entre consultas en vivo al origen

const ACCOUNT_METADATA: Record<string, { sourceName: string; avatarUrl: string; category: string; defaultLink: string }> = {
  'la_gentetv': {
    sourceName: 'La Gente TV',
    avatarUrl: '/images/instagram/la_gentetv_avatar.jpg',
    category: 'noticias',
    defaultLink: 'https://www.instagram.com/la_gentetv'
  },
  'findelmundo.gob.ar': {
    sourceName: 'Gobierno de Tierra del Fuego',
    avatarUrl: '/images/instagram/findelmundo_avatar.jpg',
    category: 'institucional',
    defaultLink: 'https://www.instagram.com/findelmundo.gob.ar'
  },
  'justiciatdf': {
    sourceName: 'Poder Judicial TDF',
    avatarUrl: '/images/instagram/justiciatdf_avatar.jpg',
    category: 'institucional',
    defaultLink: 'https://www.instagram.com/justiciatdf'
  },
  'informatetdf': {
    sourceName: 'InforMate TDF',
    avatarUrl: '/images/instagram/informatetdf_avatar.jpg',
    category: 'noticias',
    defaultLink: 'https://www.instagram.com/informatetdf'
  },
  'sumemostolhuin': {
    sourceName: 'Sumemos Tolhuin',
    avatarUrl: '/images/instagram/sumemostolhuin_avatar.jpg',
    category: 'comunidad',
    defaultLink: 'https://www.instagram.com/sumemostolhuin'
  }
};

function decodeHtml(str: string): string {
  return (str || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/gi, '"')
    .replace(/&#8216;|&#8217;|&lsquo;|&rsquo;/gi, "'")
    .replace(/&#8211;|&#8212;|&ndash;|&mdash;/gi, '—')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 5500): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept': 'application/json, application/xml, text/xml, */*;q=0.8',
      },
      redirect: 'follow',
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 5500): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept': 'application/rss+xml, application/xml, text/xml, */*;q=0.8',
      },
      redirect: 'follow',
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    clearTimeout(timer);
    return null;
  }
}

/**
 * Extrae las últimas publicaciones oficiales en vivo desde WordPress REST API (_embed)
 */
async function fetchWordPressAccountPosts(
  apiUrl: string,
  username: string,
  hashtags: string
): Promise<Article[]> {
  const posts = await fetchJsonWithTimeout(apiUrl);
  if (!Array.isArray(posts)) return [];

  const meta = ACCOUNT_METADATA[username];
  const syncedAt = new Date().toISOString();

  return posts.slice(0, 8).map((p: any): Article => {
    const title = decodeHtml(p?.title?.rendered || 'Publicación oficial');
    const excerpt = decodeHtml(p?.excerpt?.rendered || p?.content?.rendered || title);
    const thumbnail =
      p?._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
      p?.yoast_head_json?.og_image?.[0]?.url ||
      undefined;

    // Normalizar fecha GMT a ISO UTC para que el contador relativo ("45m", "2h") sea exacto
    let isoDate = syncedAt;
    if (p?.date_gmt) {
      isoDate = p.date_gmt.endsWith('Z') ? p.date_gmt : `${p.date_gmt}Z`;
    } else if (p?.date) {
      isoDate = new Date(p.date).toISOString();
    }

    const description = excerpt.length > 260 ? `${excerpt.slice(0, 260).replace(/\s+\S*$/, '')}…\n\n${hashtags}` : `${excerpt}\n\n${hashtags}`;

    return {
      id: `ig-live-${username.replace(/[^a-zA-Z0-9]/g, '-')}-${p.id}`,
      title,
      description,
      link: p?.link || meta?.defaultLink || `https://www.instagram.com/${username}`,
      originUrl: p?.link || meta?.defaultLink,
      originSyncedAt: syncedAt,
      thumbnail,
      avatarUrl: meta?.avatarUrl,
      pubDate: isoDate,
      sourceId: `instagram-${username.replace(/[^a-zA-Z0-9]/g, '-')}`,
      sourceName: meta?.sourceName || username,
      sourceType: 'instagram',
      sourceScope: 'provincial',
      sourceCategory: meta?.category || 'institucional',
      username,
    };
  });
}

/**
 * Extrae publicaciones recientes desde un RSS XML (ej. El Tolhuinense o puentes RSS de Instagram configurados vía env)
 */
async function fetchRssAccountPosts(
  rssUrl: string,
  username: string,
  hashtags: string,
  limit = 6
): Promise<Article[]> {
  const xml = await fetchTextWithTimeout(rssUrl);
  if (!xml) return [];

  const meta = ACCOUNT_METADATA[username];
  const syncedAt = new Date().toISOString();
  const items: Article[] = [];
  const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/gi);

  for (const match of itemMatches) {
    if (items.length >= limit) break;
    const block = match[1];
    const rawTitle = block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || '';
    const rawLink = block.match(/<link>([^<]+)<\/link>/i)?.[1]?.trim() || '';
    const rawDate = block.match(/<pubDate>([^<]+)<\/pubDate>/i)?.[1]?.trim() || '';
    const rawDesc =
      block.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i)?.[1] ||
      block.match(/<content:encoded>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/content:encoded>/i)?.[1] ||
      '';
    const mediaThumb =
      block.match(/<media:content[^>]+url=["']([^"']+)["']/i)?.[1] ||
      block.match(/<enclosure[^>]+url=["']([^"']+)["']/i)?.[1] ||
      rawDesc.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ||
      undefined;

    const title = decodeHtml(rawTitle);
    if (!title) continue;

    const cleanDesc = decodeHtml(rawDesc);
    const description = cleanDesc
      ? `${cleanDesc.slice(0, 260)}${cleanDesc.length > 260 ? '…' : ''}\n\n${hashtags}`
      : `${title}\n\n${hashtags}`;

    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const isoDate = isNaN(parsedDate.getTime()) ? syncedAt : parsedDate.toISOString();

    items.push({
      id: `ig-rss-${username.replace(/[^a-zA-Z0-9]/g, '-')}-${items.length}-${parsedDate.getTime() || Date.now()}`,
      title,
      description,
      link: rawLink || meta?.defaultLink || `https://www.instagram.com/${username}`,
      originUrl: rawLink || meta?.defaultLink,
      originSyncedAt: syncedAt,
      thumbnail: mediaThumb,
      avatarUrl: meta?.avatarUrl,
      pubDate: isoDate,
      sourceId: `instagram-${username.replace(/[^a-zA-Z0-9]/g, '-')}`,
      sourceName: meta?.sourceName || username,
      sourceType: 'instagram',
      sourceScope: 'provincial',
      sourceCategory: meta?.category || 'comunidad',
      username,
    });
  }

  return items;
}

async function getArticlesFromFile(requestUrl?: string): Promise<{ articles: Article[]; rawData: any }> {
  const data = (await readPublicJson('data/instagram_articles.json', requestUrl)) ?? { articles: [] };
  const articlesList: Article[] = Array.isArray(data) ? data : (data.articles || []);
  return { articles: articlesList, rawData: data };
}

async function syncInstagramSourcesFromOrigin(force = false, requestUrl?: string): Promise<{ articles: Article[]; liveCount: number }> {
  const now = Date.now();
  const { articles: staticFallback, rawData } = await getArticlesFromFile(requestUrl);

  if (!force && cachedLiveSocialArticles.length > 0 && now - lastOriginIgSyncMs < IG_ORIGIN_SYNC_COOLDOWN_MS) {
    return {
      articles: mergeSocialLists(publishedInMemoryPosts, cachedLiveSocialArticles, staticFallback),
      liveCount: cachedLiveSocialArticles.length,
    };
  }

  lastOriginIgSyncMs = now;

  try {
    const fetchJobs: Promise<Article[]>[] = [
      // Cuentas públicas oficiales en vivo (WordPress REST / RSS con imágenes y fechas exactas)
      fetchWordPressAccountPosts(
        'https://www.tierradelfuego.gob.ar/wp-json/wp/v2/posts?per_page=8&_embed',
        'findelmundo.gob.ar',
        '#GobiernoTDF #TierraDelFuego #FinDelMundo'
      ),
      fetchWordPressAccountPosts(
        'https://www.justierradelfuego.gov.ar/wp-json/wp/v2/posts?per_page=8&_embed',
        'justiciatdf',
        '#PoderJudicialTDF #JusticiaTDF #TierraDelFuego'
      ),
      fetchRssAccountPosts(
        'https://eltolhuinense.com.ar/feed/',
        'sumemostolhuin',
        '#Tolhuin #SumemosTolhuin #TierraDelFuego',
        6
      ),
      fetchWordPressAccountPosts(
        'https://www.tolhuin.gob.ar/wp-json/wp/v2/posts?per_page=4&_embed',
        'sumemostolhuin',
        '#Tolhuin #CorazonDeLaIsla #TierraDelFuego'
      ),
    ];

    // Soporte opcional para puentes RSS personalizados por cuenta (env INSTAGRAM_RSS_FEEDS='{"la_gentetv":"https://..."}')
    if (process.env.INSTAGRAM_RSS_FEEDS) {
      try {
        const customMap = JSON.parse(process.env.INSTAGRAM_RSS_FEEDS) as Record<string, string>;
        for (const [uname, rssUrl] of Object.entries(customMap)) {
          if (typeof rssUrl === 'string' && rssUrl.startsWith('http')) {
            fetchJobs.push(fetchRssAccountPosts(rssUrl, uname.replace(/^@/, ''), `#${uname.replace(/[^a-zA-Z0-9]/g, '')} #TierraDelFuego`, 8));
          }
        }
      } catch {
        // Ignorar JSON inválido en env
      }
    }

    const settled = await Promise.allSettled(fetchJobs);
    const freshPosts: Article[] = [];

    for (const res of settled) {
      if (res.status === 'fulfilled' && Array.isArray(res.value)) {
        freshPosts.push(...res.value);
      }
    }

    if (freshPosts.length > 0) {
      cachedLiveSocialArticles = freshPosts;
      const merged = mergeSocialLists(publishedInMemoryPosts, freshPosts, staticFallback);

      const updatedData = Array.isArray(rawData)
        ? merged
        : { ...rawData, lastUpdated: new Date().toISOString(), articles: merged };
      await tryWritePublicJson('data/instagram_articles.json', updatedData);

      return { articles: merged, liveCount: freshPosts.length };
    }
  } catch (e) {
    console.warn('Origin Instagram/Social sync warning:', e);
  }

  return {
    articles: mergeSocialLists(publishedInMemoryPosts, cachedLiveSocialArticles, staticFallback),
    liveCount: cachedLiveSocialArticles.length,
  };
}

function mergeSocialLists(...lists: Article[][]): Article[] {
  const seenKeys = new Set<string>();
  const merged: Article[] = [];

  for (const list of lists) {
    for (const art of list) {
      if (!art || !art.title) continue;
      const cleanUser = (art.username || art.sourceId || '').replace(/^@/, '').toLowerCase();
      const key = `${cleanUser}:${art.title.trim().toLowerCase().slice(0, 65)}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        merged.push(art);
      }
    }
  }

  return merged.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());
}

// GET /api/instagram - Sincroniza desde fuentes oficiales en vivo y retorna las publicaciones más recientes
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const force = searchParams.get('force') === '1' || searchParams.get('force') === 'true';

    const { articles, liveCount } = await syncInstagramSourcesFromOrigin(force, request.url);
    const instagramArticles = articles
      .filter(a => a.sourceType === 'instagram' || a.sourceId?.startsWith('instagram-') || a.id?.startsWith('ig-'))
      .sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());

    return NextResponse.json({
      success: true,
      articles: instagramArticles,
      total: instagramArticles.length,
      liveSyncedCount: liveCount,
      lastUpdated: new Date().toISOString()
    });
  } catch (error: any) {
    console.error('Error fetching instagram articles:', error);
    return NextResponse.json(
      { success: false, error: 'No se pudieron cargar las publicaciones de redes y cuentas públicas' },
      { status: 500 }
    );
  }
}

// POST /api/instagram - Permite publicar/ingestar un nuevo post al instante (actualiza memoria del Worker y caché local)
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { username, title, description, thumbnail, link, pubDate } = body;

    if (!username || !title) {
      return NextResponse.json(
        { success: false, error: 'El nombre de usuario (username) y título son obligatorios' },
        { status: 400 }
      );
    }

    const cleanUsername = username.replace(/^@/, '').trim();
    const meta = ACCOUNT_METADATA[cleanUsername] || {
      sourceName: cleanUsername,
      avatarUrl: `https://unavatar.io/instagram/${cleanUsername}`,
      category: 'noticias',
      defaultLink: `https://www.instagram.com/${cleanUsername}`
    };

    const newArticle: Article = {
      id: `ig-${cleanUsername}-${Date.now()}`,
      title: title.trim(),
      description: (description || title).trim(),
      link: link || meta.defaultLink,
      originUrl: link || meta.defaultLink,
      originSyncedAt: new Date().toISOString(),
      thumbnail: thumbnail || meta.avatarUrl,
      avatarUrl: meta.avatarUrl,
      pubDate: pubDate || new Date().toISOString(),
      sourceId: `instagram-${cleanUsername.replace(/[^a-zA-Z0-9]/g, '-')}`,
      sourceName: meta.sourceName,
      sourceType: 'instagram',
      sourceScope: 'provincial',
      sourceCategory: meta.category,
      username: cleanUsername
    };

    // Mantener en memoria activa del Worker para visibilidad inmediata entre solicitudes
    publishedInMemoryPosts.unshift(newArticle);
    if (publishedInMemoryPosts.length > 50) {
      publishedInMemoryPosts.length = 50;
    }

    const { articles, rawData } = await getArticlesFromFile(request.url);
    const updatedArticles = mergeSocialLists([newArticle], publishedInMemoryPosts, cachedLiveSocialArticles, articles);

    const updatedData = Array.isArray(rawData)
      ? updatedArticles
      : { ...rawData, lastUpdated: new Date().toISOString(), articles: updatedArticles };

    await tryWritePublicJson('data/instagram_articles.json', updatedData);

    return NextResponse.json({
      success: true,
      message: `Nuevo post de @${cleanUsername} publicado y sincronizado automáticamente`,
      article: newArticle,
      articles: updatedArticles,
      total: updatedArticles.length
    });
  } catch (error: any) {
    console.error('Error adding instagram post:', error);
    return NextResponse.json(
      { success: false, error: 'Error al sincronizar el post de Instagram' },
      { status: 500 }
    );
  }
}
