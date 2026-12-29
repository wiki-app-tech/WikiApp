'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Clock,
  Cross,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type { UnifiedRoadSegment } from '@/app/api/roads/route';
import {
  CITY_LABELS,
  filterRoadsByCity,
  formatRemainingTtl,
  toSentenceCaseTitle,
  type TdfAlertItem,
  type TdfCity,
} from '@/utils/tdfIntelligence';
import { TdfWarningAlertChip } from './TdfAlertSystem';
import type { AsyncLoadStatus } from './TdfRoadStatusModule';

export interface PharmacyItem {
  fecha?: string;
  dia?: string;
  nombre: string;
  direccion: string;
  telefono: string;
  horario?: string;
}

export interface CityWeatherSummary {
  id: string;
  name: string;
  temp: number;
  max: number;
  min: number;
}

export interface DolarQuotesData {
  oficial: { compra: number; venta: number } | null;
  blue: { compra: number; venta: number } | null;
}

interface TdfStickyStatusBarProps {
  selectedCity: TdfCity;
  locationSource: 'auto' | 'manual' | 'default';
  onSelectCity: (city: TdfCity) => void;
  onDetectLocation: () => void;
  isLocating?: boolean;
  /* Indicador 1: Estado de Ruta */
  roadSegments: UnifiedRoadSegment[];
  roadStatus: AsyncLoadStatus;
  onOpenRoadModule?: () => void;
  /* Indicador 2: Alertas Defensa Civil / Vialidad */
  criticalAlerts: TdfAlertItem[];
  warningAlerts: TdfAlertItem[];
  nowMs: number;
  /* Indicador 3: Farmacia de turno */
  activePharmacy: PharmacyItem | null;
  pharmacyCityName: string;
  pharmacyStatus: AsyncLoadStatus;
  pharmacyError: string | null;
  pharmacyIsFallback?: boolean;
  onRetryPharmacies: () => void;
  syncTime: string;
}

export default function TdfStickyStatusBar({
  selectedCity,
  locationSource,
  onSelectCity,
  onDetectLocation,
  isLocating = false,
  roadSegments,
  roadStatus,
  onOpenRoadModule,
  criticalAlerts,
  warningAlerts,
  nowMs,
  activePharmacy,
  pharmacyCityName,
  pharmacyStatus,
  pharmacyError,
  pharmacyIsFallback = false,
  onRetryPharmacies,
  syncTime,
}: TdfStickyStatusBarProps) {
  const [expandedPanel, setExpandedPanel] = useState<'none' | 'alerts' | 'pharmacy'>('none');

  const cityRoads = filterRoadsByCity(roadSegments, selectedCity);
  const worstRoad =
    cityRoads.find((r) => r.severity === 'critical') ||
    cityRoads.find((r) => r.severity === 'warning') ||
    cityRoads[0] ||
    null;

  const roadSummaryText =
    roadStatus === 'loading' && !worstRoad
      ? 'Consultando RN 3...'
      : roadStatus === 'error'
      ? 'Error al consultar rutas'
      : worstRoad
      ? `${worstRoad.segment}: ${worstRoad.status}`
      : 'Rutas transitables';

  const roadToneColor =
    roadStatus === 'error' || worstRoad?.severity === 'critical'
      ? 'var(--color-alert-critical)'
      : worstRoad?.severity === 'warning'
      ? 'var(--color-alert-warning-text)'
      : 'var(--color-alert-info)';

  const togglePanel = (panel: 'alerts' | 'pharmacy') => {
    setExpandedPanel((prev) => (prev === panel ? 'none' : panel));
  };

  const formattedSync = syncTime ? syncTime.slice(0, 5) + ' hs' : 'En vivo';

  return (
    <div
      className="sticky top-[52px] sm:top-[56px] z-30 w-full backdrop-blur-md border-b shadow-xs"
      style={{
        backgroundColor: 'var(--color-surface-elevated)',
        borderColor: 'var(--color-border-subtle)',
      }}
    >
      <div className="max-w-[1440px] mx-auto px-2.5 py-2 sm:px-4 md:px-6 space-y-2">
        {/* Fila superior: Selector de ciudad con detección automática + fallback manual */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
            <button
              type="button"
              onClick={onDetectLocation}
              disabled={isLocating}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer shrink-0"
              style={{
                backgroundColor: 'var(--color-surface-sunken)',
                color: 'var(--color-brand)',
              }}
              title="Detectar ciudad automáticamente por geolocalización"
            >
              <Navigation
                className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`}
                strokeWidth={1.5}
              />
              <span>
                {isLocating
                  ? 'Ubicando...'
                  : locationSource === 'auto'
                  ? 'Ubicación GPS'
                  : 'Detectar'}
              </span>
            </button>

            <div className="flex items-center gap-1" role="group" aria-label="Filtrar por ciudad">
              {(
                [
                  { id: 'all', label: 'Toda TDF' },
                  { id: 'ushuaia', label: 'Ushuaia' },
                  { id: 'rio_grande', label: 'Río Grande' },
                  { id: 'tolhuin', label: 'Tolhuin' },
                ] as const
              ).map((city) => {
                const active = selectedCity === city.id;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => onSelectCity(city.id)}
                    aria-pressed={active}
                    className="px-2.5 py-1 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--color-brand)',
                            color: 'var(--color-text-on-brand)',
                          }
                        : {
                            backgroundColor: 'transparent',
                            color: 'var(--color-text-secondary)',
                          }
                    }
                  >
                    {city.label}
                  </button>
                );
              })}
            </div>
          </div>

          <span
            className="hidden md:inline-flex items-center gap-1 text-[12px] tabular-nums shrink-0"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Actualizado: {formattedSync}</span>
          </span>
        </div>

        {/* Fila principal: 3 INDICADORES FIJOS (Ruta · Defensa Civil · Farmacia de turno) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {/* INDICADOR 1: Estado de Ruta */}
          <button
            type="button"
            onClick={() => {
              if (onOpenRoadModule) {
                onOpenRoadModule();
              } else {
                document
                  .getElementById('estado-rutas-tdf')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }}
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors cursor-pointer min-w-0"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              border: '1px solid var(--color-border-subtle)',
            }}
          >
            <span className="shrink-0" style={{ color: roadToneColor }} aria-hidden="true">
              <Car className="w-4 h-4" strokeWidth={1.5} />
            </span>
            <span className="min-w-0 flex-1">
              <span
                className="block text-[12px] font-semibold leading-[1.2]"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                Estado de ruta · {CITY_LABELS[selectedCity]}
              </span>
              <span
                className="block text-[12px] sm:text-[14px] font-bold leading-[1.35] truncate"
                style={{ color: roadToneColor }}
              >
                {roadSummaryText}
              </span>
            </span>
          </button>

          {/* INDICADOR 2: Alerta activa de Defensa Civil (o "Sin alertas") */}
          <div className="min-w-0 flex items-stretch">
            {criticalAlerts.length > 0 ? (
              <button
                type="button"
                onClick={() => togglePanel('alerts')}
                aria-expanded={expandedPanel === 'alerts'}
                className="alert-banner-critical w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left cursor-pointer min-w-0"
              >
                <span
                  className="shrink-0"
                  style={{ color: 'var(--color-alert-critical)' }}
                  aria-hidden="true"
                >
                  <ShieldAlert className="w-4 h-4" strokeWidth={1.5} />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className="block text-[12px] font-bold leading-[1.2]"
                    style={{ color: 'var(--color-alert-critical)' }}
                  >
                    Defensa Civil · {criticalAlerts.length} crítica
                    {criticalAlerts.length > 1 ? 's' : ''}
                  </span>
                  <span
                    className="block text-[12px] sm:text-[14px] font-bold leading-[1.35] truncate"
                    style={{ color: 'var(--color-text-primary)' }}
                  >
                    {toSentenceCaseTitle(criticalAlerts[0].title)}
                  </span>
                </span>
              </button>
            ) : warningAlerts.length > 0 ? (
              <div className="w-full flex flex-col justify-center">
                <TdfWarningAlertChip
                  alerts={warningAlerts}
                  isExpanded={expandedPanel === 'alerts'}
                  onToggle={() => togglePanel('alerts')}
                />
              </div>
            ) : (
              <div
                className="status-pill-ok w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 min-w-0"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <span
                    className="block text-[12px] font-semibold leading-[1.2]"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    Defensa Civil · {CITY_LABELS[selectedCity]}
                  </span>
                  <span
                    className="block text-[12px] sm:text-[14px] font-bold leading-[1.35]"
                    style={{ color: 'var(--color-alert-info)' }}
                  >
                    Sin alertas
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* INDICADOR 3: Farmacia de Turno (con manejo explícito de carga y error) */}
          <div className="min-w-0 flex items-stretch">
            {pharmacyStatus === 'error' ? (
              <div
                className="alert-card-critical w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 min-w-0"
                role="status"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.5}
                    style={{ color: 'var(--color-alert-critical)' }}
                  />
                  <div className="min-w-0">
                    <span
                      className="block text-[12px] font-semibold leading-[1.2]"
                      style={{ color: 'var(--color-alert-critical)' }}
                    >
                      Farmacia · {pharmacyCityName}
                    </span>
                    <span
                      className="block text-[12px] font-semibold leading-[1.3] truncate"
                      style={{ color: 'var(--color-text-primary)' }}
                    >
                      {pharmacyError || 'Error al consultar turno'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRetryPharmacies}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[12px] font-semibold shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--color-alert-critical)',
                    color: 'var(--color-text-on-brand)',
                  }}
                >
                  <RefreshCw className="w-3 h-3" strokeWidth={1.5} />
                  <span>Reintentar</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => togglePanel('pharmacy')}
                aria-expanded={expandedPanel === 'pharmacy'}
                className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors cursor-pointer min-w-0"
                style={{
                  backgroundColor: 'var(--color-surface-sunken)',
                  border: '1px solid var(--color-border-subtle)',
                }}
              >
                <span
                  className="shrink-0"
                  style={{ color: 'var(--color-alert-info)' }}
                  aria-hidden="true"
                >
                  <Cross className="w-4 h-4" strokeWidth={1.5} />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className="block text-[12px] font-semibold leading-[1.2]"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    Farmacia de turno · {pharmacyCityName}
                  </span>
                  <span
                    className="block text-[12px] sm:text-[14px] font-bold leading-[1.35] truncate"
                    style={{ color: 'var(--color-text-primary)' }}
                  >
                    {pharmacyStatus === 'loading'
                      ? 'Consultando turno...'
                      : activePharmacy?.nombre || 'Sin dato de turno disponible'}
                  </span>
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Panel desplegable de Alertas de Precaución / Críticas */}
        {expandedPanel === 'alerts' && (criticalAlerts.length > 0 || warningAlerts.length > 0) && (
          <div
            className="rounded-xl p-3 space-y-2 border"
            style={{
              backgroundColor: 'var(--color-bg)',
              borderColor: 'var(--color-border-subtle)',
            }}
          >
            {[...criticalAlerts, ...warningAlerts].map((alert) => (
              <div
                key={alert.id}
                className={`${
                  alert.severity === 'critical' ? 'alert-card-critical' : 'alert-card-warning'
                } rounded-lg p-2.5 space-y-1`}
              >
                <p
                  className="text-[14px] font-bold leading-[1.35]"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  {toSentenceCaseTitle(alert.title)}
                </p>
                {alert.description && (
                  <p
                    className="text-[12px] leading-[1.45]"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    {alert.description}
                  </p>
                )}
                <p
                  className="text-[12px] tabular-nums"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  {alert.issuer} · Sinc. {alert.syncedAt} · {formatRemainingTtl(alert, nowMs)}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Panel desplegable de detalle de Farmacia de Turno */}
        {expandedPanel === 'pharmacy' && activePharmacy && (
          <div
            className="rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border"
            style={{
              backgroundColor: 'var(--color-bg)',
              borderColor: 'var(--color-border-subtle)',
            }}
          >
            <div className="space-y-0.5 text-[12px] sm:text-[14px]">
              <p className="font-bold" style={{ color: 'var(--color-text-primary)' }}>
                {activePharmacy.nombre} ({pharmacyCityName})
              </p>
              <p
                className="inline-flex items-center gap-1.5 mr-3"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                <MapPin className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>{activePharmacy.direccion}</span>
              </p>
              {activePharmacy.telefono && (
                <p
                  className="inline-flex items-center gap-1.5"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  <Phone className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>{activePharmacy.telefono}</span>
                </p>
              )}
              {activePharmacy.horario && (
                <p className="text-[12px]" style={{ color: 'var(--color-text-secondary)' }}>
                  Horario: {activePharmacy.horario}
                  {pharmacyIsFallback ? ' · Respaldo local (TODO: API Colegio de Farmacéuticos)' : ''}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onRetryPharmacies}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer self-start sm:self-center shrink-0"
              style={{
                backgroundColor: 'var(--color-surface-sunken)',
                color: 'var(--color-brand)',
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Actualizar turno</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
