'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  CITY_LABELS,
  formatHourAr,
  toSentenceCaseTitle,
  type EditorialDecisionType,
  type TdfAlertItem,
  type TdfCity,
} from '@/utils/tdfIntelligence';

export interface OfficialSourceSyncItem {
  id: string;
  name: string;
  status: 'ok' | 'fallback_todo' | 'error' | 'syncing';
  lastSuccessAt: string | null;
  detail: string;
}

interface TdfAutomationCenterProps {
  selectedCity: TdfCity;
  /* 1. Confirmación editorial de candidatas a alerta */
  pendingCandidates: TdfAlertItem[];
  onEditorialDecision: (alertId: string, decision: EditorialDecisionType) => void;
  /* 3. Push segmentado por ciudad */
  pushEnabled: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  onTogglePush: () => void;
  /* 5. Sincronización programada con fuentes oficiales */
  officialSources: OfficialSourceSyncItem[];
  isSyncingOfficial: boolean;
  onSyncOfficialNow: () => void;
}

export default function TdfAutomationCenter({
  selectedCity,
  pendingCandidates,
  onEditorialDecision,
  pushEnabled,
  pushPermission,
  onTogglePush,
  officialSources,
  isSyncingOfficial,
  onSyncOfficialNow,
}: TdfAutomationCenterProps) {
  const [showEditorialQueue, setShowEditorialQueue] = useState<boolean>(
    pendingCandidates.length > 0
  );
  const [showOfficialSync, setShowOfficialSync] = useState<boolean>(false);

  const okCount = officialSources.filter(
    (s) => s.status === 'ok' || s.status === 'fallback_todo'
  ).length;
  const latestSuccessIso = officialSources
    .map((s) => s.lastSuccessAt)
    .filter((x): x is string => Boolean(x))
    .sort()
    .reverse()[0];

  return (
    <section
      aria-label="Centro de automatizaciones: notificaciones críticas, revisión editorial y fuentes oficiales"
      className="space-y-2.5"
    >
      {/* Barra compacta de controles de automatización */}
      <div
        className="rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
        style={{
          backgroundColor: 'var(--color-surface-elevated)',
          borderColor: 'var(--color-border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          {/* Toggle Push segmentado por ciudad */}
          <button
            type="button"
            onClick={onTogglePush}
            disabled={pushPermission === 'unsupported'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer disabled:opacity-50"
            style={
              pushEnabled && pushPermission === 'granted'
                ? {
                    backgroundColor: 'var(--color-brand)',
                    color: 'var(--color-text-on-brand)',
                    borderColor: 'var(--color-brand)',
                  }
                : {
                    backgroundColor: 'var(--color-surface-sunken)',
                    color: 'var(--color-text-primary)',
                    borderColor: 'var(--color-border-subtle)',
                  }
            }
            title="Recibir notificaciones push solo para alertas críticas de tu ciudad (máx. 1 cada 30 min salvo emergencia real)"
          >
            {pushEnabled && pushPermission === 'granted' ? (
              <Bell className="w-3.5 h-3.5" strokeWidth={1.5} />
            ) : (
              <BellOff className="w-3.5 h-3.5" strokeWidth={1.5} />
            )}
            <span>
              {pushPermission === 'unsupported'
                ? 'Push no disponible'
                : pushPermission === 'denied'
                ? 'Notificaciones bloqueadas'
                : pushEnabled && pushPermission === 'granted'
                ? `Alertas críticas activas · ${CITY_LABELS[selectedCity]}`
                : `Activar alertas críticas · ${CITY_LABELS[selectedCity]}`}
            </span>
          </button>

          {/* Indicador de candidatas pendientes de confirmación editorial */}
          {pendingCandidates.length > 0 && (
            <button
              type="button"
              onClick={() => setShowEditorialQueue((p) => !p)}
              aria-expanded={showEditorialQueue}
              className="alert-chip-warning inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer"
            >
              <AlertTriangle
                className="w-3.5 h-3.5"
                strokeWidth={1.5}
                style={{ color: 'var(--color-alert-warning-text)' }}
              />
              <span>
                {pendingCandidates.length}{' '}
                {pendingCandidates.length === 1
                  ? 'candidata a alerta crítica'
                  : 'candidatas a alerta crítica'}
              </span>
              {showEditorialQueue ? (
                <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.5} />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
            </button>
          )}
        </div>

        {/* Estado de sincronización programada con fuentes oficiales */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowOfficialSync((p) => !p)}
            aria-expanded={showOfficialSync}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              color: 'var(--color-text-secondary)',
            }}
          >
            <ShieldCheck
              className="w-3.5 h-3.5"
              strokeWidth={1.5}
              style={{ color: 'var(--color-alert-info)' }}
            />
            <span className="tabular-nums">
              Fuentes oficiales ({okCount}/{officialSources.length})
              {latestSuccessIso ? ` · ${formatHourAr(latestSuccessIso)}` : ''}
            </span>
            {showOfficialSync ? (
              <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.5} />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
            )}
          </button>

          <button
            type="button"
            onClick={onSyncOfficialNow}
            disabled={isSyncingOfficial}
            className="p-1.5 rounded-lg border cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-brand)',
            }}
            title="Sincronizar fuentes oficiales ahora"
            aria-label="Sincronizar fuentes oficiales"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isSyncingOfficial ? 'animate-spin' : ''}`}
              strokeWidth={1.5}
            />
          </button>
        </div>
      </div>

      {/* Panel de confirmación editorial (Fase 3 #1) */}
      {showEditorialQueue && pendingCandidates.length > 0 && (
        <div
          className="alert-card-warning rounded-xl p-3.5 space-y-3"
          role="region"
          aria-label="Confirmación editorial de alertas críticas candidatas"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3
                className="text-[14px] font-bold leading-[1.35]"
                style={{ color: 'var(--color-text-primary)' }}
              >
                Revisión editorial requerida antes de publicar como crítica
              </h3>
              <p
                className="text-[12px]"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                Detectadas automáticamente por palabras clave en feeds entrantes. Confirmá si corresponde emitir banner rojo no descartable.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {pendingCandidates.map((cand) => (
              <div
                key={cand.id}
                className="rounded-lg border p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--color-surface-elevated)',
                  borderColor: 'var(--color-border-subtle)',
                }}
              >
                <div className="min-w-0 space-y-1">
                  <p
                    className="text-[14px] font-semibold leading-[1.4]"
                    style={{ color: 'var(--color-text-primary)' }}
                  >
                    {toSentenceCaseTitle(cand.title)}
                  </p>
                  <p
                    className="text-[12px] tabular-nums"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    {cand.issuer} · {CITY_LABELS[cand.city]} · {cand.syncedAt}
                    {cand.matchedKeywords && cand.matchedKeywords.length > 0
                      ? ` · Reglas: ${cand.matchedKeywords.slice(0, 3).join(', ')}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditorialDecision(cand.id, 'confirmed_critical')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--color-alert-critical)',
                      color: 'var(--color-text-on-brand)',
                    }}
                  >
                    <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Confirmar crítica</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onEditorialDecision(cand.id, 'downgraded_warning')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border cursor-pointer"
                    style={{
                      backgroundColor: 'var(--color-alert-warning-bg)',
                      borderColor: 'var(--color-alert-warning-border)',
                      color: 'var(--color-alert-warning-text)',
                    }}
                  >
                    <span>Dejar precaución</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onEditorialDecision(cand.id, 'dismissed')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border cursor-pointer"
                    style={{
                      backgroundColor: 'var(--color-surface-sunken)',
                      borderColor: 'var(--color-border-subtle)',
                      color: 'var(--color-text-secondary)',
                    }}
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Descartar</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Panel desplegable de sincronización oficial programada (Fase 3 #5) */}
      {showOfficialSync && (
        <div
          className="rounded-xl border p-3.5 space-y-2.5"
          style={{
            backgroundColor: 'var(--color-surface-elevated)',
            borderColor: 'var(--color-border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3
                className="text-[14px] font-bold"
                style={{ color: 'var(--color-text-primary)' }}
              >
                Sincronización programada con fuentes oficiales
              </h3>
              <p className="text-[12px]" style={{ color: 'var(--color-text-secondary)' }}>
                Actualización automática cada 10–15 min (cron + refresco en cliente). Push limitado a 1 cada 30 min por ciudad salvo emergencia real.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {officialSources.map((src) => {
              const toneColor =
                src.status === 'error'
                  ? 'var(--color-alert-critical)'
                  : src.status === 'fallback_todo'
                  ? 'var(--color-alert-warning-text)'
                  : 'var(--color-alert-info)';

              return (
                <div
                  key={src.id}
                  className="rounded-lg border p-2.5 space-y-1"
                  style={{
                    backgroundColor: 'var(--color-bg)',
                    borderColor: 'var(--color-border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className="text-[12px] font-bold truncate"
                      style={{ color: 'var(--color-text-primary)' }}
                    >
                      {src.name}
                    </span>
                    <CheckCircle2
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.5}
                      style={{ color: toneColor }}
                    />
                  </div>
                  <p
                    className="text-[12px] leading-[1.35]"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    {src.detail}
                  </p>
                  <p
                    className="inline-flex items-center gap-1 text-[12px] tabular-nums font-semibold"
                    style={{ color: toneColor }}
                  >
                    <Clock className="w-3 h-3" strokeWidth={1.5} />
                    <span>
                      {src.lastSuccessAt
                        ? `Últ. éxito: ${formatHourAr(src.lastSuccessAt)}`
                        : 'Sin sincronizar'}
                    </span>
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
