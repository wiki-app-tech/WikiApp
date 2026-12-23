'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Cloud, CloudRain, CloudSnow, Sun, CloudFog, CloudLightning, Wind, Droplets, Thermometer, AlertCircle, Sunrise, Sunset, SunDim, AlertTriangle, Activity, ExternalLink, ShieldCheck } from 'lucide-react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';
import type { SmnAlert } from '@/app/api/alerts/route';

const EarthquakeMap = dynamic(() => import('./EarthquakeMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0a0a0a] text-slate-500 dark:text-gray-500 rounded-b-3xl border-t border-slate-300 dark:border-[#222]">
      <Activity className="w-8 h-8 mb-4 animate-pulse text-blue-500" /> 
      <span className="text-xs font-bold uppercase tracking-widest">Iniciando Motor Geológico...</span>
    </div>
  )
});

const WeatherAlertMap = dynamic(() => import('./WeatherAlertMap'), {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0a0a0a] text-slate-500 dark:text-gray-500 rounded-xl border border-slate-300 dark:border-[#222]">
        <AlertTriangle className="w-8 h-8 mb-4 animate-pulse text-yellow-500" /> 
        <span className="text-xs font-bold uppercase tracking-widest">Sincronizando Alertas SMN...</span>
      </div>
    )
  });

interface DailyForecast {
  time: string[];
  weatherCode: number[];
  temperatureMax: number[];
  temperatureMin: number[];
  sunrise: string[];
  sunset: string[];
  uvIndexMax: number[];
}

interface WeatherData {
  id: string;
  name: string;
  current: {
    temperature: number;
    apparentTemperature: number;
    humidity: number;
    windSpeed: number;
    weatherCode: number;
  };
  daily: DailyForecast;
}

// Map backgrounds depending on the weather code
const getWeatherGradient = (code: number) => {
  if (code === 0) return 'from-amber-400 to-orange-500'; // Clear
  if (code === 1 || code === 2) return 'from-blue-400 to-amber-200'; // Partly cloudy
  if (code === 3) return 'from-gray-400 to-gray-600'; // Overcast
  if (code >= 45 && code <= 48) return 'from-slate-300 to-gray-500'; // Fog
  if (code >= 51 && code <= 67) return 'from-blue-600 to-slate-800'; // Rain
  if (code >= 71 && code <= 77) return 'from-blue-200 to-cyan-600'; // Snow
  if (code >= 80 && code <= 82) return 'from-blue-500 to-indigo-800'; // Showers
  if (code >= 85 && code <= 86) return 'from-cyan-300 to-blue-700'; // Snow showers
  if (code >= 95) return 'from-purple-800 to-slate-900'; // Thunderstorm
  return 'from-[var(--color-accent-primary)] to-[var(--color-accent-secondary)]';
};

const getWeatherIcon = (code: number, className = "w-10 h-10") => {
  if (code === 0) return <Sun className={`${className} text-yellow-300 drop-shadow-md`} />;
  if (code === 1 || code === 2 || code === 3) return <Cloud className={`${className} text-slate-900 dark:text-white drop-shadow-md`} />;
  if (code >= 45 && code <= 48) return <CloudFog className={`${className} text-slate-800 dark:text-gray-200 drop-shadow-md`} />;
  if (code >= 51 && code <= 67) return <CloudRain className={`${className} text-blue-200 drop-shadow-md`} />;
  if (code >= 71 && code <= 77) return <CloudSnow className={`${className} text-cyan-100 drop-shadow-md`} />;
  if (code >= 80 && code <= 82) return <CloudRain className={`${className} text-blue-300 drop-shadow-md`} />;
  if (code >= 85 && code <= 86) return <CloudSnow className={`${className} text-cyan-100 drop-shadow-md`} />;
  if (code >= 95) return <CloudLightning className={`${className} text-purple-300 drop-shadow-md`} />;
  return <Cloud className={`${className} text-slate-900 dark:text-white`} />;
};

const getWeatherDescription = (code: number) => {
  if (code === 0) return 'Despejado';
  if (code === 1) return 'Mayormente Despejado';
  if (code === 2) return 'Parcialmente Nublado';
  if (code === 3) return 'Nublado';
  if (code >= 45 && code <= 48) return 'Niebla';
  if (code === 51 || code === 53 || code === 55) return 'Llovizna';
  if (code >= 61 && code <= 67) return 'Lluvia';
  if (code >= 71 && code <= 77) return 'Nieve';
  if (code >= 80 && code <= 82) return 'Chaparrones';
  if (code >= 85 && code <= 86) return 'Nevadas Fuertes';
  if (code >= 95) return 'Tormenta Eléctrica';
  return 'Desconocido';
};

const formatTime = (isoString: string) => {
  if (!isoString) return '--:--';
  const date = new Date(isoString);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const getDayName = (isoString: string, index: number) => {
  if (index === 0) return 'Hoy';
  if (index === 1) return 'Mañana';
  const date = new Date(isoString);
  return date.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
};

const TDF_CITY_IDS = new Set(['ushuaia', 'riogrande', 'tolhuin']);

const ALERT_BADGE_STYLES: Record<
  SmnAlert['level'],
  { pill: string; card: string; accent: string }
> = {
  rojo: {
    pill: 'bg-red-600 text-white border-red-400',
    card: 'bg-red-950/70 border-red-400/70 text-white',
    accent: 'text-red-200',
  },
  naranja: {
    pill: 'bg-orange-500 text-white border-orange-300',
    card: 'bg-orange-950/65 border-orange-400/70 text-white',
    accent: 'text-orange-200',
  },
  amarillo: {
    pill: 'bg-amber-400 text-slate-950 border-amber-200',
    card: 'bg-slate-900/65 border-amber-400/75 text-white',
    accent: 'text-amber-300',
  },
  verde: {
    pill: 'bg-emerald-500/20 text-emerald-100 border-emerald-300/40',
    card: 'bg-emerald-950/40 border-emerald-400/40 text-white',
    accent: 'text-emerald-200',
  },
};

function formatAlertShortWindow(alert: SmnAlert): string {
  const dayLabel = alert.dayOffset === 0 ? 'Hoy' : alert.dayOffset === 1 ? 'Mañana' : 'Pasado';
  try {
    const start = alert.onset ? new Date(alert.onset) : null;
    const end = alert.expires ? new Date(alert.expires) : null;
    if (start && end && !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      const s = start.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
      const e = end.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
      return `${dayLabel} · ${s}–${e} hs`;
    }
  } catch {
    // ignore
  }
  return dayLabel;
}

const StatusCarousel = ({ items, type }: { items: any[], type: 'alert' | 'quake' }) => {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (items.length <= 1) return;
    const timer = setInterval(() => {
      setIndex(prev => (prev + 1) % items.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [items]);

  if (items.length === 0) {
    return (
      <div className="flex items-center gap-2 px-4 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-500 text-[9px] font-black uppercase tracking-widest backdrop-blur-md">
        <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
        {type === 'alert' ? 'Sin Alertas Activas' : 'Sismicidad Estable'}
      </div>
    );
  }

  const current = items[index];

  return (
    <div className="flex items-center gap-3 px-4 py-1.5 bg-slate-100/80 dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-full backdrop-blur-xl transition-all h-8 min-w-[200px] max-w-[300px] overflow-hidden group hover:border-blue-500/30">
       <AnimatePresence mode="wait">
          <motion.div
            key={`${type}-${index}`}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            className="flex items-center gap-3 w-full"
          >
             {type === 'alert' ? <AlertTriangle className="w-3.5 h-3.5 text-yellow-500 shrink-0" /> : <Activity className="w-3.5 h-3.5 text-red-500 shrink-0" />}
             <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[9px] font-black text-slate-800 dark:text-white/90 uppercase truncate tracking-tight">
                    {type === 'alert' ? `${current.levelLabel}: ${current.event}` : `${current.properties.mag.toFixed(1)}M - ${current.properties.place}`}
                </span>
             </div>
             <span className="text-[8px] font-black text-slate-400 dark:text-gray-500 uppercase shrink-0">
                {type === 'alert' ? formatAlertShortWindow(current) : new Date(current.properties.time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
             </span>
          </motion.div>
       </AnimatePresence>
    </div>
  );
};

export default function WeatherDashboard() {
  const [dataList, setDataList] = useState<WeatherData[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // New States for Alerts/Quakes
  const [allAlerts, setAllAlerts] = useState<SmnAlert[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [quakes, setQuakes] = useState<any[]>([]);

  const tdfAlerts = useMemo(
    () => allAlerts.filter((a) => a.isTdf),
    [allAlerts]
  );

  useEffect(() => {
    let isMounted = true;
    const fetchWeather = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch('/api/weather');
        if (!res.ok) throw new Error('Error de red al cargar clima');
        const data = await res.json();
        if (isMounted) setDataList(data);
      } catch (err) {
        console.error('Error fetching weather data:', err);
        if (isMounted) setError('No se pudo cargar la información del clima. Intente nuevamente.');
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    // Carga el Sistema de Alerta Temprana (SAT - SMN) en lotes livianos para Cloudflare Workers
    const fetchAlerts = async () => {
      try {
        if (isMounted) setAlertsLoading(true);
        const idxRes = await fetch('/api/alerts?mode=index');
        if (!idxRes.ok) {
          if (isMounted) setAlertsLoading(false);
          return;
        }
        const idxData = await idxRes.json();
        const totalBatches = Math.min(Number(idxData?.totalBatches) || 1, 6);
        const collected = new Map<string, SmnAlert>();

        await Promise.all(
          Array.from({ length: totalBatches }, (_, batchIdx) =>
            fetch(`/api/alerts?batch=${batchIdx}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((payload) => {
                if (payload && Array.isArray(payload.alerts)) {
                  (payload.alerts as SmnAlert[]).forEach((al) => {
                    collected.set(al.id, al);
                  });
                  if (isMounted) {
                    setAllAlerts(Array.from(collected.values()));
                  }
                }
              })
              .catch(() => {})
          )
        );
      } catch (e) {
        console.error('Error fetching SMN SAT alerts:', e);
      } finally {
        if (isMounted) setAlertsLoading(false);
      }
    };

    const fetchQuakes = async () => {
        try {
            const res = await fetch('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson');
            const data = await res.json();
            const features = data.features || [];
            const southAmEqs = features.filter((eq: any) => eq.geometry.coordinates[1] < 0 && eq.geometry.coordinates[0] < -30);
            const top3 = [...(southAmEqs.length >= 3 ? southAmEqs : features)]
                .sort((a, b) => b.properties.time - a.properties.time)
                .slice(0, 5);
            if (isMounted) setQuakes(top3);
        } catch (e) { console.error(e); }
    };

    fetchWeather();
    fetchAlerts();
    fetchQuakes();

    const interval = setInterval(() => {
        fetchWeather();
        fetchAlerts();
        fetchQuakes();
    }, 15 * 60 * 1000); // 15 mins

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  if (loading && dataList.length === 0) {
    return (
      <div className="w-full flex-1">
        <div className="animate-pulse bg-[var(--color-surface-elevated)] border border-[var(--color-border-subtle)] rounded-3xl h-[600px] w-full mt-4"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center p-12 bg-red-50 dark:bg-red-900/10 rounded-3xl border border-red-200 dark:border-red-800 mt-4">
        <AlertCircle className="w-12 h-12 text-red-500 mb-4" />
        <h3 className="text-lg font-bold text-red-700 dark:text-red-400 mb-2">Error de Conexión</h3>
        <p className="text-red-600 dark:text-red-300 text-center max-w-md text-sm">{error}</p>
        <button onClick={() => window.location.reload()} className="mt-6 px-4 py-2 bg-red-600 hover:bg-red-700 text-slate-900 dark:text-white rounded-lg text-sm font-semibold transition-colors shadow-sm">
          Reintentar
        </button>
      </div>
    );
  }

  if (dataList.length === 0) return null;

  const currentData = dataList[selectedIndex];
  const gradientClass = getWeatherGradient(currentData.current.weatherCode);
  const isTdfCity = TDF_CITY_IDS.has(currentData.id);
  const currentCityAlerts = isTdfCity
    ? tdfAlerts
        .filter((a) => a.tdfCities.includes(currentData.id) || a.tdfCities.length === 0)
        .sort((a, b) => {
          const rank: Record<SmnAlert['level'], number> = { verde: 0, amarillo: 1, naranja: 2, rojo: 3 };
          if (rank[b.level] !== rank[a.level]) return rank[b.level] - rank[a.level];
          return a.dayOffset - b.dayOffset;
        })
    : [];
  const primaryCityAlert = currentCityAlerts[0] || null;

  return (
    <div className="w-full flex flex-col gap-6">
      
      {/* Header Selector */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-1">
          <h2 className="text-3xl md:text-4xl font-black tracking-tight text-slate-900 dark:text-white font-display uppercase">Clima Regional</h2>
          <p className="text-[13px] text-slate-500 dark:text-gray-400 font-medium">Condiciones meteorológicas y monitoreo geológico en tiempo real.</p>
        </div>
        
        {/* City Tabs */}
        <div className="flex bg-slate-100/50 dark:bg-black/40 p-1.5 rounded-[1.25rem] border border-slate-200 dark:border-white/5 items-center w-full md:w-auto overflow-x-auto scrollbar-hide">
          {dataList.map((loc, idx) => (
            <button
              key={loc.id}
              onClick={() => setSelectedIndex(idx)}
              className={`whitespace-nowrap px-6 py-2.5 text-[11px] font-black uppercase tracking-tight rounded-[1rem] transition-all duration-300 ${
                selectedIndex === idx 
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30' 
                  : 'text-slate-500 dark:text-gray-500 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-white/5'
              }`}
            >
              {loc.name}
            </button>
          ))}
        </div>
      </div>

      {/* Main Weather Card */}
      <div className={`relative overflow-hidden rounded-3xl shadow-xl bg-gradient-to-br ${gradientClass} text-slate-900 dark:text-white transition-all duration-700`}>
        {/* Abstract Overlays */}
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-slate-200 dark:bg-white/10 rounded-full blur-3xl"></div>
        <div className="absolute bottom-0 left-0 -ml-16 -mb-16 w-48 h-48 bg-black/10 rounded-full blur-2xl"></div>

        <div className="relative z-10 p-5 md:p-10">
          
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* Left: Current Weather */}
            <div className="lg:col-span-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap mb-2">
                  <span className="text-[10px] font-black uppercase tracking-widest bg-black/20 px-3 py-1 rounded-full backdrop-blur-md">
                    AHORA
                  </span>
                  <span className="text-sm font-semibold text-slate-900 dark:text-white/80">Hoy, {new Date().toLocaleDateString('es-AR')}</span>
                  {isTdfCity && !primaryCityAlert && !alertsLoading && (
                    <a
                      href="#mapa-alerta-temprana"
                      className="inline-flex items-center gap-1.5 text-[10px] font-bold bg-emerald-950/35 hover:bg-emerald-950/50 text-emerald-100 border border-emerald-300/35 px-2.5 py-0.5 rounded-full backdrop-blur-md transition-colors"
                      title="Ver Mapa de Alerta Temprana SMN"
                    >
                      <ShieldCheck className="w-3 h-3 text-emerald-300" />
                      <span>SMN TDF: Sin alertas</span>
                    </a>
                  )}
                </div>
                <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight mt-4 drop-shadow-sm leading-none">{currentData.name}</h1>
                <p className="text-xl md:text-2xl font-medium text-slate-900 dark:text-white/90 mt-2 flex items-center gap-3">
                  {getWeatherIcon(currentData.current.weatherCode, "w-8 h-8")} 
                  {getWeatherDescription(currentData.current.weatherCode)}
                </p>

                {/* Breve detalle de Alerta Temprana SMN para Tierra del Fuego (solo si existe alerta activa) */}
                {isTdfCity && primaryCityAlert && (
                  <div
                    className={`mt-4 p-3.5 rounded-2xl border backdrop-blur-md shadow-lg ${ALERT_BADGE_STYLES[primaryCityAlert.level].card}`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${ALERT_BADGE_STYLES[primaryCityAlert.level].pill}`}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        {primaryCityAlert.levelLabel} · {primaryCityAlert.event}
                      </span>
                      <span className={`text-[10px] font-bold ${ALERT_BADGE_STYLES[primaryCityAlert.level].accent}`}>
                        {formatAlertShortWindow(primaryCityAlert)}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-white/95 line-clamp-3">
                      {primaryCityAlert.description}
                    </p>
                    <div className="flex items-center justify-between gap-3 mt-2 pt-2 border-t border-white/15">
                      <a
                        href="#mapa-alerta-temprana"
                        className="text-[10px] font-black uppercase tracking-wider text-white/90 hover:text-white underline underline-offset-2"
                      >
                        Ver en el mapa ↓
                      </a>
                      <a
                        href="https://www.smn.gob.ar/alertas"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-white/85 hover:text-white"
                      >
                        SMN Oficial <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    {currentCityAlerts.length > 1 && (
                      <span className="block text-[10px] font-semibold text-white/75 mt-1">
                        +{currentCityAlerts.length - 1} {currentCityAlerts.length - 1 === 1 ? 'alerta adicional' : 'alertas adicionales'} para Tierra del Fuego
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2 mt-12">
                <span className="text-[90px] md:text-[130px] font-black tracking-tighter leading-none drop-shadow-2xl font-display">
                  {currentData.current.temperature.toFixed(0)}°
                </span>
                <div className="w-16 md:w-20 h-1 md:h-1.5 bg-white/20 rounded-full"></div>
              </div>
              
              <div className="flex flex-wrap gap-2 md:gap-4 mt-8">
                <div className="flex items-center gap-2 bg-black/10 backdrop-blur-md px-3 py-2 md:px-4 md:py-2.5 rounded-2xl border border-slate-300 dark:border-white/10 flex-1 min-w-[120px]">
                  <Thermometer className="w-4 h-4 md:w-5 md:h-5 text-slate-900 dark:text-white/80" />
                  <div className="flex flex-col">
                    <span className="text-[9px] md:text-[10px] uppercase font-bold text-slate-900 dark:text-white/70">Sensación</span>
                    <span className="text-xs md:text-sm font-bold">{currentData.current.apparentTemperature.toFixed(0)}°C</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 bg-black/10 backdrop-blur-md px-3 py-2 md:px-4 md:py-2.5 rounded-2xl border border-slate-300 dark:border-white/10 flex-1 min-w-[120px]">
                  <Wind className="w-4 h-4 md:w-5 md:h-5 text-slate-900 dark:text-white/80" />
                  <div className="flex flex-col">
                    <span className="text-[9px] md:text-[10px] uppercase font-bold text-slate-900 dark:text-white/70">Viento</span>
                    <span className="text-xs md:text-sm font-bold">{currentData.current.windSpeed.toFixed(1)} km/h</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 bg-black/10 backdrop-blur-md px-3 py-2 md:px-4 md:py-2.5 rounded-2xl border border-slate-300 dark:border-white/10 flex-1 min-w-[120px]">
                  <Droplets className="w-4 h-4 md:w-5 md:h-5 text-slate-900 dark:text-white/80" />
                  <div className="flex flex-col">
                    <span className="text-[9px] md:text-[10px] uppercase font-bold text-slate-900 dark:text-white/70">Humedad</span>
                    <span className="text-xs md:text-sm font-bold">{currentData.current.humidity}%</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Astro & Forecast */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              
              {/* Extra info cards */}
              <div className="grid grid-cols-3 gap-2 md:gap-4">
                <div className="bg-black/10 backdrop-blur-xl border border-slate-300 dark:border-white/10 p-3 md:p-4 rounded-3xl flex flex-col items-center justify-center text-center">
                  <Sunrise className="w-5 h-5 md:w-6 md:h-6 text-yellow-300 mb-1 md:mb-2" />
                  <span className="text-[9px] md:text-xs font-bold text-slate-900 dark:text-white/70 uppercase">Salida</span>
                  <span className="text-sm md:text-lg font-bold">{formatTime(currentData.daily.sunrise[0])}</span>
                </div>
                <div className="bg-black/10 backdrop-blur-xl border border-slate-300 dark:border-white/10 p-3 md:p-4 rounded-3xl flex flex-col items-center justify-center text-center">
                  <Sunset className="w-5 h-5 md:w-6 md:h-6 text-orange-400 mb-1 md:mb-2" />
                  <span className="text-[9px] md:text-xs font-bold text-slate-900 dark:text-white/70 uppercase">Puesta</span>
                  <span className="text-sm md:text-lg font-bold">{formatTime(currentData.daily.sunset[0])}</span>
                </div>
                <div className="bg-black/10 backdrop-blur-xl border border-slate-300 dark:border-white/10 p-3 md:p-4 rounded-3xl flex flex-col items-center justify-center text-center">
                  <SunDim className="w-5 h-5 md:w-6 md:h-6 text-fuchsia-300 mb-1 md:mb-2" />
                  <span className="text-[9px] md:text-xs font-bold text-slate-900 dark:text-white/70 uppercase">UV Máx</span>
                  <span className="text-sm md:text-lg font-bold">{currentData.daily.uvIndexMax[0]?.toFixed(1)}</span>
                </div>
              </div>

              {/* 7-Day Forecast */}
              <div className="bg-black/20 backdrop-blur-3xl border border-slate-200 dark:border-white/5 rounded-[2rem] p-6 flex-1 shadow-inner">
                <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-900 dark:text-white/40 mb-6 flex items-center gap-2">
                    <Cloud className="w-3.5 h-3.5 opacity-50" /> Pronóstico {currentData.daily.time.length} Días
                </h3>
                <div className="flex md:grid md:grid-cols-7 gap-3 overflow-x-auto scrollbar-hide pb-2 md:pb-0">
                  {currentData.daily.time.slice(0, 7).map((timeString, idx) => (
                    <div key={timeString} className={`flex flex-col items-center justify-between py-4 px-4 min-w-[80px] md:min-w-0 rounded-2xl transition-all duration-300 border border-white/0 hover:border-slate-300 dark:border-white/10 ${idx === 0 ? 'bg-slate-200 dark:bg-white/10 ring-1 ring-white/20' : 'bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:bg-white/10'}`}>
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-900 dark:text-white/70">{getDayName(timeString, idx)}</span>
                      <div className="my-3 transform hover:scale-110 transition-transform">
                        {getWeatherIcon(currentData.daily.weatherCode[idx], "w-8 h-8")}
                      </div>
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="text-lg font-black tracking-tight">{currentData.daily.temperatureMax[idx].toFixed(0)}°</span>
                        <span className="text-[10px] font-bold text-slate-900 dark:text-white/40">{currentData.daily.temperatureMin[idx].toFixed(0)}°</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          </div>
        </div>
      </div>
      
      {/* Alertas Tempranas y Sismos */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 pb-8">
        
        {/* SMN Mapa de Alerta Temprana (SAT) */}
        <div
          id="mapa-alerta-temprana"
          className="bg-white dark:bg-[#121212] border border-slate-300 dark:border-[#222] rounded-3xl p-0 relative overflow-hidden flex flex-col shadow-lg group hover:border-slate-300 dark:border-[#333] transition-colors scroll-mt-24"
        >
           <div className="p-5 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 dark:border-[#222] bg-white dark:bg-[#121212] z-10 shrink-0">
              <div className="flex items-center gap-3 text-amber-500">
                 <AlertTriangle className="w-6 h-6 shrink-0" />
                 <div>
                   <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight leading-tight">
                     Mapa de Alerta Temprana (SMN)
                   </h3>
                   <span className="text-[10px] font-semibold text-slate-500 block">
                     Sistema de Alerta Temprana · Servicio Meteorológico Nacional
                   </span>
                 </div>
              </div>
              <div className="flex gap-2 items-center flex-wrap">
                 <StatusCarousel items={tdfAlerts} type="alert" />
                 <a
                   href="https://www.smn.gob.ar/alertas"
                   target="_blank"
                   rel="noopener noreferrer"
                   className="inline-flex items-center gap-1.5 text-[10px] uppercase font-black bg-[#0f4c81]/10 hover:bg-[#0f4c81] text-[#0f4c81] hover:text-white px-2.5 py-1.5 rounded-lg border border-[#0f4c81]/25 transition-colors"
                 >
                   <span>SMN Oficial</span>
                   <ExternalLink className="w-3 h-3" />
                 </a>
              </div>
           </div>
           <div className="w-full h-[380px] md:h-[520px] bg-white dark:bg-[#0c0c0c] relative isolate">
              <WeatherAlertMap alerts={allAlerts} loading={alertsLoading} />
           </div>
        </div>

        {/* Sismos y USGS */}
        <div className="bg-white dark:bg-[#121212] border border-slate-300 dark:border-[#222] rounded-3xl p-0 flex flex-col shadow-lg overflow-hidden group hover:border-[#444] transition-colors relative">
           <div className="p-6 pb-4 flex items-center justify-between border-b border-slate-300 dark:border-[#222] bg-white dark:bg-[#121212] z-10 shrink-0">
              <div className="flex items-center gap-3">
                 <Activity className="w-6 h-6 text-blue-500" />
                 <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">Sismos en Tiempo Real</h3>
              </div>
              <div className="flex gap-3 items-center">
                 <StatusCarousel items={quakes} type="quake" />
                 <div className="flex gap-1.5 hidden sm:flex">
                    <a href="https://www.inpres.gob.ar/desktop/" target="_blank" rel="noopener noreferrer" className="text-[10px] uppercase font-black bg-slate-100 dark:bg-[#1a1a1a] hover:bg-slate-200 dark:bg-[#222] px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-gray-400 transition-colors">INPRES</a>
                    <a href="http://earg.fcaglp.unlp.edu.ar/sismologia/" target="_blank" rel="noopener noreferrer" className="text-[10px] uppercase font-black bg-slate-100 dark:bg-[#1a1a1a] hover:bg-slate-200 dark:bg-[#222] px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-gray-400 transition-colors">EARG</a>
                 </div>
              </div>
           </div>
           <div className="w-full h-[350px] md:h-[500px] bg-white dark:bg-[#0c0c0c] relative isolate">
              <EarthquakeMap />
           </div>
        </div>

      </div>

    </div>
  );
}
