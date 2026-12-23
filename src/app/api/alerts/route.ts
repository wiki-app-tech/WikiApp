import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface SmnAlert {
  id: string;
  event: string;
  headline: string;
  severity: 'Minor' | 'Moderate' | 'Severe' | 'Extreme';
  level: 'verde' | 'amarillo' | 'naranja' | 'rojo';
  levelLabel: string;
  onset: string;
  expires: string;
  dayOffset: 0 | 1 | 2;
  description: string;
  instruction: string;
  areaDesc: string;
  sourceUrl: string;
  isAcp: boolean;
  isTdf: boolean;
  tdfCities: string[];
  polygons: [number, number][][];
}

const AR_FEED_URL = 'https://ssl.smn.gob.ar/CAP/AR.php';
const BATCH_SIZE = 18;
const INDEX_TTL_MS = 10 * 60 * 1000;
const CAP_TTL_MS = 15 * 60 * 1000;

const TDF_CITY_COORDS: Array<{ id: string; name: string; lat: number; lon: number }> = [
  { id: 'ushuaia', name: 'Ushuaia', lat: -54.8019, lon: -68.3029 },
  { id: 'riogrande', name: 'Río Grande', lat: -53.785, lon: -67.7 },
  { id: 'tolhuin', name: 'Tolhuin', lat: -54.51, lon: -67.19 },
];

// In-memory caches to keep Worker CPU < 3 ms on Cloudflare Free Plan
let cachedIndex: { ts: number; satLinks: string[]; acpLinks: string[] } | null = null;
const capCache = new Map<string, { ts: number; alert: SmnAlert | null }>();

function decodeXmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(xml: string, tagName: string): string {
  const re = new RegExp(`<(?:cap:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:cap:)?${tagName}>`, 'i');
  const m = xml.match(re);
  return m ? decodeXmlEntities(m[1]) : '';
}

function getArgentinaDateKey(ms: number): string {
  const ar = new Date(ms - 3 * 60 * 60 * 1000);
  return `${ar.getUTCFullYear()}-${String(ar.getUTCMonth() + 1).padStart(2, '0')}-${String(ar.getUTCDate()).padStart(2, '0')}`;
}

function computeDayOffset(onsetIso: string): 0 | 1 | 2 {
  const now = Date.now();
  const onsetMs = onsetIso ? Date.parse(onsetIso) : now;
  if (Number.isNaN(onsetMs)) return 0;
  const todayKey = getArgentinaDateKey(now);
  const tomorrowKey = getArgentinaDateKey(now + 86400_000);
  const onsetKey = getArgentinaDateKey(onsetMs);
  if (onsetKey <= todayKey) return 0;
  if (onsetKey === tomorrowKey) return 1;
  return 2;
}

function mapSeverity(severityRaw: string, headline: string): {
  severity: SmnAlert['severity'];
  level: SmnAlert['level'];
  levelLabel: string;
} {
  const s = severityRaw.toLowerCase();
  const h = headline.toLowerCase();
  if (s === 'extreme' || h.includes('rojo') || h.includes('roja')) {
    return { severity: 'Extreme', level: 'rojo', levelLabel: 'Alerta Roja' };
  }
  if (s === 'severe' || h.includes('naranja')) {
    return { severity: 'Severe', level: 'naranja', levelLabel: 'Alerta Naranja' };
  }
  if (s === 'moderate' || h.includes('amarill')) {
    return { severity: 'Moderate', level: 'amarillo', levelLabel: 'Alerta Amarilla' };
  }
  return { severity: 'Minor', level: 'verde', levelLabel: 'Aviso' };
}

function pointInPolygon(lat: number, lon: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const yi = poly[i][0], xi = poly[i][1];
    const yj = poly[j][0], xj = poly[j][1];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function decimatePolygon(points: [number, number][], maxPoints = 36): [number, number][] {
  if (points.length <= maxPoints) return points;
  const step = Math.ceil(points.length / maxPoints);
  const out: [number, number][] = [];
  for (let i = 0; i < points.length; i += step) {
    out.push(points[i]);
  }
  const last = points[points.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

function parseCapXml(xml: string, sourceUrl: string): SmnAlert | null {
  const isAcp = sourceUrl.includes('avisocortoplazo');
  const event = extractTag(xml, 'event') || extractTag(xml, 'headline') || 'Alerta Meteorológica';
  const headline = extractTag(xml, 'headline') || event;
  const severityRaw = extractTag(xml, 'severity') || 'Moderate';
  const onset = extractTag(xml, 'onset') || extractTag(xml, 'sent') || new Date().toISOString();
  const expires = extractTag(xml, 'expires') || '';

  // Skip already expired alerts
  if (expires) {
    const expMs = Date.parse(expires);
    if (!Number.isNaN(expMs) && expMs < Date.now() - 10 * 60 * 1000) {
      return null;
    }
  }

  const description = extractTag(xml, 'description');
  const instruction = extractTag(xml, 'instruction');
  const areaDesc = extractTag(xml, 'areaDesc');
  const identifier = extractTag(xml, 'identifier') || sourceUrl;

  const rawPolys = [...xml.matchAll(/<(?:cap:)?polygon>([\s\S]*?)<\/(?:cap:)?polygon>/gi)].map((m) => m[1]);
  const polygons: [number, number][][] = [];
  let hitsTdfBounds = false;
  const matchedCities = new Set<string>();

  for (const raw of rawPolys) {
    const pts: [number, number][] = [];
    for (const pair of raw.trim().split(/\s+/)) {
      const comma = pair.indexOf(',');
      if (comma === -1) continue;
      const lat = Number(pair.slice(0, comma));
      const lon = Number(pair.slice(comma + 1));
      if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
        pts.push([Number(lat.toFixed(3)), Number(lon.toFixed(3))]);
        if (lat <= -52.3 && lat >= -56.0 && lon <= -63.0 && lon >= -70.5) {
          hitsTdfBounds = true;
        }
      }
    }
    if (pts.length >= 3) {
      for (const city of TDF_CITY_COORDS) {
        if (pointInPolygon(city.lat, city.lon, pts)) {
          matchedCities.add(city.id);
        }
      }
      polygons.push(decimatePolygon(pts));
    }
  }

  const textBlob = `${areaDesc} ${description} ${headline}`.toLowerCase();
  if (/tierra del fuego/.test(textBlob)) hitsTdfBounds = true;
  if (/ushuaia/.test(textBlob)) matchedCities.add('ushuaia');
  if (/r[ií]o grande/.test(textBlob)) matchedCities.add('riogrande');
  if (/tolhuin/.test(textBlob)) matchedCities.add('tolhuin');

  const isTdf = hitsTdfBounds || matchedCities.size > 0;
  // If TDF is affected in general text/bounds but no single city matched, associate all 3 main TDF cities
  if (isTdf && matchedCities.size === 0) {
    TDF_CITY_COORDS.forEach((c) => matchedCities.add(c.id));
  }

  const { severity, level, levelLabel } = mapSeverity(severityRaw, headline);

  return {
    id: identifier,
    event,
    headline,
    severity,
    level,
    levelLabel,
    onset,
    expires,
    dayOffset: computeDayOffset(onset),
    description,
    instruction,
    areaDesc,
    sourceUrl,
    isAcp,
    isTdf,
    tdfCities: Array.from(matchedCities),
    polygons,
  };
}

async function getFeedIndex(): Promise<{ satLinks: string[]; acpLinks: string[] }> {
  const now = Date.now();
  if (cachedIndex && now - cachedIndex.ts < INDEX_TTL_MS) {
    return { satLinks: cachedIndex.satLinks, acpLinks: cachedIndex.acpLinks };
  }

  const res = await fetch(AR_FEED_URL, {
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/xml, text/xml, */*',
    },
  });

  if (!res.ok) {
    return { satLinks: [], acpLinks: [] };
  }

  const xml = await res.text();
  const rawLinks = [...xml.matchAll(/<link>(https:\/\/ssl\.smn\.gob\.ar\/feeds\/CAP\/[^<\s]+)<\/link>/gi)].map((m) =>
    m[1].trim()
  );

  const uniqueLinks = Array.from(new Set(rawLinks));
  const satRaw = uniqueLinks.filter((u) => u.includes('/xml_generados/'));
  const acpLinks = uniqueLinks.filter((u) => u.includes('/avisocortoplazo/')).slice(0, 12);

  // Prioritize Patagonia / Tierra del Fuego / Sur / Cordillera alerts FIRST so batch 0..2 always inspect southern zones first
  const scoreLink = (url: string) => {
    const u = url.toLowerCase();
    if (u.includes('tierra') || u.includes('fuego') || u.includes('austral')) return 0;
    if (u.includes('patagonia')) return 1;
    if (u.includes('cordillera') || u.includes('sur')) return 2;
    return 3;
  };

  const satLinks = [...satRaw].sort((a, b) => scoreLink(a) - scoreLink(b));
  cachedIndex = { ts: now, satLinks, acpLinks };
  return { satLinks, acpLinks };
}

async function fetchCapAlert(url: string): Promise<SmnAlert | null> {
  const now = Date.now();
  const cached = capCache.get(url);
  if (cached && now - cached.ts < CAP_TTL_MS) {
    return cached.alert;
  }

  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) {
      capCache.set(url, { ts: now, alert: null });
      return null;
    }
    const xml = await res.text();
    const parsed = parseCapXml(xml, url);
    capCache.set(url, { ts: now, alert: parsed });
    return parsed;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const mode = searchParams.get('mode');
    const batchParam = searchParams.get('batch');

    const { satLinks, acpLinks } = await getFeedIndex();
    const allLinks = [...satLinks, ...acpLinks];
    const totalBatches = Math.min(Math.ceil(allLinks.length / BATCH_SIZE), 8);

    // Lightweight index endpoint (1 upstream fetch -> < 2 ms CPU)
    if (mode === 'index') {
      const response = NextResponse.json({
        source: 'SMN Argentina (CAP/SAT)',
        officialUrl: 'https://www.smn.gob.ar/alertas',
        updatedAt: new Date().toISOString(),
        totalItems: allLinks.length,
        totalBatches,
        batchSize: BATCH_SIZE,
      });
      response.headers.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      return response;
    }

    // Batch endpoint: fetches at most BATCH_SIZE (18) tiny 2.6 KB XMLs per Worker call
    const batchIndex = batchParam !== null ? Math.max(0, Number(batchParam) || 0) : 0;
    const slice = allLinks.slice(batchIndex * BATCH_SIZE, (batchIndex + 1) * BATCH_SIZE);

    const resolved = await Promise.all(slice.map((url) => fetchCapAlert(url)));
    const alerts = resolved.filter((a): a is SmnAlert => a !== null);

    const response = NextResponse.json({
      source: 'SMN Argentina (CAP/SAT)',
      officialUrl: 'https://www.smn.gob.ar/alertas',
      updatedAt: new Date().toISOString(),
      batch: batchIndex,
      totalBatches,
      alerts,
    });
    response.headers.set('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=900');
    return response;
  } catch (error) {
    console.error('SMN Alerts API Error:', error);
    return NextResponse.json(
      {
        source: 'SMN Argentina (CAP/SAT)',
        officialUrl: 'https://www.smn.gob.ar/alertas',
        updatedAt: new Date().toISOString(),
        batch: 0,
        totalBatches: 0,
        alerts: [],
      },
      { status: 200 }
    );
  }
}
