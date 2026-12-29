export interface OfficialCruiseSource {
  id: string;
  name: string;
  organization: string;
  url: string;
  role: string;
  liveSync: boolean;
}

export interface CruiseScheduleEntry {
  id: string;
  name: string;
  operator: string;
  arrival: string;
  departure: string;
  arrivalMs: number;
  departureMs: number;
  pax: number;
  tripType: string;
  imo: string;
  flag: string;
  crewCount: number;
  phase: 'in_port' | 'approaching' | 'upcoming' | 'departed';
  status: string;
}

export interface LiveCruiseScheduleSummary {
  fetchedAt: string;
  sourceUrl: string;
  monthLabel: string;
  totalCalls: number;
  uniqueShips: number;
  totalPax: number;
  inPortCount: number;
  approachingCount: number;
  upcomingCount: number;
  segments: Array<{
    tipo: string;
    recaladas: number;
    porcentaje: number;
    descripcion: string;
    color: string;
  }>;
  entries: CruiseScheduleEntry[];
}

export const INFUETUR_CRUISE_SCHEDULE_URL = 'https://findelmundo.tur.ar/es/cruceros/cronograma';

export const CRUISE_OFFICIAL_SOURCES: OfficialCruiseSource[] = [
  {
    id: 'findelmundo-cronograma',
    name: 'Cronograma Oficial de Cruceros Ushuaia',
    organization: 'INFUETUR · Fin del Mundo',
    url: INFUETUR_CRUISE_SCHEDULE_URL,
    role: 'Arribos, partidas, operadores y capacidad de pasajeros en vivo',
    liveSync: true,
  },
  {
    id: 'infuetur-estadistica',
    name: 'Estadísticas de Temporada de Cruceros',
    organization: 'INFUETUR Tierra del Fuego',
    url: 'https://infuetur.gob.ar/estadistica/temporada_de_cruceros',
    role: 'Informes estacionales, histórico y proyección de recaladas',
    liveSync: false,
  },
  {
    id: 'dpp-ushuaia',
    name: 'Dirección Provincial de Puertos (DPP)',
    organization: 'Puerto de Ushuaia',
    url: 'https://www.dpp.gob.ar/web/',
    role: 'Autoridad portuaria, sitios de atraque y operación de muelle',
    liveSync: false,
  },
  {
    id: 'vesselfinder-ais',
    name: 'Radar Satelital AIS · Puerto Ushuaia',
    organization: 'VesselFinder AIS',
    url: 'https://www.vesselfinder.com/?bbox=-69.5,-55.5,-67.0,-54.2',
    role: 'Posición en tiempo real, velocidad SOG, rumbo COG e IMO/MMSI',
    liveSync: true,
  },
  {
    id: 'opencpn-charts',
    name: 'Cartografía Náutica Canal Beagle',
    organization: 'OpenCPN / OpenSeaMap',
    url: 'https://opencpn.org/',
    role: 'Derrotas, fondeaderos y referencias náuticas del Canal Beagle',
    liveSync: false,
  },
];

// IMO & flag catalog for Antarctic, Regional & Bioceanic cruise ships visiting Puerto Ushuaia
export const USHUAIA_SHIP_IMOS: Record<string, { imo: string; flag: string; crewRatio: number }> = {
  'SCENIC ECLIPSE': { imo: '9797371', flag: 'Malta 🇲🇹', crewRatio: 0.78 },
  'SCENIC ECLIPSE II': { imo: '9850460', flag: 'Malta 🇲🇹', crewRatio: 0.78 },
  'VIKING POLARIS': { imo: '9863209', flag: 'Noruega 🇳🇴', crewRatio: 0.68 },
  'VIKING OCTANTIS': { imo: '9863194', flag: 'Noruega 🇳🇴', crewRatio: 0.68 },
  'VIKING JUPITER': { imo: '9796262', flag: 'Noruega 🇳🇴', crewRatio: 0.5 },
  'NAT. GEO. ENDURANCE': { imo: '9842554', flag: 'Bahamas 🇧🇸', crewRatio: 0.8 },
  'NATIONAL GEOGRAPHIC ENDURANCE': { imo: '9842554', flag: 'Bahamas 🇧🇸', crewRatio: 0.8 },
  'NAT. GEO. RESOLUTION': { imo: '9880685', flag: 'Bahamas 🇧🇸', crewRatio: 0.8 },
  'NAT. GEO. EXPLORER': { imo: '8019356', flag: 'Bahamas 🇧🇸', crewRatio: 0.7 },
  'WORLD TRAVELLER': { imo: '9904807', flag: 'Portugal 🇵🇹', crewRatio: 0.65 },
  'WORLD NAVIGATOR': { imo: '9904807', flag: 'Portugal 🇵🇹', crewRatio: 0.65 },
  'WORLD VOYAGER': { imo: '9871529', flag: 'Portugal 🇵🇹', crewRatio: 0.65 },
  'WORLD EXPLORER': { imo: '9835719', flag: 'Portugal 🇵🇹', crewRatio: 0.65 },
  'OCEAN ALBATROS': { imo: '9880661', flag: 'Portugal 🇵🇹', crewRatio: 0.55 },
  'OCEAN VICTORY': { imo: '9868869', flag: 'Bahamas 🇧🇸', crewRatio: 0.55 },
  'OCEAN EXPLORER': { imo: '9883194', flag: 'Bahamas 🇧🇸', crewRatio: 0.62 },
  'OCEAN NOVA': { imo: '8913916', flag: 'Bahamas 🇧🇸', crewRatio: 0.5 },
  'OCEAN ENDEAVOUR': { imo: '7625811', flag: 'Islas Marshall 🇲🇭', crewRatio: 0.6 },
  'STELLA AUSTRALIS': { imo: '9534913', flag: 'Chile 🇨🇱', crewRatio: 0.32 },
  'VENTUS AUSTRALIS': { imo: '9791248', flag: 'Chile 🇨🇱', crewRatio: 0.32 },
  'USHUAIA': { imo: '7023700', flag: 'Comoras 🇰🇲', crewRatio: 0.45 },
  'EXPEDITION': { imo: '7211074', flag: 'Liberia 🇱🇷', crewRatio: 0.5 },
  'HONDIUS': { imo: '9811488', flag: 'Países Bajos 🇳🇱', crewRatio: 0.42 },
  'ORTELIUS': { imo: '8700280', flag: 'Chipre 🇨🇾', crewRatio: 0.45 },
  'PLANCIUS': { imo: '7432044', flag: 'Países Bajos 🇳🇱', crewRatio: 0.42 },
  'ULTRAMARINE': { imo: '9861029', flag: 'Islas Marshall 🇲🇭', crewRatio: 0.7 },
  'GREG MORTIMER': { imo: '9834648', flag: 'Bahamas 🇧🇸', crewRatio: 0.65 },
  'SYLVIA EARLE': { imo: '9872327', flag: 'Bahamas 🇧🇸', crewRatio: 0.65 },
  'DOUGLAS MAWSON': { imo: '9992713', flag: 'Bahamas 🇧🇸', crewRatio: 0.65 },
  'MAGELLAN EXPLORER': { imo: '9856830', flag: 'Chile 🇨🇱', crewRatio: 0.62 },
  'MAGELLAN DISCOVERER': { imo: '9987342', flag: 'Chile 🇨🇱', crewRatio: 0.62 },
  'DISCOVERER': { imo: '9856830', flag: 'Bahamas 🇧🇸', crewRatio: 0.6 },
  'SEAVENTURE': { imo: '8800195', flag: 'Chipre 🇨🇾', crewRatio: 0.55 },
  'SEA SPIRIT': { imo: '8802868', flag: 'Bahamas 🇧🇸', crewRatio: 0.62 },
  'ISLAND SKY': { imo: '8802894', flag: 'Bahamas 🇧🇸', crewRatio: 0.64 },
  'SILVER WIND': { imo: '8903935', flag: 'Bahamas 🇧🇸', crewRatio: 0.8 },
  'SILVER CLOUD': { imo: '8903923', flag: 'Bahamas 🇧🇸', crewRatio: 0.8 },
  'SILVER ENDEAVOUR': { imo: '9821873', flag: 'Bahamas 🇧🇸', crewRatio: 0.95 },
  'SEABOURN VENTURE': { imo: '9862023', flag: 'Bahamas 🇧🇸', crewRatio: 0.75 },
  'SEABOURN PURSUIT': { imo: '9862035', flag: 'Bahamas 🇧🇸', crewRatio: 0.75 },
  'SH VEGA': { imo: '9895252', flag: 'Chipre 🇨🇾', crewRatio: 0.78 },
  'SH DIANA': { imo: '9921740', flag: 'Chipre 🇨🇾', crewRatio: 0.72 },
  'SH MINERVA': { imo: '9895240', flag: 'Chipre 🇨🇾', crewRatio: 0.78 },
  'ROALD AMUNDSEN': { imo: '9813072', flag: 'Noruega 🇳🇴', crewRatio: 0.35 },
  'FRIDTJOF NANSEN': { imo: '9813084', flag: 'Noruega 🇳🇴', crewRatio: 0.35 },
  'FRAM': { imo: '9370018', flag: 'Noruega 🇳🇴', crewRatio: 0.38 },
  'LE BOREAL': { imo: '9502506', flag: 'Francia 🇫🇷', crewRatio: 0.55 },
  'L AUSTRAL': { imo: '9502518', flag: 'Francia 🇫🇷', crewRatio: 0.55 },
  'LE LYRIAL': { imo: '9704130', flag: 'Francia 🇫🇷', crewRatio: 0.55 },
  'LE SOLEAL': { imo: '9641675', flag: 'Francia 🇫🇷', crewRatio: 0.55 },
  'LE COMMANDANT CHARCOT': { imo: '9846249', flag: 'Francia 🇫🇷', crewRatio: 0.75 },
  'HANSEATIC INSPIRATION': { imo: '9817145', flag: 'Malta 🇲🇹', crewRatio: 0.75 },
  'HANSEATIC NATURE': { imo: '9817133', flag: 'Malta 🇲🇹', crewRatio: 0.75 },
  'HANSEATIC SPIRIT': { imo: '9857640', flag: 'Malta 🇲🇹', crewRatio: 0.75 },
  'OOSTERDAM': { imo: '9221281', flag: 'Países Bajos 🇳🇱', crewRatio: 0.42 },
  'SAPPHIRE PRINCESS': { imo: '9228186', flag: 'Bermudas 🇧🇲', crewRatio: 0.41 },
  'MAJESTIC PRINCESS': { imo: '9614141', flag: 'Reino Unido 🇬🇧', crewRatio: 0.38 },
  'CORAL PRINCESS': { imo: '9229659', flag: 'Bermudas 🇧🇲', crewRatio: 0.45 },
  'CELEBRITY EQUINOX': { imo: '9372456', flag: 'Malta 🇲🇹', crewRatio: 0.44 },
  'COSTA SERENA': { imo: '9343132', flag: 'Italia 🇮🇹', crewRatio: 0.36 },
  'NORWEGIAN STAR': { imo: '9195157', flag: 'Bahamas 🇧🇸', crewRatio: 0.44 },
  'MARINA': { imo: '9438066', flag: 'Islas Marshall 🇲🇭', crewRatio: 0.62 },
  'AZAMARA PURSUIT': { imo: '9210220', flag: 'Malta 🇲🇹', crewRatio: 0.58 },
  'SEVEN SEAS SPLENDOR': { imo: '9807085', flag: 'Islas Marshall 🇲🇭', crewRatio: 0.72 },
  'BARK EUROPA': { imo: '8951932', flag: 'Países Bajos 🇳🇱', crewRatio: 0.3 },
  'OCTOPUS': { imo: '1007213', flag: 'Islas Caimán 🇰🇾', crewRatio: 1.5 },
  'VESTLAND ADVENTURER': { imo: '9238193', flag: 'Noruega 🇳🇴', crewRatio: 0.5 },
};

const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const SCHEDULE_TTL_MS = 10 * 60 * 1000;

interface RawScheduleEntry {
  name: string;
  operator: string;
  arrival: string;
  departure: string;
  arrivalMs: number;
  departureMs: number;
  pax: number;
  tripType: string;
}

let cachedRawSchedule: { ts: number; entries: RawScheduleEntry[] } | null = null;

export function parseArDateTime(str: string): number {
  const m = str.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/);
  if (!m) return NaN;
  const [, d, mo, y, h, mi] = m.map(Number);
  // Argentina UTC-3 => add 3 hours to convert to UTC epoch
  return Date.UTC(y, mo - 1, d, h + 3, mi, 0);
}

export function lookupShipCatalog(rawName: string): { imo: string; flag: string; crewRatio: number } | null {
  const clean = rawName
    .toUpperCase()
    .replace(/['’`´]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (USHUAIA_SHIP_IMOS[clean]) return USHUAIA_SHIP_IMOS[clean];
  for (const [key, val] of Object.entries(USHUAIA_SHIP_IMOS)) {
    if (clean.includes(key) || key.includes(clean)) return val;
  }
  return null;
}

export async function fetchRawInfueturSchedule(): Promise<RawScheduleEntry[]> {
  const now = Date.now();
  if (cachedRawSchedule && now - cachedRawSchedule.ts < SCHEDULE_TTL_MS) {
    return cachedRawSchedule.entries;
  }

  try {
    const res = await fetch(INFUETUR_CRUISE_SCHEDULE_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5500),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) return cachedRawSchedule?.entries || [];
    const html = await res.text();
    const rows = [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)];
    const entries: RawScheduleEntry[] = [];

    for (const m of rows) {
      const tds = [...m[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((t) =>
        t[1]
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      );
      if (tds.length >= 6 && /\d{1,2}\/\d{1,2}\/\d{4}/.test(tds[2])) {
        const arrivalMs = parseArDateTime(tds[2]);
        const departureMs = parseArDateTime(tds[3]);
        if (!Number.isNaN(arrivalMs)) {
          entries.push({
            name: tds[0],
            operator: tds[1],
            arrival: tds[2],
            departure: tds[3],
            arrivalMs,
            departureMs: Number.isNaN(departureMs) ? arrivalMs + 10 * 3600_000 : departureMs,
            pax: parseInt(tds[4], 10) || 150,
            tripType: tds[5] || 'Antártico',
          });
        }
      }
    }

    if (entries.length > 0) {
      cachedRawSchedule = { ts: now, entries };
    }
    return entries;
  } catch {
    return cachedRawSchedule?.entries || [];
  }
}

export async function getLiveCruiseScheduleSummary(): Promise<LiveCruiseScheduleSummary | null> {
  const raw = await fetchRawInfueturSchedule();
  if (raw.length === 0) return null;

  const now = Date.now();
  const uniqueShipNames = new Set<string>();
  let totalPax = 0;
  let antarcticCalls = 0;
  let internationalCalls = 0;
  let regionalCalls = 0;

  const entries: CruiseScheduleEntry[] = raw.map((e, idx) => {
    uniqueShipNames.add(e.name.toUpperCase());
    totalPax += e.pax;

    const lowerType = e.tripType.toLowerCase();
    if (lowerType.includes('internacional') || lowerType.includes('bioce')) {
      internationalCalls += 1;
    } else if (lowerType.includes('regional')) {
      regionalCalls += 1;
    } else {
      antarcticCalls += 1;
    }

    const meta = lookupShipCatalog(e.name);
    const crewCount = Math.round(e.pax * (meta?.crewRatio ?? 0.55));
    let phase: CruiseScheduleEntry['phase'] = 'upcoming';
    let status = 'Programado';

    if (e.arrivalMs <= now && e.departureMs >= now) {
      phase = 'in_port';
      status = 'En Puerto Hoy';
    } else if (e.departureMs < now) {
      phase = 'departed';
      status = 'Zarpó';
    } else if (e.arrivalMs - now <= 24 * 3600_000) {
      phase = 'approaching';
      status = 'Arriba en 24h';
    }

    return {
      id: `infuetur-${e.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
      name: e.name,
      operator: e.operator,
      arrival: e.arrival,
      departure: e.departure,
      arrivalMs: e.arrivalMs,
      departureMs: e.departureMs,
      pax: e.pax,
      tripType: e.tripType,
      imo: meta?.imo || 'S/D',
      flag: meta?.flag || 'Internacional 🌐',
      crewCount,
      phase,
      status,
    };
  });

  // Determine month label from the first valid arrival date
  const firstMatch = raw[0]?.arrival.match(/\d{1,2}\/(\d{1,2})\/(\d{4})/);
  const monthLabel = firstMatch
    ? `${MONTH_NAMES_ES[Math.max(0, Number(firstMatch[1]) - 1)] || ''} ${firstMatch[2]}`.trim()
    : 'Mes en curso';

  const total = entries.length;
  const pct = (count: number) => Number(((count / Math.max(1, total)) * 100).toFixed(1));

  return {
    fetchedAt: new Date(now).toISOString(),
    sourceUrl: INFUETUR_CRUISE_SCHEDULE_URL,
    monthLabel,
    totalCalls: total,
    uniqueShips: uniqueShipNames.size,
    totalPax,
    inPortCount: entries.filter((e) => e.phase === 'in_port').length,
    approachingCount: entries.filter((e) => e.phase === 'approaching').length,
    upcomingCount: entries.filter((e) => e.phase === 'upcoming' || e.phase === 'approaching').length,
    segments: [
      {
        tipo: 'Cruceros Antárticos (Expedición)',
        recaladas: antarcticCalls,
        porcentaje: pct(antarcticCalls),
        descripcion: 'Viajes al continente antártico y espacios asociados desde Puerto Ushuaia.',
        color: '#2563eb',
      },
      {
        tipo: 'Cruceros Internacionales / Bioceánicos',
        recaladas: internationalCalls,
        porcentaje: pct(internationalCalls),
        descripcion: 'Líneas internacionales con escala en Ushuaia en itinerarios del cono sur.',
        color: '#0e7490',
      },
      {
        tipo: 'Cruceros Regionales',
        recaladas: regionalCalls,
        porcentaje: pct(regionalCalls),
        descripcion: 'Canal Beagle, Estrecho de Magallanes y Cabo de Hornos (Atlántico/Pacífico Sur).',
        color: '#7c3aed',
      },
    ],
    entries,
  };
}
