import { NextRequest, NextResponse } from 'next/server';

const ALLOWED_HOST_SUFFIXES = [
  'kiosko.net',
  '2001online.com',
  'eldia.com.bo',
  'arcpublishing.com',
  'pagina12.com.ar',
  'baenegocios.com',
  'cronica.com.ar',
  'perfil.com',
  'eldia.com',
  'elliberal.com.ar',
  'rionegro.com.ar',
  'lacapitalmdp.com',
  'elterritorio.com.ar',
  'diariolaopinion.com.ar',
  'prcdn.co',
  'lavoz.com.ar',
  'publica.la',
  'nuevarioja.com.ar',
  'eldiariocba.com.ar',
  'elindependiente.com.ar',
  'elchubut.com.ar',
  'tiempofueguino.com',
  'diarioprensa.com.ar',
  'eldiariodelfindelmundo.com',
  'provincia23.com.ar',
  'surenio.com.ar',
];

function isAllowedCoverUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_HOST_SUFFIXES.some(suffix => host === suffix || host.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const targetUrl = request.nextUrl.searchParams.get('url');
  if (!targetUrl || !isAllowedCoverUrl(targetUrl)) {
    return NextResponse.json({ error: 'Invalid or disallowed image URL' }, { status: 400 });
  }

  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept': 'image/jpeg,image/webp,application/pdf,image/*,*/*;q=0.8',
      },
      redirect: 'follow',
    });

    if (!upstream.ok) {
      return NextResponse.json({ error: `Upstream HTTP ${upstream.status}` }, { status: upstream.status });
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    const isPdf = contentType.includes('application/pdf') || targetUrl.toLowerCase().includes('.pdf');
    const headers: Record<string, string> = {
      'Content-Type': isPdf ? 'application/pdf' : contentType.startsWith('image/') ? contentType : 'image/jpeg',
      'Content-Disposition': isPdf ? 'inline; filename="edicion.pdf"' : 'inline; filename="portada.jpg"',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
      'Access-Control-Allow-Origin': '*',
    };
    const contentLength = upstream.headers.get('content-length');
    if (contentLength) headers['Content-Length'] = contentLength;

    return new NextResponse(upstream.body, {
      status: 200,
      headers,
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
