'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Clock,
  ExternalLink,
  Info,
  Archive,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
} from 'lucide-react';
import {
  CITY_LABELS,
  formatRemainingTtl,
  toSentenceCaseTitle,
  type TdfAlertItem,
} from '@/utils/tdfIntelligence';

/**
 * Nivel 1 — CRÍTICO (Rojo):
 * Banner NO descartable hasta que la fuente oficial lo cierre o venza su TTL.
 */
export function TdfCriticalAlertBanner({
  alerts,
  nowMs,
}: {
  alerts: TdfAlertItem[];
  nowMs: number;
}) {
  if (!alerts.length) return null;

  return (
    <section
      aria-label="Alertas críticas vigentes"
      role="alert"
      className="space-y-2"
    >
      {alerts.map((alert) => {
        const cityLabel = CITY_LABELS[alert.city] || 'Toda TDF';
        const ttlText = formatRemainingTtl(alert, nowMs);

        return (
          <div
            key={alert.id}
            className="alert-banner-critical rounded-xl px-3.5 py-3 sm:px-4 sm:py-3.5 shadow-xs"
          >
            <div className="flex items-start gap-3">
              <div
                className="mt-0.5 shrink-0"
                style={{ color: 'var(--color-alert-critical)' }}
                aria-hidden="true"
              >
                <ShieldAlert className="w-5 h-5" strokeWidth={1.5} />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] leading-[1.4] tabular-nums">
                  <span
                    className="font-bold uppercase tracking-wide"
                    style={{ color: 'var(--color-alert-critical)' }}
                  >
                    Alerta crítica
                  </span>
                  <span style={{ color: 'var(--color-text-secondary)' }}>·</span>
                  <span
                    className="font-semibold"
                    style={{ color: 'var(--color-text-primary)' }}
                  >
                    {alert.issuer}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded font-semibold text-[12px]"
                    style={{
                      backgroundColor: 'var(--color-surface-elevated)',
                      color: 'var(--color-text-primary)',
                      border: '1px solid var(--color-alert-critical-border)',
                    }}
                  >
                    {cityLabel}
                  </span>
                </div>

                <h2
                  className="text-[16px] font-bold leading-[1.4]"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  {toSentenceCaseTitle(alert.title)}
                </h2>

                {alert.description &&
                  alert.description.toLowerCase() !== alert.title.toLowerCase() && (
                    <p
                      className="text-[14px] leading-[1.45]"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      {alert.description}
                    </p>
                  )}

                <div
                  className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12px] tabular-nums"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Sincronizado: {alert.syncedAt}</span>
                    </span>
                    <span>·</span>
                    <span>Vigencia: {ttlText}</span>
                    {alert.isMockTodo && (
                      <>
                        <span>·</span>
                        <span>Referencia local (TODO API oficial)</span>
                      </>
                    )}
                  </div>

                  {alert.link && (
                    <a
                      href={alert.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold hover:underline"
                      style={{ color: 'var(--color-alert-critical)' }}
                    >
                      <span>Fuente oficial</span>
                      <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}

/**
 * Nivel 2 — PRECAUCIÓN (Ámbar):
 * Chip persistente diseñado para integrarse en la franja de estado fija (sticky).
 */
export function TdfWarningAlertChip({
  alerts,
  isExpanded,
  onToggle,
}: {
  alerts: TdfAlertItem[];
  isExpanded: boolean;
  onToggle: () => void;
}) {
  if (!alerts.length) return null;
  const primary = alerts[0];

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isExpanded}
      className="alert-chip-warning w-full sm:w-auto flex items-center justify-between sm:justify-start gap-2 rounded-lg px-2.5 py-1.5 text-left transition-opacity hover:opacity-90 cursor-pointer min-w-0"
    >
      <span
        className="shrink-0"
        style={{ color: 'var(--color-alert-warning-text)' }}
        aria-hidden="true"
      >
        <AlertTriangle className="w-4 h-4" strokeWidth={1.5} />
      </span>

      <span className="min-w-0 flex-1">
        <span
          className="block text-[12px] font-semibold leading-[1.35] truncate"
          style={{ color: 'var(--color-text-primary)' }}
        >
          {toSentenceCaseTitle(primary.title)}
        </span>
      </span>

      <span
        className="inline-flex items-center gap-0.5 text-[12px] font-semibold shrink-0 tabular-nums"
        style={{ color: 'var(--color-alert-warning-text)' }}
      >
        {alerts.length > 1 && <span>+{alerts.length - 1}</span>}
        {isExpanded ? (
          <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.5} />
        ) : (
          <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
        )}
      </span>
    </button>
  );
}

/**
 * Nivel 3 — INFORMATIVO (Verde azulado / Teal):
 * Tarjeta normal integrada dentro del feed, SIN badge.
 */
export function TdfInfoAlertCard({
  alert,
  nowMs,
}: {
  alert: TdfAlertItem;
  nowMs: number;
}) {
  const cityLabel = CITY_LABELS[alert.city] || 'Toda TDF';
  const ttlText = formatRemainingTtl(alert, nowMs);

  return (
    <article className="alert-card-info rounded-xl p-3.5 sm:p-4 transition-colors">
      <div className="flex items-start gap-2.5">
        <div
          className="mt-0.5 shrink-0"
          style={{ color: 'var(--color-alert-info)' }}
          aria-hidden="true"
        >
          <Info className="w-4 h-4" strokeWidth={1.5} />
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <h3
            className="text-[14px] sm:text-[16px] font-semibold leading-[1.4]"
            style={{ color: 'var(--color-text-primary)' }}
          >
            {toSentenceCaseTitle(alert.title)}
          </h3>

          {alert.description &&
            alert.description.toLowerCase() !== alert.title.toLowerCase() && (
              <p
                className="text-[14px] leading-[1.45] line-clamp-3"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                {alert.description}
              </p>
            )}

          <div
            className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12px] tabular-nums"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            <span>
              {alert.issuer} · {cityLabel} · Sinc. {alert.syncedAt} · {ttlText}
            </span>
            {alert.link && (
              <a
                href={alert.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold hover:underline"
                style={{ color: 'var(--color-brand)' }}
              >
                <span>Ver parte</span>
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
              </a>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * Registro discreto de alertas vencidas archivadas automáticamente según su TTL.
 */
export function TdfArchivedAlertsNotice({ archived }: { archived: TdfAlertItem[] }) {
  const [open, setOpen] = useState(false);

  if (!archived.length) return null;

  return (
    <div
      className="rounded-xl px-3.5 py-2.5 text-[12px]"
      style={{
        backgroundColor: 'var(--color-surface-sunken)',
        border: '1px solid var(--color-border-subtle)',
        color: 'var(--color-text-secondary)',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 font-semibold cursor-pointer text-left"
      >
        <span className="inline-flex items-center gap-1.5">
          <Archive className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span>
            {archived.length} {archived.length === 1 ? 'alerta archivada' : 'alertas archivadas'} automáticamente por vencimiento (TTL)
          </span>
        </span>
        {open ? (
          <ChevronUp className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
        )}
      </button>

      {open && (
        <ul
          className="mt-2 pt-2 space-y-1.5 border-t"
          style={{ borderColor: 'var(--color-border-subtle)' }}
        >
          {archived.slice(0, 6).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-1">
              <span className="truncate">{toSentenceCaseTitle(a.title)}</span>
              <span className="tabular-nums shrink-0">
                {a.issuer} · {a.ttlLabel}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
