import { NextResponse } from 'next/server';
import { readPublicJson, tryWritePublicJson } from '@/utils/publicData';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET /api/tourism-stats - Datos consolidados de ocupación hotelera (INFUETUR + IPIEC), cruceros y vuelos
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type');

    const [hotelStats, cruiseStats, flightsData] = await Promise.all([
      readPublicJson('data/tourism_stats.json', request.url),
      readPublicJson('data/cruise_stats.json', request.url),
      readPublicJson('data/flights_airports.json', request.url)
    ]);

    if (type === 'hotel') {
      return NextResponse.json({ success: true, data: hotelStats });
    }
    if (type === 'cruises' || type === 'cruise') {
      return NextResponse.json({ success: true, data: cruiseStats });
    }
    if (type === 'flights' || type === 'flight') {
      return NextResponse.json({ success: true, data: flightsData });
    }

    return NextResponse.json({
      success: true,
      lastSync: new Date().toISOString(),
      hotelStats,
      cruiseStats,
      flightsData
    });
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
      lastUpdated: new Date().toISOString()
    };

    const persisted = await tryWritePublicJson(targetFile, updated);

    return NextResponse.json({
      success: true,
      persisted,
      message: `Datos de ${type} actualizados y sincronizados con éxito`,
      lastUpdated: updated.lastUpdated
    });
  } catch (error: any) {
    console.error('Error saving in /api/tourism-stats:', error);
    return NextResponse.json(
      { success: false, error: 'Error al actualizar las estadísticas' },
      { status: 500 }
    );
  }
}
