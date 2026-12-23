import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface LiveAircraft {
  icao24: string;
  callsign: string;
  flightNumber: string;
  airline: string;
  registration?: string;
  aircraftType?: string;
  country: string;
  lat: number;
  lon: number;
  altitudeFt: number;
  altitudeM: number;
  speedKmh: number;
  heading: number;
  verticalRateMs: number;
  onGround: boolean;
  originCode?: string;
  originCity?: string;
  destCode?: string;
  destCity?: string;
  routeLabel?: string;
  isTdfRoute: boolean;
  tdfTarget?: 'USH' | 'RGA' | null;
  distanceToUshKm: number;
  distanceToRgaKm: number;
  source: 'OpenSky' | 'adsb.lol' | 'OpenSky+adsb.lol';
}

interface CachedRoute {
  ts: number;
  originCode?: string;
  originCity?: string;
  destCode?: string;
  destCity?: string;
  iataFlight?: string;
}

const ROUTE_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const FEED_CACHE_TTL_MS = 12 * 1000; // 12 seconds shared cache

const routeCache = new Map<string, CachedRoute | null>();
let lastFeedSnapshot: { ts: number; payload: any } | null = null;

// Airline prefix dictionary (ICAO 3-letter -> Airline + IATA 2-letter)
const AIRLINE_PREFIXES: Record<string, { name: string; iata: string }> = {
  ARG: { name: 'Aerolíneas Argentinas', iata: 'AR' },
  AUT: { name: 'Austral / Aerolíneas', iata: 'AR' },
  FBZ: { name: 'Flybondi', iata: 'FO' },
  JES: { name: 'JetSMART Argentina', iata: 'WJ' },
  JAT: { name: 'JetSMART', iata: 'JA' },
  LDE: { name: 'LADE', iata: 'LD' },
  LAN: { name: 'LATAM', iata: 'LA' },
  LXP: { name: 'LATAM Express', iata: 'LU' },
  LPE: { name: 'LATAM Perú', iata: 'LP' },
  TAM: { name: 'LATAM Brasil', iata: 'JJ' },
  SKU: { name: 'Sky Airline', iata: 'H2' },
  GLO: { name: 'GOL Linhas Aéreas', iata: 'G3' },
  AZU: { name: 'Azul', iata: 'AD' },
  AVA: { name: 'Avianca', iata: 'AV' },
  CMP: { name: 'Copa Airlines', iata: 'CM' },
  AAL: { name: 'American Airlines', iata: 'AA' },
  UAL: { name: 'United Airlines', iata: 'UA' },
  DAL: { name: 'Delta Air Lines', iata: 'DL' },
  IBE: { name: 'Iberia', iata: 'IB' },
  AEA: { name: 'Air Europa', iata: 'UX' },
  AFR: { name: 'Air France', iata: 'AF' },
  KLM: { name: 'KLM', iata: 'KL' },
  DLH: { name: 'Lufthansa', iata: 'LH' },
  BAW: { name: 'British Airways', iata: 'BA' },
  ITY: { name: 'ITA Airways', iata: 'AZ' },
  FAG: { name: 'Fuerza Aérea Argentina', iata: 'FAA' },
  AND: { name: 'Andes Líneas Aéreas', iata: 'OY' },
  LAP: { name: 'LATAM Paraguay', iata: 'PZ' },
  BOV: { name: 'BoA', iata: 'OB' },
};

const TDF_IATA = new Set(['USH', 'RGA']);
const TDF_ICAO = new Set(['SAWH', 'SAWE']);

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function decodeCallsign(callsign: string): { airline: string; flightNumber: string; isCommercial: boolean } {
  const clean = callsign.trim().toUpperCase();
  const prefix = clean.slice(0, 3);
  const numPart = clean.slice(3).replace(/^0+/, '');
  const match = AIRLINE_PREFIXES[prefix];
  if (match && /^\d+[A-Z]?$/.test(clean.slice(3))) {
    return {
      airline: match.name,
      flightNumber: `${match.iata} ${numPart || clean.slice(3)}`,
      isCommercial: true,
    };
  }
  if (match) {
    return { airline: match.name, flightNumber: clean, isCommercial: true };
  }
  if (clean.startsWith('LV')) {
    return { airline: 'Aviación General (AR)', flightNumber: clean, isCommercial: false };
  }
  return { airline: 'Vuelo Privado / Regional', flightNumber: clean || 'S/D', isCommercial: false };
}

async function fetchOpenSkyArgentina(): Promise<Map<string, Partial<LiveAircraft>>> {
  const result = new Map<string, Partial<LiveAircraft>>();
  try {
    const res = await fetch(
      'https://opensky-network.org/api/states/all?lamin=-56.2&lomin=-74.5&lamax=-21.5&lomax=-53.0',
      {
        cache: 'no-store',
        signal: AbortSignal.timeout(4500),
        headers: { 'User-Agent': 'WikiApp-TDF-Tracker/1.0' },
      }
    );
    if (!res.ok) return result;
    const json = await res.json();
    const states: any[] = Array.isArray(json?.states) ? json.states : [];

    for (const s of states) {
      const icao24 = String(s[0] || '').toLowerCase();
      const lon = typeof s[5] === 'number' ? s[5] : null;
      const lat = typeof s[6] === 'number' ? s[6] : null;
      if (!icao24 || lat === null || lon === null) continue;

      const callsign = String(s[1] || '').trim().toUpperCase();
      const altM = typeof s[7] === 'number' ? Math.max(0, Math.round(s[7])) : typeof s[13] === 'number' ? Math.max(0, Math.round(s[13])) : 0;
      const speedKmh = typeof s[9] === 'number' ? Math.round(s[9] * 3.6) : 0;
      const heading = typeof s[10] === 'number' ? Math.round(s[10]) : 0;
      const verticalRateMs = typeof s[11] === 'number' ? Number(s[11].toFixed(1)) : 0;

      result.set(icao24, {
        icao24,
        callsign,
        country: String(s[2] || 'Argentina'),
        lat: Number(lat.toFixed(4)),
        lon: Number(lon.toFixed(4)),
        altitudeM: altM,
        altitudeFt: Math.round(altM * 3.28084),
        speedKmh,
        heading,
        verticalRateMs,
        onGround: Boolean(s[8]),
        source: 'OpenSky',
      });
    }
  } catch {
    // fallback to adsb.lol below
  }
  return result;
}

async function fetchAdsbLolZones(): Promise<Map<string, Partial<LiveAircraft>>> {
  const result = new Map<string, Partial<LiveAircraft>>();
  // 3 strategic 250nm zones covering Tierra del Fuego, Patagonia & Buenos Aires/Centro
  const zones = [
    [-54.3, -68.0, 250],
    [-44.5, -67.8, 250],
    [-34.7, -58.5, 250],
  ];

  await Promise.all(
    zones.map(async ([zLat, zLon, dist]) => {
      try {
        const res = await fetch(`https://api.adsb.lol/v2/point/${zLat}/${zLon}/${dist}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(4000),
          headers: { 'User-Agent': 'WikiApp-TDF-Tracker/1.0' },
        });
        if (!res.ok) return;
        const json = await res.json();
        const list: any[] = Array.isArray(json?.ac) ? json.ac : [];
        for (const ac of list) {
          const hex = String(ac.hex || '').toLowerCase();
          if (!hex || typeof ac.lat !== 'number' || typeof ac.lon !== 'number') continue;
          const onGround = ac.alt_baro === 'ground' || ac.alt_baro === 0;
          const altFt = typeof ac.alt_baro === 'number' ? Math.max(0, Math.round(ac.alt_baro)) : 0;
          const speedKmh = typeof ac.gs === 'number' ? Math.round(ac.gs * 1.852) : 0;
          const heading = typeof ac.track === 'number' ? Math.round(ac.track) : 0;
          const vRateMs = typeof ac.baro_rate === 'number' ? Number((ac.baro_rate * 0.00508).toFixed(1)) : 0;

          result.set(hex, {
            icao24: hex,
            callsign: String(ac.flight || '').trim().toUpperCase(),
            registration: ac.r ? String(ac.r).trim() : undefined,
            aircraftType: ac.t ? String(ac.t).trim() : undefined,
            country: 'Argentina',
            lat: Number(ac.lat.toFixed(4)),
            lon: Number(ac.lon.toFixed(4)),
            altitudeFt: altFt,
            altitudeM: Math.round(altFt / 3.28084),
            speedKmh,
            heading,
            verticalRateMs: vRateMs,
            onGround,
            source: 'adsb.lol',
          });
        }
      } catch {
        // ignore single zone error
      }
    })
  );
  return result;
}

async function lookupRoute(callsign: string): Promise<CachedRoute | null> {
  const key = callsign.trim().toUpperCase();
  if (!key || key.length < 4) return null;

  const now = Date.now();
  if (routeCache.has(key)) {
    const entry = routeCache.get(key);
    if (!entry || now - entry.ts < ROUTE_CACHE_TTL_MS) {
      return entry || null;
    }
  }

  try {
    const res = await fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(key)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
      headers: { 'User-Agent': 'WikiApp-TDF-Tracker/1.0' },
    });
    if (!res.ok) {
      routeCache.set(key, null);
      return null;
    }
    const json = await res.json();
    const fr = json?.response?.flightroute;
    if (!fr || !fr.origin || !fr.destination) {
      routeCache.set(key, null);
      return null;
    }
    const route: CachedRoute = {
      ts: now,
      originCode: fr.origin.iata_code || fr.origin.icao_code || undefined,
      originCity: fr.origin.municipality || fr.origin.name || undefined,
      destCode: fr.destination.iata_code || fr.destination.icao_code || undefined,
      destCity: fr.destination.municipality || fr.destination.name || undefined,
      iataFlight: fr.callsign_iata || undefined,
    };
    routeCache.set(key, route);
    return route;
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const now = Date.now();
    if (lastFeedSnapshot && now - lastFeedSnapshot.ts < FEED_CACHE_TTL_MS) {
      const cachedResp = NextResponse.json(lastFeedSnapshot.payload);
      cachedResp.headers.set('Cache-Control', 'public, s-maxage=12, stale-while-revalidate=20');
      return cachedResp;
    }

    const [openSkyMap, adsbMap] = await Promise.all([
      fetchOpenSkyArgentina(),
      fetchAdsbLolZones(),
    ]);

    const mergedKeys = new Set<string>([...openSkyMap.keys(), ...adsbMap.keys()]);
    const rawList: LiveAircraft[] = [];

    for (const key of mergedKeys) {
      const os = openSkyMap.get(key);
      const al = adsbMap.get(key);
      // Prefer adsb.lol telemetry when both exist (includes registration + aircraft type), fallback to OpenSky
      const base = al || os;
      if (!base || base.lat === undefined || base.lon === undefined) continue;

      const callsign = (al?.callsign || os?.callsign || '').trim().toUpperCase();
      const decoded = decodeCallsign(callsign);
      const distUsh = haversineKm(base.lat, base.lon, -54.8433, -68.2958);
      const distRga = haversineKm(base.lat, base.lon, -53.7777, -67.7494);

      const source: LiveAircraft['source'] = os && al ? 'OpenSky+adsb.lol' : al ? 'adsb.lol' : 'OpenSky';

      rawList.push({
        icao24: key,
        callsign: callsign || key.toUpperCase(),
        flightNumber: decoded.flightNumber,
        airline: decoded.airline,
        registration: al?.registration,
        aircraftType: al?.aircraftType,
        country: os?.country || al?.country || 'Argentina',
        lat: base.lat,
        lon: base.lon,
        altitudeFt: base.altitudeFt ?? 0,
        altitudeM: base.altitudeM ?? 0,
        speedKmh: base.speedKmh ?? 0,
        heading: base.heading ?? 0,
        verticalRateMs: base.verticalRateMs ?? 0,
        onGround: Boolean(base.onGround),
        isTdfRoute: base.lat <= -50.2 || distUsh <= 420 || distRga <= 420,
        tdfTarget: distUsh <= 420 ? 'USH' : distRga <= 420 ? 'RGA' : null,
        distanceToUshKm: distUsh,
        distanceToRgaKm: distRga,
        source,
      });
    }

    // Prioritize Argentine commercial flights (and southernmost planes) for route resolution (max 8 uncached lookups per call to keep CPU < 4 ms)
    const routeCandidates = rawList
      .filter((a) => {
        const prefix = a.callsign.slice(0, 3);
        return prefix in AIRLINE_PREFIXES && /\d/.test(a.callsign);
      })
      .sort((a, b) => a.lat - b.lat); // southernmost first!

    let uncachedLookups = 0;
    const routesToResolve: LiveAircraft[] = [];
    for (const ac of routeCandidates) {
      if (routeCache.has(ac.callsign)) {
        routesToResolve.push(ac);
      } else if (uncachedLookups < 8) {
        routesToResolve.push(ac);
        uncachedLookups += 1;
      }
    }

    await Promise.all(
      routesToResolve.map(async (ac) => {
        const rt = await lookupRoute(ac.callsign);
        if (!rt) return;
        ac.originCode = rt.originCode;
        ac.originCity = rt.originCity;
        ac.destCode = rt.destCode;
        ac.destCity = rt.destCity;
        if (rt.originCode && rt.destCode) {
          ac.routeLabel = `${rt.originCode} ➔ ${rt.destCode}`;
        }
        const touchesUsh = rt.originCode === 'USH' || rt.destCode === 'USH' || TDF_ICAO.has(rt.originCode || '') || TDF_ICAO.has(rt.destCode || '');
        const touchesRga = rt.originCode === 'RGA' || rt.destCode === 'RGA';
        if (touchesUsh || touchesRga || TDF_IATA.has(rt.originCode || '') || TDF_IATA.has(rt.destCode || '')) {
          ac.isTdfRoute = true;
          ac.tdfTarget = touchesRga && !touchesUsh ? 'RGA' : 'USH';
        }
      })
    );

    // Sort: TDF routes first, then airborne commercial flights, then closest to TDF
    rawList.sort((a, b) => {
      if (a.isTdfRoute !== b.isTdfRoute) return a.isTdfRoute ? -1 : 1;
      if (a.onGround !== b.onGround) return a.onGround ? 1 : -1;
      return a.distanceToUshKm - b.distanceToUshKm;
    });

    const activeSources: string[] = [];
    if (openSkyMap.size > 0) activeSources.push('OpenSky Network');
    if (adsbMap.size > 0) activeSources.push('adsb.lol');
    if (activeSources.length === 0) activeSources.push('ADS-B En Espera');

    const payload = {
      updatedAt: new Date().toISOString(),
      sources: activeSources,
      totalTracked: rawList.length,
      inAirCount: rawList.filter((a) => !a.onGround).length,
      tdfLiveCount: rawList.filter((a) => a.isTdfRoute).length,
      aircraft: rawList.slice(0, 90),
    };

    lastFeedSnapshot = { ts: now, payload };

    const response = NextResponse.json(payload);
    response.headers.set('Cache-Control', 'public, s-maxage=12, stale-while-revalidate=20');
    return response;
  } catch (error) {
    console.error('Error in /api/flights-live:', error);
    return NextResponse.json(
      {
        updatedAt: new Date().toISOString(),
        sources: ['ADS-B'],
        totalTracked: 0,
        inAirCount: 0,
        tdfLiveCount: 0,
        aircraft: [],
      },
      { status: 200 }
    );
  }
}
