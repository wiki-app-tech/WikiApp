import { NextResponse } from 'next/server';
import type { Article, SocialPlatform } from '@/types';
import { readPublicJson, tryWritePublicJson } from '@/utils/publicData';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface AccountMeta {
  sourceName: string;
  avatarUrl?: string;
  category: string;
  defaultLink: string;
  platform: SocialPlatform;
  scope: 'provincial' | 'nacional';
}

const ACCOUNT_METADATA: Record<string, AccountMeta> = {
  // ── Instagram & Cuentas TDF ──
  'la_gentetv': {
    sourceName: 'La Gente TV',
    avatarUrl: '/images/instagram/la_gentetv_avatar.jpg',
    category: 'noticias',
    defaultLink: 'https://www.instagram.com/la_gentetv',
    platform: 'instagram',
    scope: 'provincial',
  },
  'findelmundo.gob.ar': {
    sourceName: 'Gobierno de Tierra del Fuego',
    avatarUrl: '/images/instagram/findelmundo_avatar.jpg',
    category: 'institucional',
    defaultLink: 'https://www.instagram.com/findelmundo.gob.ar',
    platform: 'instagram',
    scope: 'provincial',
  },
  'justiciatdf': {
    sourceName: 'Poder Judicial TDF',
    avatarUrl: '/images/instagram/justiciatdf_avatar.jpg',
    category: 'institucional',
    defaultLink: 'https://www.instagram.com/justiciatdf',
    platform: 'instagram',
    scope: 'provincial',
  },
  'informatetdf': {
    sourceName: 'InforMate TDF',
    avatarUrl: '/images/instagram/informatetdf_avatar.jpg',
    category: 'noticias',
    defaultLink: 'https://www.instagram.com/informatetdf',
    platform: 'instagram',
    scope: 'provincial',
  },
  'sumemostolhuin': {
    sourceName: 'Sumemos Tolhuin',
    avatarUrl: '/images/instagram/sumemostolhuin_avatar.jpg',
    category: 'comunidad',
    defaultLink: 'https://www.instagram.com/sumemostolhuin',
    platform: 'instagram',
    scope: 'provincial',
  },

  // ── YouTube (Canales TDF y Nacionales) ──
  'TVPublicaFueguina': {
    sourceName: 'TV Pública Fueguina',
    category: 'medios',
    defaultLink: 'https://www.youtube.com/@TVPublicaFueguina',
    platform: 'youtube',
    scope: 'provincial',
  },
  'info3noticias': {
    sourceName: 'Info3 Noticias Ushuaia',
    category: 'noticias',
    defaultLink: 'https://www.youtube.com/@info3noticias',
    platform: 'youtube',
    scope: 'provincial',
  },
  'GobiernodeTierradelFuego': {
    sourceName: 'Gobierno TDF · YouTube',
    avatarUrl: '/images/instagram/findelmundo_avatar.jpg',
    category: 'institucional',
    defaultLink: 'https://www.youtube.com/@GobiernodeTierradelFuego',
    platform: 'youtube',
    scope: 'provincial',
  },
  'todonoticias_yt': {
    sourceName: 'TN Todo Noticias',
    category: 'noticias',
    defaultLink: 'https://www.youtube.com/@todonoticias',
    platform: 'youtube',
    scope: 'nacional',
  },
  'lanacion_yt': {
    sourceName: 'LA NACION · Video',
    category: 'noticias',
    defaultLink: 'https://www.youtube.com/@lanacion',
    platform: 'youtube',
    scope: 'nacional',
  },

  // ── Telegram (Canales Públicos) ──
  'PrensaGobiernoTDF': {
    sourceName: 'Prensa Gobierno TDF',
    avatarUrl: '/images/instagram/findelmundo_avatar.jpg',
    category: 'institucional',
    defaultLink: 'https://t.me/PrensaGobiernoTDF',
    platform: 'telegram',
    scope: 'provincial',
  },
  'todonoticias': {
    sourceName: 'TN · Canal Telegram',
    category: 'noticias',
    defaultLink: 'https://t.me/s/todonoticias',
    platform: 'telegram',
    scope: 'nacional',
  },
  'clarincom': {
    sourceName: 'Clarín · Canal Telegram',
    category: 'noticias',
    defaultLink: 'https://t.me/s/clarincom',
    platform: 'telegram',
    scope: 'nacional',
  },
  'telefenoticias': {
    sourceName: 'Telefe Noticias · Telegram',
    category: 'noticias',
    defaultLink: 'https://t.me/s/telefenoticias',
    platform: 'telegram',
    scope: 'nacional',
  },

  // ── Bluesky (Red Social Abierta) ──
  'turismotdf.bsky.social': {
    sourceName: 'Turismo TDF · Fin del Mundo',
    category: 'turismo',
    defaultLink: 'https://bsky.app/profile/turismotdf.bsky.social',
    platform: 'bluesky',
    scope: 'provincial',
  },
  'chequeado.com.web.brid.gy': {
    sourceName: 'Chequeado · Verificación',
    category: 'verificacion',
    defaultLink: 'https://bsky.app/profile/chequeado.com.web.brid.gy',
    platform: 'bluesky',
    scope: 'nacional',
  },

  // ── Cuentas Públicas & Portales Oficiales TDF ──
  'airelibrefm': {
    sourceName: 'Aire Libre FM 96.3',
    category: 'noticias',
    defaultLink: 'https://www.airelibre.com.ar/',
    platform: 'oficiales',
    scope: 'provincial',
  },
  'resumenpolicialtdf': {
    sourceName: 'Resumen Policial TDF',
    category: 'policiales',
    defaultLink: 'https://www.resumenpolicial.com.ar/',
    platform: 'oficiales',
    scope: 'provincial',
  },
  'untdf_oficial': {
    sourceName: 'UNTDF · Universidad TDF',
    category: 'educacion',
    defaultLink: 'https://www.untdf.edu.ar/',
    platform: 'oficiales',
    scope: 'provincial',
  },
  'municipiodetolhuin': {
    sourceName: 'Municipio de Tolhuin',
    category: 'institucional',
    defaultLink: 'https://tolhuin.gob.ar/',
    platform: 'oficiales',
    scope: 'provincial',
  },
};

const PLATFORM_COOLDOWN_MS = 60 * 1000;
const platformCache = new Map<SocialPlatform, { ts: number; articles: Article[] }>();
const publishedInMemoryPosts: Article[] = [];

function decodeHtml(str: string): string {
  return (str || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/gi, '"')
    .replace(/&#8216;|&#8217;|&lsquo;|&rsquo;|&#39;/gi, "'")
    .replace(/&#8211;|&#8212;|&ndash;|&mdash;/gi, '—')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Formatea el cuerpo editorial unificado (resumen limpio + hashtags)
 * manteniendo el mismo formato de redacción en todas las plataformas.
 */
function formatEditorialCaption(body: string, hashtags: string, maxLen = 230): string {
  const clean = body.trim();
  const clipped =
    clean.length > maxLen
      ? `${clean.slice(0, maxLen).replace(/\s+\S*$/, '')}…`
      : clean;
  if (!hashtags) return clipped;
  if (clipped.includes('#')) return clipped;
  return `${clipped}\n\n${hashtags}`;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 4000): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        Accept: 'application/json, */*;q=0.8',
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

async function fetchTextWithTimeout(url: string, timeoutMs = 4000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        Accept: 'application/rss+xml, application/xml, text/xml, text/html, */*;q=0.8',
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

// 1. WordPress REST API con _fields mínimos (~2-4 KB JSON, <0.5 ms CPU)
async function fetchWordPressAccountPosts(
  apiUrl: string,
  username: string,
  hashtags: string,
  limit = 4
): Promise<Article[]> {
  const posts = await fetchJsonWithTimeout(apiUrl);
  if (!Array.isArray(posts)) return [];

  const meta = ACCOUNT_METADATA[username];
  const syncedAt = new Date().toISOString();

  return posts.slice(0, limit).map((p: any): Article => {
    const title = decodeHtml(p?.title?.rendered || 'Publicación oficial');
    const excerpt = decodeHtml(p?.excerpt?.rendered || title);
    const thumbnail =
      p?.yoast_head_json?.og_image?.[0]?.url ||
      p?.jetpack_featured_media_url ||
      undefined;

    let isoDate = syncedAt;
    if (p?.date_gmt) {
      isoDate = p.date_gmt.endsWith('Z') ? p.date_gmt : `${p.date_gmt}Z`;
    } else if (p?.date) {
      isoDate = new Date(p.date).toISOString();
    }

    return {
      id: `ig-live-${username.replace(/[^a-zA-Z0-9]/g, '-')}-${p.id}`,
      title,
      description: formatEditorialCaption(excerpt, hashtags),
      link: p?.link || meta?.defaultLink || `https://www.instagram.com/${username}`,
      originUrl: p?.link || meta?.defaultLink,
      originSyncedAt: syncedAt,
      thumbnail,
      avatarUrl: meta?.avatarUrl,
      pubDate: isoDate,
      sourceId: `instagram-${username.replace(/[^a-zA-Z0-9]/g, '-')}`,
      sourceName: meta?.sourceName || username,
      sourceType: 'instagram',
      sourceScope: meta?.scope || 'provincial',
      sourceCategory: meta?.category || 'institucional',
      username,
      socialPlatform: meta?.platform || 'oficiales',
    };
  });
}

// 2. RSS XML (El Tolhuinense / puentes RSS)
async function fetchRssAccountPosts(
  rssUrl: string,
  username: string,
  hashtags: string,
  limit = 4
): Promise<Article[]> {
  const rawXml = await fetchTextWithTimeout(rssUrl);
  if (!rawXml) return [];
  const xml = rawXml.slice(0, 24000);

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
      block.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i)?.[1] || '';
    const mediaThumb =
      block.match(/<media:content[^>]+url=["']([^"']+)["']/i)?.[1] ||
      block.match(/<enclosure[^>]+url=["']([^"']+)["']/i)?.[1] ||
      rawDesc.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ||
      undefined;

    const title = decodeHtml(rawTitle);
    if (!title) continue;
    const cleanDesc = decodeHtml(rawDesc) || title;

    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const isoDate = Number.isNaN(parsedDate.getTime()) ? syncedAt : parsedDate.toISOString();

    items.push({
      id: `ig-rss-${username.replace(/[^a-zA-Z0-9]/g, '-')}-${items.length}-${parsedDate.getTime() || Date.now()}`,
      title,
      description: formatEditorialCaption(cleanDesc, hashtags),
      link: rawLink || meta?.defaultLink || `https://www.instagram.com/${username}`,
      originUrl: rawLink || meta?.defaultLink,
      originSyncedAt: syncedAt,
      thumbnail: mediaThumb,
      avatarUrl: meta?.avatarUrl,
      pubDate: isoDate,
      sourceId: `instagram-${username.replace(/[^a-zA-Z0-9]/g, '-')}`,
      sourceName: meta?.sourceName || username,
      sourceType: 'instagram',
      sourceScope: meta?.scope || 'provincial',
      sourceCategory: meta?.category || 'comunidad',
      username,
      socialPlatform: meta?.platform || 'instagram',
    });
  }

  return items;
}

// 3. YouTube Atom RSS Feed (oficial y público: videos + thumbnails HD i.ytimg.com)
async function fetchYouTubeChannelPosts(
  channelId: string,
  username: string,
  hashtags: string,
  limit = 4
): Promise<Article[]> {
  const rawXml = await fetchTextWithTimeout(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, 4000);
  if (!rawXml) return [];
  const xml = rawXml.slice(0, 26000);

  const meta = ACCOUNT_METADATA[username];
  const syncedAt = new Date().toISOString();
  const items: Article[] = [];
  const entries = xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi);

  for (const m of entries) {
    if (items.length >= limit) break;
    const block = m[1];
    const videoId = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i)?.[1]?.trim() || '';
    const title = decodeHtml(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
    const pubDate = block.match(/<published>([^<]+)<\/published>/i)?.[1]?.trim() || syncedAt;
    const rawDesc = block.match(/<media:description>([\s\S]*?)<\/media:description>/i)?.[1] || '';
    const cleanDesc = decodeHtml(rawDesc) || title;

    if (!title || !videoId) continue;

    const link = `https://www.youtube.com/watch?v=${videoId}`;
    const thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    items.push({
      id: `ig-yt-${username.replace(/[^a-zA-Z0-9]/g, '-')}-${videoId}`,
      title,
      description: formatEditorialCaption(cleanDesc, hashtags),
      link,
      originUrl: link,
      originSyncedAt: syncedAt,
      thumbnail,
      avatarUrl: meta?.avatarUrl,
      pubDate,
      sourceId: `instagram-yt-${username.replace(/[^a-zA-Z0-9]/g, '-')}`,
      sourceName: meta?.sourceName || username,
      sourceType: 'instagram',
      sourceScope: meta?.scope || 'provincial',
      sourceCategory: meta?.category || 'noticias',
      username,
      socialPlatform: 'youtube',
    });
  }

  return items;
}

// 4. Telegram Public Web Channel (t.me/s/{handle} -> lee los mensajes más recientes al final del HTML)
async function fetchTelegramChannelPosts(
  channelHandle: string,
  hashtags: string,
  limit = 4
): Promise<Article[]> {
  const rawHtml = await fetchTextWithTimeout(`https://t.me/s/${channelHandle}`, 4000);
  if (!rawHtml) return [];
  // Los mensajes más recientes están al final del documento
  const tail = rawHtml.length > 48000 ? rawHtml.slice(-48000) : rawHtml;

  const meta = ACCOUNT_METADATA[channelHandle];
  const syncedAt = new Date().toISOString();
  const blocks = tail.split('tgme_widget_message_wrap').slice(1).reverse();
  const items: Article[] = [];

  for (const blk of blocks) {
    if (items.length >= limit) break;
    const textMatch = blk.match(/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/i);
    if (!textMatch) continue;
    const text = decodeHtml(textMatch[1]);
    if (!text || text.length < 18) continue;

    const linkMatch = blk.match(/href="(https:\/\/t\.me\/[^"]+)"[^>]*class="tgme_widget_message_date"/i)
      || blk.match(/class="tgme_widget_message_date"[^>]*href="(https:\/\/t\.me\/[^"]+)"/i);
    const dateMatch = blk.match(/datetime="([^"]+)"/i);
    const imgMatch = blk.match(/background-image:url\('([^']+)'\)/i);

    const firstLine = text.split('\n')[0].trim();
    const title = firstLine.length > 115 ? `${firstLine.slice(0, 115).replace(/\s+\S*$/, '')}…` : firstLine;
    const postLink = linkMatch?.[1] || meta?.defaultLink || `https://t.me/s/${channelHandle}`;
    const pubDate = dateMatch?.[1] || syncedAt;

    items.push({
      id: `ig-tg-${channelHandle}-${postLink.split('/').pop() || items.length}`,
      title,
      description: formatEditorialCaption(text, hashtags, 250),
      link: postLink,
      originUrl: postLink,
      originSyncedAt: syncedAt,
      thumbnail: imgMatch?.[1],
      avatarUrl: meta?.avatarUrl,
      pubDate,
      sourceId: `instagram-tg-${channelHandle}`,
      sourceName: meta?.sourceName || `@${channelHandle}`,
      sourceType: 'instagram',
      sourceScope: meta?.scope || 'nacional',
      sourceCategory: meta?.category || 'noticias',
      username: channelHandle,
      socialPlatform: 'telegram',
    });
  }

  return items;
}

// 5. Bluesky Public API (public.api.bsky.app — 100% abierta y liviana ~5 KB)
async function fetchBlueskyAccountPosts(
  actorHandle: string,
  hashtags: string,
  limit = 4
): Promise<Article[]> {
  const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(actorHandle)}&limit=${limit + 2}`;
  const json = await fetchJsonWithTimeout(url, 4000);
  const feed: any[] = Array.isArray(json?.feed) ? json.feed : [];
  if (feed.length === 0) return [];

  const meta = ACCOUNT_METADATA[actorHandle];
  const syncedAt = new Date().toISOString();
  const items: Article[] = [];

  for (const entry of feed) {
    if (items.length >= limit) break;
    const post = entry?.post;
    const record = post?.record;
    if (!post || !record) continue;

    const embedExternal = post?.embed?.external || post?.embed?.media?.external;
    const rawText = String(record.text || '').trim();
    const extTitle = String(embedExternal?.title || '').trim();
    const extDesc = String(embedExternal?.description || '').trim();
    const combinedText = rawText || extDesc || extTitle;
    if (!combinedText) continue;

    const firstSentence = (extTitle || rawText.split('\n')[0] || combinedText).trim();
    const title = firstSentence.length > 120 ? `${firstSentence.slice(0, 120).replace(/\s+\S*$/, '')}…` : firstSentence;

    const rkey = String(post.uri || '').split('/').pop() || String(items.length);
    const link = embedExternal?.uri || `https://bsky.app/profile/${actorHandle}/post/${rkey}`;
    const thumb =
      post?.embed?.images?.[0]?.thumb ||
      post?.embed?.media?.images?.[0]?.thumb ||
      embedExternal?.thumb ||
      undefined;

    items.push({
      id: `ig-bsky-${actorHandle.replace(/[^a-zA-Z0-9]/g, '-')}-${rkey}`,
      title,
      description: formatEditorialCaption(combinedText, hashtags, 240),
      link,
      originUrl: link,
      originSyncedAt: syncedAt,
      thumbnail: thumb,
      avatarUrl: post?.author?.avatar || meta?.avatarUrl,
      pubDate: record.createdAt || syncedAt,
      sourceId: `instagram-bsky-${actorHandle.replace(/[^a-zA-Z0-9]/g, '-')}`,
      sourceName: meta?.sourceName || post?.author?.displayName || actorHandle,
      sourceType: 'instagram',
      sourceScope: meta?.scope || 'provincial',
      sourceCategory: meta?.category || 'noticias',
      username: actorHandle,
      socialPlatform: 'bluesky',
    });
  }

  return items;
}

async function getStaticInstagramFallback(requestUrl?: string): Promise<{ articles: Article[]; rawData: any }> {
  const data = (await readPublicJson('data/instagram_articles.json', requestUrl)) ?? { articles: [] };
  const list: Article[] = (Array.isArray(data) ? data : data.articles || []).map((a: Article) => ({
    ...a,
    socialPlatform: a.socialPlatform || 'instagram',
  }));
  return { articles: list, rawData: data };
}

async function syncPlatform(
  platform: SocialPlatform,
  force: boolean,
  requestUrl?: string
): Promise<Article[]> {
  const now = Date.now();
  const cached = platformCache.get(platform);
  if (!force && cached && now - cached.ts < PLATFORM_COOLDOWN_MS) {
    return cached.articles;
  }

  const wpFields = 'id,date_gmt,link,title,excerpt,jetpack_featured_media_url,yoast_head_json.og_image';
  let jobs: Promise<Article[]>[] = [];

  if (platform === 'instagram') {
    jobs = [
      fetchWordPressAccountPosts(
        `https://www.tierradelfuego.gob.ar/wp-json/wp/v2/posts?per_page=4&_fields=${wpFields}`,
        'findelmundo.gob.ar',
        '#GobiernoTDF #TierraDelFuego #FinDelMundo',
        4
      ),
      fetchWordPressAccountPosts(
        `https://www.justierradelfuego.gov.ar/wp-json/wp/v2/posts?per_page=4&_fields=${wpFields}`,
        'justiciatdf',
        '#PoderJudicialTDF #JusticiaTDF #TierraDelFuego',
        4
      ),
      fetchRssAccountPosts(
        'https://eltolhuinense.com.ar/feed/',
        'sumemostolhuin',
        '#Tolhuin #SumemosTolhuin #TierraDelFuego',
        4
      ),
    ];
  } else if (platform === 'youtube') {
    jobs = [
      fetchYouTubeChannelPosts('UCCFKUBNqgjkHGYgfviH_Czw', 'TVPublicaFueguina', '#TVPublicaFueguina #TierraDelFuego #YouTube', 4),
      fetchYouTubeChannelPosts('UCAndrmynDfyUjGjzEHOIsaA', 'info3noticias', '#Info3Noticias #Ushuaia #TDF', 4),
      fetchYouTubeChannelPosts('UCbQl8ohwCeXEVdxisUkSAlg', 'GobiernodeTierradelFuego', '#GobiernoTDF #TierraDelFuego #YouTube', 3),
      fetchYouTubeChannelPosts('UCj6PcyLvpnIRT_2W_mwa9Aw', 'todonoticias_yt', '#TN #Argentina #Noticias', 3),
      fetchYouTubeChannelPosts('UCba3hpU7EFBSk817y9qZkiA', 'lanacion_yt', '#LaNacion #Argentina #Video', 3),
    ];
  } else if (platform === 'telegram') {
    jobs = [
      fetchTelegramChannelPosts('PrensaGobiernoTDF', '#PrensaGobiernoTDF #TierraDelFuego #Telegram', 6),
      fetchTelegramChannelPosts('todonoticias', '#TN #Telegram #UltimoMomento', 4),
      fetchTelegramChannelPosts('clarincom', '#Clarin #Telegram #Argentina', 4),
      fetchTelegramChannelPosts('telefenoticias', '#TelefeNoticias #Telegram #Argentina', 4),
    ];
  } else if (platform === 'bluesky') {
    jobs = [
      fetchBlueskyAccountPosts('turismotdf.bsky.social', '#TurismoTDF #FinDelMundo #Bluesky', 4),
      fetchBlueskyAccountPosts('chequeado.com.web.brid.gy', '#Chequeado #Verificacion #Argentina', 4),
    ];
  } else if (platform === 'oficiales') {
    jobs = [
      fetchWordPressAccountPosts(
        `https://www.airelibre.com.ar/wp-json/wp/v2/posts?per_page=4&_fields=${wpFields}`,
        'airelibrefm',
        '#AireLibreFM #RioGrande #TierraDelFuego',
        4
      ),
      fetchWordPressAccountPosts(
        `https://www.resumenpolicial.com.ar/wp-json/wp/v2/posts?per_page=4&_fields=${wpFields}`,
        'resumenpolicialtdf',
        '#ResumenPolicial #PolicialesTDF #TierraDelFuego',
        4
      ),
      fetchWordPressAccountPosts(
        `https://www.untdf.edu.ar/wp-json/wp/v2/posts?per_page=4&_fields=${wpFields}`,
        'untdf_oficial',
        '#UNTDF #UniversidadTDF #Educacion',
        4
      ),
      fetchWordPressAccountPosts(
        `https://tolhuin.gob.ar/wp-json/wp/v2/posts?per_page=4&_fields=${wpFields}`,
        'municipiodetolhuin',
        '#Tolhuin #MunicipioTolhuin #TierraDelFuego',
        3
      ),
    ];
  }

  const settled = await Promise.allSettled(jobs);
  const fresh: Article[] = [];
  for (const r of settled) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      fresh.push(...r.value);
    }
  }

  let combined = fresh;
  if (platform === 'instagram') {
    const { articles: staticFallback } = await getStaticInstagramFallback(requestUrl);
    combined = mergeSocialLists(
      publishedInMemoryPosts.filter((p) => (p.socialPlatform || 'instagram') === 'instagram'),
      fresh,
      staticFallback
    );
  } else {
    combined = mergeSocialLists(
      publishedInMemoryPosts.filter((p) => p.socialPlatform === platform),
      fresh
    );
  }

  platformCache.set(platform, { ts: now, articles: combined });
  return combined;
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

const VALID_PLATFORMS: SocialPlatform[] = ['instagram', 'youtube', 'telegram', 'bluesky', 'oficiales'];

// GET /api/instagram?platform=instagram|youtube|telegram|bluesky|oficiales
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const force = searchParams.get('force') === '1' || searchParams.get('force') === 'true';
    const platformParam = searchParams.get('platform') as SocialPlatform | null;

    if (platformParam && VALID_PLATFORMS.includes(platformParam)) {
      const articles = await syncPlatform(platformParam, force, request.url);
      const response = NextResponse.json({
        success: true,
        platform: platformParam,
        articles,
        total: articles.length,
        lastUpdated: new Date().toISOString(),
      });
      response.headers.set('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=180');
      return response;
    }

    // Llamada por defecto sin ?platform= (para Home/Dashboard): devuelve Instagram + YouTube en vivo + lo ya cacheado del resto (< 3 ms CPU)
    const [igArticles, ytArticles] = await Promise.all([
      syncPlatform('instagram', force, request.url),
      syncPlatform('youtube', force, request.url),
    ]);
    const otherCached: Article[] = [];
    for (const p of ['telegram', 'bluesky', 'oficiales'] as SocialPlatform[]) {
      const entry = platformCache.get(p);
      if (entry?.articles) otherCached.push(...entry.articles);
    }

    const merged = mergeSocialLists(publishedInMemoryPosts, igArticles, ytArticles, otherCached);
    const response = NextResponse.json({
      success: true,
      articles: merged,
      total: merged.length,
      lastUpdated: new Date().toISOString(),
    });
    response.headers.set('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=180');
    return response;
  } catch (error: any) {
    console.error('Error fetching multi-platform social articles:', error);
    return NextResponse.json(
      { success: false, error: 'No se pudieron cargar las publicaciones de redes y cuentas públicas' },
      { status: 500 }
    );
  }
}

// POST /api/instagram - Publicar/sincronizar un nuevo post al instante en cualquier plataforma
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { username, title, description, thumbnail, link, pubDate, socialPlatform } = body;

    if (!username || !title) {
      return NextResponse.json(
        { success: false, error: 'El nombre de usuario (username) y título son obligatorios' },
        { status: 400 }
      );
    }

    const cleanUsername = username.replace(/^@/, '').trim();
    const meta = ACCOUNT_METADATA[cleanUsername] || {
      sourceName: cleanUsername,
      avatarUrl: undefined,
      category: 'noticias',
      defaultLink: `https://www.instagram.com/${cleanUsername}`,
      platform: (VALID_PLATFORMS.includes(socialPlatform) ? socialPlatform : 'instagram') as SocialPlatform,
      scope: 'provincial' as const,
    };

    const resolvedPlatform: SocialPlatform = VALID_PLATFORMS.includes(socialPlatform)
      ? socialPlatform
      : meta.platform;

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
      sourceScope: meta.scope,
      sourceCategory: meta.category,
      username: cleanUsername,
      socialPlatform: resolvedPlatform,
    };

    publishedInMemoryPosts.unshift(newArticle);
    if (publishedInMemoryPosts.length > 60) {
      publishedInMemoryPosts.length = 60;
    }

    // Invalidate that platform's cache so next GET includes it immediately
    platformCache.delete(resolvedPlatform);

    const { articles: staticFallback, rawData } = await getStaticInstagramFallback(request.url);
    const updatedArticles = mergeSocialLists([newArticle], publishedInMemoryPosts, staticFallback);

    const updatedData = Array.isArray(rawData)
      ? updatedArticles
      : { ...rawData, lastUpdated: new Date().toISOString(), articles: updatedArticles };

    await tryWritePublicJson('data/instagram_articles.json', updatedData);

    return NextResponse.json({
      success: true,
      message: `Nuevo post de @${cleanUsername} publicado y sincronizado automáticamente`,
      article: newArticle,
      articles: updatedArticles,
      total: updatedArticles.length,
    });
  } catch (error: any) {
    console.error('Error adding social post:', error);
    return NextResponse.json(
      { success: false, error: 'Error al sincronizar la publicación' },
      { status: 500 }
    );
  }
}
