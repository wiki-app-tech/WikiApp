'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Flag,
  MapPin,
  MessageCircle,
  Newspaper,
  Radio,
  RefreshCw,
  Search,
  Send,
  Layers,
} from 'lucide-react';
import type { Article } from '@/types';
import {
  formatRelativeAge,
  shareArticleToWhatsApp,
  shareArticleToTelegram,
  shareArticleToInstagram,
} from '@/utils/shareArticle';
import { cleanEditorialText, toSentenceCaseTitle } from '@/utils/tdfIntelligence';
import { formatIssuedDateTime } from './TdfThreeTierFeed';

const InstagramMiniIcon = ({ className = 'w-3.5 h-3.5' }: { className?: string }) => (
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

interface RssSourceMeta {
  id: string;
  name: string;
  scope: 'provincial' | 'nacional' | 'internacional';
  category: string;
  url: string;
}

interface RssLiveFeedProps {
  activeCategory: string;
  search: string;
  readArticleIds: Set<string>;
  onSelectArticle: (article: Article) => void;
  onMarkArticleRead: (idOrLink: string) => void;
  onScrollToTop?: () => void;
}

const RSS_PAGE_SIZE = 16;

const SCOPE_STYLES: Record<string, { label: string }> = {
  provincial: { label: 'TDF' },
  nacional: { label: 'Nacional' },
  internacional: { label: 'Internacional' },
};

export default function RssLiveFeed({
  activeCategory,
  search,
  readArticleIds,
  onSelectArticle,
  onMarkArticleRead,
  onScrollToTop,
}: RssLiveFeedProps) {
  const [sources, setSources] = useState<RssSourceMeta[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [activeScope, setActiveScope] = useState<'all' | 'provincial' | 'nacional' | 'internacional'>('all');
  const [selectedSourceId, setSelectedSourceId] = useState<string>('all');
  const [localSearch, setLocalSearch] = useState<string>('');
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const [copiedIgId, setCopiedIgId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(true);
  const [batchesDone, setBatchesDone] = useState<number>(0);
  const [totalBatches, setTotalBatches] = useState<number>(0);
  const [activeSitesCount, setActiveSitesCount] = useState<number>(0);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [currentPage, setCurrentPage] = useState<number>(1);
  const syncRunRef = useRef<number>(0);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeScope, activeCategory, selectedSourceId, localSearch, search]);

  // Actualizar contador relativo ("12m", "2h") cada minuto
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  // Sincronización progresiva en lotes livianos de TODOS los sitios RSS en tiempo real
  const syncAllRssSites = useCallback(async (force = false) => {
    const runId = ++syncRunRef.current;
    setIsSyncing(true);
    setBatchesDone(0);

    try {
      const idxRes = await fetch('/api/rss-live?mode=index', { cache: 'no-store' });
      if (!idxRes.ok) throw new Error('No se pudo leer el índice RSS');
      const idxJson = await idxRes.json();
      if (syncRunRef.current !== runId) return;

      const rssSources: RssSourceMeta[] = Array.isArray(idxJson.sources) ? idxJson.sources : [];
      const batchTotal = Number(idxJson.totalBatches) || 0;
      setSources(rssSources);
      setTotalBatches(batchTotal);

      const collected = new Map<string, Article>();
      const respondingSources = new Set<string>();
      const batchIndices = Array.from({ length: batchTotal }, (_, i) => i);
      const concurrency = 4;
      let cursor = 0;
      let completed = 0;

      const worker = async () => {
        while (cursor < batchIndices.length) {
          const bIdx = batchIndices[cursor++];
          if (syncRunRef.current !== runId) return;
          try {
            const qs = force ? `&force=1` : '';
            const res = await fetch(`/api/rss-live?batch=${bIdx}${qs}`, { cache: 'no-store' });
            if (res.ok) {
              const payload = await res.json();
              if (syncRunRef.current !== runId) return;
              if (Array.isArray(payload.articles)) {
                (payload.articles as Article[]).forEach((art) => {
                  const sig = `${art.sourceId}:${art.title.toLowerCase().trim().slice(0, 70)}`;
                  if (!collected.has(sig)) {
                    collected.set(sig, art);
                  }
                  respondingSources.add(art.sourceId);
                });
                const sorted = Array.from(collected.values()).sort(
                  (a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0)
                );
                setArticles(sorted);
                setActiveSitesCount(respondingSources.size);
              }
            }
          } catch {
            // ignorar lote fallido y continuar con el resto
          } finally {
            completed += 1;
            if (syncRunRef.current === runId) {
              setBatchesDone(completed);
            }
          }
        }
      };

      await Promise.all(Array.from({ length: Math.min(concurrency, batchIndices.length) }, () => worker()));

      if (syncRunRef.current === runId) {
        setLastSyncTime(new Date());
      }
    } catch (err) {
      console.warn('Error syncing live RSS feeds:', err);
    } finally {
      if (syncRunRef.current === runId) {
        setIsSyncing(false);
      }
    }
  }, []);

  // Carga inicial al abrir "Fuentes de Noticias" + auto-refresco cada 3 minutos
  useEffect(() => {
    syncAllRssSites(false);
    const interval = setInterval(() => {
      syncAllRssSites(false);
    }, 3 * 60 * 1000);
    return () => {
      clearInterval(interval);
      syncRunRef.current += 1;
    };
  }, [syncAllRssSites]);

  const scopeCounts = useMemo(() => {
    const counts = { all: 0, provincial: 0, nacional: 0, internacional: 0 };
    for (const art of articles) {
      counts.all += 1;
      if (art.sourceScope === 'provincial') counts.provincial += 1;
      else if (art.sourceScope === 'nacional') counts.nacional += 1;
      else if (art.sourceScope === 'internacional') counts.internacional += 1;
    }
    return counts;
  }, [articles]);

  const availableSourcesForSelect = useMemo(() => {
    const activeIds = new Set(articles.map((a) => a.sourceId));
    return sources
      .filter((s) => (activeScope === 'all' ? true : s.scope === activeScope))
      .filter((s) => activeIds.has(s.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [sources, articles, activeScope]);

  const effectiveQuery = (localSearch || search || '').trim().toLowerCase();

  const filteredArticles = useMemo(() => {
    const seenTitle = new Set<string>();
    return articles.filter((art) => {
      if (activeScope !== 'all' && art.sourceScope !== activeScope) return false;
      if (activeCategory !== 'all' && art.sourceCategory !== activeCategory) return false;
      if (selectedSourceId !== 'all' && art.sourceId !== selectedSourceId) return false;

      if (effectiveQuery) {
        const hay = `${art.title} ${art.description || ''} ${art.sourceName}`.toLowerCase();
        if (!hay.includes(effectiveQuery)) return false;
      }

      const normTitle = art.title.toLowerCase().replace(/[^a-z0-9áéíóúñ]/g, '').slice(0, 75);
      if (seenTitle.has(normTitle)) return false;
      seenTitle.add(normTitle);
      return true;
    });
  }, [articles, activeScope, activeCategory, selectedSourceId, effectiveQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredArticles.length / RSS_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedArticles = useMemo(() => {
    const start = (safePage - 1) * RSS_PAGE_SIZE;
    return filteredArticles.slice(start, start + RSS_PAGE_SIZE);
  }, [filteredArticles, safePage]);

  const handleInstagramShare = async (art: Article, e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await shareArticleToInstagram({
      title: art.title,
      description: art.description,
      source: art.sourceName,
      pubDate: art.pubDate,
      link: art.link,
    });
    if (res === 'copied') {
      setCopiedIgId(art.id);
      setTimeout(() => setCopiedIgId((c) => (c === art.id ? null : c)), 2200);
    }
  };

  return (
    <div className="w-full flex flex-col gap-4 pb-10">
      {/* CABECERA COMPACTA DE FUENTES RSS EN TIEMPO REAL */}
      <header
        className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 rounded-2xl p-4 border shadow-xs"
        style={{
          backgroundColor: 'var(--color-surface-elevated)',
          borderColor: 'var(--color-border-subtle)',
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              color: 'var(--color-brand)',
              borderColor: 'var(--color-border-subtle)',
            }}
          >
            <Newspaper className="w-5 h-5" strokeWidth={1.5} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                className="text-[16px] sm:text-[20px] font-bold tracking-tight"
                style={{ color: 'var(--color-text-primary)' }}
              >
                Fuentes de Noticias RSS
              </h2>
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-semibold border tabular-nums"
                style={{
                  backgroundColor: 'var(--color-alert-info-bg)',
                  color: 'var(--color-alert-info)',
                  borderColor: 'var(--color-alert-info-border)',
                }}
              >
                <Radio className={`w-3 h-3 ${isSyncing ? 'animate-pulse' : ''}`} strokeWidth={1.5} />
                {isSyncing && totalBatches > 0
                  ? `Escaneando (${batchesDone}/${totalBatches}) · ${activeSitesCount} sitios`
                  : `En vivo · ${activeSitesCount}/${sources.length || 98} sitios`}
              </span>
            </div>
            <p className="text-[12px] mt-0.5 tabular-nums" style={{ color: 'var(--color-text-secondary)' }}>
              Feed paginado en tiempo real directo desde sitios con RSS
              {lastSyncTime
                ? ` · Sinc. ${lastSyncTime.toLocaleTimeString('es-AR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })} hs`
                : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => syncAllRssSites(true)}
          disabled={isSyncing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12px] font-semibold disabled:opacity-60 transition-all cursor-pointer shrink-0"
          style={{
            backgroundColor: 'var(--color-brand)',
            color: 'var(--color-text-on-brand)',
          }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} strokeWidth={1.5} />
          <span>{isSyncing ? 'Actualizando...' : 'Actualizar RSS'}</span>
        </button>
      </header>

      {/* FILTROS POR ÁMBITO, MEDIO RSS Y BUSCADOR */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-hide">
          {(
            [
              { id: 'all', label: 'Todos los RSS', icon: Layers, count: scopeCounts.all },
              { id: 'provincial', label: 'Tierra del Fuego', icon: MapPin, count: scopeCounts.provincial },
              { id: 'nacional', label: 'Nacional', icon: Flag, count: scopeCounts.nacional },
              { id: 'internacional', label: 'Internacional', icon: Globe, count: scopeCounts.internacional },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeScope === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveScope(tab.id);
                  setSelectedSourceId('all');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-semibold whitespace-nowrap transition-all border cursor-pointer"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--color-brand)',
                        color: 'var(--color-text-on-brand)',
                        borderColor: 'var(--color-brand)',
                      }
                    : {
                        backgroundColor: 'var(--color-surface-elevated)',
                        color: 'var(--color-text-secondary)',
                        borderColor: 'var(--color-border-subtle)',
                      }
                }
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>{tab.label}</span>
                <span className="text-[12px] opacity-80 tabular-nums">({tab.count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <select
            value={selectedSourceId}
            onChange={(e) => setSelectedSourceId(e.target.value)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface-elevated border border-border-subtle text-text-primary focus:outline-none focus:ring-2 focus:ring-[var(--color-brand)]/30 max-w-full sm:max-w-[230px]"
            aria-label="Filtrar por sitio RSS"
          >
            <option value="all">Todos los sitios RSS ({availableSourcesForSelect.length})</option>
            {availableSourcesForSelect.map((src) => (
              <option key={src.id} value={src.id}>
                {src.name}
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-text-tertiary absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filtrar noticias RSS..."
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 rounded-xl text-xs bg-surface-elevated border border-border-subtle text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-[var(--color-brand)]/30"
            />
            {localSearch && (
              <button
                type="button"
                onClick={() => setLocalSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-text-tertiary hover:text-text-primary text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* SOLO TARJETAS EN TIEMPO REAL (ESTILO INOREADER) */}
      {filteredArticles.length === 0 && isSyncing ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="bg-surface-elevated border border-border-subtle rounded-xl overflow-hidden animate-pulse h-[270px] flex flex-col"
            >
              <div className="aspect-[16/10] bg-slate-200/80" />
              <div className="p-3.5 space-y-2 flex-1">
                <div className="h-3.5 bg-slate-200 rounded w-5/6" />
                <div className="h-3.5 bg-slate-200 rounded w-2/3" />
                <div className="h-2.5 bg-slate-100 rounded w-1/2 mt-3" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredArticles.length === 0 ? (
        <div className="w-full min-h-[260px] flex flex-col items-center justify-center p-8 bg-surface-elevated rounded-2xl border border-dashed border-border-subtle text-center">
          <Newspaper className="w-10 h-10 text-text-tertiary mb-3 opacity-60" />
          <h3 className="text-sm font-bold text-text-primary">Sin noticias RSS para este filtro</h3>
          <p className="text-xs text-text-secondary max-w-sm mt-1">
            Probá cambiar el ámbito, la categoría o el sitio RSS seleccionado.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {paginatedArticles.map((art) => {
              const hasImg = Boolean(art.thumbnail) && !failedImages.has(art.id);
              const isRead = readArticleIds.has(art.id) || readArticleIds.has(art.link);
              const scopeStyle = SCOPE_STYLES[art.sourceScope] || SCOPE_STYLES.nacional;
              const relativeAge = formatRelativeAge(art.pubDate, nowMs);
              const issuedLabel = formatIssuedDateTime(art.pubDate);
              const isIgCopied = copiedIgId === art.id;
              const cleanTitle = toSentenceCaseTitle(art.title);
              const cleanDesc = cleanEditorialText(art.description || '');

              return (
                <article
                  key={art.id}
                  onClick={() => {
                    onMarkArticleRead(art.id);
                    onMarkArticleRead(art.link);
                    onSelectArticle(art);
                  }}
                  className={`rounded-xl border overflow-hidden shadow-xs hover:shadow-md cursor-pointer group flex flex-col justify-between transition-all select-none ${
                    hasImg ? '' : 'min-h-[210px]'
                  } ${isRead ? 'opacity-70' : ''}`}
                  style={{
                    backgroundColor: 'var(--color-surface-elevated)',
                    borderColor: 'var(--color-border-subtle)',
                  }}
                >
                  <div className="flex flex-col flex-1 min-h-0">
                    {hasImg && (
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--color-surface-sunken)] shrink-0">
                        <img
                          src={art.thumbnail}
                          alt={cleanTitle}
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
                      </div>
                    )}

                    <div className="p-3.5 flex flex-col flex-1 gap-2">
                      <h3
                        className="text-[14px] font-bold leading-[1.4] line-clamp-3 group-hover:underline"
                        style={{ color: 'var(--color-text-primary)' }}
                      >
                        {cleanTitle}
                      </h3>

                      {!hasImg && cleanDesc && cleanDesc !== cleanTitle && (
                        <p
                          className="text-[12px] leading-[1.45] line-clamp-4"
                          style={{ color: 'var(--color-text-secondary)' }}
                        >
                          {cleanDesc}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Metadatos compactos y secundarios: fuente + hora + acciones */}
                  <div
                    className="px-3.5 py-2.5 border-t flex items-center justify-between gap-2"
                    style={{
                      borderColor: 'var(--color-border-subtle)',
                      backgroundColor: 'var(--color-surface-sunken)',
                    }}
                  >
                    <div
                      className="flex items-center gap-1.5 text-[12px] tabular-nums min-w-0"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      <span className="font-semibold truncate">{art.sourceName}</span>
                      <span>·</span>
                      <time dateTime={art.pubDate} title={`Publicado: ${issuedLabel} (${scopeStyle.label})`} className="shrink-0">
                        {relativeAge}
                      </time>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          shareArticleToWhatsApp({
                            title: cleanTitle,
                            description: cleanDesc,
                            source: art.sourceName,
                            pubDate: art.pubDate,
                            link: art.link,
                          });
                        }}
                        className="p-1.5 rounded-lg hover:opacity-80 transition-opacity cursor-pointer"
                        style={{ color: 'var(--color-text-secondary)' }}
                        title="Compartir en WhatsApp"
                        aria-label="Compartir en WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handleInstagramShare(art, e)}
                        className="p-1.5 rounded-lg hover:opacity-80 transition-opacity cursor-pointer"
                        style={{
                          color: isIgCopied ? 'var(--color-alert-info)' : 'var(--color-text-secondary)',
                        }}
                        title={isIgCopied ? 'Texto copiado para Instagram' : 'Compartir / copiar para Instagram'}
                        aria-label="Compartir en Instagram"
                      >
                        {isIgCopied ? (
                          <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                        ) : (
                          <InstagramMiniIcon className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          shareArticleToTelegram({
                            title: cleanTitle,
                            source: art.sourceName,
                            pubDate: art.pubDate,
                            link: art.link,
                          });
                        }}
                        className="p-1.5 rounded-lg hover:opacity-80 transition-opacity cursor-pointer"
                        style={{ color: 'var(--color-text-secondary)' }}
                        title="Compartir en Telegram"
                        aria-label="Compartir en Telegram"
                      >
                        <Send className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>

                      <a
                        href={art.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="p-1.5 rounded-lg hover:opacity-80 transition-opacity"
                        style={{ color: 'var(--color-brand)' }}
                        title="Abrir nota original"
                        aria-label="Abrir nota original"
                      >
                        <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Controles de paginación */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t text-[12px] tabular-nums"
            style={{
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-text-secondary)',
            }}
          >
            <span className="font-semibold">
              Mostrando {(safePage - 1) * RSS_PAGE_SIZE + 1}–{Math.min(safePage * RSS_PAGE_SIZE, filteredArticles.length)} de {filteredArticles.length} noticias ({activeSitesCount} sitios)
            </span>

            <div className="flex items-center gap-2">
              {totalPages > 1 && (
                <>
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => {
                      setCurrentPage((p) => Math.max(1, p - 1));
                      onScrollToTop?.();
                    }}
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
                  <span className="font-semibold">
                    {safePage}/{totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => {
                      setCurrentPage((p) => Math.min(totalPages, p + 1));
                      onScrollToTop?.();
                    }}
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
                </>
              )}
              {onScrollToTop && (
                <button
                  type="button"
                  onClick={onScrollToTop}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--color-surface-elevated)',
                    borderColor: 'var(--color-border-subtle)',
                    color: 'var(--color-brand)',
                  }}
                >
                  <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Arriba</span>
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
