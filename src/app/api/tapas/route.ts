import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

type TapasCategory = 'internacionales' | 'nacionales' | 'provinciales';

interface TapasItem {
  id: string;
  name: string;
  category: TapasCategory;
  url: string;
  coverUrl: string;
  countryOrRegion: string;
  date: string;
  order?: number;
}

type ScrapeResult = string | { coverUrl: string; url?: string };

interface SourceDef {
  id: string;
  name: string;
  countryOrRegion: string;
  url: string;
  chunk: number; // 0 = zero-fetch instant, 1..4 = tiny scrape batches (<=4 sites per request)
  scraper: () => Promise<ScrapeResult>;
}

// Per-item in-memory cache (30 min TTL) to minimize Worker CPU on Cloudflare Free Plan
const CACHE_TTL_MS = 30 * 60 * 1000;
const coverCache = new Map<string, { coverUrl: string; url?: string; ts: number }>();

// Helper to get today's date in Argentina time (UTC-3) in YYYY/MM/DD format
function getArgentinaDateParts(offsetDays = 0) {
  const arMs = Date.now() - 3 * 60 * 60 * 1000 - offsetDays * 24 * 60 * 60 * 1000;
  const date = new Date(arMs);
  const YYYY = date.getUTCFullYear();
  const MM = String(date.getUTCMonth() + 1).padStart(2, '0');
  const DD = String(date.getUTCDate()).padStart(2, '0');
  return { YYYY, MM, DD, formatted: `${DD}/${MM}/${YYYY}` };
}

function getKioskoUrl(country: string, code: string, offsetDays = 0) {
  const { YYYY, MM, DD } = getArgentinaDateParts(offsetDays);
  return `https://img.kiosko.net/${YYYY}/${MM}/${DD}/${country}/${code}.750.jpg`;
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeout = 4500) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        ...(options.headers || {}),
      },
    });
    clearTimeout(id);
    return response;
  } catch (error) {
    clearTimeout(id);
    throw error;
  }
}

// Reads only up to maxBytes from the response stream to stay well under Workers 10 ms CPU limit
async function readTextLimited(res: Response, maxBytes = 160_000): Promise<string> {
  if (!res.body) {
    const text = await res.text();
    return text.length > maxBytes ? text.slice(0, maxBytes) : text;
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
      // ignore stream cancel errors
    }
  }
  return result;
}

// Only unescape JSON-escaped slashes if needed
function maybeUnescapeSlashes(html: string): string {
  return html.includes('\\/') ? html.replace(/\\\//g, '/') : html;
}

async function scrapeKiosko(url: string, country: string, code: string, fallbackUrl?: string): Promise<string> {
  try {
    const res = await fetchWithTimeout(url, {}, 4000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await readTextLimited(res, 65_000);
    const regex = /(?:https?:)?\/\/img\.kiosko\.net\/\d{4}\/\d{2}\/\d{2}\/[^"'\s)(]+\.750\.jpg/i;
    const match = html.match(regex);
    if (match) {
      return match[0].startsWith('//') ? `https:${match[0]}` : match[0];
    }
    return fallbackUrl || getKioskoUrl(country, code);
  } catch {
    return fallbackUrl || getKioskoUrl(country, code);
  }
}

async function scrapeBae(): Promise<string> {
  const baseUrl = 'https://www.baenegocios.com';
  const tapasUrl = `${baseUrl}/tapasbae/`;
  const fallback = 'https://www.baenegocios.com/files/image/363/363453/6b286d2b97f00.jpg';
  const wrapProxy = (imgUrl: string) => `/api/tapas/image.jpg?url=${encodeURIComponent(imgUrl)}`;
  try {
    const res = await fetchWithTimeout(tapasUrl, {}, 4500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await readTextLimited(res, 240_000);

    const linkMatch = html.match(/href=["'](\/tapasbae\/[^"']+\/)["']/i);
    if (linkMatch && linkMatch[1]) {
      const detailRes = await fetchWithTimeout(`${baseUrl}${linkMatch[1]}`, {}, 4000);
      if (detailRes.ok) {
        const detailHtml = await readTextLimited(detailRes, 30_000);
        const fullImg = detailHtml.match(/https:\/\/www\.baenegocios\.com\/files\/image\/\d+\/\d+\/[^"'\s)(_]+\.jpe?g/i);
        if (fullImg) return wrapProxy(fullImg[0]);
        const anyImg = detailHtml.match(/https:\/\/(?:www|i1)\.baenegocios\.com\/files\/image\/\d+\/\d+\/[^"'\s)(]+\.(?:jpe?g|webp)/i);
        if (anyImg) {
          const clean = anyImg[0]
            .replace('https://i1.baenegocios.com', 'https://www.baenegocios.com')
            .replace(/(?:-screen[^.]*|_\d+_\d+!)\.(?:webp|jpe?g)$/i, '.jpg');
          return wrapProxy(clean);
        }
      }
    }
    return wrapProxy(fallback);
  } catch {
    return wrapProxy(fallback);
  }
}

async function scrapeWpCover(
  url: string,
  regex: RegExp,
  fallback: string,
  extraExclude: string[] = []
): Promise<string> {
  try {
    const res = await fetchWithTimeout(url, {}, 4500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await readTextLimited(res, 160_000);
    let matches = raw.match(regex);
    if (!matches && raw.includes('\\/')) {
      matches = maybeUnescapeSlashes(raw).match(regex);
    }
    if (matches) {
      const filtered = matches
        .map((u) => u.replace(/-\d+x\d+(\.jpe?g)$/i, '$1'))
        .filter((u) => {
          const lower = u.toLowerCase();
          if (lower.includes('logo') || lower.includes('avatar') || lower.includes('icon') || lower.includes('publicidad')) {
            return false;
          }
          return !extraExclude.some((ex) => lower.includes(ex));
        });
      if (filtered.length > 0) return filtered[0];
    }
    return fallback;
  } catch {
    return fallback;
  }
}

async function scrapePerfil(): Promise<ScrapeResult> {
  const baseUrl = 'https://www.perfil.com';
  const indexUrl = `${baseUrl}/edicion-impresa`;
  const wrapProxy = (targetUrl: string) => `/api/tapas/image.jpg?url=${encodeURIComponent(targetUrl)}`;

  try {
    const res = await fetchWithTimeout(indexUrl, {}, 4500);
    if (res.ok) {
      // El enlace al artículo diario "Descargá el diario PERFIL del..." y su portada aparecen cerca del byte ~17 KB
      const html = await readTextLimited(res, 45_000);
      const articleLinkMatch =
        html.match(/href=["'](\/edicion-impresa\/descarga-el-diario-perfil-[^"']+)["']/i) ||
        html.match(/href=["'](\/edicion-impresa\/[^"']*perfil[^"']+)["']/i);

      if (articleLinkMatch && articleLinkMatch[1]) {
        const articleUrl = `${baseUrl}${articleLinkMatch[1]}`;
        const detailRes = await fetchWithTimeout(articleUrl, {}, 4500);
        if (detailRes.ok) {
          // El PDF completo oficial de la edición del día aparece cerca del byte ~222 KB
          const detailHtml = await readTextLimited(detailRes, 250_000);
          const pdfMatch = detailHtml.match(/https:\/\/media\.perfil\.com\/prod\/files\/file\/[^"'\s)(<>\\]+\.pdf/i);
          if (pdfMatch && pdfMatch[0]) {
            return { coverUrl: wrapProxy(pdfMatch[0]), url: articleUrl };
          }
        }
      }

      // Respaldo si la edición del día aún no tiene PDF embebido: portada JPG de mayor resolución en /edicion-impresa
      const portadaMatch = html.match(/https:\/\/media\.perfil\.com\/prod\/images\/(?:featured|hero|embedded_image|topic|bloque)\/([^"'\s)(]+(?:portada|tapa)[^"'\s)(]*)\.(?:webp|jpe?g|png)/i);
      if (portadaMatch && portadaMatch[1]) {
        return `https://media.perfil.com/prod/images/original/${portadaMatch[1]}.jpg`;
      }
    }
  } catch {
    // fallback abajo
  }
  return scrapeKiosko('https://es.kiosko.net/ar/np/ar_perfil.html', 'ar', 'ar_perfil');
}

function buildCronicaDailySlug(offsetDays = 0, prefix: 'tapas-del' | 'las-tapas-del' = 'tapas-del'): string {
  const days = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  const months = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];
  const arMs = Date.now() - 3 * 60 * 60 * 1000 - offsetDays * 24 * 60 * 60 * 1000;
  const d = new Date(arMs);
  const dow = days[d.getUTCDay()];
  const dayNum = d.getUTCDate();
  const monthName = months[d.getUTCMonth()];
  const year = d.getUTCFullYear();
  return `/tapas/${prefix}-${dow}-${dayNum}-de-${monthName}-de-${year}/`;
}

function extractCronicaFullCoverFromDetailHtml(detailHtml: string): string | null {
  // 1. Tapa completa vertical embebida en <figure class="vsmimage"> (~700x823 JPG, ~180 KB, sin recorte)
  const figureMatch =
    detailHtml.match(/<figure[^>]*class=["']vsmimage["'][^>]*>[\s\S]{0,1400}?vsmsrc=["'](\/files\/image\/\d+\/\d+\/[^"']+\.jpe?g[^"']*)["']/i) ||
    detailHtml.match(/vsmsrc=["'](\/files\/image\/\d+\/\d+\/[^"']+_700_\d+!\.jpe?g[^"']*)["']/i);
  if (figureMatch && figureMatch[1]) {
    const relPath = figureMatch[1].replace(/&amp;/gi, '&');
    return `https://i1.cronica.com.ar${relPath}`;
  }

  // 2. Respaldo: imagen vertical completa en JSON-LD (servida desde CDN i1 para evitar 403/timeout)
  const jsonLdImg = detailHtml.match(/"image"\s*:\s*"(https:\/\/www\.cronica\.com\.ar\/files\/image\/\d+\/\d+\/[^"'\s)(_]+\.jpe?g)"/i);
  if (jsonLdImg && jsonLdImg[1]) {
    const i1Url = jsonLdImg[1].replace('https://www.cronica.com.ar', 'https://i1.cronica.com.ar');
    return `/api/tapas/image.jpg?url=${encodeURIComponent(i1Url)}`;
  }

  return null;
}

async function scrapeCronica(): Promise<ScrapeResult> {
  const baseUrl = 'https://www.cronica.com.ar';

  const tryDetailPage = async (pathOrUrl: string): Promise<{ coverUrl: string; url: string } | null> => {
    const detailUrl = pathOrUrl.startsWith('http') ? pathOrUrl : `${baseUrl}${pathOrUrl}`;
    try {
      const detailRes = await fetchWithTimeout(detailUrl, {}, 4500);
      if (!detailRes.ok) return null;
      // El <figure class="vsmimage"> con la tapa vertical completa (700x823) aparece cerca del byte ~225 KB
      const detailHtml = await readTextLimited(detailRes, 250_000);
      const coverUrl = extractCronicaFullCoverFromDetailHtml(detailHtml);
      if (coverUrl) {
        return { coverUrl, url: detailUrl };
      }
    } catch {
      // probar siguiente ruta
    }
    return null;
  };

  try {
    // 1. Ir directo a la URL diaria completa del día de hoy (evita el recorte de /tapas/ y ahorra 1 fetch)
    const todayDirect = await tryDetailPage(buildCronicaDailySlug(0, 'tapas-del'));
    if (todayDirect) return todayDirect;

    // 2. Si hoy usa el prefijo "las-tapas-del-..." o slug distinto (o aún no salió la edición de hoy), leer índice /tapas/
    const res = await fetchWithTimeout(`${baseUrl}/tapas/`, {}, 4500);
    if (res.ok) {
      const html = await readTextLimited(res, 240_000);
      const linkMatch = html.match(/href=["'](\/tapas\/(?:las-)?tapas-del-[^"']+)["']/i);
      if (linkMatch && linkMatch[1]) {
        const fromIndex = await tryDetailPage(linkMatch[1]);
        if (fromIndex) return fromIndex;
      }
    }

    // 3. Respaldo directo al día anterior si aún no publicó hoy
    const yesterdayDirect = await tryDetailPage(buildCronicaDailySlug(1, 'tapas-del'));
    if (yesterdayDirect) return yesterdayDirect;
  } catch {
    // fallback abajo
  }

  return scrapeKiosko('https://es.kiosko.net/ar/np/ar_cronica.html', 'ar', 'ar_cronica');
}

async function scrapeElLiberal(): Promise<string> {
  try {
    const res = await fetchWithTimeout('https://www.elliberal.com.ar/EdicionImpresa/', {}, 4500);
    if (res.ok) {
      const html = await readTextLimited(res, 240_000);
      const baseMatch = html.match(/"nameBase"\s*:\s*"([^"]+)"/i);
      if (baseMatch && baseMatch[1]) {
        const rawJpgUrl = `https://www.elliberal.com.ar/EdicionImpresa/page?p=${encodeURIComponent(baseMatch[1])}1&pr=0`;
        return `/api/tapas/image.jpg?url=${encodeURIComponent(rawJpgUrl)}`;
      }
    }
  } catch {
    // fallback below
  }
  return getKioskoUrl('ar', 'ar_liberal');
}

function getElTerritorioCoverUrl(): string {
  const days = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
  const arDate = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const code = days[arDate.getUTCDay()] || 'lun';
  return `https://cdn.elterritorio.com.ar/tapa/${code}/tapat.jpg`;
}

async function scrapeLaOpinionRafaela(): Promise<string> {
  const baseUrl = 'https://diariolaopinion.com.ar';
  const fallback = 'https://diariolaopinion.com.ar/galeria/sitio/laopinion-redes.png';
  try {
    const res = await fetchWithTimeout(`${baseUrl}/edicion-impresa`, {}, 4000);
    if (res.ok) {
      const html = await readTextLimited(res, 140_000);
      const linkMatch = html.match(/href=["'](\/edicion-impresa\/\d+-\d+\.htm)["']/i);
      if (linkMatch) {
        const detailRes = await fetchWithTimeout(`${baseUrl}${linkMatch[1]}`, {}, 4000);
        if (detailRes.ok) {
          const detailHtml = await readTextLimited(detailRes, 140_000);
          const imgMatch = detailHtml.match(/https?:\/\/diariolaopinion\.com\.ar\/galeria\/fotos\/\d{4}\/\d{2}\/\d{2}\/(?:o|e|m)_[^"'\s)(]+\.(?:jpe?g|webp|png)/i);
          if (imgMatch) return imgMatch[0].replace(/\/m_/, '/o_');
        }
      }
    }
  } catch {
    // fallback
  }
  return fallback;
}

async function scrapePublicaLa(storeUrl: string, fallback: string): Promise<string> {
  try {
    const res = await fetchWithTimeout(storeUrl, {}, 4000);
    if (res.ok) {
      const html = await readTextLimited(res, 180_000);
      const match = html.match(/https:\/\/storage-aws-production\.publica\.la\/[^"'\s)(]+_cover\.(?:jpe?g|webp|png)/i);
      if (match) return match[0];
    }
  } catch {
    // fallback
  }
  return fallback;
}

async function scrapeLaVoz(): Promise<string> {
  const wrapProxy = (imgUrl: string) => `/api/tapas/image.jpg?url=${encodeURIComponent(imgUrl)}`;
  try {
    const res = await fetchWithTimeout('https://servicios.lavoz.com.ar/edicion-impresa', {}, 4500);
    if (res.ok) {
      // El <amp-img> con la tapa oficial de PressReader (i.prcdn.co) aparece cerca del byte ~51 KB
      const html = await readTextLimited(res, 75_000);
      const match = html.match(/https:\/\/i\.prcdn\.co\/pressdisplay\/docserver\/getimage\.aspx\?[^"'\s<>]+/i);
      if (match && match[0]) {
        const cleanUrl = match[0]
          .replace(/&amp;/gi, '&')
          .replace(/scale=\d+/i, 'scale=100');
        return wrapProxy(cleanUrl);
      }
    }
  } catch {
    // fallback a Kiosko abajo
  }
  return scrapeKiosko('https://es.kiosko.net/ar/np/ar_voz_interior.html', 'ar', 'ar_voz_interior');
}

async function scrapeNuevaRioja(): Promise<string> {
  try {
    const res = await fetchWithTimeout('https://nuevarioja.com.ar/edicion-impresa', {}, 4000);
    if (res.ok) {
      const html = await readTextLimited(res, 160_000);
      const match = html.match(/https:\/\/nuevarioja\.com\.ar\/galeria\/fotos-tapas\/\d{4}\/\d{2}\/\d{2}\/[^"'\s)(]+\.(?:webp|jpe?g|png)/i);
      if (match) return match[0];
    }
  } catch {
    // fallback
  }
  return getKioskoUrl('ar', 'nueva_rioja');
}

async function scrapeElDiarioCba(): Promise<string> {
  const { YYYY, MM, DD } = getArgentinaDateParts();
  const fallback = `https://assets.eldiariocba.com.ar/edicion-impresa/1/el-diario-${YYYY}-${MM}-${DD}.webp`;
  try {
    const res = await fetchWithTimeout('https://www.eldiariocba.com.ar/', {}, 4000);
    if (res.ok) {
      const html = await readTextLimited(res, 160_000);
      const match = html.match(/https:\/\/assets\.eldiariocba\.com\.ar\/edicion-impresa\/\d+\/el-diario-[^"'\s)(]+\.(?:webp|jpe?g|png)/i);
      if (match) return match[0];
    }
  } catch {
    // fallback
  }
  return fallback;
}

async function scrapeElIndependiente(): Promise<string> {
  const fallback = 'https://elindependiente.com.ar/elindependiente/1.0/img/518886175.jpg';
  try {
    const res = await fetchWithTimeout('https://elindependiente.com.ar/edicionpapel/', {}, 4000);
    if (res.ok) {
      const html = await readTextLimited(res, 140_000);
      const match = html.match(/\.\.\/elindependiente\/1\.0\/img\/(\d+\.(?:jpe?g|webp|png))/i);
      if (match) return `https://elindependiente.com.ar/elindependiente/1.0/img/${match[1]}`;
    }
  } catch {
    // fallback
  }
  return fallback;
}

async function scrapeDiario2001(): Promise<string> {
  try {
    const res = await fetchWithTimeout('https://2001online.com/', {}, 4500);
    if (res.ok) {
      // El bloque <div class="revista_main"> con la portada del día está en los primeros ~40 KB
      const html = await readTextLimited(res, 65_000);
      const portadaMatch =
        html.match(/class=["']revista_main["'][\s\S]{0,600}?src=["'](https:\/\/pxcdn\.2001online\.com\/[^"']+\.(?:jpe?g|webp|png)(?:\?[^"']*)?)["']/i) ||
        html.match(/alt=["']Imagen portada["'][\s\S]{0,200}?src=["'](https:\/\/pxcdn\.2001online\.com\/[^"']+\.(?:jpe?g|webp|png)(?:\?[^"']*)?)["']/i) ||
        html.match(/href=["'](https:\/\/pxcdn\.2001online\.com\/[^"']+\.jpe?g)["'][^>]*rel=["']galleryDiarios["']/i);
      if (portadaMatch && portadaMatch[1]) {
        // Quitar ?cw=600 para obtener el JPG original en resolución completa
        return portadaMatch[1].replace(/\?.*$/, '');
      }
    }
  } catch {
    // fallback a Kiosko abajo
  }
  return scrapeKiosko('https://es.kiosko.net/ve/np/ve_2001.html', 've', 've_2001');
}

async function scrapeElDiaBolivia(): Promise<string> {
  const fallback = 'https://eldia.com.bo/sites/default/assets/img/edicion-pdf.png';
  try {
    const res = await fetchWithTimeout('https://eldia.com.bo/edicion-pdf', {}, 4500);
    if (res.ok) {
      const html = await readTextLimited(res, 40_000);
      const pdfMatch = html.match(/https:\/\/eldia\.com\.bo\/files\/docs\/[a-z0-9_-]+\.pdf/i);
      if (pdfMatch && pdfMatch[0]) {
        return `/api/tapas/image.jpg?url=${encodeURIComponent(pdfMatch[0])}`;
      }
    }
  } catch {
    // fallback below
  }
  return fallback;
}

async function scrapePagina12(): Promise<string> {
  try {
    const query = encodeURIComponent(JSON.stringify({ uri: '/edicion-impresa/', 'arc-site': 'pagina12' }));
    const filter = encodeURIComponent('{publishDate,images{url,width,height,additional_properties{originalName,originalUrl,keywords}}}');
    const apiUrl = `https://www.pagina12.com.ar/pf/api/v3/content/fetch/p12-print-edition?query=${query}&filter=${filter}`;
    const res = await fetchWithTimeout(apiUrl, { headers: { Accept: 'application/json' } }, 4000);
    if (res.ok) {
      const data = await res.json();
      const images: any[] = Array.isArray(data?.images) ? data.images : [];
      const getUrl = (im: any) => im?.additional_properties?.originalUrl || im?.url || '';
      const getName = (im: any) => String(im?.additional_properties?.originalName || '').toLowerCase();
      const getKw = (im: any) => (Array.isArray(im?.additional_properties?.keywords) ? im.additional_properties.keywords.join(' ').toLowerCase() : '');

      // 1. Priorizar portada nacional principal (originalName = nacional.jpg / tapa nacional)
      const nationalCover = images.find((im) => {
        const name = getName(im);
        const kw = getKw(im);
        return (
          /nacional/.test(name) &&
          !/rosario|bue|cultura|radar|cash|soy|las12/.test(name) &&
          !/rosario12/.test(kw) &&
          getUrl(im)
        );
      });
      if (nationalCover) return getUrl(nationalCover);

      // 2. Fallback: primera imagen vertical de alta resolución que no sea suplemento/dibujo
      const portraitCover = images.find((im) => {
        const name = getName(im);
        const kw = getKw(im);
        const w = Number(im?.width) || 0;
        const h = Number(im?.height) || 0;
        return (
          w >= 600 &&
          h > w * 1.15 &&
          !/rosario|bue|cultura|di\d+|radar|cash|soy|las12/.test(name) &&
          !/rosario12/.test(kw) &&
          getUrl(im)
        );
      });
      if (portraitCover) return getUrl(portraitCover);
    }
  } catch {
    // fallback a Kiosko abajo
  }
  return scrapeKiosko('https://es.kiosko.net/ar/np/ar_pagina12.html', 'ar', 'ar_pagina12');
}

function buildSourcesDef(): Record<TapasCategory, SourceDef[]> {
  return {
    // Internacionales: 100% deterministic Kiosko URLs (0 Worker HTTP fetches, <0.1 ms CPU)
    internacionales: [
      { id: 'abc', name: 'ABC', countryOrRegion: 'España', url: 'https://es.kiosko.net/es/np/abc.html', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('es', 'abc')) },
      { id: 'wsj', name: 'The Wall Street Journal', countryOrRegion: 'Estados Unidos', url: 'https://es.kiosko.net/us/np/wsj.html', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('us', 'wsj')) },
      { id: 'mercurio', name: 'El Mercurio', countryOrRegion: 'Chile', url: 'https://es.kiosko.net/cl/np/cl_mercurio.html', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('cl', 'cl_mercurio')) },
      { id: 've_2001', name: '2001', countryOrRegion: 'Venezuela', url: 'https://2001online.com/', chunk: 1, scraper: () => scrapeDiario2001() },
      { id: 'nacion_br', name: 'La Nación', countryOrRegion: 'Brasil', url: 'https://es.kiosko.net/py/np/nacion.html', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('py', 'nacion')) },
      { id: 'elpais_uy', name: 'El País', countryOrRegion: 'Uruguay', url: 'https://es.kiosko.net/uy/np/uy_elpais.html', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('uy', 'uy_elpais')) },
      { id: 'eldia_bo', name: 'El Día', countryOrRegion: 'Bolivia', url: 'https://eldia.com.bo/edicion-pdf', chunk: 1, scraper: () => scrapeElDiaBolivia() },
      { id: 'nacion_py', name: 'La Nación', countryOrRegion: 'Paraguay', url: 'https://es.kiosko.net/py/np/nacion.html', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('py', 'nacion')) },
    ],
    // Nacionales: chunk 0 = 12 instant zero-fetch covers; chunks 1..4 = max 3-4 lightweight scrapes each
    nacionales: [
      { id: 'clarin', name: 'Clarín', countryOrRegion: 'Argentina', url: 'https://es.kiosko.net/ar/np/ar_clarin.html', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('ar', 'ar_clarin')) },
      { id: 'lanacion_ar', name: 'La Nación', countryOrRegion: 'Argentina', url: 'https://es.kiosko.net/ar/np/nacion.html', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('ar', 'nacion')) },
      { id: 'pagina12', name: 'Página 12', countryOrRegion: 'Argentina', url: 'https://www.pagina12.com.ar/edicion-impresa/', chunk: 1, scraper: () => scrapePagina12() },
      { id: 'perfil', name: 'Perfil', countryOrRegion: 'Argentina', url: 'https://www.perfil.com/edicion-impresa', chunk: 1, scraper: () => scrapePerfil() },
      { id: 'cronica', name: 'Crónica', countryOrRegion: 'Argentina', url: 'https://www.cronica.com.ar/tapas/', chunk: 1, scraper: () => scrapeCronica() },
      { id: 'bae', name: 'BAE Negocios', countryOrRegion: 'Argentina', url: 'https://www.baenegocios.com/tapasbae/', chunk: 1, scraper: () => scrapeBae() },
      { id: 'ambito', name: 'Ámbito Financiero', countryOrRegion: 'Argentina', url: 'https://es.kiosko.net/ar/np/ar_ambito.html', chunk: 3, scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_ambito.html', 'ar', 'ar_ambito', 'https://img.kiosko.net/2023/05/22/ar/ar_ambito.750.jpg') },
      { id: 'cronista', name: 'El Cronista', countryOrRegion: 'Argentina', url: 'https://es.kiosko.net/ar/np/ar_cronista.html', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('ar', 'ar_cronista')) },
      { id: 'lavoz', name: 'La Voz del Interior', countryOrRegion: 'Córdoba', url: 'https://www.lavoz.com.ar/', chunk: 3, scraper: () => scrapeLaVoz() },
      { id: 'lacapital_rosario', name: 'La Capital', countryOrRegion: 'Rosario', url: 'https://www.lacapital.com.ar/', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('ar', 'ar_capital_rosario')) },
      { id: 'eldia', name: 'El Día', countryOrRegion: 'La Plata', url: 'https://www.eldia.com/', chunk: 2, scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_eldia.html', 'ar', 'ar_eldia') },
      { id: 'lagaceta', name: 'La Gaceta', countryOrRegion: 'Tucumán', url: 'https://www.lagaceta.com.ar/', chunk: 2, scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_gaceta.html', 'ar', 'ar_gaceta') },
      { id: 'rionegro', name: 'Diario Río Negro', countryOrRegion: 'Río Negro', url: 'https://www.rionegro.com.ar/edicion-impresa/', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('ar', 'ar_rio_negro')) },
      { id: 'lacapital_mdp', name: 'La Capital MdP', countryOrRegion: 'Mar del Plata', url: 'https://www.lacapitalmdp.com/tapa-de-hoy/', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('ar', 'la_capital')) },
      { id: 'elliberal', name: 'El Liberal', countryOrRegion: 'Santiago del Estero', url: 'https://www.elliberal.com.ar/EdicionImpresa/', chunk: 2, scraper: () => scrapeElLiberal() },
      { id: 'ellitoral', name: 'El Litoral', countryOrRegion: 'Corrientes', url: 'https://www.ellitoral.com.ar/', chunk: 2, scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_litoral.html', 'ar', 'ar_litoral') },
      { id: 'elterritorio', name: 'El Territorio', countryOrRegion: 'Misiones', url: 'https://www.elterritorio.com.ar/', chunk: 0, scraper: () => Promise.resolve(getElTerritorioCoverUrl()) },
      { id: 'laopinion_rafaela', name: 'La Opinión', countryOrRegion: 'Rafaela', url: 'https://diariolaopinion.com.ar/edicion-impresa', chunk: 3, scraper: () => scrapeLaOpinionRafaela() },
      { id: 'democracia', name: 'Diario Democracia', countryOrRegion: 'Junín', url: 'https://www.diariodemocracia.com/', chunk: 3, scraper: () => scrapePublicaLa('https://digital.diariodemocracia.com/', 'https://digital.diariodemocracia.com/images/stores-badges/google-play-badge_es.png') },
      { id: 'nuevarioja', name: 'Nueva Rioja', countryOrRegion: 'La Rioja', url: 'https://nuevarioja.com.ar/edicion-impresa', chunk: 4, scraper: () => scrapeNuevaRioja() },
      { id: 'eldiariocba', name: 'El Diario del Centro', countryOrRegion: 'Villa María', url: 'https://www.eldiariocba.com.ar/', chunk: 4, scraper: () => scrapeElDiarioCba() },
      { id: 'elindependiente', name: 'El Independiente', countryOrRegion: 'La Rioja', url: 'https://elindependiente.com.ar/edicionpapel/', chunk: 4, scraper: () => scrapeElIndependiente() },
      { id: 'eleconomista', name: 'El Economista', countryOrRegion: 'Argentina', url: 'https://eleconomista.com.ar/', chunk: 4, scraper: () => scrapePublicaLa('https://digital.eleconomista.com.ar/', 'https://assets-cf-production.publica.la/eleconomista/logo/logo.png') },
      { id: 'elchubut', name: 'El Chubut', countryOrRegion: 'Chubut', url: 'https://www.elchubut.com.ar/ediciones-anteriores', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('ar', 'ar_chubut')) },
      { id: 'manana_formosa', name: 'La Mañana', countryOrRegion: 'Formosa', url: 'https://es.kiosko.net/ar/np/manana_formosa.html', chunk: 0, scraper: () => Promise.resolve(getKioskoUrl('ar', 'manana_formosa')) },
    ],
    // Provinciales TDF: split into 2 small chunks (3 + 2 scrapes)
    provinciales: [
      {
        id: 'tiempofueguino',
        name: 'Tiempo Fueguino',
        countryOrRegion: 'Tierra del Fuego',
        url: 'https://www.tiempofueguino.com/portadas/',
        chunk: 1,
        scraper: () =>
          scrapeWpCover(
            'https://www.tiempofueguino.com/portadas/',
            /https:\/\/www\.tiempofueguino\.com\/wp-content\/uploads\/\d{4}\/\d{2}\/[^"'\s)(]+\.jpe?g/gi,
            'https://www.tiempofueguino.com/wp-content/uploads/logo2_520_90.png'
          ),
      },
      {
        id: 'prensa',
        name: 'Diario Prensa',
        countryOrRegion: 'Tierra del Fuego',
        url: 'https://www.diarioprensa.com.ar/category/en-papel/',
        chunk: 1,
        scraper: () =>
          scrapeWpCover(
            'https://www.diarioprensa.com.ar/category/en-papel/',
            /https:\/\/www\.diarioprensa\.com\.ar\/wp-content\/uploads\/\d{4}\/\d{2}\/[^"'\s)(]+\.jpe?g/gi,
            'https://www.diarioprensa.com.ar/wp-content/uploads/2017/05/logo.png'
          ),
      },
      {
        id: 'findelmundo',
        name: 'El Diario del Fin del Mundo',
        countryOrRegion: 'Tierra del Fuego',
        url: 'https://www.eldiariodelfindelmundo.com/ediciones/',
        chunk: 1,
        scraper: () =>
          scrapeWpCover(
            'https://www.eldiariodelfindelmundo.com/ediciones/',
            /https:\/\/www\.eldiariodelfindelmundo\.com\/uploads\/imagenes\/repositorio\/\d{4}\/\d{2}\/\d{2}\/[^"'\s)(]+\.jpe?g/gi,
            'https://www.eldiariodelfindelmundo.com/img/logo.png'
          ),
      },
      {
        id: 'provincia23',
        name: 'Provincia 23',
        countryOrRegion: 'Tierra del Fuego',
        url: 'https://www.provincia23.com.ar/diario-papel/',
        chunk: 2,
        scraper: () =>
          scrapeWpCover(
            'https://www.provincia23.com.ar/diario-papel/',
            /https:\/\/www\.provincia23\.com\.ar\/wp-content\/uploads\/\d{4}\/\d{2}\/[^"'\s)(]+\.jpe?g/gi,
            'https://www.provincia23.com.ar/wp-content/uploads/2016/09/logo-provincia-23-footer.png',
            ['fondo', 'scaled']
          ),
      },
      {
        id: 'surenio',
        name: 'El Sureño',
        countryOrRegion: 'Tierra del Fuego',
        url: 'https://www.surenio.com.ar/categorias/tapa/',
        chunk: 2,
        scraper: () =>
          scrapeWpCover(
            'https://www.surenio.com.ar/categorias/tapa/',
            /https?:\/\/[^"'\s)(]+\/wp-content\/uploads\/\d{4}\/\d{2}\/[^"'\s)(]+\.jpe?g/gi,
            'https://www.surenio.com.ar/wp-content/uploads/2020/09/logo-el-sureno-footer.png'
          ),
      },
    ],
  };
}

async function resolveItem(category: TapasCategory, item: SourceDef, order: number, formattedDate: string): Promise<TapasItem> {
  const now = Date.now();
  if (item.chunk > 0) {
    const cached = coverCache.get(item.id);
    if (cached && now - cached.ts < CACHE_TTL_MS) {
      return {
        id: item.id,
        name: item.name,
        category,
        url: cached.url || item.url,
        coverUrl: cached.coverUrl,
        countryOrRegion: item.countryOrRegion,
        date: formattedDate,
        order,
      };
    }
  }

  const scraped = await item.scraper();
  const coverUrl = typeof scraped === 'string' ? scraped : scraped.coverUrl;
  const resolvedUrl = typeof scraped === 'string' ? item.url : scraped.url || item.url;
  if (item.chunk > 0) {
    coverCache.set(item.id, { coverUrl, url: resolvedUrl, ts: now });
  }
  return {
    id: item.id,
    name: item.name,
    category,
    url: resolvedUrl,
    coverUrl,
    countryOrRegion: item.countryOrRegion,
    date: formattedDate,
    order,
  };
}

export async function GET(request: Request) {
  const { formatted } = getArgentinaDateParts();
  const sourcesDef = buildSourcesDef();

  try {
    const { searchParams } = new URL(request.url);
    const categoryParam = searchParams.get('category') as TapasCategory | null;
    const chunkParam = searchParams.get('chunk');
    const chunkFilter = chunkParam !== null ? Number(chunkParam) : null;

    // Targeted category + optional chunk mode (keeps every Worker request < 3 ms CPU)
    if (categoryParam && categoryParam in sourcesDef) {
      const list = sourcesDef[categoryParam];
      const selected = list
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => (chunkFilter !== null && !Number.isNaN(chunkFilter) ? item.chunk === chunkFilter : true));

      const settled = await Promise.allSettled(
        selected.map(({ item, idx }) => resolveItem(categoryParam, item, idx, formatted))
      );

      const items = settled
        .filter((r): r is PromiseFulfilledResult<TapasItem> => r.status === 'fulfilled')
        .map((r) => r.value);

      const response = NextResponse.json({
        category: categoryParam,
        chunk: chunkFilter,
        items,
      });
      response.headers.set('Access-Control-Allow-Origin', '*');
      response.headers.set('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
      return response;
    }

    // Legacy no-param call: return only instant chunk-0 items + cached items (0 scraping, never Error 1102)
    const responseData: Record<TapasCategory, TapasItem[]> = {
      internacionales: [],
      nacionales: [],
      provinciales: [],
    };

    for (const category of ['internacionales', 'nacionales', 'provinciales'] as TapasCategory[]) {
      const list = sourcesDef[category];
      for (let idx = 0; idx < list.length; idx++) {
        const item = list[idx];
        if (item.chunk === 0) {
          responseData[category].push(await resolveItem(category, item, idx, formatted));
        } else {
          const cached = coverCache.get(item.id);
          if (cached) {
            responseData[category].push({
              id: item.id,
              name: item.name,
              category,
              url: cached.url || item.url,
              coverUrl: cached.coverUrl,
              countryOrRegion: item.countryOrRegion,
              date: formatted,
              order: idx,
            });
          }
        }
      }
    }

    const response = NextResponse.json(responseData);
    response.headers.set('Access-Control-Allow-Origin', '*');
    response.headers.set('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
    return response;
  } catch (error) {
    console.error('Error fetching tapas:', error);
    const errorResponse = NextResponse.json({ error: (error as Error).message }, { status: 500 });
    errorResponse.headers.set('Access-Control-Allow-Origin', '*');
    return errorResponse;
  }
}
