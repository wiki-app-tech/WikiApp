'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ExternalLink,
  Check,
  Sparkles,
  RefreshCw,
  Radio,
  MessageCircle,
  Send,
  X,
  ArrowRight,
  Share2
} from 'lucide-react';
import type { Article, SocialPlatform } from '@/types';
import {
  formatRelativeAge,
  shareArticleToWhatsApp,
  shareArticleToTelegram,
  shareArticleToInstagram
} from '@/utils/shareArticle';
import { formatIssuedDateTime } from './TdfThreeTierFeed';
import { PlatformBadgeIcon, resolveArticlePlatform } from './InstagramFeed';

const HOME_PLATFORM_LABELS: Record<SocialPlatform, { label: string; badgeClass: string }> = {
  instagram: { label: 'Instagram', badgeClass: 'bg-rose-600/90 text-white' },
  youtube: { label: 'YouTube', badgeClass: 'bg-red-600/90 text-white' },
  telegram: { label: 'Telegram', badgeClass: 'bg-sky-600/90 text-white' },
  bluesky: { label: 'Bluesky', badgeClass: 'bg-blue-600/90 text-white' },
  oficiales: { label: 'Oficial TDF', badgeClass: 'bg-[#0f4c81]/95 text-white' },
};

export const InstagramIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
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

interface HomeInstagramSectionProps {
  articles: Article[];
  onViewFullFeed: () => void;
  onArticlesSynced?: (socialArticles: Article[]) => void;
}

export default function HomeInstagramSection({
  articles,
  onViewFullFeed,
  onArticlesSynced,
}: HomeInstagramSectionProps) {
  const [liveArticles, setLiveArticles] = useState<Article[]>(articles);
  const [selectedAccount, setSelectedAccount] = useState<string>('all');
  const [copiedIgId, setCopiedIgId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [liveToast, setLiveToast] = useState<string | null>(null);
  const [expandedArticle, setExpandedArticle] = useState<Article | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (articles && articles.length > 0) {
      setLiveArticles(articles);
    }
  }, [articles]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpandedArticle(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const syncInstagramFeed = useCallback(
    async (silent = true, force = false) => {
      if (!silent) setIsRefreshing(true);
      try {
        const qs = force ? '&force=1' : '';
        const collected = new Map<string, Article>();
        await Promise.all(
          (['instagram', 'youtube', 'telegram', 'oficiales'] as SocialPlatform[]).map(async (plat) => {
            try {
              const res = await fetch(`/api/instagram?platform=${plat}${qs}`, { cache: 'no-store' });
              if (!res.ok) return;
              const data = await res.json();
              if (data.success && Array.isArray(data.articles)) {
                (data.articles as Article[]).forEach((art) => {
                  collected.set(art.id, { ...art, socialPlatform: art.socialPlatform || plat });
                });
              }
            } catch {
              // ignore individual platform error
            }
          })
        );
        const freshList = Array.from(collected.values()).sort(
          (a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime()
        );
        if (freshList.length > 0) {
          setLiveArticles((prev) => {
            const prevIgIds = new Set(
              prev
                .filter(
                  (a) =>
                    Boolean(a.socialPlatform) ||
                    a.sourceType === 'instagram' ||
                    a.sourceId?.startsWith('instagram-') ||
                    a.id?.startsWith('ig-')
                )
                .map((a) => a.id)
            );
            const hasNew = freshList.some((a: Article) => !prevIgIds.has(a.id));
            if (hasNew && silent && prevIgIds.size > 0) {
              setLiveToast('Nueva publicación sincronizada automáticamente');
              setTimeout(() => setLiveToast(null), 3200);
            } else if (!silent) {
              setLiveToast('Publicaciones actualizadas en vivo');
              setTimeout(() => setLiveToast(null), 2600);
            }
            const nonIg = prev.filter(
              (a) =>
                !a.socialPlatform &&
                a.sourceType !== 'instagram' &&
                !a.sourceId?.startsWith('instagram-') &&
                !a.id?.startsWith('ig-')
            );
            return [...freshList, ...nonIg];
          });
          if (onArticlesSynced) {
            onArticlesSynced(freshList);
          }
        }
      } catch (err) {
        console.warn('Home social sync warning:', err);
      } finally {
        if (!silent) setIsRefreshing(false);
      }
    },
    [onArticlesSynced]
  );

  useEffect(() => {
    syncInstagramFeed(true, false);
  }, [syncInstagramFeed]);

  useEffect(() => {
    const timer = setInterval(() => {
      syncInstagramFeed(true, false);
    }, 30 * 1000);

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        syncInstagramFeed(true, true);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    return () => {
      clearInterval(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, [syncInstagramFeed]);

  const instagramArticles = useMemo(() => {
    const list = liveArticles.filter(
      (a) =>
        a.sourceType === 'instagram' ||
        (a.sourceId && a.sourceId.startsWith('instagram-')) ||
        a.id?.startsWith('ig-')
    );
    return list.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());
  }, [liveArticles]);

  const accounts = useMemo(() => {
    const accMap = new Map<string, { id: string; name: string; username: string; count: number }>();
    instagramArticles.forEach((art) => {
      const uname = art.username || art.sourceId.replace('instagram-', '');
      if (!accMap.has(uname)) {
        accMap.set(uname, { id: art.sourceId, name: art.sourceName, username: uname, count: 1 });
      } else {
        accMap.get(uname)!.count += 1;
      }
    });
    return Array.from(accMap.values());
  }, [instagramArticles]);

  const filteredArticles = useMemo(() => {
    if (selectedAccount === 'all') return instagramArticles;
    return instagramArticles.filter((art) => {
      const uname = art.username || art.sourceId.replace('instagram-', '');
      return uname.toLowerCase() === selectedAccount.toLowerCase();
    });
  }, [instagramArticles, selectedAccount]);

  const handleInstagramShare = async (art: Article, e: React.MouseEvent) => {
    e.stopPropagation();
    const username = art.username || art.sourceId.replace('instagram-', '');
    const postUrl = art.link || `https://www.instagram.com/${username}`;
    const res = await shareArticleToInstagram({
      title: art.title,
      description: art.description,
      source: `${art.sourceName} (@${username})`,
      pubDate: art.pubDate,
      link: postUrl,
    });
    if (res === 'copied') {
      setCopiedIgId(art.id);
      setTimeout(() => setCopiedIgId((c) => (c === art.id ? null : c)), 2200);
    }
  };

  if (instagramArticles.length === 0) {
    return null;
  }

  return (
    <section className="w-full bg-surface-elevated border border-border-subtle rounded-2xl p-4 sm:p-6 shadow-xs space-y-4 relative overflow-hidden">
      <AnimatePresence>
        {liveToast && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute top-3 right-3 z-30 bg-[#0f4c81] text-white text-[11px] font-bold px-3.5 py-1.5 rounded-full shadow-lg flex items-center gap-1.5"
          >
            <Radio className="w-3.5 h-3.5 animate-pulse" />
            <span>{liveToast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#0f4c81] via-indigo-500 to-sky-500 p-[2px] shrink-0">
            <div className="w-full h-full bg-surface-elevated rounded-[10px] flex items-center justify-center">
              <Share2 className="w-5 h-5 text-indigo-600" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-black text-text-primary tracking-tight">
                Redes Sociales & Cuentas Públicas
              </h2>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                En vivo ({filteredArticles.length})
              </span>
            </div>
            <p className="text-xs text-text-secondary">
              Instagram · YouTube · Telegram · Bluesky · Cuentas Oficiales de Tierra del Fuego en vivo.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => syncInstagramFeed(false, true)}
            disabled={isRefreshing}
            className="p-2 rounded-xl border border-border-subtle bg-surface-sunken/60 hover:bg-surface-sunken text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
            title="Sincronizar publicaciones ahora"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onViewFullFeed}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#0f4c81] hover:bg-[#0c3b66] text-white transition-colors cursor-pointer"
          >
            <span>Ver sección completa</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* CHIPS DE CUENTAS */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide">
        <button
          type="button"
          onClick={() => setSelectedAccount('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
            selectedAccount === 'all'
              ? 'bg-[#0f4c81] text-white'
              : 'bg-surface-sunken/70 text-text-secondary hover:text-text-primary border border-border-subtle'
          }`}
        >
          <Sparkles className="w-3 h-3" />
          <span>Todas ({instagramArticles.length})</span>
        </button>

        {accounts.map((acc) => {
          const isActive = selectedAccount.toLowerCase() === acc.username.toLowerCase();
          return (
            <button
              key={acc.username}
              type="button"
              onClick={() => setSelectedAccount(acc.username)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 border cursor-pointer ${
                isActive
                  ? 'bg-rose-500/10 border-rose-500/40 text-rose-600 dark:text-rose-400'
                  : 'bg-surface-sunken/50 border-border-subtle text-text-secondary hover:text-text-primary'
              }`}
            >
              <span>@{acc.username}</span>
              <span className="text-[10px] opacity-70 tabular-nums">({acc.count})</span>
            </button>
          );
        })}
      </div>

      {/* GRILLA VERTICAL ESTILO INOREADER (SIN SLIDER HORIZONTAL) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredArticles.slice(0, 12).map((art) => {
          const platform = resolveArticlePlatform(art);
          const pMeta = HOME_PLATFORM_LABELS[platform];
          const username = art.username || art.sourceId?.replace(/^instagram-(?:yt-|tg-|bsky-)?/, '') || 'instagram';
          const postUrl = art.link || `https://www.instagram.com/${username}`;
          const hasValidImage = Boolean(art.thumbnail) && !failedImages.has(art.id);
          const relativeAge = formatRelativeAge(art.pubDate, nowMs);
          const issuedLabel = formatIssuedDateTime(art.pubDate);
          const isIgCopied = copiedIgId === art.id;

          return (
            <article
              key={art.id}
              onClick={() => setExpandedArticle(art)}
              className="bg-surface-primary/60 dark:bg-[#12141a] border border-border-subtle hover:border-[#0f4c81]/50 rounded-xl overflow-hidden shadow-xs hover:shadow-md cursor-pointer group flex flex-col justify-between transition-all"
            >
              <div className="flex flex-col flex-1">
                {hasValidImage && (
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-200 dark:bg-slate-900">
                    <img
                      src={art.thumbnail}
                      alt={art.title}
                      loading="lazy"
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
                      className={`absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shadow-xs ${pMeta.badgeClass}`}
                    >
                      <PlatformBadgeIcon platform={platform} className="w-2.5 h-2.5" />
                      <span>{pMeta.label}</span>
                    </span>
                  </div>
                )}

                <div className="p-3.5 flex flex-col flex-1 gap-1.5">
                  {!hasValidImage && (
                    <span
                      className={`self-start inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${pMeta.badgeClass}`}
                    >
                      <PlatformBadgeIcon platform={platform} className="w-2.5 h-2.5" />
                      <span>{pMeta.label}</span>
                    </span>
                  )}
                  <h3 className="text-[13px] font-bold text-text-primary group-hover:text-[#0f4c81] dark:group-hover:text-sky-400 leading-snug line-clamp-3 transition-colors">
                    {art.title}
                  </h3>
                  <div className="flex items-center gap-1.5 text-[11px] text-text-tertiary min-w-0">
                    <span className="font-semibold text-text-secondary truncate">{art.sourceName}</span>
                    <span className="text-[10px] font-mono text-rose-500/90 truncate">@{username}</span>
                  </div>
                </div>
              </div>

              <div className="px-3.5 py-2 border-t border-border-subtle/70 flex items-center justify-between gap-2 bg-surface-sunken/25">
                <time
                  dateTime={art.pubDate}
                  title={`Publicado: ${issuedLabel}`}
                  className="text-[11px] font-semibold text-text-tertiary tabular-nums"
                >
                  {relativeAge}
                </time>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      shareArticleToWhatsApp({
                        title: art.title,
                        description: art.description,
                        source: `${art.sourceName} (@${username})`,
                        pubDate: art.pubDate,
                        link: postUrl,
                      });
                    }}
                    className="p-1.5 rounded-lg text-text-tertiary hover:text-emerald-600 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                    title="Compartir en WhatsApp"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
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
                  >
                    {isIgCopied ? <Check className="w-3.5 h-3.5" /> : <InstagramIcon className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      shareArticleToTelegram({
                        title: art.title,
                        source: `${art.sourceName} (@${username})`,
                        pubDate: art.pubDate,
                        link: postUrl,
                      });
                    }}
                    className="p-1.5 rounded-lg text-text-tertiary hover:text-sky-600 hover:bg-sky-500/10 transition-colors cursor-pointer"
                    title="Compartir en Telegram"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* MODAL AMPLIADO */}
      <AnimatePresence>
        {expandedArticle && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <div className="fixed inset-0" onClick={() => setExpandedArticle(null)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-2xl max-h-[85vh] overflow-y-auto bg-surface-elevated border border-border-subtle rounded-3xl shadow-2xl"
            >
              <div className="sticky top-0 z-20 flex items-center justify-between px-5 py-3.5 bg-surface-elevated/95 backdrop-blur-md border-b border-border-subtle">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-text-primary truncate">{expandedArticle.sourceName}</div>
                  <div className="text-[11px] text-text-tertiary tabular-nums">
                    @{expandedArticle.username || expandedArticle.sourceId.replace('instagram-', '')} ·{' '}
                    {formatRelativeAge(expandedArticle.pubDate, nowMs)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedArticle(null)}
                  className="p-2 rounded-full bg-surface-sunken text-text-secondary hover:text-text-primary cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {expandedArticle.thumbnail && !failedImages.has(expandedArticle.id) && (
                <img
                  src={expandedArticle.thumbnail}
                  alt={expandedArticle.title}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[360px] object-cover"
                />
              )}
              <div className="p-5 space-y-4">
                <h3 className="text-lg font-black text-text-primary">{expandedArticle.title}</h3>
                <p className="text-sm text-text-secondary whitespace-pre-line leading-relaxed">
                  {expandedArticle.description}
                </p>
                <div className="flex items-center justify-end">
                  <a
                    href={expandedArticle.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f4c81] text-white text-xs font-bold"
                  >
                    <span>Ver publicación original</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </section>
  );
}
