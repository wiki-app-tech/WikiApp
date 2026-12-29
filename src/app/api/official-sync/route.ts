import { NextResponse } from 'next/server';
import { readPublicJson } from '@/utils/publicData';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface OfficialSyncSourceResult {
  id: 'vialidad_nacional' | 'vialidad_provincial' | 'farmacias' | 'smn' | 'clima';
  name: string;
  status: 'ok' | 'fallback_todo' | 'error';
  lastSuccessAt: string | null;
  detail: string;
  isMockTodo?: boolean;
}

/**
 * GET /api/official-sync
 * Endpoint liviano invocado por el cron programado (.github/workflows/update-feeds.yml)
 * y por el cliente para verificar y sincronizar fuentes oficiales de Tierra del Fuego,
 * reportando siempre la última sincronización exitosa por organismo.
 */
export async function GET(request: Request) {
  const nowIso = new Date().toISOString();
  const origin = new URL(request.url).origin;
  const results: OfficialSyncSourceResult[] = [];

  // 1 & 2. Vialidad Nacional + Vialidad Provincial (unificados en routes.json hasta API oficial TODO)
  try {
    const routesData = await readPublicJson<{ rn3?: unknown[]; complementary?: unknown[] }>(
      'data/routes.json',
      request.url
    );
    const rn3Count = Array.isArray(routesData?.rn3) ? routesData.rn3.length : 0;
    const provCount = Array.isArray(routesData?.complementary) ? routesData.complementary.length : 0;

    results.push({
      id: 'vialidad_nacional',
      name: 'Vialidad Nacional (RN 3)',
      status: rn3Count > 0 ? 'fallback_todo' : 'error',
      lastSuccessAt: rn3Count > 0 ? nowIso : null,
      detail:
        rn3Count > 0
          ? `${rn3Count} tramos RN 3 (TODO: feed oficial en vivo)`
          : 'Sin tramos cargados',
      isMockTodo: true,
    });

    results.push({
      id: 'vialidad_provincial',
      name: 'Vialidad Provincial TDF',
      status: provCount > 0 ? 'fallback_todo' : 'error',
      lastSuccessAt: provCount > 0 ? nowIso : null,
      detail:
        provCount > 0
          ? `${provCount} rutas complementarias (TODO: API DPV TDF)`
          : 'Sin rutas complementarias',
      isMockTodo: true,
    });
  } catch {
    results.push(
      {
        id: 'vialidad_nacional',
        name: 'Vialidad Nacional (RN 3)',
        status: 'error',
        lastSuccessAt: null,
        detail: 'Error leyendo estado RN 3',
        isMockTodo: true,
      },
      {
        id: 'vialidad_provincial',
        name: 'Vialidad Provincial TDF',
        status: 'error',
        lastSuccessAt: null,
        detail: 'Error leyendo rutas provinciales',
        isMockTodo: true,
      }
    );
  }

  // 3. Farmacias de Turno (Aire Libre live + TODO Colegios de Farmacéuticos)
  try {
    const res = await fetch(`${origin}/api/pharmacies`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = await res.json();
      const isFallback = Boolean(data?.isFallback);
      results.push({
        id: 'farmacias',
        name: 'Farmacias de Turno',
        status: isFallback ? 'fallback_todo' : 'ok',
        lastSuccessAt: data?.syncedAt || nowIso,
        detail: isFallback
          ? 'Respaldo local (TODO: Colegios Farmacéuticos)'
          : 'Turnos sincronizados en vivo (3 ciudades)',
        isMockTodo: isFallback,
      });
    } else {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch {
    results.push({
      id: 'farmacias',
      name: 'Farmacias de Turno',
      status: 'error',
      lastSuccessAt: null,
      detail: 'Fallo al consultar turnos de farmacia',
    });
  }

  // 4. SMN Oficial (CAP/SAT)
  try {
    const res = await fetch(`${origin}/api/alerts?mode=index`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = await res.json();
      results.push({
        id: 'smn',
        name: 'SMN Alertas (CAP)',
        status: 'ok',
        lastSuccessAt: data?.updatedAt || nowIso,
        detail: `Índice CAP activo (${data?.totalItems ?? 0} avisos AR)`,
      });
    } else {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch {
    results.push({
      id: 'smn',
      name: 'SMN Alertas (CAP)',
      status: 'error',
      lastSuccessAt: null,
      detail: 'No se pudo consultar CAP/SMN',
    });
  }

  return NextResponse.json({
    syncedAt: nowIso,
    sources: results,
  });
}
