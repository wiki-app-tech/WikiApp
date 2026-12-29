import { NextResponse } from 'next/server';
import { readPublicJson } from '@/utils/publicData';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export type RoadCityKey = 'ushuaia' | 'tolhuin' | 'rio_grande' | 'all';
export type RoadSeverity = 'critical' | 'warning' | 'info' | 'ok';

export interface UnifiedRoadSegment {
  id: string;
  corridor: 'rn3' | 'provincial';
  routeName: string;
  segment: string;
  status: string;
  details: string;
  severity: RoadSeverity;
  cities: RoadCityKey[];
  issuer: 'Vialidad Nacional' | 'Vialidad Provincial';
  syncedAt: string;
  ttlMode: 'until_update' | 'hours';
  ttlHours: number | null;
  officialUrl: string;
  isMockTodo: boolean;
}

interface RawRouteSegment {
  segment: string;
  status: string;
  details: string;
  severity?: string;
}

interface RawRoutesJson {
  rn3?: RawRouteSegment[];
  complementary?: RawRouteSegment[];
}

function mapRawSeverity(raw?: string, statusText = ''): RoadSeverity {
  const s = (raw || '').toLowerCase();
  const st = statusText.toLowerCase();
  if (
    s === 'error' ||
    s === 'critical' ||
    st.includes('cortada') ||
    st.includes('corte') ||
    st.includes('intransitable')
  ) {
    return 'critical';
  }
  if (s === 'warning' || st.includes('precaución') || st.includes('precaucion')) {
    return 'warning';
  }
  if (s === 'info') {
    return 'info';
  }
  return 'ok';
}

function inferCitiesFromSegment(segment: string): RoadCityKey[] {
  const lower = segment.toLowerCase();
  const cities = new Set<RoadCityKey>();

  if (lower.includes('ushuaia') || lower.includes('garibaldi') || lower.includes('beagle') || lower.includes('ruta j')) {
    cities.add('ushuaia');
  }
  if (lower.includes('tolhuin') || lower.includes('fagnano') || lower.includes('cabo san pablo') || lower.includes('ruta a')) {
    cities.add('tolhuin');
  }
  if (lower.includes('río grande') || lower.includes('rio grande') || lower.includes('san sebastián') || lower.includes('san sebastian')) {
    cities.add('rio_grande');
  }

  if (cities.size === 0) {
    return ['all'];
  }
  return Array.from(cities);
}

/**
 * GET /api/roads
 * Endpoint unificado de estado de rutas de Tierra del Fuego:
 * consolida Ruta Nacional 3 (Vialidad Nacional) y rutas provinciales/complementarias
 * (Vialidad Provincial TDF) en un único contrato.
 *
 * TODO: Reemplazar la lectura estática de public/data/routes.json por integración
 * en vivo con la API/feed oficial de Vialidad Nacional (Distrito 24 TDF) y
 * Dirección Provincial de Vialidad TDF cuando estén disponibles las credenciales o endpoints.
 */
export async function GET(request: Request) {
  try {
    const raw = await readPublicJson<RawRoutesJson>('data/routes.json', request.url);
    const nowIso = new Date().toISOString();

    if (!raw || (!Array.isArray(raw.rn3) && !Array.isArray(raw.complementary))) {
      return NextResponse.json(
        {
          error: 'No se encontró información vigente de estado de rutas.',
          syncedAt: nowIso,
          segments: [],
        },
        { status: 503 }
      );
    }

    const segments: UnifiedRoadSegment[] = [];

    for (const [idx, item] of (raw.rn3 || []).entries()) {
      const severity = mapRawSeverity(item.severity, item.status);
      segments.push({
        id: `rn3-${idx}`,
        corridor: 'rn3',
        routeName: 'Ruta Nacional 3',
        segment: item.segment,
        status: item.status,
        details: item.details,
        severity,
        cities: inferCitiesFromSegment(item.segment),
        issuer: 'Vialidad Nacional',
        syncedAt: nowIso,
        ttlMode: severity === 'critical' ? 'until_update' : 'hours',
        ttlHours: severity === 'critical' ? null : 12,
        officialUrl: 'https://www.argentina.gob.ar/transporte/vialidad-nacional/estado-de-rutas',
        // TODO: cambiar a false al conectar con endpoint oficial en tiempo real de Vialidad Nacional
        isMockTodo: true,
      });
    }

    for (const [idx, item] of (raw.complementary || []).entries()) {
      const severity = mapRawSeverity(item.severity, item.status);
      segments.push({
        id: `prov-${idx}`,
        corridor: 'provincial',
        routeName: 'Red Provincial TDF',
        segment: item.segment,
        status: item.status,
        details: item.details,
        severity,
        cities: inferCitiesFromSegment(item.segment),
        issuer: 'Vialidad Provincial',
        syncedAt: nowIso,
        ttlMode: severity === 'critical' ? 'until_update' : 'hours',
        ttlHours: severity === 'critical' ? null : 12,
        officialUrl: 'https://dpv.tierradelfuego.gob.ar/',
        // TODO: cambiar a false al conectar con parte oficial en vivo de Vialidad Provincial TDF
        isMockTodo: true,
      });
    }

    const response = NextResponse.json({
      source: 'Snapshot unificado (TODO: API oficial Vialidad Nacional + Vialidad Provincial TDF)',
      isMockTodo: true,
      syncedAt: nowIso,
      segments,
    });
    response.headers.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return response;
  } catch (error) {
    console.error('Error in /api/roads:', error);
    return NextResponse.json(
      {
        error: 'No se pudo consultar el estado de rutas en este momento.',
        syncedAt: new Date().toISOString(),
        segments: [],
      },
      { status: 500 }
    );
  }
}
