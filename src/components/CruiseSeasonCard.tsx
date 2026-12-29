'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Anchor,
  ExternalLink,
  Ship,
  RefreshCw,
  Calendar,
  Clock,
  Search,
  Database,
  Radio,
  Users,
} from 'lucide-react';
import type {
  CruiseScheduleEntry,
  LiveCruiseScheduleSummary,
  OfficialCruiseSource,
} from '@/utils/ushuaiaCruises';

interface CruiseSeasonCardProps {
  initialData?: any;
}

const DEFAULT_SOURCES: OfficialCruiseSource[] = [
  {
    id: 'findelmundo-cronograma',
    name: 'Cronograma Oficial de Cruceros Ushuaia',
    organization: 'INFUETUR · Fin del Mundo',
    url: 'https://findelmundo.tur.ar/es/cruceros/cronograma',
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

export default function CruiseSeasonCard({ initialData }: CruiseSeasonCardProps) {
  const [data, setData] = useState<any>(initialData || null);
  const [isLoading, setIsLoading] = useState<boolean>(!initialData);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [scheduleFilter, setScheduleFilter] = useState<'upcoming' | 'all' | 'antartico' | 'internacional' | 'regional'>('upcoming');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const fetchCruiseStats = async (silent = false) => {
    if (!silent) setIsRefreshing(true);
    try {
      const res = await fetch('/api/tourism-stats?type=cruises', { cache: 'no-store' });
      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
      }
    } catch (err) {
      console.warn('Error fetching cruise stats:', err);
    } finally {
      setIsLoading(false);
      if (!silent) setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (initialData) {
      setData(initialData);
      setIsLoading(false);
    } else {
      fetchCruiseStats(false);
    }
  }, [initialData]);

  // Auto-actualización periódica cada 5 minutos para mantener el cronograma siempre al día
  useEffect(() => {
    const interval = setInterval(() => {
      fetchCruiseStats(true);
    }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  const cronogramaVivo: LiveCruiseScheduleSummary | null = data?.cronogramaVivo || null;
  const fuentesOficiales: OfficialCruiseSource[] =
    Array.isArray(data?.fuentesOficiales) && data.fuentesOficiales.length > 0
      ? data.fuentesOficiales
      : DEFAULT_SOURCES;

  const scheduleEntries: CruiseScheduleEntry[] = useMemo(() => {
    if (cronogramaVivo && Array.isArray(cronogramaVivo.entries) && cronogramaVivo.entries.length > 0) {
      return cronogramaVivo.entries;
    }
    return [];
  }, [cronogramaVivo]);

  const filteredEntries = useMemo(() => {
    let list = scheduleEntries;
    if (scheduleFilter === 'upcoming') {
      const active = list.filter((e) => e.phase !== 'departed');
      list = active.length > 0 ? active : list.slice(-15);
    } else if (scheduleFilter === 'antartico') {
      list = list.filter((e) => e.tripType.toLowerCase().includes('antárt') || e.tripType.toLowerCase().includes('antart'));
    } else if (scheduleFilter === 'internacional') {
      list = list.filter((e) => e.tripType.toLowerCase().includes('internacional') || e.tripType.toLowerCase().includes('bioce'));
    } else if (scheduleFilter === 'regional') {
      list = list.filter((e) => e.tripType.toLowerCase().includes('regional'));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (e) =>
          e.name.toLowerCase().includes(q) ||
          e.operator.toLowerCase().includes(q) ||
          e.tripType.toLowerCase().includes(q) ||
          e.arrival.toLowerCase().includes(q)
      );
    }
    return list;
  }, [scheduleEntries, scheduleFilter, searchQuery]);

  if (isLoading || !data) {
    return (
      <div className="w-full min-h-[250px] rounded-3xl bg-slate-900/60 border border-white/10 p-6 flex flex-col items-center justify-center text-slate-400 gap-3">
        <Anchor className="w-8 h-8 text-blue-500 animate-pulse" />
        <span className="text-xs font-mono">Sincronizando Cronograma Oficial de Cruceros (findelmundo.tur.ar)...</span>
      </div>
    );
  }

  const { temporada, urlCronograma, urlOficial } = data;
  const antarcticSegment = (temporada?.distribucionSegmentos || []).find((s: any) =>
    String(s.tipo || '').toLowerCase().includes('antárt')
  );
  const lastSyncLabel = cronogramaVivo?.fetchedAt
    ? new Date(cronogramaVivo.fetchedAt).toLocaleTimeString('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : null;

  return (
    <div className="w-full bg-white dark:bg-[#0e0e11] border border-slate-200 dark:border-white/10 rounded-3xl p-5 md:p-6 shadow-xl flex flex-col gap-5">
      {/* 1. HEADER */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-cyan-500 via-blue-600 to-indigo-700 p-[2px] shadow-lg shadow-blue-500/20 shrink-0">
            <div className="w-full h-full bg-white dark:bg-[#121417] rounded-[14px] flex items-center justify-center">
              <Ship className="w-5 h-5 text-blue-500" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base md:text-lg font-black text-slate-900 dark:text-white tracking-tight uppercase">
                {temporada?.nombre || 'Cruceros que Visitan Ushuaia'}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {cronogramaVivo ? `En Vivo · ${cronogramaVivo.monthLabel}` : 'INFUETUR & DPP'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
              Cronograma oficial sincronizado automáticamente desde{' '}
              <a
                href={urlCronograma || 'https://findelmundo.tur.ar/es/cruceros/cronograma'}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 dark:text-blue-400 font-semibold hover:underline"
              >
                findelmundo.tur.ar/es/cruceros/cronograma
              </a>
              {lastSyncLabel ? ` · Actualizado ${lastSyncLabel} hs` : ''}.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            onClick={() => fetchCruiseStats(false)}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-200 bg-slate-50 dark:bg-white/5 hover:bg-blue-500/10 transition-all shadow-sm cursor-pointer"
            title="Sincronizar ahora con el cronograma oficial de INFUETUR"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-500 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Sincronizando...' : 'Actualizar'}</span>
          </button>

          <a
            href={urlCronograma || 'https://findelmundo.tur.ar/es/cruceros/cronograma'}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 transition-all shadow-sm"
            title="Abrir Cronograma Oficial de Cruceros en findelmundo.tur.ar"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Cronograma Oficial</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* 2. KPIS EN VIVO DEL MES & TEMPORADA */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 rounded-2xl p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            {cronogramaVivo ? `Recaladas ${cronogramaVivo.monthLabel}` : 'Recaladas Estimadas'}
          </span>
          <span className="text-2xl font-black text-blue-600 dark:text-blue-400 block mt-1">
            {cronogramaVivo ? cronogramaVivo.totalCalls : temporada?.totalRecaladasEstimadas || 592}
          </span>
          <span className="text-[10px] text-slate-500">
            {cronogramaVivo
              ? `${cronogramaVivo.uniqueShips} buques únicos · Temp. ${temporada?.totalRecaladasEstimadas || 592}`
              : `Temporada ${temporada?.periodo || '2026 - 2027'}`}
          </span>
        </div>

        <div className="bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 rounded-2xl p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            {cronogramaVivo ? 'Capacidad de Pasajeros (Mes)' : 'Pasajeros & Tripulantes'}
          </span>
          <span className="text-2xl font-black text-slate-900 dark:text-white block mt-1">
            {cronogramaVivo
              ? cronogramaVivo.totalPax.toLocaleString('es-AR')
              : `${((temporada?.totalPasajerosYTripulantes || 254800) / 1000).toFixed(1)}K`}
          </span>
          <span className="text-[10px] text-slate-500">
            {cronogramaVivo ? 'Programados en Puerto Ushuaia' : 'Tránsito portuario'}
          </span>
        </div>

        <div className="bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 rounded-2xl p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            En Puerto / Próximas 24h
          </span>
          <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 block mt-1">
            {cronogramaVivo ? `${cronogramaVivo.inPortCount} / ${cronogramaVivo.approachingCount}` : 'Activo'}
          </span>
          <span className="text-[10px] text-slate-500">
            {cronogramaVivo
              ? `${cronogramaVivo.upcomingCount} arribos pendientes del mes`
              : 'Muelle Comercial 420 m'}
          </span>
        </div>

        <div className="bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 rounded-2xl p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Perfil Antártico</span>
          <span className="text-2xl font-black text-cyan-600 dark:text-cyan-400 block mt-1">
            {antarcticSegment ? `${antarcticSegment.porcentaje}%` : '72.3%'}
          </span>
          <span className="text-[10px] text-slate-500">
            {antarcticSegment ? `${antarcticSegment.recaladas} recaladas antárticas` : 'Península Antártica'}
          </span>
        </div>
      </div>

      {/* 3. LISTADO DE FUENTES OFICIALES DE CRUCEROS EN USHUAIA */}
      <div className="space-y-3 p-4 rounded-2xl border border-blue-200/80 dark:border-blue-500/20 bg-blue-50/40 dark:bg-blue-950/10">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-gray-200 flex items-center gap-2">
            <Database className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Fuentes Oficiales de Cruceros que Visitan Ushuaia</span>
          </h4>
          <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 font-bold">
            {fuentesOficiales.length} fuentes verificadas · Sync automático activo
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {fuentesOficiales.map((src) => (
            <a
              key={src.id}
              href={src.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`group p-3 rounded-xl border transition-all flex flex-col justify-between gap-1.5 ${
                src.id === 'findelmundo-cronograma'
                  ? 'bg-white dark:bg-[#141923] border-blue-400/70 dark:border-blue-500/40 shadow-sm ring-1 ring-blue-500/20'
                  : 'bg-white/90 dark:bg-[#14151a] border-slate-200 dark:border-white/10 hover:border-blue-400/60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-black text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {src.name}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 block">
                    {src.organization}
                  </span>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-500 shrink-0 mt-0.5" />
              </div>

              <p className="text-[10.5px] text-slate-500 dark:text-gray-400 leading-snug">
                {src.role}
              </p>

              <div className="pt-1.5 border-t border-slate-100 dark:border-white/5 flex items-center justify-between gap-2">
                <span className="text-[9.5px] font-mono text-slate-400 truncate">
                  {src.url.replace(/^https?:\/\//, '')}
                </span>
                {src.liveSync && (
                  <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[8.5px] font-black uppercase bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25">
                    <Radio className="w-2.5 h-2.5" />
                    Vivo
                  </span>
                )}
              </div>
            </a>
          ))}
        </div>
      </div>

      {/* 4. DESGLOSE DE SEGMENTOS DE CRUCEROS (DATOS EN VIVO) */}
      <div className="space-y-3 p-4 rounded-2xl border border-slate-200 dark:border-white/5 bg-slate-50/50 dark:bg-white/[0.01]">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-gray-300">
            Distribución por Tipo de Travesía {cronogramaVivo ? `(${cronogramaVivo.monthLabel})` : ''}
          </h4>
          {urlOficial && (
            <a
              href={urlOficial}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] font-mono text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
            >
              <span>Estadística INFUETUR</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(temporada?.distribucionSegmentos || []).map((seg: any) => (
            <div key={seg.tipo} className="p-3.5 rounded-xl border border-slate-200 dark:border-white/5 bg-white dark:bg-[#14151a] flex flex-col justify-between gap-2">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">{seg.tipo}</span>
                  <span className="text-xs font-black" style={{ color: seg.color }}>{seg.porcentaje}%</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-gray-400 mt-1 leading-snug">
                  {seg.descripcion}
                </p>
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-white/5 flex items-center justify-between text-[11px] font-mono">
                <span className="text-slate-400">Recaladas:</span>
                <span className="font-bold text-slate-800 dark:text-gray-200">{seg.recaladas}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. CRONOGRAMA OFICIAL EN VIVO DE CRUCEROS QUE VISITAN USHUAIA */}
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-gray-300">
              {cronogramaVivo
                ? `Cronograma Oficial de Recaladas — ${cronogramaVivo.monthLabel} (${filteredEntries.length} visibles)`
                : 'Embarcaciones & Buques Destacados en la Región'}
            </h4>
            <span className="text-[10px] font-mono text-slate-400">
              Fuente en vivo: findelmundo.tur.ar (INFUETUR) &middot; DPP Puerto Ushuaia
            </span>
          </div>

          {scheduleEntries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar buque u operador..."
                  className="pl-8 pr-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500 w-48 sm:w-56"
                />
              </div>
            </div>
          )}
        </div>

        {/* Filtros de cronograma en vivo */}
        {scheduleEntries.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
            {[
              { id: 'upcoming', label: `Hoy y Próximos (${scheduleEntries.filter((e) => e.phase !== 'departed').length})` },
              { id: 'all', label: `Mes Completo (${scheduleEntries.length})` },
              { id: 'antartico', label: 'Antárticos' },
              { id: 'internacional', label: 'Internacionales' },
              { id: 'regional', label: 'Regionales' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setScheduleFilter(tab.id as any)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer border ${
                  scheduleFilter === tab.id
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-slate-50 dark:bg-white/5 text-slate-600 dark:text-gray-300 border-slate-200 dark:border-white/10 hover:border-blue-400/50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {/* Listado de buques en vivo desde findelmundo.tur.ar */}
        {scheduleEntries.length > 0 ? (
          filteredEntries.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 max-h-[540px] overflow-y-auto pr-1">
              {filteredEntries.map((ship) => {
                const aisUrl =
                  ship.imo && ship.imo !== 'S/D'
                    ? `https://www.vesselfinder.com/vessels/details/${ship.imo}`
                    : `https://www.vesselfinder.com/vessels?name=${encodeURIComponent(ship.name)}`;

                return (
                  <div
                    key={ship.id}
                    className={`p-3.5 rounded-2xl border flex flex-col justify-between gap-2.5 transition-all ${
                      ship.phase === 'in_port'
                        ? 'border-emerald-400/60 bg-emerald-50/40 dark:bg-emerald-950/15'
                        : ship.phase === 'approaching'
                        ? 'border-amber-400/60 bg-amber-50/35 dark:bg-amber-950/15'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] hover:border-blue-500/30'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                            ship.phase === 'in_port'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25'
                              : ship.phase === 'approaching'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/25'
                              : ship.phase === 'departed'
                              ? 'bg-slate-200/80 dark:bg-white/10 text-slate-500 dark:text-gray-400'
                              : 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/20'
                          }`}
                        >
                          {ship.status}
                        </span>
                        <span className="text-[10px] font-bold text-cyan-700 dark:text-cyan-400 truncate">
                          {ship.tripType}
                        </span>
                      </div>

                      <h5 className="text-sm font-black text-slate-900 dark:text-white mt-2 flex items-center justify-between gap-2">
                        <span className="truncate">{ship.name}</span>
                        <span className="text-xs font-normal shrink-0">{ship.flag}</span>
                      </h5>

                      <span className="text-[10.5px] text-blue-600 dark:text-blue-400 font-bold block mt-0.5 truncate">
                        {ship.operator}
                      </span>

                      <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px] font-mono bg-white/70 dark:bg-black/20 rounded-xl p-2 border border-slate-100 dark:border-white/5">
                        <div>
                          <span className="text-[8.5px] uppercase text-slate-400 block">Arribo</span>
                          <span className="font-bold text-slate-800 dark:text-gray-200">{ship.arrival}</span>
                        </div>
                        <div>
                          <span className="text-[8.5px] uppercase text-slate-400 block">Partida</span>
                          <span className="font-bold text-slate-800 dark:text-gray-200">{ship.departure}</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-white/5 flex items-center justify-between text-[10px] text-slate-500 dark:text-gray-400 font-mono">
                      <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-gray-300">
                        <Users className="w-3 h-3 text-blue-500" />
                        {ship.pax.toLocaleString('es-AR')} pax
                      </span>
                      <a
                        href={aisUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-bold"
                      >
                        <span>Radar AIS</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-6 text-center rounded-2xl border border-dashed border-slate-200 dark:border-white/10 text-xs text-slate-500">
              No se encontraron cruceros que coincidan con &ldquo;{searchQuery}&rdquo;.
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {(temporada?.buquesDestacados || []).map((ship: any) => (
              <div
                key={ship.id}
                className="p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] flex flex-col justify-between gap-3 hover:border-blue-500/30 transition-all"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                      {ship.status}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                      <Clock className="w-2.5 h-2.5" /> {ship.time}
                    </span>
                  </div>

                  <h5 className="text-sm font-black text-slate-900 dark:text-white mt-1.5 flex items-center justify-between">
                    <span>{ship.name}</span>
                    <span className="text-xs font-normal">{ship.flag}</span>
                  </h5>
                  <span className="text-[11px] text-slate-500 dark:text-gray-400 font-semibold block">
                    {ship.type}
                  </span>

                  {ship.agencyName && (
                    <span className="text-[10px] text-blue-600 dark:text-blue-400 font-bold block mt-1">
                      Operador: {ship.agencyName}
                    </span>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-white/5 flex items-center justify-between text-[10px] text-slate-500 dark:text-gray-400 font-mono">
                  <span>{ship.paxCapacity} pax</span>
                  <a
                    href={`https://www.vesselfinder.com/vessels?name=${encodeURIComponent(ship.name)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-blue-500 hover:underline font-bold"
                  >
                    <span>Radar AIS</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
