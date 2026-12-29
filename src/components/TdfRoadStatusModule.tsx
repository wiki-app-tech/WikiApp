'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type { UnifiedRoadSegment } from '@/app/api/roads/route';
import {
  CITY_LABELS,
  filterRoadsByCity,
  formatHourAr,
  type TdfCity,
} from '@/utils/tdfIntelligence';

export type AsyncLoadStatus = 'loading' | 'ready' | 'error';

interface TdfRoadStatusModuleProps {
  segments: UnifiedRoadSegment[];
  status: AsyncLoadStatus;
  errorMessage: string | null;
  syncedAt: string | null;
  isMockTodo: boolean;
  selectedCity: TdfCity;
  onRetry: () => void;
  defaultExpanded?: boolean;
}

export default function TdfRoadStatusModule({
  segments,
  status,
  errorMessage,
  syncedAt,
  isMockTodo,
  selectedCity,
  onRetry,
  defaultExpanded = true,
}: TdfRoadStatusModuleProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const visibleSegments = filterRoadsByCity(segments, selectedCity);
  const rn3Segments = visibleSegments.filter((s) => s.corridor === 'rn3');
  const provincialSegments = visibleSegments.filter((s) => s.corridor === 'provincial');

  const hasCritical = visibleSegments.some((s) => s.severity === 'critical');
  const hasWarning = visibleSegments.some((s) => s.severity === 'warning');

  const summaryLabel =
    status === 'loading'
      ? 'Consultando estado de rutas...'
      : status === 'error'
      ? 'No se pudo cargar el estado vial'
      : hasCritical
      ? 'Alerta vial activa en tramo de RN 3'
      : hasWarning
      ? 'Transitable con precaución en sectores'
      : 'Rutas transitables sin incidencias mayores';

  const summaryAccentColor =
    status === 'error' || hasCritical
      ? 'var(--color-alert-critical)'
      : hasWarning
      ? 'var(--color-alert-warning-text)'
      : 'var(--color-alert-info)';

  const renderSegmentCard = (seg: UnifiedRoadSegment) => {
    const isCrit = seg.severity === 'critical';
    const isWarn = seg.severity === 'warning';

    const cardClass = isCrit
      ? 'alert-card-critical'
      : isWarn
      ? 'alert-card-warning'
      : 'alert-card-info';

    const iconColor = isCrit
      ? 'var(--color-alert-critical)'
      : isWarn
      ? 'var(--color-alert-warning-text)'
      : 'var(--color-alert-info)';

    return (
      <div
        key={seg.id}
        className={`${cardClass} rounded-xl p-3 flex flex-col justify-between gap-2`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <span className="mt-0.5 shrink-0" style={{ color: iconColor }} aria-hidden="true">
              {isCrit ? (
                <ShieldAlert className="w-4 h-4" strokeWidth={1.5} />
              ) : isWarn ? (
                <AlertTriangle className="w-4 h-4" strokeWidth={1.5} />
              ) : (
                <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} />
              )}
            </span>
            <div className="min-w-0">
              <p
                className="text-[14px] font-bold leading-[1.35]"
                style={{ color: 'var(--color-text-primary)' }}
              >
                {seg.segment}
              </p>
              <p
                className="text-[12px] font-semibold mt-0.5"
                style={{ color: iconColor }}
              >
                {seg.status}
              </p>
            </div>
          </div>

          <a
            href={seg.officialUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1 rounded-md shrink-0 hover:opacity-80"
            style={{ color: 'var(--color-text-secondary)' }}
            title={`Consultar parte en ${seg.issuer}`}
            aria-label={`Consultar parte en ${seg.issuer}`}
          >
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
          </a>
        </div>

        <p
          className="text-[12px] leading-[1.45]"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          {seg.details}
        </p>

        <div
          className="flex flex-wrap items-center justify-between gap-1 pt-1.5 border-t text-[12px] tabular-nums"
          style={{
            borderColor: 'var(--color-border-subtle)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <span className="font-semibold">{seg.issuer}</span>
          <span>
            {seg.ttlMode === 'until_update'
              ? 'Hasta nueva actualización'
              : `Vigencia ${seg.ttlHours || 12}h`}
          </span>
        </div>
      </div>
    );
  };

  return (
    <section
      id="estado-rutas-tdf"
      aria-label="Estado unificado de rutas de Tierra del Fuego"
      className="rounded-xl overflow-hidden shadow-xs"
      style={{
        backgroundColor: 'var(--color-surface-elevated)',
        border: '1px solid var(--color-border-subtle)',
      }}
    >
      {/* Cabecera compacta unificada (RN 3 + Vialidad Provincial) */}
      <div className="px-3.5 py-3 sm:px-4 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          <span
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              color: 'var(--color-brand)',
            }}
            aria-hidden="true"
          >
            <Car className="w-4 h-4" strokeWidth={1.5} />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2
                className="text-[16px] font-bold leading-[1.35]"
                style={{ color: 'var(--color-text-primary)' }}
              >
                Estado de Rutas TDF
              </h2>
              <span
                className="text-[12px] font-semibold px-2 py-0.5 rounded-md"
                style={{
                  backgroundColor: 'var(--color-surface-sunken)',
                  color: 'var(--color-brand)',
                }}
              >
                {CITY_LABELS[selectedCity]}
              </span>
            </div>
            <p
              className="text-[12px] sm:text-[14px] font-semibold leading-[1.4] truncate"
              style={{ color: summaryAccentColor }}
            >
              {summaryLabel}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {syncedAt && (
            <span
              className="hidden sm:inline-flex items-center gap-1 text-[12px] tabular-nums"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Sinc. {formatHourAr(syncedAt)}</span>
            </span>
          )}

          <button
            type="button"
            onClick={onRetry}
            className="p-1.5 rounded-lg transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              color: 'var(--color-brand)',
            }}
            title="Actualizar estado de rutas"
            aria-label="Actualizar estado de rutas"
          >
            <RefreshCw
              className={`w-4 h-4 ${status === 'loading' ? 'animate-spin' : ''}`}
              strokeWidth={1.5}
            />
          </button>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="p-1.5 rounded-lg transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              color: 'var(--color-text-secondary)',
            }}
            aria-label={expanded ? 'Contraer estado de rutas' : 'Expandir estado de rutas'}
          >
            {expanded ? (
              <ChevronUp className="w-4 h-4" strokeWidth={1.5} />
            ) : (
              <ChevronDown className="w-4 h-4" strokeWidth={1.5} />
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div
          className="px-3.5 pb-3.5 pt-3 sm:px-4 sm:pb-4 border-t space-y-4"
          style={{ borderColor: 'var(--color-border-subtle)' }}
        >
          {status === 'loading' && visibleSegments.length === 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-24 rounded-xl animate-pulse"
                  style={{ backgroundColor: 'var(--color-surface-sunken)' }}
                />
              ))}
            </div>
          )}

          {status === 'error' && (
            <div className="alert-card-critical rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="w-4 h-4 mt-0.5 shrink-0"
                  strokeWidth={1.5}
                  style={{ color: 'var(--color-alert-critical)' }}
                />
                <p className="text-[14px]" style={{ color: 'var(--color-text-primary)' }}>
                  {errorMessage || 'No se pudo consultar el estado de rutas en este momento.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onRetry}
                className="btn-brand-tdf text-[12px] py-1.5 px-3 shrink-0"
              >
                Reintentar
              </button>
            </div>
          )}

          {status !== 'error' && visibleSegments.length > 0 && (
            <>
              {/* Bloque Ruta Nacional 3 — Vialidad Nacional */}
              {rn3Segments.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className="text-[12px] font-bold uppercase tracking-wide"
                      style={{ color: 'var(--color-brand)' }}
                    >
                      Ruta Nacional 3 · Vialidad Nacional
                    </h3>
                    <span
                      className="text-[12px] tabular-nums"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      {rn3Segments.length} {rn3Segments.length === 1 ? 'tramo' : 'tramos'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    {rn3Segments.map(renderSegmentCard)}
                  </div>
                </div>
              )}

              {/* Bloque Red Provincial — Vialidad Provincial TDF */}
              {provincialSegments.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className="text-[12px] font-bold uppercase tracking-wide"
                      style={{ color: 'var(--color-brand)' }}
                    >
                      Rutas Provinciales y Complementarias · Vialidad Provincial TDF
                    </h3>
                    <span
                      className="text-[12px] tabular-nums"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      {provincialSegments.length}{' '}
                      {provincialSegments.length === 1 ? 'tramo' : 'tramos'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {provincialSegments.map(renderSegmentCard)}
                  </div>
                </div>
              )}

              {isMockTodo && (
                <p
                  className="text-[12px] leading-[1.4]"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  Nota técnica (TODO): los tramos se alimentan del archivo de referencia{' '}
                  <code>routes.json</code> hasta integrar un feed oficial en vivo de Vialidad Nacional / Provincial.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
