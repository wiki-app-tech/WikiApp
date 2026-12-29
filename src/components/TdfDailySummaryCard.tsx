'use client';

import React, { useEffect, useState } from 'react';
import {
  Car,
  ChevronDown,
  ChevronUp,
  FileText,
  Layers,
  Thermometer,
} from 'lucide-react';
import type { Article } from '@/types';
import type { UnifiedRoadSegment } from '@/app/api/roads/route';
import {
  CITY_LABELS,
  filterRoadsByCity,
  toSentenceCaseTitle,
  type DeduplicatedArticle,
  type TdfCity,
} from '@/utils/tdfIntelligence';
import { formatRelativeAge } from '@/utils/shareArticle';
import type { CityWeatherSummary } from './TdfStickyStatusBar';

interface TdfDailySummaryCardProps {
  localStories: DeduplicatedArticle[];
  roadSegments: UnifiedRoadSegment[];
  weatherByCity: Record<'ushuaia' | 'rio_grande' | 'tolhuin', CityWeatherSummary | null>;
  selectedCity: TdfCity;
  nowMs: number;
  onSelectArticle: (article: Article) => void;
  onOpenRoadModule?: () => void;
}

function getTodayKey(): string {
  const d = new Date();
  return `wikiapp_tdf_daily_summary_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Fase 3 #4: Resumen automático diario (3-5 notas locales + rutas + clima),
 * mostrado automáticamente como "Resumen del día" al abrir el sitio.
 */
export default function TdfDailySummaryCard({
  localStories,
  roadSegments,
  weatherByCity,
  selectedCity,
  nowMs,
  onSelectArticle,
  onOpenRoadModule,
}: TdfDailySummaryCardProps) {
  const [isOpen, setIsOpen] = useState<boolean>(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(getTodayKey());
      if (saved === 'collapsed') {
        setIsOpen(false);
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleOpen = () => {
    setIsOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(getTodayKey(), next ? 'open' : 'collapsed');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const topStories = localStories.slice(0, 5);
  const cityRoads = filterRoadsByCity(roadSegments, selectedCity);
  const primaryRoad =
    cityRoads.find((r) => r.severity === 'critical') ||
    cityRoads.find((r) => r.severity === 'warning') ||
    cityRoads[0] ||
    null;

  const weatherEntries =
    selectedCity === 'all'
      ? (['ushuaia', 'rio_grande', 'tolhuin'] as const)
          .map((k) => weatherByCity[k])
          .filter((w): w is CityWeatherSummary => Boolean(w))
      : weatherByCity[selectedCity]
      ? [weatherByCity[selectedCity]!]
      : [];

  const todayFormatted = new Date(nowMs).toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  if (topStories.length === 0 && !primaryRoad && weatherEntries.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Resumen automático del día"
      className="rounded-xl border overflow-hidden shadow-xs"
      style={{
        backgroundColor: 'var(--color-surface-elevated)',
        borderColor: 'var(--color-border-subtle)',
      }}
    >
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={isOpen}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
        style={{ backgroundColor: 'var(--color-surface-elevated)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              color: 'var(--color-brand)',
            }}
            aria-hidden="true"
          >
            <FileText className="w-4 h-4" strokeWidth={1.5} />
          </span>
          <div className="min-w-0">
            <h2
              className="text-[16px] font-bold leading-[1.35]"
              style={{ color: 'var(--color-text-primary)' }}
            >
              Resumen del día · {CITY_LABELS[selectedCity]}
            </h2>
            <p
              className="text-[12px] capitalize truncate"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {todayFormatted} · {topStories.length} notas locales, rutas y clima
            </p>
          </div>
        </div>

        <span
          className="inline-flex items-center gap-1 text-[12px] font-semibold shrink-0"
          style={{ color: 'var(--color-brand)' }}
        >
          <span>{isOpen ? 'Ocultar' : 'Abrir'}</span>
          {isOpen ? (
            <ChevronUp className="w-4 h-4" strokeWidth={1.5} />
          ) : (
            <ChevronDown className="w-4 h-4" strokeWidth={1.5} />
          )}
        </span>
      </button>

      {isOpen && (
        <div
          className="px-4 pb-4 pt-3 border-t space-y-4"
          style={{
            borderColor: 'var(--color-border-subtle)',
            backgroundColor: 'var(--color-bg)',
          }}
        >
          {/* Resumen rápido de Rutas + Clima */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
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
              className="rounded-xl border p-3 text-left flex items-start gap-2.5 cursor-pointer transition-colors hover:border-[var(--color-accent)]"
              style={{
                backgroundColor: 'var(--color-surface-elevated)',
                borderColor: 'var(--color-border-subtle)',
              }}
            >
              <Car
                className="w-4 h-4 mt-0.5 shrink-0"
                strokeWidth={1.5}
                style={{
                  color:
                    primaryRoad?.severity === 'critical'
                      ? 'var(--color-alert-critical)'
                      : primaryRoad?.severity === 'warning'
                      ? 'var(--color-alert-warning-text)'
                      : 'var(--color-alert-info)',
                }}
              />
              <div className="min-w-0">
                <span
                  className="block text-[12px] font-semibold"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  Rutas hoy ({CITY_LABELS[selectedCity]})
                </span>
                <p
                  className="text-[14px] font-semibold leading-[1.4]"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  {primaryRoad
                    ? `${primaryRoad.segment}: ${primaryRoad.status}`
                    : 'Sin incidentes reportados en los tramos principales.'}
                </p>
              </div>
            </button>

            <div
              className="rounded-xl border p-3 flex items-start gap-2.5"
              style={{
                backgroundColor: 'var(--color-surface-elevated)',
                borderColor: 'var(--color-border-subtle)',
              }}
            >
              <Thermometer
                className="w-4 h-4 mt-0.5 shrink-0"
                strokeWidth={1.5}
                style={{ color: 'var(--color-brand)' }}
              />
              <div className="min-w-0 flex-1">
                <span
                  className="block text-[12px] font-semibold"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  Clima de hoy
                </span>
                {weatherEntries.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[14px] font-semibold tabular-nums">
                    {weatherEntries.map((w) => (
                      <span key={w.id} style={{ color: 'var(--color-text-primary)' }}>
                        {w.name}: {w.temp}°{' '}
                        <span
                          className="text-[12px] font-normal"
                          style={{ color: 'var(--color-text-secondary)' }}
                        >
                          ({w.min}°/{w.max}°)
                        </span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p
                    className="text-[14px]"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    Sincronizando temperaturas...
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 3-5 notas locales clave */}
          {topStories.length > 0 && (
            <div className="space-y-2">
              <h3
                className="text-[12px] font-bold uppercase tracking-wide"
                style={{ color: 'var(--color-brand)' }}
              >
                Claves locales del día
              </h3>
              <ol className="space-y-2">
                {topStories.map((art, idx) => (
                  <li key={`daily-${art.id}`}>
                    <button
                      type="button"
                      onClick={() => onSelectArticle(art)}
                      className="w-full text-left flex items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-[var(--color-surface-sunken)] transition-colors cursor-pointer"
                    >
                      <span
                        className="w-5 h-5 rounded-full text-[12px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums"
                        style={{
                          backgroundColor: 'var(--color-surface-sunken)',
                          color: 'var(--color-brand)',
                        }}
                      >
                        {idx + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className="block text-[14px] font-semibold leading-[1.4]"
                          style={{ color: 'var(--color-text-primary)' }}
                        >
                          {toSentenceCaseTitle(art.cleanTitle)}
                        </span>
                        <span
                          className="inline-flex items-center gap-1.5 text-[12px] tabular-nums"
                          style={{ color: 'var(--color-text-secondary)' }}
                        >
                          <span>{art.groupedSources.join(' + ')}</span>
                          {art.groupedSources.length > 1 && (
                            <Layers className="w-3 h-3" strokeWidth={1.5} />
                          )}
                          <span>·</span>
                          <span>{formatRelativeAge(art.pubDate, nowMs)}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
