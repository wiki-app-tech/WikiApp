'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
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

const SCOPE_STYLES: Record<string, { label: string; badge: string }> = {
  provincial: {
    label: 'TDF',
    badge: 'bg-[#0f4c81] text-white',
  },
  nacional: {
    label: 'Nacional',
    badge: 'bg-sky-600 text-white',
  },
  internacional: {
    label: 'Internacional',
    badge: 'bg-slate-800 text-white',
  },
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
  const syncRunRef = useRef<number>(0);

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
      <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 bg-surface-elevated border border-border-subtle rounded-2xl p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0f4c81]/10 text-[#0f4c81] border border-[#0f4c81]/20 flex items-center justify-center shrink-0">
            <Newspaper className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-black text-text-primary tracking-tight">
                Fuentes de Noticias RSS
              </h2>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 tabular-nums">
                <Radio className={`w-3 h-3 text-emerald-600 ${isSyncing ? 'animate-pulse' : ''}`} />
                {isSyncing && totalBatches > 0
                  ? `Escaneando RSS (${batchesDone}/${totalBatches}) · ${activeSitesCount} sitios`
                  : `En vivo · ${activeSitesCount} / ${sources.length || 98} sitios RSS`}
              </span>
            </div>
            <p className="text-xs text-text-secondary mt-0.5 tabular-nums">
              Tarjetas en tiempo real directo desde todos los sitios web con RSS
              {lastSyncTime
                ? ` · Última sincronización: ${lastSyncTime.toLocaleTimeString('es-AR', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })} hs`
                : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => syncAllRssSites(true)}
          disabled={isSyncing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#0f4c81] hover:bg-[#0c3b66] text-white disabled:opacity-60 transition-all active:scale-95 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{isSyncing ? 'Actualizando RSS...' : 'Actualizar RSS'}</span>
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
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border cursor-pointer ${
                  active
                    ? 'bg-[#0f4c81] text-white border-[#0f4c81] shadow-xs'
                    : 'bg-surface-elevated text-text-secondary border-border-subtle hover:border-[#0f4c81]/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-surface-sunken text-text-tertiary'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <select
            value={selectedSourceId}
            onChange={(e) => setSelectedSourceId(e.target.value)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface-elevated border border-border-subtle text-text-primary focus:outline-none focus:ring-2 focus:ring-[#0f4c81]/30 max-w-full sm:max-w-[230px]"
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
              className="w-full pl-8 pr-7 py-1.5 rounded-xl text-xs bg-surface-elevated border border-border-subtle text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-[#0f4c81]/30"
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
            {filteredArticles.map((art) => {
              const hasImg = Boolean(art.thumbnail) && !failedImages.has(art.id);
              const isRead = readArticleIds.has(art.id) || readArticleIds.has(art.link);
              const scopeStyle = SCOPE_STYLES[art.sourceScope] || SCOPE_STYLES.nacional;
              const relativeAge = formatRelativeAge(art.pubDate, nowMs);
              const issuedLabel = formatIssuedDateTime(art.pubDate);
              const isIgCopied = copiedIgId === art.id;

              return (
                <article
                  key={art.id}
                  onClick={() => {
                    onMarkArticleRead(art.id);
                    onMarkArticleRead(art.link);
                    onSelectArticle(art);
                  }}
                  className={`bg-surface-elevated border border-border-subtle hover:border-[#0f4c81]/50 rounded-xl overflow-hidden shadow-xs hover:shadow-lg cursor-pointer group flex flex-col justify-between transition-all duration-200 select-none ${
                    hasImg ? '' : 'min-h-[245px]'
                  } ${isRead ? 'opacity-75' : ''}`}
                >
                  <div className="flex flex-col flex-1 min-h-0">
                    {hasImg && (
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-200 shrink-0">
                        <img
                          src={art.thumbnail}
                          alt={art.title}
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
                        <span
                          className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shadow-xs ${scopeStyle.badge}`}
                        >
                          {scopeStyle.label}
                        </span>
                      </div>
                    )}

                    <div className="p-3.5 flex flex-col flex-1 gap-1.5">
                      {!hasImg && (
                        <span
                          className={`self-start px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${scopeStyle.badge}`}
                        >
                          {scopeStyle.label}
                        </span>
                      )}

                      <h3 className="text-[14px] font-bold text-text-primary group-hover:text-[#0f4c81] leading-snug line-clamp-3 transition-colors">
                        {art.title}
                      </h3>

                      <div className="flex items-center gap-1.5 text-[11px] text-text-tertiary min-w-0">
                        <span className="font-semibold text-text-secondary truncate">{art.sourceName}</span>
                      </div>

                      {!hasImg && art.description && art.description !== art.title && (
                        <p className="text-[12px] text-text-secondary leading-relaxed line-clamp-4 mt-1">
                          {art.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Barra inferior: tiempo relativo + compartir WhatsApp / Instagram / Telegram + enlace */}
                  <div className="px-3.5 py-2.5 border-t border-border-subtle/70 flex items-center justify-between gap-2 bg-surface-sunken/25">
                    <time
                      dateTime={art.pubDate}
                      title={`Publicado: ${issuedLabel}`}
                      className="text-[11px] font-semibold text-text-tertiary tabular-nums truncate"
                    >
                      {relativeAge}
                    </time>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          shareArticleToWhatsApp({
                            title: art.title,
                            description: art.description,
                            source: art.sourceName,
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
                        onClick={(e) => handleInstagramShare(art, e)}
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
                          <InstagramMiniIcon className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          shareArticleToTelegram({
                            title: art.title,
                            source: art.sourceName,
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

                      <a
                        href={art.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="p-1.5 rounded-lg text-text-tertiary hover:text-[#0f4c81] hover:bg-surface-sunken transition-colors"
                        title="Abrir nota original"
                        aria-label="Abrir nota original"
                      >
                        <ExternalLink className="w-3.5 h-3.5 stroke-[1.8]" />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {onScrollToTop && (
            <div className="flex flex-col items-center justify-center gap-3 pt-6 pb-4 mt-2 border-t border-border-subtle/80">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-text-tertiary tabular-nums">
                Fin de tarjetas RSS en tiempo real · {filteredArticles.length} noticias de {activeSitesCount} sitios
              </span>
              <button
                type="button"
                onClick={onScrollToTop}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0f4c81] hover:bg-[#0c3b66] text-white rounded-full text-xs font-bold uppercase tracking-wider shadow-md hover:shadow-lg transition-all active:scale-95 cursor-pointer"
              >
                <ArrowUp className="w-4 h-4" />
                <span>Volver al inicio</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
