import { NextResponse } from 'next/server';

export const revalidate = 3600; // Cache for 1 hour

interface TapasItem {
  id: string;
  name: string;
  category: 'internacionales' | 'nacionales' | 'provinciales';
  url: string;
  coverUrl: string;
  countryOrRegion: string;
  date: string;
}

// Helper to get today's date in YYYY/MM/DD format
function getTodayDateString() {
  const date = new Date();
  const YYYY = date.getFullYear();
  const MM = String(date.getMonth() + 1).padStart(2, '0');
  const DD = String(date.getDate()).padStart(2, '0');
  return { YYYY, MM, DD, formatted: `${DD}/${MM}/${YYYY}` };
}

function getKioskoFallbackUrl(country: string, code: string) {
  const { YYYY, MM, DD } = getTodayDateString();
  return `https://img.kiosko.net/${YYYY}/${MM}/${DD}/${country}/${code}.750.jpg`;
}

// Scraper functions
async function fetchWithTimeout(url: string, options = {}, timeout = 6000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        ...(options as any).headers
      }
    });
    clearTimeout(id);
    return response;
  } catch (error) {
    clearTimeout(id);
    throw error;
  }
}

async function scrapeKiosko(url: string, country: string, code: string): Promise<string> {
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const unescaped = html.replace(/\\\/|\\/g, '/');
    const regex = /(?:https?:)?\/\/img\.kiosko\.net\/\d{4}\/\d{2}\/\d{2}\/[^"'\s)(]+\.750\.jpg/i;
    const match = unescaped.match(regex);
    if (match) {
      return match[0].startsWith('//') ? `https:${match[0]}` : match[0];
    }
    return getKioskoFallbackUrl(country, code);
  } catch (e) {
    console.warn(`Scrape failed for Kiosko (${code}), using fallback:`, (e as Error).message);
    return getKioskoFallbackUrl(country, code);
  }
}

async function scrapeBae(): Promise<string> {
  const baseUrl = 'https://www.baenegocios.com';
  const tapasUrl = `${baseUrl}/tapasbae/`;
  const fallback = 'https://www.baenegocios.com/files/image/363/363453/6b286d2b97f00.jpg';
  const wrapProxy = (imgUrl: string) => `/api/tapas/image.jpg?url=${encodeURIComponent(imgUrl)}`;
  try {
    const res = await fetchWithTimeout(tapasUrl);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();

    const linkMatch = html.match(/href=["'](\/tapasbae\/[^"']+\/)["']/i);
    if (linkMatch && linkMatch[1]) {
      const fullLink = `${baseUrl}${linkMatch[1]}`;
      const detailRes = await fetchWithTimeout(fullLink);
      if (!detailRes.ok) throw new Error(`HTTP error on detail page! status: ${detailRes.status}`);
      const detailHtml = await detailRes.text();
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
    return wrapProxy(fallback);
  } catch (e) {
    console.warn('Scrape failed for BAE:', (e as Error).message);
    return wrapProxy(fallback);
  }
}

async function scrapeTiempo(): Promise<string> {
  const url = 'https://www.tiempofueguino.com/portadas/';
  const fallback = 'https://www.tiempofueguino.com/wp-content/uploads/logo2_520_90.png';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const unescaped = html.replace(/\\\/|\\/g, '/');
    const regex = /https:\/\/www\.tiempofueguino\.com\/wp-content\/uploads\/\d{4}\/\d{2}\/[^"'\s)(]+\.jpe?g/gi;
    const matches = unescaped.match(regex);
    if (matches) {
      const filtered = matches.map(u => u.replace(/-\d+x\d+(\.jpe?g)$/i, '$1')).filter(u => {
        const lower = u.toLowerCase();
        return !lower.includes('logo') && !lower.includes('avatar') && !lower.includes('icon') && !lower.includes('publicidad');
      });
      if (filtered.length > 0) return filtered[0];
    }
    return fallback;
  } catch (e) {
    console.warn('Scrape failed for Tiempo Fueguino:', (e as Error).message);
    return fallback;
  }
}

async function scrapeDiarioPrensa(): Promise<string> {
  const url = 'https://www.diarioprensa.com.ar/category/en-papel/';
  const fallback = 'https://www.diarioprensa.com.ar/wp-content/uploads/2017/05/logo.png';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const unescaped = html.replace(/\\\/|\\/g, '/');
    const regex = /https:\/\/www\.diarioprensa\.com\.ar\/wp-content\/uploads\/\d{4}\/\d{2}\/[^"'\s)(]+\.jpe?g/gi;
    const matches = unescaped.match(regex);
    if (matches) {
      const filtered = matches.map(u => u.replace(/-\d+x\d+(\.jpe?g)$/i, '$1')).filter(u => {
        const lower = u.toLowerCase();
        return !lower.includes('logo') && !lower.includes('avatar') && !lower.includes('icon') && !lower.includes('publicidad');
      });
      if (filtered.length > 0) return filtered[0];
    }
    return fallback;
  } catch (e) {
    console.warn('Scrape failed for Diario Prensa:', (e as Error).message);
    return fallback;
  }
}

async function scrapeFinDelMundo(): Promise<string> {
  const url = 'https://www.eldiariodelfindelmundo.com/ediciones/';
  const fallback = 'https://www.eldiariodelfindelmundo.com/img/logo.png';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const unescaped = html.replace(/\\\/|\\/g, '/');
    const regex = /https:\/\/www\.eldiariodelfindelmundo\.com\/uploads\/imagenes\/repositorio\/\d{4}\/\d{2}\/\d{2}\/[^"'\s)(]+\.jpe?g/gi;
    const matches = unescaped.match(regex);
    if (matches) {
      const filtered = matches.map(u => u.replace(/-\d+x\d+(\.jpe?g)$/i, '$1')).filter(u => {
        const lower = u.toLowerCase();
        return !lower.includes('logo') && !lower.includes('avatar') && !lower.includes('icon') && !lower.includes('publicidad');
      });
      if (filtered.length > 0) return filtered[0];
    }
    return fallback;
  } catch (e) {
    console.warn('Scrape failed for El Diario del Fin del Mundo:', (e as Error).message);
    return fallback;
  }
}

async function scrapeProvincia23(): Promise<string> {
  const url = 'https://www.provincia23.com.ar/diario-papel/';
  const fallback = 'https://www.provincia23.com.ar/wp-content/uploads/2016/09/logo-provincia-23-footer.png';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const unescaped = html.replace(/\\\/|\\/g, '/');
    const regex = /https:\/\/www\.provincia23\.com\.ar\/wp-content\/uploads\/\d{4}\/\d{2}\/[^"'\s)(]+\.jpe?g/gi;
    const matches = unescaped.match(regex);
    if (matches) {
      const filtered = matches.map(u => u.replace(/-\d+x\d+(\.jpe?g)$/i, '$1')).filter(u => {
        const lower = u.toLowerCase();
        return !lower.includes('logo') && 
               !lower.includes('avatar') && 
               !lower.includes('icon') && 
               !lower.includes('publicidad') &&
               !lower.includes('fondo') &&
               !lower.includes('scaled');
      });
      if (filtered.length > 0) return filtered[0];
    }
    return fallback;
  } catch (e) {
    console.warn('Scrape failed for Provincia 23:', (e as Error).message);
    return fallback;
  }
}

async function scrapeSurenio(): Promise<string> {
  const url = 'https://www.surenio.com.ar/categorias/tapa/';
  const fallback = 'https://www.surenio.com.ar/wp-content/uploads/2020/09/logo-el-sureno-footer.png';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const unescaped = html.replace(/\\\/|\\/g, '/');
    const regex = /https?:\/\/[^"'\s)(]+\/wp-content\/uploads\/\d{4}\/\d{2}\/[^"'\s)(]+\.jpe?g/gi;
    const matches = unescaped.match(regex);
    if (matches) {
      const filtered = matches.map(u => u.replace(/-\d+x\d+(\.jpe?g)$/i, '$1')).filter(u => {
        const lower = u.toLowerCase();
        return !lower.includes('logo') && !lower.includes('avatar') && !lower.includes('icon') && !lower.includes('publicidad');
      });
      if (filtered.length > 0) return filtered[0];
    }
    return fallback;
  } catch (e) {
    console.warn('Scrape failed for El Sureño:', (e as Error).message);
    return fallback;
  }
}

async function scrapePerfil(): Promise<string> {
  const url = 'https://www.perfil.com/edicion-impresa';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const unescaped = html.replace(/\\\/|\\/g, '/');
    const regex = /https:\/\/media\.perfil\.com\/prod\/images\/(?:embedded_image|topic|bloque)\/[^"'\s)(]+(?:portada|tapa)[^"'\s)(]*\.(?:webp|jpe?g|png)/gi;
    const matches = unescaped.match(regex);
    if (matches && matches.length > 0) {
      const preferred = matches.find(m => m.includes('/embedded_image/')) || matches[0];
      return preferred.replace(/\/(topic|bloque)\//, '/embedded_image/');
    }
  } catch (e) {
    console.warn('Scrape failed for Perfil:', (e as Error).message);
  }
  return scrapeKiosko('https://es.kiosko.net/ar/np/ar_perfil.html', 'ar', 'ar_perfil');
}

async function scrapeCronica(): Promise<string> {
  const baseUrl = 'https://www.cronica.com.ar';
  const indexUrl = `${baseUrl}/tapas/`;
  try {
    const res = await fetchWithTimeout(indexUrl);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const linkMatch = html.match(/href=["'](\/tapas\/tapas-del-[^"']+)["']/i);
    if (linkMatch) {
      const detailUrl = `${baseUrl}${linkMatch[1]}`;
      const detailRes = await fetchWithTimeout(detailUrl);
      if (detailRes.ok) {
        const detailHtml = await detailRes.text();
        const fullImg = detailHtml.match(/https:\/\/www\.cronica\.com\.ar\/files\/image\/\d+\/\d+\/[^"'\s)(_]+\.jpe?g/i);
        if (fullImg) return fullImg[0];
        const anyImg = detailHtml.match(/https:\/\/(?:www|i1)\.cronica\.com\.ar\/files\/image\/\d+\/\d+\/[^"'\s)(]+\.(?:jpe?g|webp)/i);
        if (anyImg) {
          return anyImg[0]
            .replace('https://i1.cronica.com.ar', 'https://www.cronica.com.ar')
            .replace(/(?:-screen[^.]*|_\d+_\d+!)\.(?:webp|jpe?g)$/i, '.jpg');
        }
      }
    }
  } catch (e) {
    console.warn('Scrape failed for Crónica:', (e as Error).message);
  }
  return scrapeKiosko('https://es.kiosko.net/ar/np/ar_cronica.html', 'ar', 'ar_cronica');
}

async function scrapeElDia(): Promise<string> {
  // Kiosko ofrece la portada impresa real en JPG (eldia.com/tapa devuelve su logo azul en og:image)
  return scrapeKiosko('https://es.kiosko.net/ar/np/ar_eldia.html', 'ar', 'ar_eldia');
}

async function scrapeElLiberal(): Promise<string> {
  const url = 'https://www.elliberal.com.ar/EdicionImpresa/';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const baseMatch = html.match(/"nameBase"\s*:\s*"([^"]+)"/i);
    if (baseMatch && baseMatch[1]) {
      const rawJpgUrl = `https://www.elliberal.com.ar/EdicionImpresa/page?p=${encodeURIComponent(baseMatch[1])}1&pr=0`;
      return `/api/tapas/image.jpg?url=${encodeURIComponent(rawJpgUrl)}`;
    }
  } catch (e) {
    console.warn('Scrape failed for El Liberal:', (e as Error).message);
  }
  return scrapeKiosko('https://es.kiosko.net/ar/np/ar_liberal.html', 'ar', 'ar_liberal');
}

async function scrapeRioNegro(): Promise<string> {
  const url = 'https://www.rionegro.com.ar/edicion-impresa/';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const unescaped = html.replace(/\\\/|\\/g, '/');
    const match = unescaped.match(/https:\/\/www\.rionegro\.com\.ar\/wp-content\/uploads\/\d{4}\/\d{2}\/[^"'\s)(]*Tapa[^"'\s)(]*\.(?:jpe?g|webp|png)/i);
    if (match) return match[0];
  } catch (e) {
    console.warn('Scrape failed for Río Negro:', (e as Error).message);
  }
  return scrapeKiosko('https://es.kiosko.net/ar/np/ar_rio_negro.html', 'ar', 'ar_rio_negro');
}

async function scrapeLaCapitalMdp(): Promise<string> {
  const url = 'https://www.lacapitalmdp.com/tapa-de-hoy/';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const match = html.match(/https?:\/\/www\.lacapitalmdp\.com\/tapas\/\d{4}\/\d{2}\/\d{2}\/[^"'\s)(]+\.(?:jpe?g|webp|png)/i);
    if (match) return match[0].replace(/^http:\/\//i, 'https://');
  } catch (e) {
    console.warn('Scrape failed for La Capital MDP:', (e as Error).message);
  }
  return scrapeKiosko('https://es.kiosko.net/ar/np/la_capital.html', 'ar', 'la_capital');
}

function getElTerritorioCoverUrl(): string {
  const days = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
  // Hora de Argentina (UTC-3)
  const arDate = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const code = days[arDate.getUTCDay()] || 'lun';
  return `https://cdn.elterritorio.com.ar/tapa/${code}/tapat.jpg`;
}

async function scrapeLaOpinionRafaela(): Promise<string> {
  const baseUrl = 'https://diariolaopinion.com.ar';
  const fallback = 'https://diariolaopinion.com.ar/galeria/sitio/laopinion-redes.png';
  try {
    const res = await fetchWithTimeout(`${baseUrl}/edicion-impresa`);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const linkMatch = html.match(/href=["'](\/edicion-impresa\/\d+-\d+\.htm)["']/i);
    if (linkMatch) {
      const detailRes = await fetchWithTimeout(`${baseUrl}${linkMatch[1]}`);
      if (detailRes.ok) {
        const detailHtml = await detailRes.text();
        const imgMatch = detailHtml.match(/https?:\/\/diariolaopinion\.com\.ar\/galeria\/fotos\/\d{4}\/\d{2}\/\d{2}\/(?:o|e|m)_[^"'\s)(]+\.(?:jpe?g|webp|png)/i);
        if (imgMatch) return imgMatch[0].replace(/\/m_/, '/o_');
      }
    }
  } catch (e) {
    console.warn('Scrape failed for La Opinión Rafaela:', (e as Error).message);
  }
  return fallback;
}

async function scrapePublicaLa(storeUrl: string, fallback: string): Promise<string> {
  try {
    const res = await fetchWithTimeout(storeUrl);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const match = html.match(/https:\/\/storage-aws-production\.publica\.la\/[^"'\s)(]+_cover\.(?:jpe?g|webp|png)/i);
    if (match) return match[0];
  } catch (e) {
    console.warn(`Scrape failed for publica.la (${storeUrl}):`, (e as Error).message);
  }
  return fallback;
}

async function scrapeHoyDia(): Promise<string> {
  const url = 'https://hoydia.com.ar/tapa-del-dia/';
  const fallback = 'https://hoydia.com.ar/wp-content/uploads/2026/07/Menu_EdicionImpresa-optimized.webp';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const unescaped = html.replace(/\\\/|\\/g, '/');
    const match = unescaped.match(/https:\/\/hoydia\.com\.ar\/wp-content\/uploads\/\d{4}\/\d{2}\/tapa-[^"'\s)(]+\.(?:jpe?g|webp|png)/i);
    if (match) return match[0];
  } catch (e) {
    console.warn('Scrape failed for Hoy Día:', (e as Error).message);
  }
  return fallback;
}

async function scrapeNuevaRioja(): Promise<string> {
  const url = 'https://nuevarioja.com.ar/edicion-impresa';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const match = html.match(/https:\/\/nuevarioja\.com\.ar\/galeria\/fotos-tapas\/\d{4}\/\d{2}\/\d{2}\/[^"'\s)(]+\.(?:webp|jpe?g|png)/i);
    if (match) return match[0];
  } catch (e) {
    console.warn('Scrape failed for Nueva Rioja:', (e as Error).message);
  }
  return scrapeKiosko('https://es.kiosko.net/ar/np/nueva_rioja.html', 'ar', 'nueva_rioja');
}

async function scrapeElDiarioCba(): Promise<string> {
  const url = 'https://www.eldiariocba.com.ar/';
  const { YYYY, MM, DD } = getTodayDateString();
  const fallback = `https://assets.eldiariocba.com.ar/edicion-impresa/1/el-diario-${YYYY}-${MM}-${DD}.webp`;
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const match = html.match(/https:\/\/assets\.eldiariocba\.com\.ar\/edicion-impresa\/\d+\/el-diario-[^"'\s)(]+\.(?:webp|jpe?g|png)/i);
    if (match) return match[0];
  } catch (e) {
    console.warn('Scrape failed for El Diario CBA:', (e as Error).message);
  }
  return fallback;
}

async function scrapeElIndependiente(): Promise<string> {
  const url = 'https://elindependiente.com.ar/edicionpapel/';
  const fallback = 'https://elindependiente.com.ar/elindependiente/1.0/img/518886175.jpg';
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const html = await res.text();
    const match = html.match(/\.\.\/elindependiente\/1\.0\/img\/(\d+\.(?:jpe?g|webp|png))/i);
    if (match) return `https://elindependiente.com.ar/elindependiente/1.0/img/${match[1]}`;
  } catch (e) {
    console.warn('Scrape failed for El Independiente:', (e as Error).message);
  }
  return fallback;
}

export async function GET() {
  const { formatted } = getTodayDateString();

  // Define metadata for each source
  const sourcesDef = {
    internacionales: [
      { id: 'abc', name: 'ABC', countryOrRegion: 'España', url: 'https://es.kiosko.net/es/np/abc.html', scraper: () => scrapeKiosko('https://es.kiosko.net/es/np/abc.html', 'es', 'abc') },
      { id: 'wsj', name: 'The Wall Street Journal', countryOrRegion: 'Estados Unidos', url: 'https://es.kiosko.net/us/np/wsj.html', scraper: () => scrapeKiosko('https://es.kiosko.net/us/np/wsj.html', 'us', 'wsj') },
      { id: 'mercurio', name: 'El Mercurio', countryOrRegion: 'Chile', url: 'https://es.kiosko.net/cl/np/cl_mercurio.html', scraper: () => scrapeKiosko('https://es.kiosko.net/cl/np/cl_mercurio.html', 'cl', 'cl_mercurio') },
      { id: 've_2001', name: '2001', countryOrRegion: 'Venezuela', url: 'https://es.kiosko.net/ve/np/ve_2001.html', scraper: () => scrapeKiosko('https://es.kiosko.net/ve/np/ve_2001.html', 've', 've_2001') },
      { id: 'nacion_br', name: 'La Nación', countryOrRegion: 'Brasil', url: 'https://es.kiosko.net/py/np/nacion.html', scraper: () => scrapeKiosko('https://es.kiosko.net/py/np/nacion.html', 'py', 'nacion') },
      { id: 'elpais_uy', name: 'El País', countryOrRegion: 'Uruguay', url: 'https://es.kiosko.net/uy/np/uy_elpais.html', scraper: () => scrapeKiosko('https://es.kiosko.net/uy/np/uy_elpais.html', 'uy', 'uy_elpais') },
      { id: 'potosi', name: 'El Potosí', countryOrRegion: 'Bolivia', url: 'https://es.kiosko.net/bo/np/potosi.html', scraper: () => scrapeKiosko('https://es.kiosko.net/bo/np/potosi.html', 'bo', 'potosi') },
      { id: 'nacion_py', name: 'La Nación', countryOrRegion: 'Paraguay', url: 'https://es.kiosko.net/py/np/nacion.html', scraper: () => scrapeKiosko('https://es.kiosko.net/py/np/nacion.html', 'py', 'nacion') }
    ],
    nacionales: [
      { id: 'clarin', name: 'Clarín', countryOrRegion: 'Argentina', url: 'https://es.kiosko.net/ar/np/ar_clarin.html', scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_clarin.html', 'ar', 'ar_clarin') },
      { id: 'lanacion_ar', name: 'La Nación', countryOrRegion: 'Argentina', url: 'https://es.kiosko.net/ar/np/nacion.html', scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/nacion.html', 'ar', 'nacion') },
      { id: 'pagina12', name: 'Página 12', countryOrRegion: 'Argentina', url: 'https://es.kiosko.net/ar/np/ar_pagina12.html', scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_pagina12.html', 'ar', 'ar_pagina12') },
      { id: 'perfil', name: 'Perfil', countryOrRegion: 'Argentina', url: 'https://www.perfil.com/edicion-impresa', scraper: () => scrapePerfil() },
      { id: 'cronica', name: 'Crónica', countryOrRegion: 'Argentina', url: 'https://www.cronica.com.ar/tapas/', scraper: () => scrapeCronica() },
      { id: 'bae', name: 'BAE Negocios', countryOrRegion: 'Argentina', url: 'https://www.baenegocios.com/tapasbae/', scraper: () => scrapeBae() },
      { id: 'ambito', name: 'Ámbito Financiero', countryOrRegion: 'Argentina', url: 'https://es.kiosko.net/ar/np/ar_ambito.html', scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_ambito.html', 'ar', 'ar_ambito') },
      { id: 'cronista', name: 'El Cronista', countryOrRegion: 'Argentina', url: 'https://es.kiosko.net/ar/np/ar_cronista.html', scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_cronista.html', 'ar', 'ar_cronista') },
      { id: 'lavoz', name: 'La Voz del Interior', countryOrRegion: 'Córdoba', url: 'https://servicios.lavoz.com.ar/edicion-impresa', scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_voz_interior.html', 'ar', 'ar_voz_interior') },
      { id: 'lacapital_rosario', name: 'La Capital', countryOrRegion: 'Rosario', url: 'https://www.lacapital.com.ar/', scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_capital_rosario.html', 'ar', 'ar_capital_rosario') },
      { id: 'eldia', name: 'El Día', countryOrRegion: 'La Plata', url: 'https://www.eldia.com/', scraper: () => scrapeElDia() },
      { id: 'lagaceta', name: 'La Gaceta', countryOrRegion: 'Tucumán', url: 'https://www.lagaceta.com.ar/', scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_gaceta.html', 'ar', 'ar_gaceta') },
      { id: 'rionegro', name: 'Diario Río Negro', countryOrRegion: 'Río Negro', url: 'https://www.rionegro.com.ar/edicion-impresa/', scraper: () => scrapeRioNegro() },
      { id: 'lacapital_mdp', name: 'La Capital MdP', countryOrRegion: 'Mar del Plata', url: 'https://www.lacapitalmdp.com/tapa-de-hoy/', scraper: () => scrapeLaCapitalMdp() },
      { id: 'elliberal', name: 'El Liberal', countryOrRegion: 'Santiago del Estero', url: 'https://www.elliberal.com.ar/EdicionImpresa/', scraper: () => scrapeElLiberal() },
      { id: 'ellitoral', name: 'El Litoral', countryOrRegion: 'Corrientes', url: 'https://www.ellitoral.com.ar/', scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_litoral.html', 'ar', 'ar_litoral') },
      { id: 'elterritorio', name: 'El Territorio', countryOrRegion: 'Misiones', url: 'https://www.elterritorio.com.ar/', scraper: () => Promise.resolve(getElTerritorioCoverUrl()) },
      { id: 'laopinion_rafaela', name: 'La Opinión', countryOrRegion: 'Rafaela', url: 'https://diariolaopinion.com.ar/edicion-impresa', scraper: () => scrapeLaOpinionRafaela() },
      { id: 'democracia', name: 'Diario Democracia', countryOrRegion: 'Junín', url: 'https://www.diariodemocracia.com/', scraper: () => scrapePublicaLa('https://digital.diariodemocracia.com/', 'https://digital.diariodemocracia.com/images/stores-badges/google-play-badge_es.png') },
      { id: 'hoydia', name: 'Hoy Día Córdoba', countryOrRegion: 'Córdoba', url: 'https://hoydia.com.ar/tapa-del-dia/', scraper: () => scrapeHoyDia() },
      { id: 'nuevarioja', name: 'Nueva Rioja', countryOrRegion: 'La Rioja', url: 'https://nuevarioja.com.ar/edicion-impresa', scraper: () => scrapeNuevaRioja() },
      { id: 'eldiariocba', name: 'El Diario del Centro', countryOrRegion: 'Villa María', url: 'https://www.eldiariocba.com.ar/', scraper: () => scrapeElDiarioCba() },
      { id: 'elindependiente', name: 'El Independiente', countryOrRegion: 'La Rioja', url: 'https://elindependiente.com.ar/edicionpapel/', scraper: () => scrapeElIndependiente() },
      { id: 'eleconomista', name: 'El Economista', countryOrRegion: 'Argentina', url: 'https://eleconomista.com.ar/', scraper: () => scrapePublicaLa('https://digital.eleconomista.com.ar/', 'https://assets-cf-production.publica.la/eleconomista/logo/logo.png') },
      { id: 'elchubut', name: 'El Chubut', countryOrRegion: 'Chubut', url: 'https://www.elchubut.com.ar/ediciones-anteriores', scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/ar_chubut.html', 'ar', 'ar_chubut') },
      { id: 'manana_formosa', name: 'La Mañana', countryOrRegion: 'Formosa', url: 'https://es.kiosko.net/ar/np/manana_formosa.html', scraper: () => scrapeKiosko('https://es.kiosko.net/ar/np/manana_formosa.html', 'ar', 'manana_formosa') }
    ],
    provinciales: [
      { id: 'tiempofueguino', name: 'Tiempo Fueguino', countryOrRegion: 'Tierra del Fuego', url: 'https://www.tiempofueguino.com/portadas/', scraper: () => scrapeTiempo() },
      { id: 'prensa', name: 'Diario Prensa', countryOrRegion: 'Tierra del Fuego', url: 'https://www.diarioprensa.com.ar/category/en-papel/', scraper: () => scrapeDiarioPrensa() },
      { id: 'findelmundo', name: 'El Diario del Fin del Mundo', countryOrRegion: 'Tierra del Fuego', url: 'https://www.eldiariodelfindelmundo.com/ediciones/', scraper: () => scrapeFinDelMundo() },
      { id: 'provincia23', name: 'Provincia 23', countryOrRegion: 'Tierra del Fuego', url: 'https://www.provincia23.com.ar/diario-papel/', scraper: () => scrapeProvincia23() },
      { id: 'surenio', name: 'El Sureño', countryOrRegion: 'Tierra del Fuego', url: 'https://www.surenio.com.ar/categorias/tapa/', scraper: () => scrapeSurenio() }
    ]
  };

  try {
    const promises: Promise<{ category: string; data: any }>[] = [];

    // Queue all scraping requests in parallel
    for (const [category, items] of Object.entries(sourcesDef)) {
      items.forEach(item => {
        promises.push(
          item.scraper().then(coverUrl => ({
            category,
            data: {
              id: item.id,
              name: item.name,
              category: category as any,
              url: item.url,
              coverUrl,
              countryOrRegion: item.countryOrRegion,
              date: formatted
            }
          }))
        );
      });
    }

    const results = await Promise.allSettled(promises);

    const responseData = {
      internacionales: [] as TapasItem[],
      nacionales: [] as TapasItem[],
      provinciales: [] as TapasItem[]
    };

    results.forEach((res, index) => {
      if (res.status === 'fulfilled') {
        const { category, data } = res.value;
        (responseData as any)[category].push(data);
      } else {
        console.error(`Failed resolving promise at index ${index}:`, res.reason);
      }
    });

    const response = NextResponse.json(responseData);
    response.headers.set('Access-Control-Allow-Origin', '*');
    response.headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    response.headers.set('Access-Control-Allow-Headers', 'Content-Type');
    return response;

  } catch (error) {
    console.error('Error fetching tapas:', error);
    const errorResponse = NextResponse.json({ error: (error as Error).message }, { status: 500 });
    errorResponse.headers.set('Access-Control-Allow-Origin', '*');
    return errorResponse;
  }
}
