'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileText,
  MessageCircle,
  Send,
  Layers,
  CheckCircle2,
  ArrowUp,
  ExternalLink,
  Check
} from 'lucide-react';
import type { Article, FeedSource } from '@/types';
import {
  type TdfCity,
  type TdfAlertItem,
  type DeduplicatedArticle,
  deduplicateAndEnrichArticles,
  toSentenceCaseTitle,
  cleanEditorialText
} from '@/utils/tdfIntelligence';
import {
  formatRelativeAge,
  shareArticleToWhatsApp,
  shareArticleToTelegram,
  shareArticleToInstagram
} from '@/utils/shareArticle';
import { TdfInfoAlertCard, TdfArchivedAlertsNotice } from './TdfAlertSystem';

const InstagramShareIcon = ({ className = 'w-3.5 h-3.5' }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

interface TdfThreeTierFeedProps {
  articles: Article[];
  feedsMap: Map<string, FeedSource>;
  selectedCity: TdfCity;
  activeCategory: string;
  activeAlerts: TdfAlertItem[];
  infoAlerts?: TdfAlertItem[];
  archivedAlerts?: TdfAlertItem[];
  nowMs?: number;
  onSelectArticle: (article: Article) => void;
  syncTime: string;
  readArticleIds?: Set<string>;
  onMarkArticleRead?: (articleId: string) => void;
  showDailySummary?: boolean;
  onScrollToTop?: () => void;
}

/**
 * Formatea fecha y hora de emisión de la noticia en formato claro y tabular
 * (ej. "29/10/2026 · 14:20 hs")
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

export default function TdfThreeTierFeed({
  articles,
  feedsMap,
  selectedCity,
  infoAlerts = [],
  archivedAlerts = [],
  nowMs: externalNowMs,
  onSelectArticle,
  syncTime,
  readArticleIds,
  onMarkArticleRead,
  showDailySummary = true,
  onScrollToTop,
}: TdfThreeTierFeedProps) {
  const [isDailySummaryOpen, setIsDailySummaryOpen] = useState(false);

  // Estado local de artículos leídos (al ingresar a la nota completa) y escroleados
  const [localReadIds, setLocalReadIds] = useState<Set<string>>(() => new Set());
  const [scrolledIds, setScrolledIds] = useState<Set<string>>(() => new Set());
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const [copiedInstagramId, setCopiedInstagramId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const seenInViewportRef = useRef<Set<string>>(new Set());
  const feedContainerRef = useRef<HTMLDivElement | null>(null);

  // Actualizar contadores relativos ("45m", "2h") cada minuto
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  // Cargar historial de notas leídas y escroleadas desde localStorage
  useEffect(() => {
    try {
      const savedRead = localStorage.getItem('wikiapp_tdf_read_ids');
      if (savedRead) {
        const parsed = JSON.parse(savedRead);
        if (Array.isArray(parsed)) {
          setLocalReadIds(new Set(parsed));
        }
      }
      const savedScrolled = sessionStorage.getItem('wikiapp_tdf_scrolled_ids');
      if (savedScrolled) {
        const parsedScrolled = JSON.parse(savedScrolled);
        if (Array.isArray(parsedScrolled)) {
          setScrolledIds(new Set(parsedScrolled));
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Deduplicación por huella de texto y ordenamiento estricto: de lo más reciente a lo más antiguo
  const sortedArticles = useMemo(() => {
    const deduplicated = deduplicateAndEnrichArticles(articles, feedsMap);

    const filteredByCity =
      selectedCity === 'all'
        ? deduplicated
        : deduplicated.filter((art) => {
            const feed = feedsMap.get(art.sourceId);
            const isProvincial =
              feed?.scope === 'provincial' ||
              art.sourceId.includes('tdf') ||
              art.sourceId.includes('ushuaia') ||
              art.sourceId.includes('findelmundo') ||
              art.sourceId.includes('tolhuin') ||
              art.sourceId.includes('radio-nacional');
            return !isProvincial || art.detectedCity === selectedCity;
          });

    const list = filteredByCity.length > 0 ? filteredByCity : deduplicated;

    return [...list].sort((a, b) => {
      const timeA = new Date(a.pubDate).getTime() || 0;
      const timeB = new Date(b.pubDate).getTime() || 0;
      return timeB - timeA;
    });
  }, [articles, feedsMap, selectedCity]);

  // Detectar scroll para aplicar el cambio de opacidad a los artículos ya escroleados
  useEffect(() => {
    const container = feedContainerRef.current;
    if (!container) return;

    const scrollParent =
      (container.closest('.overflow-y-auto') as HTMLElement | null) || window;

    const checkScrolledArticles = () => {
      if (!feedContainerRef.current) return;
      const nodes = feedContainerRef.current.querySelectorAll<HTMLElement>('[data-article-id]');
      const newlyScrolled: string[] = [];

      nodes.forEach((node) => {
        const id = node.getAttribute('data-article-id');
        if (!id) return;
        const rect = node.getBoundingClientRect();

        // Si el artículo está visible en pantalla, registrarlo como visto en viewport
        if (rect.top < window.innerHeight - 60 && rect.bottom > 80) {
          seenInViewportRef.current.add(id);
        }

        // Si ya pasó hacia arriba por el scroll (o fue visto y el usuario siguió bajando)
        if (rect.bottom < 220 || (seenInViewportRef.current.has(id) && rect.top < 95)) {
          newlyScrolled.push(id);
        }
      });

      if (newlyScrolled.length > 0) {
        setScrolledIds((prev) => {
          let changed = false;
          const next = new Set(prev);
          for (const id of newlyScrolled) {
            if (!next.has(id)) {
              next.add(id);
              changed = true;
            }
          }
          if (changed) {
            try {
              sessionStorage.setItem(
                'wikiapp_tdf_scrolled_ids',
                JSON.stringify(Array.from(next).slice(-300))
              );
            } catch {
              // ignore
            }
            return next;
          }
          return prev;
        });
      }
    };

    checkScrolledArticles();
    scrollParent.addEventListener('scroll', checkScrolledArticles, { passive: true });
    window.addEventListener('scroll', checkScrolledArticles, { passive: true });

    return () => {
      scrollParent.removeEventListener('scroll', checkScrolledArticles);
      window.removeEventListener('scroll', checkScrolledArticles);
    };
  }, [sortedArticles]);

  const handleOpenArticle = useCallback(
    (art: DeduplicatedArticle) => {
      setLocalReadIds((prev) => {
        const next = new Set(prev);
        next.add(art.id);
        if (art.link) next.add(art.link);
        try {
          localStorage.setItem(
            'wikiapp_tdf_read_ids',
            JSON.stringify(Array.from(next).slice(-500))
          );
        } catch {
          // ignore
        }
        return next;
      });
      if (onMarkArticleRead) {
        onMarkArticleRead(art.id);
      }
      onSelectArticle(art);
    },
    [onMarkArticleRead, onSelectArticle]
  );

  const isArticleRead = useCallback(
    (art: DeduplicatedArticle) => {
      return (
        localReadIds.has(art.id) ||
        (Boolean(art.link) && localReadIds.has(art.link)) ||
        Boolean(readArticleIds?.has(art.id)) ||
        (Boolean(art.link) && Boolean(readArticleIds?.has(art.link)))
      );
    },
    [localReadIds, readArticleIds]
  );

  return (
    <div ref={feedContainerRef} className="space-y-4 sm:space-y-5">
      {/* ALERTAS INFORMATIVAS (NIVEL 3 — VERDE AZULADO, TARJETA DEL FEED SIN BADGE) */}
      {infoAlerts.length > 0 && (
        <section aria-label="Avisos informativos vigentes" className="space-y-2.5">
          {infoAlerts.map((alert) => (
            <TdfInfoAlertCard key={alert.id} alert={alert} nowMs={externalNowMs ?? nowMs} />
          ))}
        </section>
      )}

      {/* REGISTRO DE ALERTAS ARCHIVADAS AUTOMÁTICAMENTE POR TTL */}
      {archivedAlerts.length > 0 && <TdfArchivedAlertsNotice archived={archivedAlerts} />}

      {/* RESUMEN DEL DÍA DESPLEGABLE */}
      {showDailySummary && sortedArticles.length > 0 && (
        <div className="bg-surface-elevated border border-border-subtle rounded-xl overflow-hidden shadow-xs">
          <button
            type="button"
            onClick={() => setIsDailySummaryOpen(!isDailySummaryOpen)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-surface-sunken/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 stroke-[1.5] text-[var(--color-brand)] shrink-0" />
              <div>
                <span className="text-[13px] sm:text-[14px] font-bold text-text-primary">
                  Resumen del día en Tierra del Fuego
                </span>
                <span className="hidden sm:inline text-[12px] text-text-tertiary ml-2 tabular-nums">
                  · Síntesis rápida de {Math.min(4, sortedArticles.length)} titulares recientes ({syncTime ? syncTime.slice(0, 5) + ' hs' : 'al día'})
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1 text-[12px] font-semibold text-[var(--color-brand)] shrink-0">
              <span>{isDailySummaryOpen ? 'Ocultar' : '30 seg'}</span>
              {isDailySummaryOpen ? (
                <ChevronUp className="w-4 h-4 stroke-[1.5]" />
              ) : (
                <ChevronDown className="w-4 h-4 stroke-[1.5]" />
              )}
            </div>
          </button>

          {isDailySummaryOpen && (
            <div className="px-4 pb-4 pt-2 border-t border-border-subtle bg-surface-sunken/30 space-y-2.5">
              <ul className="space-y-2">
                {sortedArticles.slice(0, 4).map((item, idx) => {
                  const read = isArticleRead(item);
                  return (
                    <li
                      key={`summary-${item.id}`}
                      onClick={() => handleOpenArticle(item)}
                      className={`flex items-start gap-2.5 text-[14px] cursor-pointer group transition-opacity ${
                        read ? 'opacity-60 hover:opacity-100' : ''
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-[var(--color-brand)]/10 text-[var(--color-brand)] text-[12px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                        {read ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold text-text-primary group-hover:text-[var(--color-brand)] transition-colors">
                          {toSentenceCaseTitle(item.cleanTitle)}
                        </span>
                        <span className="text-[12px] text-text-tertiary ml-2 tabular-nums">
                          ({item.groupedSources.join(' + ')} · {formatIssuedDateTime(item.pubDate)})
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* FLUJO DE TARJETAS ESTILO INOREADER (SCROLL CONTINUO DE PRINCIPIO A FIN CON TIEMPO RELATIVO "45m") */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
        {sortedArticles.map((art) => {
          const hasValidImage = Boolean(art.thumbnail) && !failedImages.has(art.id);
          const isRead = isArticleRead(art);
          const isScrolled = scrolledIds.has(art.id);
          const isDimmed = isRead || isScrolled;
          const issuedLabel = formatIssuedDateTime(art.pubDate);
          const relativeAge = formatRelativeAge(art.pubDate, nowMs);
          const primarySource = art.groupedSources[0] || 'Medio TDF';
          const titleText = toSentenceCaseTitle(art.cleanTitle);
          const excerptText = cleanEditorialText(art.cleanDescription || '');
          const isIgCopied = copiedInstagramId === art.id;

          const handleInstagramClick = async (e: React.MouseEvent) => {
            e.stopPropagation();
            const result = await shareArticleToInstagram({
              title: titleText,
              description: excerptText,
              source: art.groupedSources.join(', '),
              pubDate: art.pubDate,
              link: art.link,
            });
            if (result === 'copied') {
              setCopiedInstagramId(art.id);
              setTimeout(() => {
                setCopiedInstagramId((curr) => (curr === art.id ? null : curr));
              }, 2200);
            }
          };

          return (
            <article
              key={art.id}
              data-article-id={art.id}
              onClick={() => handleOpenArticle(art)}
              className={`bg-surface-elevated border border-border-subtle hover:border-[var(--color-brand)]/50 rounded-xl overflow-hidden shadow-xs hover:shadow-lg cursor-pointer group flex flex-col justify-between transition-all duration-200 select-none ${
                hasValidImage ? '' : 'min-h-[265px]'
              } ${isDimmed ? 'opacity-65 hover:opacity-100' : 'opacity-100'}`}
            >
              {/* Parte superior: Imagen limpia 16:10 (si existe) + Cuerpo editorial estilo Inoreader */}
              <div className="flex flex-col flex-1 min-h-0">
                {hasValidImage && (
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-200 dark:bg-slate-900 shrink-0">
                    <img
                      src={art.thumbnail}
                      alt={titleText}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => {
                        setFailedImages((prev) => {
                          const next = new Set(prev);
                          next.add(art.id);
                          return next;
                        });
                      }}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                    />
                    {isRead && (
                      <span
                        className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600/90 text-white text-[10px] font-bold shadow-sm backdrop-blur-xs"
                        title="Nota leída"
                      >
                        <CheckCircle2 className="w-3 h-3 stroke-[2.4]" />
                        <span>Leído</span>
                      </span>
                    )}
                  </div>
                )}

                <div className={`p-3.5 flex flex-col flex-1 ${hasValidImage ? 'gap-1.5' : 'gap-2'}`}>
                  <h3 className="text-[14px] font-bold text-text-primary group-hover:text-[var(--color-brand)] leading-snug line-clamp-3 transition-colors">
                    {titleText}
                  </h3>

                  <div className="flex items-center gap-1.5 text-[11px] text-text-tertiary min-w-0">
                    <span className="font-semibold text-text-secondary truncate">
                      {primarySource}
                    </span>
                    {art.groupedSources.length > 1 && (
                      <span
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-surface-sunken text-text-secondary text-[10px] font-semibold shrink-0"
                        title={`También en: ${art.groupedSources.slice(1).join(', ')}`}
                      >
                        <Layers className="w-2.5 h-2.5" />+{art.groupedSources.length - 1}
                      </span>
                    )}
                  </div>

                  {/* Cuando no tiene imagen, mostrar extracto limpio llenando la tarjeta al estilo Inoreader */}
                  {!hasValidImage && excerptText && (
                    <p className="text-[12px] text-text-secondary leading-relaxed line-clamp-5 mt-1">
                      {excerptText}
                    </p>
                  )}
                </div>
              </div>

              {/* Barra inferior estilo Inoreader: tiempo transcurrido ("45m") a la izquierda + acciones compactas a la derecha */}
              <div className="px-3.5 py-2.5 border-t border-border-subtle/70 flex items-center justify-between gap-2 bg-surface-sunken/25">
                <div className="flex items-center gap-1.5 min-w-0 tabular-nums">
                  {!isRead && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isScrolled ? 'bg-slate-300 dark:bg-white/25' : 'bg-[var(--color-brand)]'
                      }`}
                      title={isScrolled ? 'Visto en scroll' : 'Sin leer'}
                    />
                  )}
                  <time
                    dateTime={art.pubDate}
                    title={`Publicado: ${issuedLabel}`}
                    className="text-[11px] font-semibold text-text-tertiary truncate"
                  >
                    {relativeAge}
                  </time>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      shareArticleToWhatsApp({
                        title: titleText,
                        description: excerptText,
                        source: art.groupedSources.join(', '),
                        pubDate: art.pubDate,
                        link: art.link,
                      });
                    }}
                    className="p-1.5 rounded-lg text-text-tertiary hover:text-emerald-600 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                    title="Compartir en WhatsApp"
                    aria-label="Compartir en WhatsApp"
                  >
                    <MessageCircle className="w-3.5 h-3.5 stroke-[1.8]" />
                  </button>

                  <button
                    type="button"
                    onClick={handleInstagramClick}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      isIgCopied
                        ? 'text-emerald-600 bg-emerald-500/15'
                        : 'text-text-tertiary hover:text-pink-600 hover:bg-pink-500/10'
                    }`}
                    title={isIgCopied ? 'Texto copiado para Instagram' : 'Compartir / copiar para Instagram'}
                    aria-label="Compartir en Instagram"
                  >
                    {isIgCopied ? (
                      <Check className="w-3.5 h-3.5 stroke-[2.2]" />
                    ) : (
                      <InstagramShareIcon className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      shareArticleToTelegram({
                        title: titleText,
                        source: art.groupedSources.join(', '),
                        pubDate: art.pubDate,
                        link: art.link,
                      });
                    }}
                    className="p-1.5 rounded-lg text-text-tertiary hover:text-sky-600 hover:bg-sky-500/10 transition-colors cursor-pointer"
                    title="Compartir en Telegram"
                    aria-label="Compartir en Telegram"
                  >
                    <Send className="w-3.5 h-3.5 stroke-[1.8]" />
                  </button>

                  {art.link && (
                    <a
                      href={art.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="p-1.5 rounded-lg text-text-tertiary hover:text-[var(--color-brand)] hover:bg-surface-sunken transition-colors"
                      title="Abrir en sitio original"
                      aria-label="Abrir en sitio original"
                    >
                      <ExternalLink className="w-3.5 h-3.5 stroke-[1.8]" />
                    </a>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Pie del scroll con contador y botón fijo para volver al inicio */}
      {sortedArticles.length > 0 && onScrollToTop && (
        <div className="flex flex-col items-center justify-center gap-3 pt-6 pb-4 mt-4 border-t border-border-subtle/80">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-text-tertiary tabular-nums">
            Fin del feed · {sortedArticles.length} notas mostradas
          </span>
          <button
            type="button"
            onClick={onScrollToTop}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] text-white rounded-full text-xs font-bold uppercase tracking-wider shadow-md hover:shadow-lg transition-all active:scale-95 cursor-pointer"
          >
            <ArrowUp className="w-4 h-4" />
            <span>Volver al inicio</span>
          </button>
        </div>
      )}
    </div>
  );
}
