'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Globe,
  Newspaper,
  LayoutGrid,
  Cpu,
  TrendingUp,
  Trophy,
  Users,
  Briefcase,
  Landmark,
  Trees,
  ShieldAlert,
  Compass,
  ExternalLink,
  MessageCircle,
  Send,
  Layers,
  ArrowUp,
  Bookmark,
  BookmarkCheck,
} from 'lucide-react';
import type { Article, FeedSource } from '@/types';
import {
  CITY_LABELS,
  type TdfCity,
  type TdfAlertItem,
  type DeduplicatedArticle,
  deduplicateAndEnrichArticles,
  toSentenceCaseTitle,
  cleanEditorialText,
} from '@/utils/tdfIntelligence';
import {
  formatRelativeAge,
  shareArticleToWhatsApp,
  shareArticleToTelegram,
} from '@/utils/shareArticle';
import { TdfInfoAlertCard, TdfArchivedAlertsNotice } from './TdfAlertSystem';

const CATEGORY_META: Record<
  string,
  { label: string; Icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }
> = {
  all: { label: 'Todas', Icon: LayoutGrid },
  general: { label: 'Generales', Icon: Newspaper },
  noticias: { label: 'Locales TDF', Icon: MapPin },
  tecnologia: { label: 'Tecnología', Icon: Cpu },
  economia: { label: 'Economía', Icon: TrendingUp },
  deportes: { label: 'Deportes', Icon: Trophy },
  religion: { label: 'Sociedad', Icon: Users },
  gremial: { label: 'Gremiales', Icon: Briefcase },
  institucional: { label: 'Institucional', Icon: Landmark },
  turismo: { label: 'Turismo', Icon: Trees },
  policial: { label: 'Policiales', Icon: ShieldAlert },
  otras: { label: 'Otras', Icon: Compass },
};

const CITY_ORDER: Array<'ushuaia' | 'rio_grande' | 'tolhuin'> = [
  'ushuaia',
  'rio_grande',
  'tolhuin',
];

const LATEST_PAGE_SIZE = 10;
const OTHER_NEWS_PAGE_SIZE = 10;

interface TdfThreeTierFeedProps {
  articles: Article[];
  feedsMap: Map<string, FeedSource>;
  selectedCity: TdfCity;
  activeCategory: string;
  availableCategories?: string[];
  onSelectCategory?: (category: string) => void;
  activeAlerts: TdfAlertItem[];
  infoAlerts?: TdfAlertItem[];
  archivedAlerts?: TdfAlertItem[];
  archivedArticlesCount?: number;
  nowMs?: number;
  onSelectArticle: (article: Article) => void;
  syncTime: string;
  readArticleIds?: Set<string>;
  onMarkArticleRead?: (articleId: string) => void;
  isArticleSaved?: (articleId: string) => boolean;
  onToggleSaveArticle?: (article: Article) => void;
  showDailySummary?: boolean;
  onScrollToTop?: () => void;
}

/**
 * Formatea fecha y hora de emisión de la noticia en formato claro y tabular
 */
export function formatIssuedDateTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return 'Reciente';
    const datePart = d.toLocaleDateString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const timePart = d.toLocaleTimeString('es-AR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${datePart} · ${timePart} hs`;
  } catch {
    return 'Reciente';
  }
}

/**
 * Formato compacto secundario: solo hora (HH:mm) si es hoy, o edad relativa ("45m", "3h", "2d")
 */
function formatCompactTime(isoString: string, nowMs: number): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return 'Reciente';
    const diffMs = nowMs - d.getTime();
    if (diffMs < 6 * 3600 * 1000 && diffMs >= 0) {
      return formatRelativeAge(isoString, nowMs);
    }
    const nowDate = new Date(nowMs);
    const sameDay =
      d.getDate() === nowDate.getDate() &&
      d.getMonth() === nowDate.getMonth() &&
      d.getFullYear() === nowDate.getFullYear();
    if (sameDay) {
      return d.toLocaleTimeString('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    }
    return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
  } catch {
    return 'Reciente';
  }
}

function getCurrentTimeSlotLabel(nowMs: number): { label: string; startHour: number; endHour: number } {
  const hour = new Date(nowMs).getHours();
  if (hour >= 6 && hour < 12) return { label: 'Franja Mañana', startHour: 6, endHour: 12 };
  if (hour >= 12 && hour < 19) return { label: 'Franja Tarde', startHour: 12, endHour: 19 };
  return { label: 'Franja Noche', startHour: 19, endHour: 24 };
}

function isLocalTdfArticle(art: DeduplicatedArticle, feedsMap: Map<string, FeedSource>): boolean {
  const feed = feedsMap.get(art.sourceId);
  if (feed?.scope === 'provincial') return true;
  if (feed?.scope === 'nacional' || feed?.scope === 'internacional') return false;
  if (art.sourceScope === 'provincial') return true;
  if (art.sourceScope === 'nacional' || art.sourceScope === 'internacional') return false;
  const hay = `${art.sourceId} ${art.sourceName} ${art.cleanTitle}`.toLowerCase();
  return (
    hay.includes('tdf') ||
    hay.includes('ushuaia') ||
    hay.includes('río grande') ||
    hay.includes('rio grande') ||
    hay.includes('tolhuin') ||
    hay.includes('fueguin') ||
    hay.includes('findelmundo') ||
    hay.includes('garibaldi')
  );
}

export default function TdfThreeTierFeed({
  articles,
  feedsMap,
  selectedCity,
  activeCategory,
  availableCategories = [],
  onSelectCategory,
  infoAlerts = [],
  archivedAlerts = [],
  archivedArticlesCount = 0,
  nowMs: externalNowMs,
  onSelectArticle,
  readArticleIds,
  onMarkArticleRead,
  isArticleSaved,
  onToggleSaveArticle,
  onScrollToTop,
}: TdfThreeTierFeedProps) {
  const [localReadIds, setLocalReadIds] = useState<Set<string>>(() => new Set());
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const [isOtherNewsOpen, setIsOtherNewsOpen] = useState<boolean>(false);
  const [otherNewsPage, setOtherNewsPage] = useState<number>(1);
  const [latestPage, setLatestPage] = useState<number>(1);
  const [localTableCategory, setLocalTableCategory] = useState<string>(activeCategory || 'all');
  const [nowMs, setNowMs] = useState<number>(() => externalNowMs ?? Date.now());

  useEffect(() => {
    setLocalTableCategory(activeCategory || 'all');
    setLatestPage(1);
    setOtherNewsPage(1);
  }, [activeCategory, selectedCity]);

  useEffect(() => {
    if (externalNowMs) {
      setNowMs(externalNowMs);
      return;
    }
    const timer = setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => clearInterval(timer);
  }, [externalNowMs]);

  useEffect(() => {
    try {
      const savedRead = localStorage.getItem('wikiapp_tdf_read_ids');
      if (savedRead) {
        const parsed = JSON.parse(savedRead);
        if (Array.isArray(parsed)) setLocalReadIds(new Set(parsed));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleOpenArticle = useCallback(
    (art: DeduplicatedArticle) => {
      setLocalReadIds((prev) => {
        const next = new Set(prev);
        next.add(art.id);
        if (art.link) next.add(art.link);
        try {
          localStorage.setItem('wikiapp_tdf_read_ids', JSON.stringify(Array.from(next).slice(-500)));
        } catch {
          // ignore
        }
        return next;
      });
      onMarkArticleRead?.(art.id);
      onSelectArticle(art);
    },
    [onMarkArticleRead, onSelectArticle]
  );

  const isArticleRead = useCallback(
    (art: DeduplicatedArticle) =>
      localReadIds.has(art.id) ||
      (Boolean(art.link) && localReadIds.has(art.link)) ||
      Boolean(readArticleIds?.has(art.id)) ||
      (Boolean(art.link) && Boolean(readArticleIds?.has(art.link))),
    [localReadIds, readArticleIds]
  );

  const deduplicatedAll = useMemo(
    () => deduplicateAndEnrichArticles(articles, feedsMap),
    [articles, feedsMap]
  );

  // Separar en Local TDF vs Cables Nacionales/Internacionales
  const { featuredArticle, localByCity, otherNewsCables, timeSlot } = useMemo(() => {
    const slot = getCurrentTimeSlotLabel(nowMs);
    const localAll: DeduplicatedArticle[] = [];
    const cables: DeduplicatedArticle[] = [];

    for (const art of deduplicatedAll) {
      if (isLocalTdfArticle(art, feedsMap)) {
        if (selectedCity === 'all' || art.detectedCity === selectedCity) {
          localAll.push(art);
        }
      } else {
        cables.push(art);
      }
    }

    // Nivel 1: 1 nota destacada por franja horaria (prioriza local TDF con imagen dentro de la franja actual)
    const isInCurrentSlot = (art: DeduplicatedArticle) => {
      const d = new Date(art.pubDate);
      if (Number.isNaN(d.getTime())) return false;
      const h = d.getHours();
      if (slot.startHour === 19) return h >= 19 || h < 6;
      return h >= slot.startHour && h < slot.endHour;
    };

    const poolForHero = localAll.length > 0 ? localAll : deduplicatedAll;
    const featured =
      poolForHero.find((a) => isInCurrentSlot(a) && Boolean(a.thumbnail) && !failedImages.has(a.id)) ||
      poolForHero.find((a) => Boolean(a.thumbnail) && !failedImages.has(a.id)) ||
      poolForHero[0] ||
      null;

    // Nivel 2: Local TDF agrupado por ciudad (excluyendo la destacada)
    const grouped: Record<'ushuaia' | 'rio_grande' | 'tolhuin', DeduplicatedArticle[]> = {
      ushuaia: [],
      rio_grande: [],
      tolhuin: [],
    };

    for (const art of localAll) {
      if (featured && art.id === featured.id) continue;
      grouped[art.detectedCity].push(art);
    }

    const filteredCables = featured ? cables.filter((c) => c.id !== featured.id) : cables;

    return {
      featuredArticle: featured,
      localByCity: grouped,
      otherNewsCables: filteredCables,
      timeSlot: slot,
    };
  }, [deduplicatedAll, feedsMap, selectedCity, nowMs, failedImages]);

  // Tabla paginada de "Últimas noticias" con filtro visible por categoría
  const latestCategories = useMemo(() => {
    if (availableCategories.length > 0) return availableCategories;
    const set = new Set<string>();
    for (const art of deduplicatedAll) {
      const cat = feedsMap.get(art.sourceId)?.category || art.sourceCategory;
      if (cat) set.add(cat);
    }
    return Array.from(set);
  }, [availableCategories, deduplicatedAll, feedsMap]);

  const latestFiltered = useMemo(() => {
    if (localTableCategory === 'all') return deduplicatedAll;
    return deduplicatedAll.filter((art) => {
      const cat = art.autoCategory || feedsMap.get(art.sourceId)?.category || art.sourceCategory;
      return cat === localTableCategory;
    });
  }, [deduplicatedAll, feedsMap, localTableCategory]);

  const latestTotalPages = Math.max(1, Math.ceil(latestFiltered.length / LATEST_PAGE_SIZE));
  const safeLatestPage = Math.min(latestPage, latestTotalPages);
  const latestSlice = useMemo(() => {
    const start = (safeLatestPage - 1) * LATEST_PAGE_SIZE;
    return latestFiltered.slice(start, start + LATEST_PAGE_SIZE);
  }, [latestFiltered, safeLatestPage]);

  const otherTotalPages = Math.max(1, Math.ceil(otherNewsCables.length / OTHER_NEWS_PAGE_SIZE));
  const safeOtherPage = Math.min(otherNewsPage, otherTotalPages);
  const otherSlice = useMemo(() => {
    const start = (safeOtherPage - 1) * OTHER_NEWS_PAGE_SIZE;
    return otherNewsCables.slice(start, start + OTHER_NEWS_PAGE_SIZE);
  }, [otherNewsCables, safeOtherPage]);

  const visibleCities =
    selectedCity === 'all'
      ? CITY_ORDER.filter((c) => localByCity[c].length > 0)
      : ([selectedCity] as Array<'ushuaia' | 'rio_grande' | 'tolhuin'>).filter(
          (c) => localByCity[c].length > 0
        );

  const handleTableCategorySelect = (cat: string) => {
    setLocalTableCategory(cat);
    setLatestPage(1);
    onSelectCategory?.(cat);
  };

  const renderCompactMeta = (art: DeduplicatedArticle) => {
    const sourcesLabel =
      art.groupedSources.length > 1
        ? `${art.groupedSources[0]} + ${art.groupedSources.slice(1).join(' + ')}`
        : art.groupedSources[0] || 'Medio TDF';
    const compactTime = formatCompactTime(art.pubDate, nowMs);
    return (
      <div
        className="flex items-center gap-1.5 text-[12px] tabular-nums min-w-0"
        style={{ color: 'var(--color-text-secondary)' }}
      >
        <span className="font-semibold truncate" title={sourcesLabel}>
          {art.groupedSources[0] || 'Medio TDF'}
        </span>
        {art.groupedSources.length > 1 && (
          <span
            className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[12px] font-semibold shrink-0"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              color: 'var(--color-brand)',
            }}
            title={`Fuentes agrupadas: ${art.groupedSources.join(' · ')}`}
          >
            <Layers className="w-3 h-3" strokeWidth={1.5} />
            <span>{art.groupedSources.length} fuentes</span>
          </span>
        )}
        <span aria-hidden="true">·</span>
        <time dateTime={art.pubDate} title={formatIssuedDateTime(art.pubDate)} className="shrink-0">
          {compactTime}
        </time>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* ALERTAS INFORMATIVAS (NIVEL 3 — VERDE AZULADO, TARJETA DEL FEED SIN BADGE) */}
      {infoAlerts.length > 0 && (
        <section aria-label="Avisos informativos vigentes" className="space-y-2.5">
          {infoAlerts.map((alert) => (
            <TdfInfoAlertCard key={alert.id} alert={alert} nowMs={nowMs} />
          ))}
        </section>
      )}

      {/* REGISTRO DE ARCHIVADO AUTOMÁTICO (ALERTAS TTL + NOTAS > 30 DÍAS) */}
      {(archivedAlerts.length > 0 || archivedArticlesCount > 0) && (
        <div className="space-y-2">
          {archivedAlerts.length > 0 && <TdfArchivedAlertsNotice archived={archivedAlerts} />}
          {archivedArticlesCount > 0 && (
            <p
              className="rounded-xl px-3.5 py-2 text-[12px] border tabular-nums"
              style={{
                backgroundColor: 'var(--color-surface-sunken)',
                borderColor: 'var(--color-border-subtle)',
                color: 'var(--color-text-secondary)',
              }}
            >
              Archivado automático activo: {archivedArticlesCount}{' '}
              {archivedArticlesCount === 1
                ? 'nota archivada por superar 30 días de antigüedad.'
                : 'notas archivadas por superar 30 días de antigüedad.'}
            </p>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          NIVEL 1 — DESTACADA (1 nota por franja horaria, imagen grande, 20-24px)
          ════════════════════════════════════════════════════════════════ */}
      {featuredArticle && (
        <section aria-label="Noticia destacada de la franja horaria">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              <span
                className="w-1.5 h-5 rounded-full"
                style={{ backgroundColor: 'var(--color-brand)' }}
                aria-hidden="true"
              />
              <h2
                className="text-[16px] font-bold leading-[1.4]"
                style={{ color: 'var(--color-text-primary)' }}
              >
                Destacada · {timeSlot.label}
              </h2>
            </div>
            <span
              className="text-[12px] font-semibold tabular-nums"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {CITY_LABELS[featuredArticle.detectedCity]}
            </span>
          </div>

          <article
            onClick={() => handleOpenArticle(featuredArticle)}
            className="rounded-2xl overflow-hidden border shadow-xs hover:shadow-md transition-all cursor-pointer group grid grid-cols-1 lg:grid-cols-12"
            style={{
              backgroundColor: 'var(--color-surface-elevated)',
              borderColor: 'var(--color-border-subtle)',
            }}
          >
            {featuredArticle.thumbnail && !failedImages.has(featuredArticle.id) && (
              <div className="lg:col-span-7 relative aspect-[16/9] lg:aspect-auto lg:min-h-[290px] overflow-hidden bg-[var(--color-surface-sunken)]">
                <img
                  src={featuredArticle.thumbnail}
                  alt={toSentenceCaseTitle(featuredArticle.cleanTitle)}
                  loading="eager"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((prev) => new Set(prev).add(featuredArticle.id))
                  }
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
                />
              </div>
            )}

            <div
              className={`${
                featuredArticle.thumbnail && !failedImages.has(featuredArticle.id)
                  ? 'lg:col-span-5'
                  : 'lg:col-span-12'
              } p-4 sm:p-6 flex flex-col justify-between gap-4`}
            >
              <div className="space-y-2.5">
                <h3
                  className="text-[20px] sm:text-[24px] font-bold leading-[1.35] group-hover:underline"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  {toSentenceCaseTitle(featuredArticle.cleanTitle)}
                </h3>

                {featuredArticle.cleanDescription && (
                  <p
                    className="text-[14px] sm:text-[16px] leading-[1.5] line-clamp-4"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    {cleanEditorialText(featuredArticle.cleanDescription)}
                  </p>
                )}
              </div>

              <div
                className="pt-3 border-t flex items-center justify-between gap-2"
                style={{ borderColor: 'var(--color-border-subtle)' }}
              >
                {renderCompactMeta(featuredArticle)}

                <div className="flex items-center gap-1 shrink-0">
                  {onToggleSaveArticle && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSaveArticle(featuredArticle);
                      }}
                      className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
                      style={{
                        color: isArticleSaved?.(featuredArticle.id)
                          ? 'var(--color-brand)'
                          : 'var(--color-text-secondary)',
                      }}
                      aria-label={
                        isArticleSaved?.(featuredArticle.id)
                          ? 'Quitar de guardadas'
                          : 'Guardar para leer más tarde'
                      }
                      title={
                        isArticleSaved?.(featuredArticle.id)
                          ? 'Guardada en Leer más tarde'
                          : 'Guardar para leer más tarde'
                      }
                    >
                      {isArticleSaved?.(featuredArticle.id) ? (
                        <BookmarkCheck className="w-4 h-4" strokeWidth={1.5} />
                      ) : (
                        <Bookmark className="w-4 h-4" strokeWidth={1.5} />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      shareArticleToWhatsApp({
                        title: toSentenceCaseTitle(featuredArticle.cleanTitle),
                        description: featuredArticle.cleanDescription,
                        source: featuredArticle.groupedSources.join(', '),
                        pubDate: featuredArticle.pubDate,
                        link: featuredArticle.link,
                      });
                    }}
                    className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
                    style={{ color: 'var(--color-text-secondary)' }}
                    aria-label="Compartir en WhatsApp"
                    title="Compartir en WhatsApp"
                  >
                    <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      shareArticleToTelegram({
                        title: toSentenceCaseTitle(featuredArticle.cleanTitle),
                        source: featuredArticle.groupedSources.join(', '),
                        pubDate: featuredArticle.pubDate,
                        link: featuredArticle.link,
                      });
                    }}
                    className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
                    style={{ color: 'var(--color-text-secondary)' }}
                    aria-label="Compartir en Telegram"
                    title="Compartir en Telegram"
                  >
                    <Send className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            </div>
          </article>
        </section>
      )}

      {/* ════════════════════════════════════════════════════════════════
          NIVEL 2 — LOCAL TDF (tarjetas compactas agrupadas por ciudad)
          ════════════════════════════════════════════════════════════════ */}
      {visibleCities.length > 0 && (
        <section aria-label="Noticias locales de Tierra del Fuego agrupadas por ciudad" className="space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin
                className="w-4 h-4"
                strokeWidth={1.5}
                style={{ color: 'var(--color-brand)' }}
              />
              <h2
                className="text-[20px] font-bold leading-[1.4]"
                style={{ color: 'var(--color-text-primary)' }}
              >
                Local Tierra del Fuego
              </h2>
            </div>
            <span
              className="text-[12px] font-semibold"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {selectedCity === 'all' ? 'Agrupadas por ciudad' : CITY_LABELS[selectedCity]}
            </span>
          </div>

          <div className="space-y-5">
            {visibleCities.map((cityKey) => {
              const cityItems = localByCity[cityKey].slice(0, selectedCity === 'all' ? 6 : 12);
              return (
                <div key={cityKey} className="space-y-2.5">
                  <div
                    className="flex items-center justify-between pb-1.5 border-b"
                    style={{ borderColor: 'var(--color-border-subtle)' }}
                  >
                    <h3
                      className="text-[16px] font-bold leading-[1.4]"
                      style={{ color: 'var(--color-brand)' }}
                    >
                      {CITY_LABELS[cityKey]}
                    </h3>
                    <span
                      className="text-[12px] font-semibold tabular-nums"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      {localByCity[cityKey].length}{' '}
                      {localByCity[cityKey].length === 1 ? 'nota' : 'notas'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {cityItems.map((art) => {
                      const hasImg = Boolean(art.thumbnail) && !failedImages.has(art.id);
                      const isRead = isArticleRead(art);
                      const titleText = toSentenceCaseTitle(art.cleanTitle);

                      return (
                        <article
                          key={art.id}
                          onClick={() => handleOpenArticle(art)}
                          className={`rounded-xl border p-3 flex gap-3 items-start cursor-pointer transition-colors hover:border-[var(--color-accent)] ${
                            isRead ? 'opacity-70' : ''
                          }`}
                          style={{
                            backgroundColor: 'var(--color-surface-elevated)',
                            borderColor: 'var(--color-border-subtle)',
                          }}
                        >
                          {hasImg && (
                            <div className="w-20 h-20 rounded-lg overflow-hidden shrink-0 bg-[var(--color-surface-sunken)]">
                              <img
                                src={art.thumbnail}
                                alt={titleText}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedImages((prev) => new Set(prev).add(art.id))
                                }
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}

                          <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
                            <h4
                              className="text-[14px] font-semibold leading-[1.4] line-clamp-3"
                              style={{ color: 'var(--color-text-primary)' }}
                            >
                              {titleText}
                            </h4>
                            <div className="flex items-center justify-between gap-1.5">
                              {renderCompactMeta(art)}
                              {onToggleSaveArticle && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleSaveArticle(art);
                                  }}
                                  className="p-1 rounded-md shrink-0 cursor-pointer hover:opacity-80"
                                  style={{
                                    color: isArticleSaved?.(art.id)
                                      ? 'var(--color-brand)'
                                      : 'var(--color-text-secondary)',
                                  }}
                                  aria-label="Guardar para leer más tarde"
                                  title={
                                    isArticleSaved?.(art.id)
                                      ? 'Guardada'
                                      : 'Guardar para leer más tarde'
                                  }
                                >
                                  {isArticleSaved?.(art.id) ? (
                                    <BookmarkCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
                                  ) : (
                                    <Bookmark className="w-3.5 h-3.5" strokeWidth={1.5} />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ════════════════════════════════════════════════════════════════
          NIVEL 3 — CABLES NACIONALES / INTERNACIONALES
          Lista de solo texto, colapsada por defecto bajo "Otras noticias"
          ════════════════════════════════════════════════════════════════ */}
      {otherNewsCables.length > 0 && (
        <section
          aria-label="Otras noticias nacionales e internacionales"
          className="rounded-xl border overflow-hidden"
          style={{
            backgroundColor: 'var(--color-surface-elevated)',
            borderColor: 'var(--color-border-subtle)',
          }}
        >
          <button
            type="button"
            onClick={() => setIsOtherNewsOpen((prev) => !prev)}
            aria-expanded={isOtherNewsOpen}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
            style={{ backgroundColor: 'var(--color-surface-elevated)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Globe
                className="w-4 h-4 shrink-0"
                strokeWidth={1.5}
                style={{ color: 'var(--color-brand)' }}
              />
              <div className="min-w-0">
                <h2
                  className="text-[16px] font-bold leading-[1.4]"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  Otras noticias
                </h2>
                <p
                  className="text-[12px] leading-[1.4]"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  Cables nacionales e internacionales · {otherNewsCables.length} notas
                </p>
              </div>
            </div>

            <span
              className="inline-flex items-center gap-1 text-[12px] font-semibold shrink-0"
              style={{ color: 'var(--color-brand)' }}
            >
              <span>{isOtherNewsOpen ? 'Ocultar' : 'Ver cables'}</span>
              {isOtherNewsOpen ? (
                <ChevronUp className="w-4 h-4" strokeWidth={1.5} />
              ) : (
                <ChevronDown className="w-4 h-4" strokeWidth={1.5} />
              )}
            </span>
          </button>

          {isOtherNewsOpen && (
            <div
              className="border-t divide-y"
              style={{ borderColor: 'var(--color-border-subtle)' }}
            >
              <ul className="divide-y" style={{ borderColor: 'var(--color-border-subtle)' }}>
                {otherSlice.map((art) => {
                  const isRead = isArticleRead(art);
                  return (
                    <li
                      key={art.id}
                      onClick={() => handleOpenArticle(art)}
                      className={`px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 cursor-pointer hover:bg-[var(--color-surface-sunken)] transition-colors ${
                        isRead ? 'opacity-65' : ''
                      }`}
                    >
                      <span
                        className="text-[14px] font-semibold leading-[1.4] line-clamp-2"
                        style={{ color: 'var(--color-text-primary)' }}
                      >
                        {toSentenceCaseTitle(art.cleanTitle)}
                      </span>
                      <div className="shrink-0">{renderCompactMeta(art)}</div>
                    </li>
                  );
                })}
              </ul>

              {otherTotalPages > 1 && (
                <div
                  className="px-4 py-2.5 flex items-center justify-between gap-2 text-[12px] tabular-nums"
                  style={{
                    backgroundColor: 'var(--color-surface-sunken)',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  <span>
                    Página {safeOtherPage} de {otherTotalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeOtherPage <= 1}
                      onClick={() => setOtherNewsPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold disabled:opacity-40 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--color-surface-elevated)',
                        borderColor: 'var(--color-border-subtle)',
                        color: 'var(--color-text-primary)',
                      }}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Anterior</span>
                    </button>
                    <button
                      type="button"
                      disabled={safeOtherPage >= otherTotalPages}
                      onClick={() => setOtherNewsPage((p) => Math.min(otherTotalPages, p + 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold disabled:opacity-40 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--color-surface-elevated)',
                        borderColor: 'var(--color-border-subtle)',
                        color: 'var(--color-text-primary)',
                      }}
                    >
                      <span>Siguiente</span>
                      <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ════════════════════════════════════════════════════════════════
          TABLA PAGINADA DE "ÚLTIMAS NOTICIAS" CON FILTRO VISIBLE POR CATEGORÍA
          ════════════════════════════════════════════════════════════════ */}
      <section
        aria-label="Tabla paginada de últimas noticias"
        className="rounded-xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--color-surface-elevated)',
          borderColor: 'var(--color-border-subtle)',
        }}
      >
        <div
          className="px-4 py-3.5 border-b space-y-3"
          style={{ borderColor: 'var(--color-border-subtle)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock
                className="w-4 h-4"
                strokeWidth={1.5}
                style={{ color: 'var(--color-brand)' }}
              />
              <h2
                className="text-[16px] sm:text-[20px] font-bold leading-[1.4]"
                style={{ color: 'var(--color-text-primary)' }}
              >
                Últimas noticias
              </h2>
            </div>

            <span
              className="text-[12px] font-semibold tabular-nums"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {latestFiltered.length === 0
                ? 'Sin resultados'
                : `Mostrando ${(safeLatestPage - 1) * LATEST_PAGE_SIZE + 1}–${Math.min(
                    safeLatestPage * LATEST_PAGE_SIZE,
                    latestFiltered.length
                  )} de ${latestFiltered.length}`}
            </span>
          </div>

          {/* Filtro visible por categoría con íconos lineales (sin emojis) */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
            {['all', ...latestCategories].map((cat) => {
              const meta = CATEGORY_META[cat] || { label: cat, Icon: Compass };
              const Icon = meta.Icon;
              const isSelected = localTableCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleTableCategorySelect(cat)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] font-semibold whitespace-nowrap border transition-colors cursor-pointer shrink-0"
                  style={
                    isSelected
                      ? {
                          backgroundColor: 'var(--color-brand)',
                          color: 'var(--color-text-on-brand)',
                          borderColor: 'var(--color-brand)',
                        }
                      : {
                          backgroundColor: 'var(--color-surface-sunken)',
                          color: 'var(--color-text-secondary)',
                          borderColor: 'var(--color-border-subtle)',
                        }
                  }
                >
                  <Icon className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {latestSlice.length === 0 ? (
          <div
            className="px-4 py-8 text-center text-[14px]"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            No hay noticias disponibles en esta categoría por el momento.
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--color-border-subtle)' }}>
            {latestSlice.map((art) => {
              const isRead = isArticleRead(art);
              const catKey = feedsMap.get(art.sourceId)?.category || art.sourceCategory || 'general';
              const catLabel = (CATEGORY_META[catKey] || { label: catKey }).label;

              return (
                <div
                  key={`latest-${art.id}`}
                  onClick={() => handleOpenArticle(art)}
                  className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer hover:bg-[var(--color-surface-sunken)] transition-colors ${
                    isRead ? 'opacity-65' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3
                      className="text-[14px] font-semibold leading-[1.4] line-clamp-2"
                      style={{ color: 'var(--color-text-primary)' }}
                    >
                      {toSentenceCaseTitle(art.cleanTitle)}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {renderCompactMeta(art)}
                      <span
                        className="text-[12px]"
                        style={{ color: 'var(--color-text-secondary)' }}
                      >
                        · {catLabel}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-center">
                    {onToggleSaveArticle && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSaveArticle(art);
                        }}
                        className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
                        style={{
                          color: isArticleSaved?.(art.id)
                            ? 'var(--color-brand)'
                            : 'var(--color-text-secondary)',
                        }}
                        aria-label="Guardar para leer más tarde"
                        title={
                          isArticleSaved?.(art.id)
                            ? 'Guardada'
                            : 'Guardar para leer más tarde'
                        }
                      >
                        {isArticleSaved?.(art.id) ? (
                          <BookmarkCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" strokeWidth={1.5} />
                        )}
                      </button>
                    )}
                    {art.link && (
                      <a
                        href={art.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-[12px] font-semibold shrink-0 hover:underline"
                        style={{ color: 'var(--color-brand)' }}
                        aria-label="Abrir nota original"
                      >
                        <span className="hidden md:inline">Fuente</span>
                        <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Controles de paginación */}
        {latestTotalPages > 1 && (
          <div
            className="px-4 py-3 border-t flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-text-secondary)',
            }}
          >
            <span className="font-semibold">
              Página {safeLatestPage} de {latestTotalPages}
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeLatestPage <= 1}
                onClick={() => setLatestPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-semibold disabled:opacity-40 cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-surface-elevated)',
                  borderColor: 'var(--color-border-subtle)',
                  color: 'var(--color-text-primary)',
                }}
              >
                <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                disabled={safeLatestPage >= latestTotalPages}
                onClick={() => setLatestPage((p) => Math.min(latestTotalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-semibold disabled:opacity-40 cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-brand)',
                  borderColor: 'var(--color-brand)',
                  color: 'var(--color-text-on-brand)',
                }}
              >
                <span>Siguiente</span>
                <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            </div>
          </div>
        )}
      </section>

      {onScrollToTop && deduplicatedAll.length > 0 && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onScrollToTop}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[12px] font-semibold border transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface-elevated)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-brand)',
            }}
          >
            <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Volver al inicio</span>
          </button>
        </div>
      )}
    </div>
  );
}
