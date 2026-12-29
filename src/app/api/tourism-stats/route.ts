import { NextResponse } from 'next/server';
import { readPublicJson, tryWritePublicJson } from '@/utils/publicData';
import {
  CRUISE_OFFICIAL_SOURCES,
  INFUETUR_CRUISE_SCHEDULE_URL,
  getLiveCruiseScheduleSummary,
} from '@/utils/ushuaiaCruises';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function buildEnrichedCruiseStats(requestUrl: string) {
  const [baseCruiseStats, liveSchedule] = await Promise.all([
    readPublicJson('data/cruise_stats.json', requestUrl),
    getLiveCruiseScheduleSummary(),
  ]);

  const base = baseCruiseStats || {};
  const baseTemporada = base.temporada || {};

  if (!liveSchedule) {
    return {
      ...base,
      urlCronograma: INFUETUR_CRUISE_SCHEDULE_URL,
      fuentesOficiales: CRUISE_OFFICIAL_SOURCES,
      cronogramaVivo: null,
    };
  }

  // Build featured live vessels list prioritizing ships currently in port or arriving next
  const activeOrUpcoming = liveSchedule.entries.filter((e) => e.phase !== 'departed');
  const featuredSource = activeOrUpcoming.length > 0 ? activeOrUpcoming : liveSchedule.entries.slice(-12);

  const liveFeatured = featuredSource.slice(0, 12).map((e) => ({
    id: e.id,
    name: e.name,
    category: 'crucero',
    type: `Crucero ${e.tripType}`,
    tripType: e.tripType,
    imo: e.imo,
    flag: e.flag,
    agencyName: e.operator,
    paxCapacity: e.pax,
    crewCount: e.crewCount,
    totalCapacity: e.pax + e.crewCount,
    status: e.status,
    phase: e.phase,
    arrival: e.arrival,
    departure: e.departure,
    time: e.phase === 'in_port' ? `Zarpa ${e.departure}` : `Arribo ${e.arrival}`,
    source: 'findelmundo.tur.ar (INFUETUR)',
  }));

  return {
    ...base,
    lastUpdated: liveSchedule.fetchedAt,
    fuente: 'INFUETUR Cronograma Oficial (findelmundo.tur.ar) · Dirección Provincial de Puertos (DPP) · AIS VesselFinder & OpenCPN',
    urlOficial: 'https://infuetur.gob.ar/estadistica/temporada_de_cruceros',
    urlCronograma: INFUETUR_CRUISE_SCHEDULE_URL,
    fuentesOficiales: CRUISE_OFFICIAL_SOURCES,
    cronogramaVivo: liveSchedule,
    temporada: {
      ...baseTemporada,
      distribucionSegmentos: liveSchedule.segments,
      buquesDestacados: liveFeatured.length > 0 ? liveFeatured : baseTemporada.buquesDestacados || [],
    },
  };
}

// GET /api/tourism-stats - Datos consolidados de ocupación hotelera (INFUETUR + IPIEC), cruceros en vivo y vuelos
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type');

    if (type === 'hotel') {
      const hotelStats = await readPublicJson('data/tourism_stats.json', request.url);
      return NextResponse.json({ success: true, data: hotelStats });
    }
    if (type === 'cruises' || type === 'cruise') {
      const cruiseStats = await buildEnrichedCruiseStats(request.url);
      const res = NextResponse.json({ success: true, data: cruiseStats });
      res.headers.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      return res;
    }
    if (type === 'flights' || type === 'flight') {
      const flightsData = await readPublicJson('data/flights_airports.json', request.url);
      return NextResponse.json({ success: true, data: flightsData });
    }

    const [hotelStats, cruiseStats, flightsData] = await Promise.all([
      readPublicJson('data/tourism_stats.json', request.url),
      buildEnrichedCruiseStats(request.url),
      readPublicJson('data/flights_airports.json', request.url),
    ]);

    const res = NextResponse.json({
      success: true,
      lastSync: new Date().toISOString(),
      hotelStats,
      cruiseStats,
      flightsData,
    });
    res.headers.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return res;
  } catch (error: any) {
    console.error('Error in /api/tourism-stats:', error);
    return NextResponse.json(
      { success: false, error: 'Error al recuperar estadísticas de turismo y transporte regional' },
      { status: 500 }
    );
  }
}

// POST /api/tourism-stats - Actualización o ingesta de reportes oficiales de IPIEC o INFUETUR
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { type, data } = body;

    if (!type || !data) {
      return NextResponse.json(
        { success: false, error: 'Se requiere "type" ("hotel" | "cruises" | "flights") y el bloque "data"' },
        { status: 400 }
      );
    }

    let targetFile = 'data/tourism_stats.json';
    if (type === 'cruises') targetFile = 'data/cruise_stats.json';
    if (type === 'flights') targetFile = 'data/flights_airports.json';

    const current = (await readPublicJson(targetFile, request.url)) || {};
    const updated = {
      ...current,
      ...data,
      lastUpdated: new Date().toISOString(),
    };

    const persisted = await tryWritePublicJson(targetFile, updated);

    return NextResponse.json({
      success: true,
      persisted,
      message: `Datos de ${type} actualizados y sincronizados con éxito`,
      lastUpdated: updated.lastUpdated,
    });
  } catch (error: any) {
    console.error('Error saving in /api/tourism-stats:', error);
    return NextResponse.json(
      { success: false, error: 'Error al actualizar las estadísticas' },
      { status: 500 }
    );
  }
}
