'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  LayersControl,
  ZoomControl,
  Polygon,
  useMap,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { AlertTriangle, ExternalLink, Info, ShieldCheck } from 'lucide-react';
import type { SmnAlert } from '@/app/api/alerts/route';

// Corrección para los iconos por defecto de Leaflet
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const LEVEL_STYLES: Record<
  SmnAlert['level'],
  { color: string; fill: string; badgeBg: string; badgeText: string; label: string }
> = {
  rojo: {
    color: '#dc2626',
    fill: '#ef4444',
    badgeBg: 'bg-red-600 text-white',
    badgeText: 'text-red-700',
    label: 'Alerta Roja',
  },
  naranja: {
    color: '#ea580c',
    fill: '#f97316',
    badgeBg: 'bg-orange-500 text-white',
    badgeText: 'text-orange-700',
    label: 'Alerta Naranja',
  },
  amarillo: {
    color: '#ca8a04',
    fill: '#facc15',
    badgeBg: 'bg-amber-400 text-slate-950',
    badgeText: 'text-amber-700',
    label: 'Alerta Amarilla',
  },
  verde: {
    color: '#16a34a',
    fill: '#22c55e',
    badgeBg: 'bg-emerald-600 text-white',
    badgeText: 'text-emerald-700',
    label: 'Sin Alerta',
  },
};

const SEVERITY_RANK: Record<SmnAlert['level'], number> = {
  verde: 0,
  amarillo: 1,
  naranja: 2,
  rojo: 3,
};

const createCityIcon = (emoji: string, bg: string, alertLevel?: SmnAlert['level']) => {
  const ringColor =
    alertLevel && alertLevel !== 'verde' ? LEVEL_STYLES[alertLevel].color : '#ffffff';
  const pulse =
    alertLevel && alertLevel !== 'verde'
      ? `box-shadow:0 0 0 4px ${ringColor}55, 0 2px 8px rgba(0,0,0,0.4);`
      : 'box-shadow:0 2px 8px rgba(0,0,0,0.35);';
  return L.divIcon({
    className: '',
    html: `<div style="background:${bg};border-radius:50%;width:34px;height:34px;display:flex;align-items:center;justify-content:center;font-size:15px;border:3px solid ${ringColor};${pulse}">${emoji}</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -20],
  });
};

const TDF_CITIES = [
  {
    id: 'ushuaia',
    name: 'Ushuaia',
    desc: 'Capital de Tierra del Fuego · -54.80°, -68.30°',
    lat: -54.8019,
    lng: -68.3029,
    emoji: '🏔️',
    bg: '#0f4c81',
  },
  {
    id: 'riogrande',
    name: 'Río Grande',
    desc: 'Zona Norte de la Isla · -53.79°, -67.70°',
    lat: -53.785,
    lng: -67.7,
    emoji: '🏭',
    bg: '#0e7490',
  },
  {
    id: 'tolhuin',
    name: 'Tolhuin',
    desc: 'Corazón de la Isla · -54.51°, -67.19°',
    lat: -54.51,
    lng: -67.19,
    emoji: '🌲',
    bg: '#15803d',
  },
];

const INFO_NODES = [
  {
    id: 'dc-tdf',
    name: 'Defensa Civil TDF',
    lat: -54.812,
    lon: -68.318,
    url: 'https://www.facebook.com/SuDefensaCivil/',
  },
  {
    id: 'vn-tdf',
    name: 'Vialidad Nacional (Ruta 3)',
    lat: -53.795,
    lon: -67.712,
    url: 'https://www.argentina.gob.ar/transporte/vialidad-nacional/estado-de-rutas',
  },
];

function MapViewportController({ viewMode }: { viewMode: 'tdf' | 'argentina' }) {
  const map = useMap();
  useEffect(() => {
    if (viewMode === 'tdf') {
      map.flyTo([-54.35, -67.75], 7, { duration: 0.7 });
    } else {
      map.flyTo([-42.0, -65.0], 4, { duration: 0.7 });
    }
  }, [viewMode, map]);
  return null;
}

function formatAlertWindow(onset: string, expires: string): string {
  try {
    const start = onset ? new Date(onset) : null;
    const end = expires ? new Date(expires) : null;
    const opts: Intl.DateTimeFormatOptions = {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    };
    if (start && end && !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      return `${start.toLocaleString('es-AR', opts)} a ${end.toLocaleTimeString('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })} hs`;
    }
    if (start && !Number.isNaN(start.getTime())) {
      return start.toLocaleString('es-AR', opts);
    }
  } catch {
    // ignore formatting errors
  }
  return 'Vigente';
}

interface WeatherAlertMapProps {
  alerts?: SmnAlert[];
  loading?: boolean;
}

const WeatherAlertMap: React.FC<WeatherAlertMapProps> = ({
  alerts: externalAlerts,
  loading: externalLoading,
}) => {
  const [internalAlerts, setInternalAlerts] = useState<SmnAlert[]>([]);
  const [internalLoading, setInternalLoading] = useState(!externalAlerts);
  const [selectedDay, setSelectedDay] = useState<0 | 1 | 2>(0);
  const [viewMode, setViewMode] = useState<'tdf' | 'argentina'>('tdf');

  // Fallback self-fetch if mounted standalone
  useEffect(() => {
    if (externalAlerts !== undefined) return;
    let cancelled = false;
    fetch('/api/alerts?batch=0')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.alerts)) {
          setInternalAlerts(data.alerts);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setInternalLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [externalAlerts]);

  const alerts = externalAlerts ?? internalAlerts;
  const loading = externalLoading ?? internalLoading;

  const dayAlerts = useMemo(
    () => alerts.filter((a) => a.dayOffset === selectedDay || (selectedDay === 0 && a.isAcp)),
    [alerts, selectedDay]
  );

  const tdfDayAlerts = useMemo(() => dayAlerts.filter((a) => a.isTdf), [dayAlerts]);

  const highestTdfLevel = useMemo<SmnAlert['level']>(() => {
    return tdfDayAlerts.reduce<SmnAlert['level']>((acc, a) => {
      return SEVERITY_RANK[a.level] > SEVERITY_RANK[acc] ? a.level : acc;
    }, 'verde');
  }, [tdfDayAlerts]);

  const getCityAlerts = (cityId: string) =>
    tdfDayAlerts.filter((a) => a.tdfCities.includes(cityId) || a.tdfCities.length === 0);

  return (
    <div className="relative w-full h-full rounded-b-3xl overflow-hidden bg-slate-50 border-t border-slate-200">
      {/* Barra superior flotante: Selector Hoy/Mañana/Pasado + TDF / Argentina */}
      <div className="absolute top-3 left-3 right-14 z-[400] flex flex-wrap items-center gap-2 pointer-events-none">
        {/* Selector de día SAT */}
        <div className="pointer-events-auto inline-flex items-center bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl p-1 shadow-md">
          {(
            [
              { day: 0, label: 'Hoy' },
              { day: 1, label: 'Mañana' },
              { day: 2, label: 'Pasado' },
            ] as const
          ).map(({ day, label }) => {
            const count = alerts.filter((a) => a.dayOffset === day || (day === 0 && a.isAcp)).length;
            const active = selectedDay === day;
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedDay(day)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#0f4c81] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span>{label}</span>
                {count > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[9px] ${
                      active ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Selector de enfoque geográfico */}
        <div className="pointer-events-auto inline-flex items-center bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl p-1 shadow-md">
          <button
            type="button"
            onClick={() => setViewMode('tdf')}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
              viewMode === 'tdf'
                ? 'bg-[#0f4c81] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            TDF
          </button>
          <button
            type="button"
            onClick={() => setViewMode('argentina')}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
              viewMode === 'argentina'
                ? 'bg-[#0f4c81] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Argentina
          </button>
        </div>
      </div>

      {/* Leyenda oficial SMN + Estado TDF en esquina inferior izquierda */}
      <div className="absolute bottom-3 left-3 z-[400] flex flex-col gap-1.5 max-w-[270px] pointer-events-auto">
        <div className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl px-3 py-2 shadow-md flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">
              SMN Alerta Temprana
            </span>
            <a
              href="https://www.smn.gob.ar/alertas"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[9px] font-bold text-[#0f4c81] hover:underline"
            >
              smn.gob.ar/alertas <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </div>

          <div className="flex items-center gap-1.5">
            {highestTdfLevel === 'verde' ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: LEVEL_STYLES[highestTdfLevel].color }}
              />
            )}
            <span className="text-[10px] font-bold text-slate-800 leading-tight">
              {loading
                ? 'Consultando SAT del SMN...'
                : tdfDayAlerts.length > 0
                  ? `TDF: ${tdfDayAlerts.length} ${tdfDayAlerts.length === 1 ? 'alerta vigente' : 'alertas vigentes'}`
                  : 'TDF: Nivel Verde (Sin alertas vigentes)'}
            </span>
          </div>

          {/* Escala oficial SAT */}
          <div className="flex items-center gap-2 pt-1 border-t border-slate-100 text-[9px] font-bold text-slate-600">
            <span className="inline-flex items-center gap-1">
              <i className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Verde
            </span>
            <span className="inline-flex items-center gap-1">
              <i className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> Amarilla
            </span>
            <span className="inline-flex items-center gap-1">
              <i className="w-2 h-2 rounded-full bg-orange-500 inline-block" /> Naranja
            </span>
            <span className="inline-flex items-center gap-1">
              <i className="w-2 h-2 rounded-full bg-red-600 inline-block" /> Roja
            </span>
          </div>
        </div>
      </div>

      <MapContainer
        center={[-54.35, -67.75]}
        zoom={7}
        zoomControl={false}
        className="w-full h-full z-0"
      >
        <MapViewportController viewMode={viewMode} />
        <ZoomControl position="bottomright" />

        <LayersControl position="topright">
          <LayersControl.BaseLayer checked name="OpenStreetMap">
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

          <LayersControl.BaseLayer name="Terreno">
            <TileLayer
              attribution="Tiles &copy; Esri"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}"
            />
          </LayersControl.BaseLayer>
        </LayersControl>

        {/* Polígonos reales del Sistema de Alerta Temprana (SMN CAP) */}
        {dayAlerts.map((alert) => {
          const style = LEVEL_STYLES[alert.level] || LEVEL_STYLES.amarillo;
          return alert.polygons.map((poly, pIdx) => (
            <Polygon
              key={`${alert.id}-${pIdx}`}
              positions={poly}
              pathOptions={{
                color: style.color,
                fillColor: style.fill,
                fillOpacity: alert.isAcp ? 0.35 : 0.28,
                weight: alert.isTdf ? 2.5 : 1.5,
              }}
            >
              <Popup>
                <div className="flex flex-col gap-1.5 min-w-[210px] max-w-[270px] p-0.5 font-sans">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1">
                    <span
                      className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${style.badgeBg}`}
                    >
                      {alert.isAcp ? 'Aviso Corto Plazo' : style.label}
                    </span>
                    <span className="text-[9px] font-bold text-slate-500">
                      {formatAlertWindow(alert.onset, alert.expires)}
                    </span>
                  </div>
                  <strong className="text-xs font-black text-slate-900 uppercase">
                    {alert.event}
                  </strong>
                  {alert.areaDesc && (
                    <p className="text-[10px] font-semibold text-slate-600 leading-snug m-0">
                      {alert.areaDesc}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-700 leading-snug m-0">
                    {alert.description}
                  </p>
                  {alert.instruction && (
                    <p className="text-[10px] text-slate-500 leading-snug m-0 border-t border-slate-100 pt-1">
                      <strong>Recomendaciones:</strong> {alert.instruction.slice(0, 180)}
                      {alert.instruction.length > 180 ? '…' : ''}
                    </p>
                  )}
                  <a
                    href="https://www.smn.gob.ar/alertas"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#0f4c81] text-[10px] font-bold hover:underline mt-0.5"
                  >
                    Ver detalle oficial en SMN →
                  </a>
                </div>
              </Popup>
            </Polygon>
          ));
        })}

        {/* Marcadores de ciudades de Tierra del Fuego con estado de Alerta Temprana */}
        {TDF_CITIES.map((city) => {
          const cityAlerts = getCityAlerts(city.id);
          const topAlert = cityAlerts[0];
          const cityLevel = topAlert?.level ?? 'verde';
          const cityStyle = LEVEL_STYLES[cityLevel];
          return (
            <Marker
              key={city.id}
              position={[city.lat, city.lng]}
              icon={createCityIcon(city.emoji, city.bg, cityLevel)}
            >
              <Popup>
                <div className="flex flex-col gap-1.5 min-w-[200px] max-w-[250px] p-0.5 font-sans">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-1">
                    <strong className="text-sm font-black text-slate-900">{city.name}</strong>
                    <span
                      className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${cityStyle.badgeBg}`}
                    >
                      {cityStyle.label}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500">{city.desc}</span>
                  {topAlert ? (
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-2 flex flex-col gap-1">
                      <span className="text-[10px] font-black uppercase text-amber-900">
                        {topAlert.event} · {formatAlertWindow(topAlert.onset, topAlert.expires)}
                      </span>
                      <p className="text-[10px] text-slate-700 leading-snug m-0">
                        {topAlert.description.slice(0, 160)}
                        {topAlert.description.length > 160 ? '…' : ''}
                      </p>
                    </div>
                  ) : (
                    <span className="text-[10px] font-semibold text-emerald-700">
                      Sin alerta temprana vigente para esta localidad.
                    </span>
                  )}
                  <a
                    href="https://www.smn.gob.ar/alertas"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#0f4c81] text-[10px] font-bold hover:underline"
                  >
                    Consultar SMN Alerta Temprana →
                  </a>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* Nodos de Información Oficial de TDF */}
        {INFO_NODES.map((node) => (
          <Marker key={node.id} position={[node.lat, node.lon]}>
            <Popup>
              <div className="p-1 flex flex-col gap-1.5 min-w-[160px] font-sans">
                <div className="flex items-center gap-1.5 border-b pb-1">
                  <Info className="w-3.5 h-3.5 text-[#0f4c81]" />
                  <strong className="text-xs font-bold text-slate-900">{node.name}</strong>
                </div>
                <span className="text-[10px] text-slate-600">
                  Canal oficial de emergencias y rutas de Tierra del Fuego.
                </span>
                <a
                  href={node.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-[#0f4c81] text-white text-[10px] font-bold px-2.5 py-1 rounded text-center hover:bg-[#0c3b66] transition-colors"
                >
                  Abrir canal oficial
                </a>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
};

export default WeatherAlertMap;
