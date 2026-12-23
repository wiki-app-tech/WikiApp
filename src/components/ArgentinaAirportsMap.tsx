'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  ZoomControl,
  LayersControl,
  useMap,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import {
  Plane,
  ArrowDownLeft,
  ArrowUpRight,
  ExternalLink,
  Compass,
  Search,
  Clock,
  Radio,
  RefreshCw,
  Pause,
  Play,
  Navigation,
  Gauge,
  ArrowUp,
  ArrowDown,
  Minus,
} from 'lucide-react';
import type { LiveAircraft } from '@/app/api/flights-live/route';

// Custom airport icons for Leaflet
const createAirportIcon = (code: string, isTDF: boolean, isSelected: boolean) => {
  const bg = isTDF
    ? 'bg-gradient-to-tr from-amber-500 to-rose-600 border-rose-300'
    : isSelected
    ? 'bg-blue-600 border-white'
    : 'bg-slate-800 border-slate-400';

  const ring = isTDF ? 'ring-4 ring-rose-500/30' : isSelected ? 'ring-4 ring-blue-500/30' : '';

  return L.divIcon({
    className: '',
    html: `
      <div style="display:flex; flex-direction:column; align-items:center; transform: translate(-50%, -50%); cursor:pointer;">
        <div class="px-2 py-0.5 rounded-md text-[10px] font-black tracking-widest text-white shadow-xl ${bg} ${ring} flex items-center gap-1 border">
          <span>${code}</span>
          ${isTDF ? '<span style="width:6px; height:6px; border-radius:50%; background:#fff; display:inline-block; animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></span>' : ''}
        </div>
      </div>
    `,
    iconSize: [40, 24],
    iconAnchor: [20, 12],
    popupAnchor: [0, -16],
  });
};

// Rotated real-time SVG aircraft marker oriented by live ADS-B heading
const createAircraftIcon = (
  heading: number,
  isTdf: boolean,
  isSelected: boolean,
  label: string
) => {
  const fill = isSelected ? '#fde047' : isTdf ? '#f97316' : '#38bdf8';
  const stroke = isSelected ? '#ffffff' : isTdf ? '#fff7ed' : '#0f172a';
  const size = isSelected ? 28 : isTdf ? 24 : 19;
  const glow = isSelected
    ? 'drop-shadow(0 0 8px rgba(250,204,21,0.95))'
    : isTdf
    ? 'drop-shadow(0 0 6px rgba(249,115,22,0.85))'
    : 'drop-shadow(0 1px 4px rgba(14,165,233,0.75))';

  const showTag = isTdf || isSelected;

  return L.divIcon({
    className: '',
    html: `
      <div style="position:relative; display:flex; flex-direction:column; align-items:center; transform:translate(-50%,-50%); cursor:pointer;">
        <svg viewBox="0 0 24 24" width="${size}" height="${size}" style="transform:rotate(${heading}deg); filter:${glow}; transition:transform 0.4s ease;">
          <path d="M12 2 L14.2 9.2 L21 12.2 L21 14.3 L14.2 12.8 L14.2 18.2 L16.8 20.2 L16.8 21.8 L12 20.4 L7.2 21.8 L7.2 20.2 L9.8 18.2 L9.8 12.8 L3 14.3 L3 12.2 L9.8 9.2 Z" fill="${fill}" stroke="${stroke}" stroke-width="0.9" stroke-linejoin="round"/>
        </svg>
        ${
          showTag
            ? `<span style="margin-top:2px; padding:1px 5px; border-radius:4px; background:rgba(15,23,42,0.92); color:${isSelected ? '#fde047' : '#fdba74'}; font-size:9px; font-weight:800; font-family:monospace; white-space:nowrap; border:1px solid rgba(255,255,255,0.2);">${label}</span>`
            : ''
        }
      </div>
    `,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -14],
  });
};

interface AirportItem {
  code: string;
  icao: string;
  name: string;
  city: string;
  province: string;
  lat: number;
  lng: number;
  isTDF: boolean;
}

interface FlightItem {
  id: string;
  flight: string;
  airline: string;
  airlineUrl?: string;
  direction: 'arrival' | 'departure';
  cityTDF: string;
  originCode: string;
  originCity: string;
  destCode: string;
  destCity: string;
  route: string;
  type: string;
  paxCapacity: number;
  time: string;
  status: string;
  terminal?: string;
  image?: string;
}

interface ArgentinaAirportsMapProps {
  airports: AirportItem[];
  flights: FlightItem[];
  onSelectFlight?: (flight: FlightItem) => void;
  externalAircraft?: LiveAircraft[];
  externalUpdatedAt?: string | null;
  externalSources?: string[];
  onManualRefresh?: () => void;
}

function normalizeFlightKey(code: string): string {
  return code
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/^ARG/, 'AR')
    .replace(/^AUT/, 'AR')
    .replace(/^FBZ/, 'FO')
    .replace(/^FB/, 'FO')
    .replace(/^JES/, 'WJ')
    .replace(/^JAT/, 'WJ')
    .replace(/^LDE/, 'LD');
}

function getDynamicScheduleStatus(scheduledHHMM: string, direction: 'arrival' | 'departure'): string {
  const parts = scheduledHHMM.split(':').map(Number);
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return 'Programado';
  const arNow = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const nowMin = arNow.getUTCHours() * 60 + arNow.getUTCMinutes();
  const schedMin = parts[0] * 60 + parts[1];
  const diff = schedMin - nowMin;

  if (direction === 'arrival') {
    if (diff < -25) return 'Aterrizado';
    if (diff <= 15 && diff >= -25) return 'Arribando';
    if (diff <= 180) return 'Estimado en Ruta';
    return 'Programado';
  } else {
    if (diff < -20) return 'Despegado';
    if (diff <= 40 && diff >= -20) return 'Embarcando';
    return 'En Horario';
  }
}

function MapFlyController({
  target,
}: {
  target: { center: [number, number]; zoom: number; nonce: number } | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (!target) return;
    map.flyTo(target.center, target.zoom, { duration: 0.75 });
  }, [target, map]);
  return null;
}

export default function ArgentinaAirportsMap({
  airports = [],
  flights = [],
  onSelectFlight,
  externalAircraft,
  externalUpdatedAt,
  externalSources,
  onManualRefresh,
}: ArgentinaAirportsMapProps) {
  const [isMounted, setIsMounted] = useState(false);
  const [selectedCity, setSelectedCity] = useState<string>('all');
  const [selectedDirection, setSelectedDirection] = useState<'all' | 'arrival' | 'departure'>('all');
  const [activeFlightId, setActiveFlightId] = useState<string | null>(null);
  const [selectedAircraftIcao, setSelectedAircraftIcao] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [panelTab, setPanelTab] = useState<'live' | 'scheduled'>('live');
  const [flyTarget, setFlyTarget] = useState<{ center: [number, number]; zoom: number; nonce: number } | null>(null);

  // Real-time ADS-B state (auto-refreshes every 15s)
  const [internalAircraft, setInternalAircraft] = useState<LiveAircraft[]>([]);
  const [internalUpdatedAt, setInternalUpdatedAt] = useState<string | null>(null);
  const [internalSources, setInternalSources] = useState<string[]>(['ADS-B']);
  const [isLiveEnabled, setIsLiveEnabled] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number>(15);

  const fetchLiveRadar = useCallback(async () => {
    setIsSyncing(true);
    try {
      const res = await fetch('/api/flights-live', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.aircraft)) {
          setInternalAircraft(json.aircraft);
          setInternalUpdatedAt(json.updatedAt || new Date().toISOString());
          if (Array.isArray(json.sources)) setInternalSources(json.sources);
        }
      }
    } catch (err) {
      console.warn('Error fetching live radar:', err);
    } finally {
      setIsSyncing(false);
      setCountdown(15);
    }
  }, []);

  useEffect(() => {
    setIsMounted(true);
    if (externalAircraft === undefined) {
      fetchLiveRadar();
    }
  }, [externalAircraft, fetchLiveRadar]);

  // Continuous 15-second live radar refresh loop
  useEffect(() => {
    if (!isLiveEnabled) return;
    const tick = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          if (onManualRefresh) {
            onManualRefresh();
          } else {
            fetchLiveRadar();
          }
          return 15;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [isLiveEnabled, fetchLiveRadar, onManualRefresh]);

  const liveAircraft = externalAircraft !== undefined ? externalAircraft : internalAircraft;
  const updatedAt = externalUpdatedAt ?? internalUpdatedAt;
  const sources = externalSources ?? internalSources;

  const handleRefreshNow = () => {
    setCountdown(15);
    if (onManualRefresh) {
      onManualRefresh();
    } else {
      fetchLiveRadar();
    }
  };

  // Airport lookup map
  const airportDict = useMemo(() => {
    const map = new Map<string, AirportItem>();
    airports.forEach((a) => map.set(a.code, a));
    return map;
  }, [airports]);

  // Index live ADS-B aircraft by normalized flight number for instant cross-reference
  const liveByFlightKey = useMemo(() => {
    const map = new Map<string, LiveAircraft>();
    liveAircraft.forEach((ac) => {
      if (ac.callsign) map.set(normalizeFlightKey(ac.callsign), ac);
      if (ac.flightNumber) map.set(normalizeFlightKey(ac.flightNumber), ac);
    });
    return map;
  }, [liveAircraft]);

  // City chips list
  const citiesList = useMemo(() => {
    const set = new Set<string>();
    flights.forEach((f) => {
      set.add(f.cityTDF);
      set.add(f.originCity.split('(')[0].trim());
      set.add(f.destCity.split('(')[0].trim());
    });
    return Array.from(set).filter(Boolean);
  }, [flights]);

  // Enrich scheduled TDF flights with live ADS-B match or dynamic current-time status
  const enrichedScheduledFlights = useMemo(() => {
    return flights.map((f) => {
      const liveMatch = liveByFlightKey.get(normalizeFlightKey(f.flight)) || null;
      const dynamicStatus = liveMatch
        ? liveMatch.onGround
          ? 'En Pista (Vivo)'
          : 'En Vuelo · EN VIVO'
        : getDynamicScheduleStatus(f.time, f.direction);
      return {
        ...f,
        liveMatch,
        liveStatus: dynamicStatus,
      };
    });
  }, [flights, liveByFlightKey]);

  // Filtered scheduled flights
  const filteredFlights = useMemo(() => {
    return enrichedScheduledFlights.filter((f) => {
      if (selectedDirection !== 'all' && f.direction !== selectedDirection) return false;
      if (selectedCity !== 'all') {
        const matchesCity =
          f.cityTDF.toLowerCase() === selectedCity.toLowerCase() ||
          f.originCity.toLowerCase().includes(selectedCity.toLowerCase()) ||
          f.destCity.toLowerCase().includes(selectedCity.toLowerCase());
        if (!matchesCity) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesQuery =
          f.flight.toLowerCase().includes(q) ||
          f.airline.toLowerCase().includes(q) ||
          f.route.toLowerCase().includes(q) ||
          f.originCity.toLowerCase().includes(q) ||
          f.destCity.toLowerCase().includes(q);
        if (!matchesQuery) return false;
      }
      return true;
    });
  }, [enrichedScheduledFlights, selectedCity, selectedDirection, searchQuery]);

  // Filtered live ADS-B aircraft
  const filteredLiveAircraft = useMemo(() => {
    return liveAircraft.filter((ac) => {
      if (selectedCity !== 'all') {
        const qCity = selectedCity.toLowerCase();
        const matchesTdf =
          (qCity.includes('ushuaia') && (ac.tdfTarget === 'USH' || ac.originCode === 'USH' || ac.destCode === 'USH' || ac.isTdfRoute)) ||
          (qCity.includes('río grande') && (ac.tdfTarget === 'RGA' || ac.originCode === 'RGA' || ac.destCode === 'RGA' || ac.isTdfRoute));
        const matchesCityText =
          (ac.originCity || '').toLowerCase().includes(qCity) ||
          (ac.destCity || '').toLowerCase().includes(qCity) ||
          (ac.routeLabel || '').toLowerCase().includes(qCity);
        if (!matchesTdf && !matchesCityText) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          ac.callsign.toLowerCase().includes(q) ||
          ac.flightNumber.toLowerCase().includes(q) ||
          ac.airline.toLowerCase().includes(q) ||
          (ac.routeLabel || '').toLowerCase().includes(q) ||
          (ac.registration || '').toLowerCase().includes(q) ||
          (ac.originCity || '').toLowerCase().includes(q) ||
          (ac.destCity || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [liveAircraft, selectedCity, searchQuery]);

  // Polylines for scheduled routes
  const flightPolylines = useMemo(() => {
    return filteredFlights
      .map((f) => {
        const orig = airportDict.get(f.originCode);
        const dest = airportDict.get(f.destCode);
        if (!orig || !dest) return null;

        const isSelected = activeFlightId === f.id;
        const isLive = Boolean(f.liveMatch);
        const isArrival = f.direction === 'arrival';

        return {
          flight: f,
          positions: [
            [orig.lat, orig.lng] as [number, number],
            [dest.lat, dest.lng] as [number, number],
          ],
          color: isSelected || isLive ? '#f59e0b' : isArrival ? '#3b82f6' : '#ec4899',
          dashArray: isSelected || isLive ? undefined : '6, 6',
          weight: isSelected ? 4 : isLive ? 3 : 1.75,
          opacity: isSelected ? 1 : isLive ? 0.9 : 0.45,
        };
      })
      .filter(Boolean);
  }, [filteredFlights, airportDict, activeFlightId]);

  // Selected live aircraft active vector line (origin -> aircraft -> destination)
  const selectedAircraftRouteLine = useMemo(() => {
    if (!selectedAircraftIcao) return null;
    const ac = liveAircraft.find((a) => a.icao24 === selectedAircraftIcao);
    if (!ac) return null;
    const orig = ac.originCode ? airportDict.get(ac.originCode) : null;
    const dest = ac.destCode ? airportDict.get(ac.destCode) : null;
    const pts: [number, number][] = [];
    if (orig) pts.push([orig.lat, orig.lng]);
    pts.push([ac.lat, ac.lon]);
    if (dest) pts.push([dest.lat, dest.lng]);
    return pts.length >= 2 ? pts : null;
  }, [selectedAircraftIcao, liveAircraft, airportDict]);

  const tdfLiveCount = useMemo(
    () => liveAircraft.filter((a) => a.isTdfRoute).length,
    [liveAircraft]
  );

  const formattedUpdatedTime = useMemo(() => {
    if (!updatedAt) return '--:--:--';
    try {
      return new Date(updatedAt).toLocaleTimeString('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });
    } catch {
      return '--:--:--';
    }
  }, [updatedAt]);

  if (!isMounted) {
    return (
      <div className="w-full h-[520px] rounded-3xl bg-slate-900 flex flex-col items-center justify-center text-slate-400 gap-3 border border-white/10">
        <Plane className="w-8 h-8 text-rose-500 animate-pulse" />
        <span className="text-xs font-mono font-bold tracking-wider">
          Conectando con Radar ADS-B de Argentina...
        </span>
      </div>
    );
  }

  const mapCenter: [number, number] = [-42.5, -66.0];

  return (
    <div className="w-full flex flex-col gap-4 bg-white dark:bg-[#0c0d10] border border-slate-200 dark:border-white/10 rounded-3xl p-4 md:p-6 shadow-xl">
      {/* HEADER DE LA SECCIÓN DE MAPA EN TIEMPO REAL */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-orange-500 via-rose-500 to-purple-600 p-[2px] shadow-lg shadow-orange-500/20 shrink-0">
            <div className="w-full h-full bg-white dark:bg-[#121417] rounded-[14px] flex items-center justify-center">
              <Compass className="w-5 h-5 text-orange-500" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base md:text-lg font-black text-slate-900 dark:text-white tracking-tight uppercase">
                Red de Aeropuertos de Argentina & Conexión Fueguina
              </h3>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-700 border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                Radar ADS-B En Vivo
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
              {liveAircraft.length} aeronaves en vivo sobre Argentina · {tdfLiveCount} en ruta/corredor Tierra del Fuego · Fuentes: {sources.join(' + ')}
            </p>
          </div>
        </div>

        {/* CONTROLES EN TIEMPO REAL: AUTO-REFRESH 15S + ENFOQUE + DIRECCIÓN */}
        <div className="flex items-center gap-2 flex-wrap self-stretch sm:self-auto">
          {/* Estado de actualización en tiempo real */}
          <div className="flex items-center gap-1.5 bg-slate-100 px-2.5 py-1.5 rounded-2xl border border-slate-200 text-[10px] font-mono font-bold text-slate-700">
            <Radio className={`w-3.5 h-3.5 ${isLiveEnabled ? 'text-emerald-600 animate-pulse' : 'text-slate-400'}`} />
            <span>{formattedUpdatedTime}</span>
            <span className="text-slate-400">·</span>
            <span className="text-blue-700 tabular-nums">{isLiveEnabled ? `${countdown}s` : 'Pausa'}</span>
            <button
              type="button"
              onClick={() => setIsLiveEnabled((p) => !p)}
              className="p-1 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
              title={isLiveEnabled ? 'Pausar actualización automática' : 'Reanudar actualización en tiempo real'}
            >
              {isLiveEnabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={handleRefreshNow}
              className="p-1 rounded-lg hover:bg-slate-200 text-[#0f4c81] cursor-pointer"
              title="Actualizar posiciones de vuelos ahora"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200">
            <button
              onClick={() => setSelectedDirection('all')}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                selectedDirection === 'all'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos
            </button>
            <button
              onClick={() => setSelectedDirection('arrival')}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                selectedDirection === 'arrival'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-blue-600'
              }`}
            >
              <ArrowDownLeft className="w-3 h-3" />
              <span>Arribos</span>
            </button>
            <button
              onClick={() => setSelectedDirection('departure')}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                selectedDirection === 'departure'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-rose-600'
              }`}
            >
              <ArrowUpRight className="w-3 h-3" />
              <span>Partidas</span>
            </button>
          </div>
        </div>
      </div>

      {/* BARRA DE FILTROS POR CIUDAD Y BÚSQUEDA */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
          <button
            onClick={() => setSelectedCity('all')}
            className={`px-3 py-1 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all border cursor-pointer ${
              selectedCity === 'all'
                ? 'bg-orange-500/10 border-orange-500/40 text-orange-600 shadow-sm'
                : 'bg-white border-slate-200 text-slate-600'
            }`}
          >
            Todas las Ciudades
          </button>
          {citiesList.map((city) => {
            const isActive = selectedCity.toLowerCase() === city.toLowerCase();
            return (
              <button
                key={city}
                onClick={() => setSelectedCity(city)}
                className={`px-3 py-1 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all border cursor-pointer ${
                  isActive
                    ? 'bg-orange-500/10 border-orange-500/40 text-orange-600 shadow-sm'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                {city}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-64 shrink-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar vuelo, callsign, aerolínea..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>
      </div>

      {/* CONTENEDOR SPLIT: MAPA LEAFLET CON AVIONES EN VIVO + LISTADO INTERACTIVO */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch min-h-[500px]">
        {/* MAPA LEAFLET EN VIVO */}
        <div className="lg:col-span-8 h-[400px] lg:h-[530px] rounded-2xl overflow-hidden relative border border-slate-200 shadow-inner">
          <MapContainer
            center={mapCenter}
            zoom={4}
            zoomControl={false}
            scrollWheelZoom={true}
            className="w-full h-full"
            style={{ background: '#090a0d' }}
          >
            <MapFlyController target={flyTarget} />
            <ZoomControl position="bottomright" />

            <LayersControl position="topright">
              <LayersControl.BaseLayer checked name="Radar Oscuro">
                <TileLayer
                  attribution="Tiles &copy; Esri"
                  url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
                />
              </LayersControl.BaseLayer>
              <LayersControl.BaseLayer name="OpenStreetMap">
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
              </LayersControl.BaseLayer>
              <LayersControl.BaseLayer name="Satélite">
                <TileLayer
                  attribution="Tiles &copy; Esri"
                  url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                />
              </LayersControl.BaseLayer>
            </LayersControl>

            {/* Líneas de rutas regulares TDF */}
            {flightPolylines.map((poly, idx) => {
              if (!poly) return null;
              return (
                <Polyline
                  key={`${poly.flight.id}-${idx}`}
                  positions={poly.positions}
                  pathOptions={{
                    color: poly.color,
                    weight: poly.weight,
                    opacity: poly.opacity,
                    dashArray: poly.dashArray,
                  }}
                  eventHandlers={{
                    click: () => setActiveFlightId(poly.flight.id),
                  }}
                />
              );
            })}

            {/* Vector activo del avión seleccionado */}
            {selectedAircraftRouteLine && (
              <Polyline
                positions={selectedAircraftRouteLine}
                pathOptions={{
                  color: '#fde047',
                  weight: 3,
                  opacity: 0.95,
                  dashArray: '4, 6',
                }}
              />
            )}

            {/* Marcadores de aeropuertos */}
            {airports.map((apt) => {
              const isSelected = activeFlightId
                ? flights.find((f) => f.id === activeFlightId)?.originCode === apt.code ||
                  flights.find((f) => f.id === activeFlightId)?.destCode === apt.code
                : false;

              return (
                <Marker
                  key={apt.code}
                  position={[apt.lat, apt.lng]}
                  icon={createAirportIcon(apt.code, apt.isTDF, isSelected)}
                >
                  <Popup className="custom-airport-popup">
                    <div className="p-1 font-sans text-slate-900">
                      <div className="flex items-center gap-1.5 font-black text-xs uppercase">
                        <span>{apt.name}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[9px] font-mono">
                          {apt.code}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-600 mt-1">
                        📍 {apt.city}, {apt.province} (ICAO: {apt.icao})
                      </p>
                      {apt.isTDF && (
                        <span className="inline-block mt-1 text-[9px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded">
                          ★ Hub Tierra del Fuego
                        </span>
                      )}
                    </div>
                  </Popup>
                </Marker>
              );
            })}

            {/* AVIONES EN TIEMPO REAL (POSICIÓN GPS/ADS-B + RUMBO REAL) */}
            {filteredLiveAircraft.map((ac) => {
              const isSelected = selectedAircraftIcao === ac.icao24;
              return (
                <Marker
                  key={ac.icao24}
                  position={[ac.lat, ac.lon]}
                  icon={createAircraftIcon(ac.heading, ac.isTdfRoute, isSelected, ac.flightNumber)}
                  zIndexOffset={ac.isTdfRoute ? 900 : isSelected ? 1000 : 400}
                  eventHandlers={{
                    click: () => setSelectedAircraftIcao(ac.icao24),
                  }}
                >
                  <Popup>
                    <div className="p-1 font-sans text-slate-900 min-w-[210px] flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-sm text-slate-950">{ac.flightNumber}</span>
                          {ac.callsign !== ac.flightNumber && (
                            <span className="text-[9px] font-mono text-slate-500">({ac.callsign})</span>
                          )}
                        </div>
                        <span
                          className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full ${
                            ac.onGround
                              ? 'bg-emerald-100 text-emerald-700'
                              : ac.isTdfRoute
                              ? 'bg-orange-100 text-orange-700'
                              : 'bg-sky-100 text-sky-700'
                          }`}
                        >
                          {ac.onGround ? 'En Tierra' : 'En Vuelo'}
                        </span>
                      </div>

                      <div className="text-[11px] font-bold text-slate-700">
                        {ac.airline}
                        {ac.aircraftType ? ` · ${ac.aircraftType}` : ''}
                        {ac.registration ? ` (${ac.registration})` : ''}
                      </div>

                      {ac.routeLabel && (
                        <div className="text-xs font-black text-[#0f4c81] bg-blue-50 px-2 py-1 rounded-lg">
                          ✈️ {ac.routeLabel}
                          {ac.originCity && ac.destCity ? (
                            <span className="block text-[10px] font-normal text-slate-600">
                              {ac.originCity} → {ac.destCity}
                            </span>
                          ) : null}
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-1.5 text-[10px] bg-slate-50 p-2 rounded-lg border border-slate-100 font-mono">
                        <div>
                          <span className="text-slate-400 block">Altitud</span>
                          <strong>
                            {ac.altitudeFt.toLocaleString('es-AR')} ft ({ac.altitudeM.toLocaleString('es-AR')} m)
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Velocidad</span>
                          <strong>{ac.speedKmh} km/h</strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Rumbo</span>
                          <strong>{ac.heading}°</strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Dist. Ushuaia</span>
                          <strong>{ac.distanceToUshKm.toLocaleString('es-AR')} km</strong>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 text-[10px]">
                        <span className="text-slate-400 font-mono">Fuente: {ac.source}</span>
                        <a
                          href={`https://es.airnavradar.com/data/flights/${ac.callsign}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-orange-600 font-bold hover:underline"
                        >
                          Ver en AirNav ↗
                        </a>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>

          {/* BOTONES RÁPIDOS DE ENFOQUE (ARGENTINA / TIERRA DEL FUEGO) */}
          <div className="absolute top-3 left-3 z-[400] flex flex-col gap-2">
            <div className="inline-flex items-center bg-slate-900/90 backdrop-blur-md border border-white/15 rounded-xl p-1 shadow-lg">
              <button
                type="button"
                onClick={() => setFlyTarget({ center: [-42.5, -66.0], zoom: 4, nonce: Date.now() })}
                className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider text-white hover:bg-white/15 cursor-pointer"
              >
                Argentina
              </button>
              <button
                type="button"
                onClick={() => setFlyTarget({ center: [-54.3, -67.9], zoom: 7, nonce: Date.now() })}
                className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider text-amber-300 hover:bg-white/15 cursor-pointer"
              >
                Tierra del Fuego
              </button>
            </div>

            {/* LEYENDA FLOTANTE EN EL MAPA */}
            <div className="bg-slate-900/90 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg flex flex-col gap-1.5 text-[10px] text-slate-200">
              <span className="font-black uppercase tracking-wider text-[9px] text-slate-400">
                Radar en Tiempo Real
              </span>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500 inline-block" />
                <span>Avión en ruta/corredor TDF</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
                <span>Vuelo activo en Argentina</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-0.5 bg-blue-500 rounded-full inline-block" />
                <span>Arribos / <span className="text-rose-400">Partidas TDF</span></span>
              </div>
            </div>
          </div>
        </div>

        {/* LISTADO INTERACTIVO CON 2 PESTAÑAS: RADAR EN VIVO & CONEXIÓN TDF */}
        <div className="lg:col-span-4 flex flex-col gap-3 max-h-[530px] overflow-hidden">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setPanelTab('live')}
              className={`flex-1 px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                panelTab === 'live'
                  ? 'bg-[#0f4c81] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Radio className="w-3 h-3" />
              <span>Radar Vivo ({filteredLiveAircraft.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setPanelTab('scheduled')}
              className={`flex-1 px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                panelTab === 'scheduled'
                  ? 'bg-[#0f4c81] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Plane className="w-3 h-3" />
              <span>Conexión TDF ({filteredFlights.length})</span>
            </button>
          </div>

          <div className="flex-1 flex flex-col gap-2.5 overflow-y-auto scrollbar-hide pr-1">
            {panelTab === 'live' ? (
              filteredLiveAircraft.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                  <Plane className="w-8 h-8 text-slate-300 mb-2" />
                  <p className="text-xs">
                    {isSyncing
                      ? 'Escaneando espacio aéreo argentino (ADS-B)...'
                      : 'Sin aeronaves que coincidan con el filtro actual.'}
                  </p>
                </div>
              ) : (
                filteredLiveAircraft.map((ac) => {
                  const isSelected = selectedAircraftIcao === ac.icao24;
                  const VIcon =
                    ac.verticalRateMs > 1.5
                      ? ArrowUp
                      : ac.verticalRateMs < -1.5
                      ? ArrowDown
                      : Minus;
                  return (
                    <div
                      key={ac.icao24}
                      onClick={() => {
                        setSelectedAircraftIcao(ac.icao24);
                        setFlyTarget({ center: [ac.lat, ac.lon], zoom: 7, nonce: Date.now() });
                      }}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer flex flex-col gap-1.5 ${
                        isSelected
                          ? 'bg-amber-50 border-amber-400 shadow-md ring-1 ring-amber-300'
                          : ac.isTdfRoute
                          ? 'bg-orange-50/70 border-orange-200 hover:border-orange-400'
                          : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-black text-slate-900">{ac.flightNumber}</span>
                          {ac.isTdfRoute && (
                            <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded-full bg-orange-500 text-white">
                              TDF
                            </span>
                          )}
                          <span
                            className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full ${
                              ac.onGround
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-blue-100 text-blue-700'
                            }`}
                          >
                            {ac.onGround ? 'En Tierra' : 'En Vuelo'}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono font-bold text-slate-600 flex items-center gap-0.5 shrink-0">
                          <Gauge className="w-3 h-3 text-slate-400" />
                          {ac.speedKmh} km/h
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] gap-2">
                        <span className="font-bold text-slate-800 truncate">
                          {ac.routeLabel || ac.airline}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 flex items-center gap-0.5 shrink-0">
                          <VIcon className="w-3 h-3 text-sky-600" />
                          {ac.altitudeFt.toLocaleString('es-AR')} ft
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-200/70">
                        <span className="truncate">
                          {ac.airline}
                          {ac.aircraftType ? ` · ${ac.aircraftType}` : ''}
                        </span>
                        <span className="font-mono flex items-center gap-1 shrink-0">
                          <Navigation className="w-2.5 h-2.5 text-slate-400" />
                          {ac.heading}°
                        </span>
                      </div>
                    </div>
                  );
                })
              )
            ) : filteredFlights.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                <Plane className="w-8 h-8 text-slate-300 mb-2" />
                <p className="text-xs">No hay vuelos que coincidan con los filtros seleccionados.</p>
              </div>
            ) : (
              filteredFlights.map((f) => {
                const isSelected = activeFlightId === f.id;
                const live = f.liveMatch;

                return (
                  <div
                    key={f.id}
                    onClick={() => {
                      setActiveFlightId(isSelected ? null : f.id);
                      if (live) {
                        setSelectedAircraftIcao(live.icao24);
                        setFlyTarget({ center: [live.lat, live.lon], zoom: 7, nonce: Date.now() });
                      }
                      if (onSelectFlight) onSelectFlight(f);
                    }}
                    className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col gap-2 relative ${
                      isSelected
                        ? 'bg-amber-50 border-amber-400 shadow-md ring-1 ring-amber-300'
                        : live
                        ? 'bg-orange-50/70 border-orange-300 hover:border-orange-400'
                        : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black font-display text-slate-900">
                          {f.flight}
                        </span>
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                            live
                              ? 'bg-orange-500 text-white animate-pulse'
                              : f.liveStatus === 'Aterrizado' || f.liveStatus === 'Despegado'
                              ? 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/20'
                              : f.liveStatus === 'Estimado en Ruta' || f.liveStatus === 'Arribando' || f.liveStatus === 'Embarcando'
                              ? 'bg-blue-500/15 text-blue-700 border border-blue-500/20'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {f.liveStatus}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-slate-700">
                        <Clock className="w-3 h-3 text-slate-400" />
                        <span>{f.time}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-800">{f.route}</span>
                        <span className="text-[10px] text-slate-400">· {f.type}</span>
                      </div>
                      <span className="text-[10px] text-slate-500 truncate max-w-[120px]">
                        {f.airline}
                      </span>
                    </div>

                    {live && (
                      <div className="text-[10px] font-mono bg-white/90 border border-orange-200 rounded-lg px-2 py-1 text-orange-800 flex items-center justify-between">
                        <span>ALT: {live.altitudeFt.toLocaleString('es-AR')} ft</span>
                        <span>VEL: {live.speedKmh} km/h</span>
                        <span>USH: {live.distanceToUshKm} km</span>
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-mono">Cap: {f.paxCapacity} pax</span>
                      <a
                        href={`https://es.airnavradar.com/?search=${f.flight.replace(/\s+/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1 text-orange-600 hover:text-orange-700 font-bold hover:underline"
                        title="Cotejar en AirNav Radar en Vivo"
                      >
                        <span>AirNav</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
