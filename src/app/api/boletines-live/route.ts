import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export type OfficialPublisherId =
  | 'silp'
  | 'provincia'
  | 'legislativo'
  | 'ushuaia'
  | 'riogrande'
  | 'tolhuin';

export interface LiveBulletinPublication {
  id: string;
  publisher: OfficialPublisherId;
  publisherName: string;
  number: string;
  title: string;
  summary?: string;
  date: string;       // YYYY-MM-DD o etiqueta legible
  isoDate?: string;   // ISO para contador relativo ("45m", "2d")
  url: string;
  portalUrl: string;
  isPdf: boolean;
  driveFileId?: string;
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos
const publisherCache = new Map<
  OfficialPublisherId,
  { at: number; items: LiveBulletinPublication[] }
>();

function decodeHtml(str: string): string {
  return (str || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/gi, '"')
    .replace(/&#8216;|&#8217;|&lsquo;|&rsquo;/gi, "'")
    .replace(/&#8211;|&#8212;|&ndash;|&mdash;/gi, '—')
    .replace(/&oacute;/gi, 'ó')
    .replace(/&aacute;/gi, 'á')
    .replace(/&eacute;/gi, 'é')
    .replace(/&iacute;/gi, 'í')
    .replace(/&uacute;/gi, 'ú')
    .replace(/&ntilde;/gi, 'ñ')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchText(url: string, timeoutMs = 6500): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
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

function parseDriveEmbeddedEntries(html: string): Array<{ id: string; title: string; mod: string }> {
  const regex =
    /id=["']entry-([^"']+)["'][\s\S]{0,600}?flip-entry-title[^>]*>([^<]+)<[\s\S]{0,180}?flip-entry-last-modified[^>]*>(?:<div>)?([^<]*)</gi;
  const out: Array<{ id: string; title: string; mod: string }> = [];
  for (const m of html.matchAll(regex)) {
    out.push({ id: m[1].trim(), title: decodeHtml(m[2]), mod: decodeHtml(m[3]) });
  }
  return out;
}

function parseDriveModDate(mod: string, fallbackYear: string): { date: string; isoDate?: string } {
  const clean = (mod || '').trim();
  if (!clean) return { date: fallbackYear };
  // Ej: "Dec 21" o "12/21/26"
  const parsed = new Date(`${clean} ${fallbackYear}`);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return { date: `${y}-${m}-${d}`, isoDate: parsed.toISOString() };
  }
  const direct = new Date(clean);
  if (!isNaN(direct.getTime())) {
    const y = direct.getFullYear();
    const m = String(direct.getMonth() + 1).padStart(2, '0');
    const d = String(direct.getDate()).padStart(2, '0');
    return { date: `${y}-${m}-${d}`, isoDate: direct.toISOString() };
  }
  return { date: clean };
}

// 1. PROVINCIA — Gobierno de TDF (Google Drive oficial del Boletín Oficial)
async function fetchProvinciaLive(): Promise<LiveBulletinPublication[]> {
  const rootId = '12GrKybtm4cWyS6Ib_DnbwKAQ6JvQHCU6';
  const year2026Id = '1i-jIuX-OE0-vu54vz-xfaVzGDR0_sVhD';
  const portalUrl = `https://drive.google.com/drive/folders/${rootId}?usp=sharing`;
  try {
    const hMonths = await fetchText(`https://drive.google.com/embeddedfolderview?id=${year2026Id}#list`, 5000);
    if (!hMonths) return [];
    const months = parseDriveEmbeddedEntries(hMonths.slice(0, 60000))
      .filter((e) => /^\d{2}\s*-/.test(e.title))
      .sort((a, b) => parseInt(b.title, 10) - parseInt(a.title, 10));
    const latestMonth = months[0];
    if (!latestMonth) return [];

    const hFiles = await fetchText(`https://drive.google.com/embeddedfolderview?id=${latestMonth.id}#list`, 5000);
    if (!hFiles) return [];
    const files = parseDriveEmbeddedEntries(hFiles.slice(0, 70000)).filter((f) => /B\.?\s*O\.?|\d{4}/i.test(f.title));

    files.sort((a, b) => {
      const na = parseInt(a.title.match(/\d{3,5}/)?.[0] || '0', 10);
      const nb = parseInt(b.title.match(/\d{3,5}/)?.[0] || '0', 10);
      return nb - na;
    });

    const yearStr = '2026';
    return files.slice(0, 8).map((f) => {
      const cleanName = f.title.replace(/\.pdf$/i, '').trim();
      const boNum = cleanName.match(/\d{3,5}/)?.[0];
      const { date, isoDate } = parseDriveModDate(f.mod, yearStr);
      return {
        id: `live-prov-${f.id}`,
        publisher: 'provincia',
        publisherName: 'Gobierno de Tierra del Fuego',
        number: boNum ? `Boletín N° ${boNum}` : cleanName,
        title: `Boletín Oficial de Tierra del Fuego — ${cleanName} (${latestMonth.title} ${yearStr})`,
        summary: `Edición oficial digital publicada en el repositorio provincial (${latestMonth.title} ${yearStr}).`,
        date,
        isoDate,
        url: `https://drive.google.com/file/d/${f.id}/view?usp=sharing`,
        portalUrl,
        isPdf: true,
        driveFileId: f.id,
      };
    });
  } catch (err) {
    console.warn('Error scraping Provincia Boletín:', (err as Error).message);
    return [];
  }
}

// 2. USHUAIA — Municipalidad de Ushuaia (https://www.ushuaia.gob.ar/boletin-oficial)
async function fetchUshuaiaLive(): Promise<LiveBulletinPublication[]> {
  const portalUrl = 'https://www.ushuaia.gob.ar/boletin-oficial';
  try {
    const html = await fetchText(portalUrl);
    if (!html) return [];

    const matches = [
      ...html.matchAll(
        /href=["'](\/documento\/[^"']+\.pdf)["'][^>]*>([\s\S]{0,220}?)<\/a>/gi
      ),
    ];

    const seen = new Set<string>();
    const items: LiveBulletinPublication[] = [];

    for (const m of matches) {
      if (items.length >= 8) break;
      const relPath = m[1];
      if (seen.has(relPath)) continue;
      seen.add(relPath);

      const text = decodeHtml(m[2]);
      const numMatch = text.match(/N[°º]?\s*(\d+)/i) || relPath.match(/\/(\d+)\.pdf$/i);
      const dateMatch = text.match(/(\d{2})-(\d{2})-(\d{4})/);
      const num = numMatch ? numMatch[1] : 'Último';

      let date = 'Reciente';
      let isoDate: string | undefined;
      if (dateMatch) {
        const [, dd, mm, yyyy] = dateMatch;
        date = `${yyyy}-${mm}-${dd}`;
        const parsed = new Date(`${yyyy}-${mm}-${dd}T12:00:00-03:00`);
        if (!isNaN(parsed.getTime())) isoDate = parsed.toISOString();
      }

      items.push({
        id: `live-ush-${num}-${relPath.slice(11, 22)}`,
        publisher: 'ushuaia',
        publisherName: 'Municipalidad de Ushuaia',
        number: `Boletín N° ${num}`,
        title: `Boletín Oficial Municipal de Ushuaia N° ${num} (${dateMatch ? `${dateMatch[1]}/${dateMatch[2]}/${dateMatch[3]}` : 'Edición vigente'})`,
        summary: 'Ordenanzas del Concejo Deliberante, decretos del Ejecutivo y resoluciones oficiales de Ushuaia.',
        date,
        isoDate,
        url: `https://www.ushuaia.gob.ar${relPath}`,
        portalUrl,
        isPdf: true,
      });
    }

    return items;
  } catch (err) {
    console.warn('Error scraping Ushuaia Boletín:', (err as Error).message);
    return [];
  }
}

// 3. RÍO GRANDE — Municipalidad de Río Grande
async function fetchRioGrandeLive(): Promise<LiveBulletinPublication[]> {
  const year = new Date().getFullYear();
  const portalUrl = `https://www.riogrande.gob.ar/municipio/transparencia/boletin-oficial/?mrgd_4d3994=${year}`;
  try {
    const html = await fetchText(portalUrl);
    if (!html) return [];

    const pdfUrls = [
      ...new Set(
        [...html.matchAll(/href=["'](https?:\/\/www\.riogrande\.gob\.ar\/wp-content\/uploads\/[^"']+\.pdf[^"']*)["']/gi)].map(
          (m) => m[1]
        )
      ),
    ];

    const parsed = pdfUrls
      .map((u) => {
        const decoded = decodeURIComponent(u.split('/').pop() || '');
        const num = parseInt(decoded.match(/(\d{2,5})/)?.[1] || '0', 10);
        return { url: u, fileName: decoded.replace(/\.pdf$/i, ''), num };
      })
      .sort((a, b) => b.num - a.num);

    return parsed.slice(0, 8).map((p) => ({
      id: `live-rg-${p.num || p.fileName}`,
      publisher: 'riogrande',
      publisherName: 'Municipalidad de Río Grande',
      number: p.num ? `BOM N° ${p.num}` : p.fileName,
      title: `Boletín Oficial Municipal de Río Grande — ${p.fileName} (${year})`,
      summary: 'Decretos municipales, ordenanzas fiscales, licitaciones y disposiciones oficiales de Río Grande.',
      date: `${year}`,
      url: p.url,
      portalUrl,
      isPdf: true,
    }));
  } catch (err) {
    console.warn('Error scraping Río Grande Boletín:', (err as Error).message);
    return [];
  }
}

// 4. TOLHUIN — Municipalidad de Tolhuin
async function fetchTolhuinLive(): Promise<LiveBulletinPublication[]> {
  const portalUrl = 'https://tolhuin.gob.ar/boletin-oficial/';
  try {
    const html = await fetchText(portalUrl);
    if (!html) return [];

    const pdfUrls = [
      ...new Set(
        [...html.matchAll(/href=["'](https?:\/\/tolhuin\.gob\.ar\/wp-content\/uploads\/[^"']*Boletin[^"']*\.pdf)["']/gi)].map(
          (m) => m[1]
        )
      ),
    ];

    return pdfUrls.slice(0, 8).map((u, idx) => {
      const rawName = decodeURIComponent(u.split('/').pop() || '').replace(/\.pdf$/i, '');
      const pretty = rawName.replace(/[-_]+/g, ' ').trim();
      const numMatch = pretty.match(/Boletin(?:\s+Oficial)?\s*(\d+)(?:\s+(\d{4}))?/i);
      const ymMatch = u.match(/\/uploads\/(\d{4})\/(\d{2})\//);
      const date = ymMatch ? `${ymMatch[1]}-${ymMatch[2]}` : '2026';
      const isoDate = ymMatch ? new Date(`${ymMatch[1]}-${ymMatch[2]}-01T12:00:00-03:00`).toISOString() : undefined;

      return {
        id: `live-tol-${idx}-${numMatch?.[1] || idx}`,
        publisher: 'tolhuin',
        publisherName: 'Municipalidad de Tolhuin',
        number: numMatch ? `Boletín N° ${numMatch[1]}` : 'Boletín Oficial',
        title: pretty,
        summary: 'Boletín Oficial, decretos ejecutivos y resoluciones administrativas del Municipio de Tolhuin.',
        date,
        isoDate,
        url: u,
        portalUrl,
        isPdf: true,
      };
    });
  } catch (err) {
    console.warn('Error scraping Tolhuin Boletín:', (err as Error).message);
    return [];
  }
}

// 5. LEGISLATURA PROVINCIAL — https://www.legistdf.gob.ar/index.php/feed/
async function fetchLegislativoLive(): Promise<LiveBulletinPublication[]> {
  const portalUrl = 'https://www.legistdf.gob.ar/';
  try {
    const xml = await fetchText('https://www.legistdf.gob.ar/index.php/feed/');
    if (!xml) return [];

    const items: LiveBulletinPublication[] = [];
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
      if (items.length >= 8) break;
      const block = m[1];
      const title = decodeHtml(block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || '');
      const link = block.match(/<link>([^<]+)<\/link>/i)?.[1]?.trim() || portalUrl;
      const pubDate = block.match(/<pubDate>([^<]+)<\/pubDate>/i)?.[1]?.trim() || '';
      const desc = decodeHtml(
        block.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i)?.[1] || ''
      );

      if (!title) continue;
      const parsed = pubDate ? new Date(pubDate) : new Date();
      const valid = !isNaN(parsed.getTime());
      const date = valid
        ? `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`
        : 'Reciente';

      items.push({
        id: `live-leg-${items.length}-${valid ? parsed.getTime() : Date.now()}`,
        publisher: 'legislativo',
        publisherName: 'Poder Legislativo Provincial',
        number: 'Legislatura TDF',
        title,
        summary: desc ? (desc.length > 220 ? `${desc.slice(0, 220)}…` : desc) : 'Publicación oficial del Poder Legislativo de Tierra del Fuego.',
        date,
        isoDate: valid ? parsed.toISOString() : undefined,
        url: link,
        portalUrl,
        isPdf: false,
      });
    }
    return items;
  } catch (err) {
    console.warn('Error scraping Legislativo:', (err as Error).message);
    return [];
  }
}

// 6. SILP LEGISTDF — https://silp.legistdf.gob.ar/silp/main.php
async function fetchSilpLive(): Promise<LiveBulletinPublication[]> {
  const portalUrl = 'https://silp.legistdf.gob.ar/silp/main.php';
  try {
    const html = await fetchText(portalUrl);
    if (!html) return [];

    const items: LiveBulletinPublication[] = [];
    const seen = new Set<string>();

    // Capturar último asunto ingresado directo si aparece (ir_asunto_silp.php?n=...&y=...)
    const topAsunto = html.match(/ir_asunto_silp\.php\?[^"']*n=(\d+)[^"']*y=(\d{4})/i);
    if (topAsunto) {
      const num = `${topAsunto[1]}/${topAsunto[2]}`;
      seen.add(num);
      items.push({
        id: `live-silp-top-${topAsunto[1]}-${topAsunto[2]}`,
        publisher: 'silp',
        publisherName: 'SILP — Sistema Legislativo TDF',
        number: `Asunto N° ${num}`,
        title: `Último Asunto Legislativo registrado en SILP — N° ${num}`,
        summary: 'Consulta directa en el Sistema Informático de Legislación Provincial de Tierra del Fuego.',
        date: topAsunto[2],
        url: `https://silp.legistdf.gob.ar/silp/ir_asunto_silp.php?db=db_silp&mid=1&n=${topAsunto[1]}&y=${topAsunto[2]}`,
        portalUrl,
        isPdf: false,
      });
    }

    // Capturar actividad reciente (silp-act-it)
    const actMatches = [
      ...html.matchAll(
        /<div class="silp-act-it">[\s\S]*?<span class="silp-act-bdg[^"]*">([^<]+)<\/span>[\s\S]*?<a href="(asuntos\/as_view\.php\?[^"]+)">([^<]+)<\/a>[\s\S]*?<span class="d">([^<]+)<\/span>/gi
      ),
    ];

    for (const m of actMatches) {
      if (items.length >= 8) break;
      const action = decodeHtml(m[1]);
      const cleanHref = m[2].replace(/&amp;/g, '&').replace(/&?PHPSESSID=[^&]+/g, '');
      const num = decodeHtml(m[3]);
      const rawDate = decodeHtml(m[4]);

      if (seen.has(num)) continue;
      seen.add(num);

      const datePart = rawDate.split(' ')[0] || rawDate;
      const parsed = new Date(rawDate.replace(' ', 'T') + ':00-03:00');
      const isoDate = !isNaN(parsed.getTime()) ? parsed.toISOString() : undefined;

      items.push({
        id: `live-silp-${num.replace(/[^a-zA-Z0-9]/g, '-')}`,
        publisher: 'silp',
        publisherName: 'SILP — Sistema Legislativo TDF',
        number: `Asunto ${num}`,
        title: `Asunto Legislativo ${num} (${action})`,
        summary: `Movimiento legislativo registrado en SILP LegisTDF el ${rawDate}.`,
        date: datePart,
        isoDate,
        url: `https://silp.legistdf.gob.ar/silp/${cleanHref}`,
        portalUrl,
        isPdf: false,
      });
    }

    return items;
  } catch (err) {
    console.warn('Error scraping SILP:', (err as Error).message);
    return [];
  }
}

async function getPublisherItems(
  pub: OfficialPublisherId,
  force: boolean
): Promise<LiveBulletinPublication[]> {
  const cached = publisherCache.get(pub);
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.items;
  }

  let items: LiveBulletinPublication[] = [];
  if (pub === 'provincia') items = await fetchProvinciaLive();
  else if (pub === 'ushuaia') items = await fetchUshuaiaLive();
  else if (pub === 'riogrande') items = await fetchRioGrandeLive();
  else if (pub === 'tolhuin') items = await fetchTolhuinLive();
  else if (pub === 'legislativo') items = await fetchLegislativoLive();
  else if (pub === 'silp') items = await fetchSilpLive();

  if (items.length > 0 || !cached) {
    publisherCache.set(pub, { at: Date.now(), items });
  }
  return items;
}

const VALID_PUBLISHERS: OfficialPublisherId[] = [
  'provincia',
  'ushuaia',
  'riogrande',
  'tolhuin',
  'legislativo',
  'silp',
];

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const force = searchParams.get('force') === '1' || searchParams.get('force') === 'true';
  const pubParam = searchParams.get('publisher') as OfficialPublisherId | null;

  // Modo recomendado (1 sitio oficial por request -> <2 ms CPU en Cloudflare Workers Free)
  if (pubParam && VALID_PUBLISHERS.includes(pubParam)) {
    const items = await getPublisherItems(pubParam, force);
    return NextResponse.json({
      success: true,
      publisher: pubParam,
      latest: items[0] || null,
      items,
      lastUpdated: new Date().toISOString(),
    });
  }

  // Fallback si alguien llama sin ?publisher=...
  const settled = await Promise.allSettled(
    VALID_PUBLISHERS.map(async (p) => ({ p, items: await getPublisherItems(p, force) }))
  );

  const latestByPublisher: Partial<Record<OfficialPublisherId, LiveBulletinPublication>> = {};
  const allItems: LiveBulletinPublication[] = [];

  for (const res of settled) {
    if (res.status === 'fulfilled') {
      if (res.value.items[0]) latestByPublisher[res.value.p] = res.value.items[0];
      allItems.push(...res.value.items);
    }
  }

  allItems.sort((a, b) => {
    const ta = a.isoDate ? new Date(a.isoDate).getTime() : 0;
    const tb = b.isoDate ? new Date(b.isoDate).getTime() : 0;
    return tb - ta;
  });

  return NextResponse.json({
    success: true,
    lastUpdated: new Date().toISOString(),
    latestByPublisher,
    items: allItems,
  });
}
