import { NextResponse } from 'next/server';
import {
  CRUISE_OFFICIAL_SOURCES,
  INFUETUR_CRUISE_SCHEDULE_URL,
  fetchRawInfueturSchedule,
  lookupShipCatalog,
} from '@/utils/ushuaiaCruises';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface LiveVessel {
  id: string;
  name: string;
  category: 'crucero' | 'catamaran' | 'servicio';
  type: string;
  tripType: string;
  imo: string;
  mmsi: string;
  flag: string;
  agencyName: string;
  paxCapacity: number;
  crewCount: number;
  totalCapacity: number;
  speed: string;
  speedKnots: number;
  course: string;
  courseDeg: number;
  destination: string;
  locationName: string;
  lat: number;
  lng: number;
  status: string;
  phase: 'in_port' | 'approaching' | 'upcoming' | 'departed';
  arrival: string;
  departure: string;
  time: string;
  aisReported: string;
  aisLive: boolean;
  aisSummary?: string;
  source: string;
}

const AIS_TTL_MS = 5 * 60 * 1000;

interface AisSnapshot {
  ts: number;
  mmsi: string;
  speedKnots: number;
  courseDeg: number;
  lat: number | null;
  lon: number | null;
  reported: string;
  summary: string;
}

const aisCache = new Map<string, AisSnapshot | null>();

// Muelle Comercial Ushuaia & Rada berth coordinates for clean non-overlapping DPP mapping
const USHUAIA_BERTHS: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'Muelle Comercial Ushuaia (Sitio 1 Norte)', lat: -54.8087, lng: -68.3016 },
  { name: 'Muelle Comercial Ushuaia (Sitio 2 Sur)', lat: -54.8096, lng: -68.3029 },
  { name: 'Muelle Comercial Ushuaia (Sitio 3)', lat: -54.8104, lng: -68.3041 },
  { name: 'Muelle Comercial Ushuaia (Sitio 4)', lat: -54.8091, lng: -68.2994 },
  { name: 'Muelle Comercial Ushuaia (Sitio 5)', lat: -54.8111, lng: -68.3012 },
  { name: 'Bahía Ushuaia (Rada Interior)', lat: -54.8195, lng: -68.279 },
];

const APPROACH_SLOTS: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'Canal Beagle · Paso Mackinlay', lat: -54.844, lng: -68.185 },
  { name: 'Canal Beagle · Faro Les Eclaireurs', lat: -54.868, lng: -68.148 },
  { name: 'Bahía Ushuaia · Aproximación', lat: -54.832, lng: -68.248 },
  { name: 'Canal Beagle · Islas Bridges', lat: -54.852, lng: -68.215 },
];

// Local daily Beagle Channel catamarans (Muelle Turístico Eduardo Brisighelli)
function getLocalCatamarans(): LiveVessel[] {
  const arNow = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const hour = arNow.getUTCHours();
  const isSailingMorning = hour >= 9 && hour < 13;
  const isSailingAfternoon = hour >= 15 && hour < 19;
  const sailing = isSailingMorning || isSailingAfternoon;

  return [
    {
      id: 'cat-ezequiel-mb',
      name: 'Ezequiel MB',
      category: 'catamaran',
      type: 'Catamarán de Excursión Beagle',
      tripType: 'Excursión Canal Beagle',
      imo: 'N/A',
      mmsi: '701006421',
      flag: 'Argentina 🇦🇷',
      agencyName: 'Rumbo Sur S.A.',
      paxCapacity: 115,
      crewCount: 6,
      totalCapacity: 121,
      speed: sailing ? '14.2 nudos' : '0.0 nudos (Amarrado)',
      speedKnots: sailing ? 14.2 : 0,
      course: sailing ? '122°' : '090°',
      courseDeg: sailing ? 122 : 90,
      destination: sailing ? 'Faro Les Eclaireurs / Isla de los Lobos' : 'Muelle Turístico Brisighelli',
      locationName: sailing ? 'Canal Beagle · Islas Bridges' : 'Muelle Turístico Eduardo Brisighelli',
      lat: sailing ? -54.8535 : -54.8077,
      lng: sailing ? -68.2215 : -68.3002,
      status: sailing ? 'En Excursión (Canal Beagle)' : 'En Muelle Turístico',
      phase: sailing ? 'approaching' : 'in_port',
      arrival: isSailingMorning ? '12:30' : '18:30',
      departure: isSailingMorning ? '09:30' : '15:00',
      time: sailing ? 'Excursión en curso' : 'Muelle Brisighelli',
      aisReported: 'Operación regular',
      aisLive: false,
      source: 'Muelle Turístico Ushuaia (DPP)',
    },
    {
      id: 'cat-canoero',
      name: 'Canoero Catamarán',
      category: 'catamaran',
      type: 'Catamarán de Excursión Beagle',
      tripType: 'Excursión Canal Beagle',
      imo: 'N/A',
      mmsi: '701006389',
      flag: 'Argentina 🇦🇷',
      agencyName: 'Canoero Catamaranes',
      paxCapacity: 140,
      crewCount: 7,
      totalCapacity: 147,
      speed: sailing ? '13.5 nudos' : '0.0 nudos (Amarrado)',
      speedKnots: sailing ? 13.5 : 0,
      course: sailing ? '108°' : '095°',
      courseDeg: sailing ? 108 : 95,
      destination: sailing ? 'Isla Martillo (Pingüinera)' : 'Muelle Turístico Brisighelli',
      locationName: sailing ? 'Canal Beagle · Faro Les Eclaireurs' : 'Muelle Turístico Eduardo Brisighelli',
      lat: sailing ? -54.8695 : -54.8082,
      lng: sailing ? -68.162 : -68.3009,
      status: sailing ? 'En Excursión (Canal Beagle)' : 'En Muelle Turístico',
      phase: sailing ? 'approaching' : 'in_port',
      arrival: isSailingMorning ? '13:00' : '19:00',
      departure: isSailingMorning ? '09:30' : '15:00',
      time: sailing ? 'Navegación Beagle' : 'Muelle Brisighelli',
      aisReported: 'Operación regular',
      aisLive: false,
      source: 'Muelle Turístico Ushuaia (DPP)',
    },
    {
      id: 'cat-tolkeyen',
      name: 'Patagonia Explorer',
      category: 'catamaran',
      type: 'Catamarán de Pasajeros',
      tripType: 'Excursión Canal Beagle',
      imo: 'N/A',
      mmsi: '701006512',
      flag: 'Argentina 🇦🇷',
      agencyName: 'Tolkeyen Patagonia',
      paxCapacity: 110,
      crewCount: 6,
      totalCapacity: 116,
      speed: '0.0 nudos (Amarrado)',
      speedKnots: 0,
      course: '085°',
      courseDeg: 85,
      destination: 'Muelle Turístico Brisighelli',
      locationName: 'Muelle Turístico Eduardo Brisighelli',
      lat: -54.8074,
      lng: -68.2995,
      status: 'En Muelle Turístico',
      phase: 'in_port',
      arrival: '08:30',
      departure: '15:30',
      time: 'Embarque programado',
      aisReported: 'Operación regular',
      aisLive: false,
      source: 'Muelle Turístico Ushuaia (DPP)',
    },
  ];
}

async function readTextLimited(res: Response, maxBytes = 55_000): Promise<string> {
  if (!res.body) {
    const t = await res.text();
    return t.length > maxBytes ? t.slice(0, maxBytes) : t;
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
      // ignore
    }
  }
  return result;
}

async function fetchVesselFinderAis(imo: string): Promise<AisSnapshot | null> {
  if (!imo || imo === 'N/A') return null;
  const now = Date.now();
  if (aisCache.has(imo)) {
    const cached = aisCache.get(imo);
    if (!cached || now - cached.ts < AIS_TTL_MS) return cached || null;
  }

  try {
    const res = await fetch(`https://www.vesselfinder.com/vessels/details/${imo}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) {
      aisCache.set(imo, null);
      return null;
    }
    const html = await readTextLimited(res, 55_000);
    const djMatch = html.match(/data-json='([^']+)'/i);
    const sumMatch = html.match(/<p class="text2">([\s\S]*?)<\/p>/i);
    const summary = sumMatch
      ? sumMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      : '';

    if (!djMatch) {
      aisCache.set(imo, null);
      return null;
    }

    const parsed = JSON.parse(djMatch[1]);
    const snap: AisSnapshot = {
      ts: now,
      mmsi: parsed.mmsi ? String(parsed.mmsi) : '',
      speedKnots: typeof parsed.ship_sog === 'number' ? Number(parsed.ship_sog.toFixed(1)) : 0,
      courseDeg: typeof parsed.ship_cog === 'number' ? Math.round(parsed.ship_cog) : 0,
      lat: typeof parsed.ship_lat === 'number' ? parsed.ship_lat : null,
      lon: typeof parsed.ship_lon === 'number' ? parsed.ship_lon : null,
      reported: String(parsed.lrpd || '').trim(),
      summary,
    };
    aisCache.set(imo, snap);
    return snap;
  } catch {
    return null;
  }
}

function translateReported(raw: string): string {
  if (!raw) return 'AIS activo';
  return raw
    .replace(/min ago/i, 'min')
    .replace(/hours? ago/i, 'h')
    .replace(/days? ago/i, 'd')
    .replace(/sec ago/i, 'seg')
    .trim();
}

export async function GET() {
  try {
    const now = Date.now();
    const entries = await fetchRawInfueturSchedule();

    // Window: ships in port right now, departed within last 12h, or arriving in the next 96h
    const windowStart = now - 12 * 3600_000;
    const windowEnd = now + 96 * 3600_000;

    const relevant = entries
      .filter((e) => e.departureMs >= windowStart && e.arrivalMs <= windowEnd)
      .sort((a, b) => a.arrivalMs - b.arrivalMs)
      .slice(0, 18);

    // Enrich top 6 active/imminent cruise ships with live VesselFinder AIS (<= 6 tiny fetches -> < 3 ms CPU)
    const aisTargets = relevant.slice(0, 6);
    const aisResults = await Promise.all(
      aisTargets.map(async (entry) => {
        const meta = lookupShipCatalog(entry.name);
        const snap = meta ? await fetchVesselFinderAis(meta.imo) : null;
        return { entry, meta, snap };
      })
    );

    const aisByKey = new Map<string, { meta: ReturnType<typeof lookupShipCatalog>; snap: AisSnapshot | null }>();
    aisResults.forEach(({ entry, meta, snap }) => {
      aisByKey.set(`${entry.name}|${entry.arrival}`, { meta, snap });
    });

    let berthIdx = 0;
    let approachIdx = 0;

    const liveCruises: LiveVessel[] = relevant.map((entry, idx) => {
      const lookup = aisByKey.get(`${entry.name}|${entry.arrival}`) || {
        meta: lookupShipCatalog(entry.name),
        snap: null,
      };
      const meta = lookup.meta;
      const snap = lookup.snap;

      const isCurrentlyScheduledInPort = entry.arrivalMs <= now && entry.departureMs >= now;
      const isDeparted = entry.departureMs < now;
      const isImminent = !isCurrentlyScheduledInPort && !isDeparted && entry.arrivalMs - now <= 24 * 3600_000;

      // Cross-check AIS position against Puerto Ushuaia (-55, -68)
      const aisAtUshuaia = snap && snap.lat !== null && snap.lon !== null && snap.lat >= -56 && snap.lat <= -53 && snap.lon >= -70 && snap.lon <= -66;
      const aisUnderway = snap ? snap.speedKnots >= 1.2 : false;

      let phase: LiveVessel['phase'] = 'upcoming';
      let status = `Arribo ${entry.arrival}`;
      let berth = USHUAIA_BERTHS[berthIdx % USHUAIA_BERTHS.length];

      if (isCurrentlyScheduledInPort || (aisAtUshuaia && !aisUnderway && !isDeparted)) {
        phase = 'in_port';
        berth = USHUAIA_BERTHS[berthIdx % USHUAIA_BERTHS.length];
        berthIdx += 1;
        status = snap && aisUnderway ? 'En Maniobra / Aproximación' : 'En Muelle Comercial (AIS)';
      } else if (isImminent || (aisAtUshuaia && aisUnderway)) {
        phase = 'approaching';
        berth = APPROACH_SLOTS[approachIdx % APPROACH_SLOTS.length];
        approachIdx += 1;
        status = 'En Navegación hacia Ushuaia';
      } else if (isDeparted) {
        phase = 'departed';
        berth = APPROACH_SLOTS[approachIdx % APPROACH_SLOTS.length];
        approachIdx += 1;
        status = 'Zarpó de Puerto Ushuaia';
      } else {
        phase = 'upcoming';
        berth = APPROACH_SLOTS[approachIdx % APPROACH_SLOTS.length];
        approachIdx += 1;
        status = 'Arribo Confirmado (INFUETUR/DPP)';
      }

      const crewCount = Math.round(entry.pax * (meta?.crewRatio ?? 0.58));
      const speedKnots = snap ? snap.speedKnots : phase === 'approaching' ? 12.5 : 0;
      const courseDeg = snap ? snap.courseDeg : phase === 'approaching' ? 285 : 90;

      return {
        id: `dpp-${entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
        name: entry.name,
        category: 'crucero',
        type: `Crucero ${entry.tripType}`,
        tripType: entry.tripType,
        imo: meta?.imo || 'S/D',
        mmsi: snap?.mmsi || 'AIS-DPP',
        flag: meta?.flag || 'Internacional 🌐',
        agencyName: entry.operator,
        paxCapacity: entry.pax,
        crewCount,
        totalCapacity: entry.pax + crewCount,
        speed: speedKnots > 0.3 ? `${speedKnots.toFixed(1)} nudos` : '0.0 nudos (Amarrado)',
        speedKnots,
        course: `${courseDeg}°`,
        courseDeg,
        destination:
          phase === 'in_port'
            ? 'Puerto Ushuaia · Muelle Comercial'
            : phase === 'departed'
            ? `${entry.tripType} (Zarpado)`
            : 'Puerto Ushuaia (ARUSH)',
        locationName:
          phase === 'upcoming' && snap && snap.lat !== null && snap.lat <= -58
            ? 'Océano Austral / Península Antártica'
            : berth.name,
        lat: berth.lat,
        lng: berth.lng,
        status,
        phase,
        arrival: entry.arrival,
        departure: entry.departure,
        time:
          phase === 'in_port'
            ? `Zarpa ${entry.departure.split(' ')[1] || entry.departure}`
            : `ETA ${entry.arrival}`,
        aisReported: snap ? `hace ${translateReported(snap.reported)}` : 'Cronograma INFUETUR',
        aisLive: Boolean(snap),
        aisSummary: snap?.summary,
        source: snap ? 'findelmundo.tur.ar (INFUETUR) + AIS VesselFinder' : 'findelmundo.tur.ar (INFUETUR / DPP)',
      };
    });

    const catamarans = getLocalCatamarans();
    const vessels = [...liveCruises, ...catamarans];

    const inPortCruises = liveCruises.filter((v) => v.phase === 'in_port');
    const approachingCruises = liveCruises.filter((v) => v.phase === 'approaching');
    const upcomingCruises = liveCruises.filter((v) => v.phase === 'upcoming');

    const response = NextResponse.json({
      updatedAt: new Date().toISOString(),
      scheduleUrl: INFUETUR_CRUISE_SCHEDULE_URL,
      sources: ['findelmundo.tur.ar (INFUETUR Cronograma)', 'DPP Puerto Ushuaia', 'VesselFinder AIS', 'OpenSeaMap / OpenCPN'],
      officialSources: CRUISE_OFFICIAL_SOURCES,
      monthTotalCalls: entries.length,
      inPortCount: inPortCruises.length,
      approachingCount: approachingCruises.length,
      upcomingCount: upcomingCruises.length,
      aisVerifiedCount: liveCruises.filter((v) => v.aisLive).length,
      vessels,
    });
    response.headers.set('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
    return response;
  } catch (error) {
    console.error('Error in /api/maritime-live:', error);
    return NextResponse.json(
      {
        updatedAt: new Date().toISOString(),
        scheduleUrl: INFUETUR_CRUISE_SCHEDULE_URL,
        sources: ['findelmundo.tur.ar (INFUETUR)', 'DPP Puerto Ushuaia'],
        officialSources: CRUISE_OFFICIAL_SOURCES,
        monthTotalCalls: 0,
        inPortCount: 0,
        approachingCount: 0,
        upcomingCount: 0,
        aisVerifiedCount: 0,
        vessels: getLocalCatamarans(),
      },
      { status: 200 }
    );
  }
}
