'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ExternalLink,
  Search,
  MessageCircle,
  Check,
  Sparkles,
  PlusCircle,
  X,
  RefreshCw,
  Send,
  CheckCircle2,
  ArrowUp,
  Radio,
  Play,
  Globe,
  Landmark,
  Share2
} from 'lucide-react';
import type { Article, FeedSource, SocialPlatform } from '@/types';
import {
  formatRelativeAge,
  shareArticleToWhatsApp,
  shareArticleToTelegram,
  shareArticleToInstagram
} from '@/utils/shareArticle';
import { formatIssuedDateTime } from './TdfThreeTierFeed';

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

const ALL_PLATFORMS: SocialPlatform[] = ['instagram', 'youtube', 'telegram', 'bluesky', 'oficiales'];

const PLATFORM_META: Record<
  SocialPlatform,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    activeTabClass: string;
    dotClass: string;
  }
> = {
  instagram: {
    label: 'Instagram',
    shortLabel: 'IG',
    badgeClass: 'bg-rose-600/90 text-white border-rose-400/40',
    activeTabClass: 'bg-rose-600 text-white shadow-sm',
    dotClass: 'bg-gradient-to-r from-amber-500 to-rose-500',
  },
  youtube: {
    label: 'YouTube',
    shortLabel: 'YT',
    badgeClass: 'bg-red-600/90 text-white border-red-400/40',
    activeTabClass: 'bg-red-600 text-white shadow-sm',
    dotClass: 'bg-red-500',
  },
  telegram: {
    label: 'Telegram',
    shortLabel: 'TG',
    badgeClass: 'bg-sky-600/90 text-white border-sky-400/40',
    activeTabClass: 'bg-sky-600 text-white shadow-sm',
    dotClass: 'bg-sky-500',
  },
  bluesky: {
    label: 'Bluesky',
    shortLabel: 'BSKY',
    badgeClass: 'bg-blue-600/90 text-white border-blue-400/40',
    activeTabClass: 'bg-blue-600 text-white shadow-sm',
    dotClass: 'bg-blue-500',
  },
  oficiales: {
    label: 'Oficial / TDF',
    shortLabel: 'OFICIAL',
    badgeClass: 'bg-[var(--color-brand)] text-white border-white/20',
    activeTabClass: 'bg-[var(--color-brand)] text-white shadow-sm',
    dotClass: 'bg-[var(--color-brand)]',
  },
};

export function PlatformBadgeIcon({
  platform,
  className = 'w-3 h-3',
}: {
  platform: SocialPlatform;
  className?: string;
}) {
  if (platform === 'youtube') return <Play className={className} />;
  if (platform === 'telegram') return <Send className={className} />;
  if (platform === 'bluesky') return <Globe className={className} />;
  if (platform === 'oficiales') return <Landmark className={className} />;
  return <InstagramIcon className={className} />;
}

export function resolveArticlePlatform(art: Article): SocialPlatform {
  if (art.socialPlatform && art.socialPlatform in PLATFORM_META) {
    return art.socialPlatform;
  }
  const id = art.id || '';
  const sid = art.sourceId || '';
  if (id.startsWith('ig-yt-') || sid.includes('-yt-') || (art.link || '').includes('youtube.com')) return 'youtube';
  if (id.startsWith('ig-tg-') || sid.includes('-tg-') || (art.link || '').includes('t.me/')) return 'telegram';
  if (id.startsWith('ig-bsky-') || sid.includes('-bsky-') || (art.link || '').includes('bsky.app')) return 'bluesky';
  return 'instagram';
}

interface InstagramFeedProps {
  articles: Article[];
  feeds?: FeedSource[];
  onArticlesSynced?: (socialArticles: Article[]) => void;
  onScrollToTop?: () => void;
}

export default function InstagramFeed({
  articles,
  onArticlesSynced,
  onScrollToTop,
}: InstagramFeedProps) {
  const [liveArticles, setLiveArticles] = useState<Article[]>(articles);
  const [selectedPlatform, setSelectedPlatform] = useState<'all' | SocialPlatform>('all');
  const [selectedAccount, setSelectedAccount] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedIgId, setCopiedIgId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const [selectedPost, setSelectedPost] = useState<Article | null>(null);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<Date>(new Date());
  const [liveToast, setLiveToast] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Formulario para publicar nuevo post al instante
  const [postAccount, setPostAccount] = useState<string>('la_gentetv');
  const [postTitle, setPostTitle] = useState<string>('');
  const [postDescription, setPostDescription] = useState<string>('');
  const [postThumbnail, setPostThumbnail] = useState<string>('');
  const [isSubmittingPost, setIsSubmittingPost] = useState<boolean>(false);
  const [postSuccessMsg, setPostSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (articles && articles.length > 0) {
      setLiveArticles((prev) => {
        const byId = new Map<string, Article>();
        prev.forEach((a) => byId.set(a.id, a));
        articles.forEach((a) => {
          if (!byId.has(a.id)) byId.set(a.id, a);
        });
        return Array.from(byId.values());
      });
    }
  }, [articles]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedPost(null);
        setShowAddModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Sincronización multiplataforma en paralelo (cada plataforma en su propio request liviano < 3 ms CPU)
  const syncSocialFeeds = useCallback(
    async (silent = true, force = false) => {
      if (!silent) setIsRefreshing(true);
      try {
        const collected = new Map<string, Article>();
        const qs = force ? '&force=1' : '';

        await Promise.all(
          ALL_PLATFORMS.map(async (plat) => {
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
              // continuar con el resto de las plataformas
            }
          })
        );

        const freshList = Array.from(collected.values()).sort(
          (a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime()
        );

        if (freshList.length > 0) {
          setLiveArticles((prev) => {
            const prevIds = new Set(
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
            const hasNew = freshList.some((a) => !prevIds.has(a.id));
            if (hasNew && silent && prevIds.size > 0) {
              setLiveToast('Nuevas publicaciones multiplataforma sincronizadas');
              setTimeout(() => setLiveToast(null), 3500);
            } else if (!silent) {
              setLiveToast(`${freshList.length} publicaciones actualizadas en vivo`);
              setTimeout(() => setLiveToast(null), 2800);
            }
            const nonSocial = prev.filter(
              (a) =>
                !a.socialPlatform &&
                a.sourceType !== 'instagram' &&
                !a.sourceId?.startsWith('instagram-') &&
                !a.id?.startsWith('ig-')
            );
            return [...freshList, ...nonSocial];
          });
          setLastSyncTime(new Date());
          if (onArticlesSynced) {
            onArticlesSynced(freshList);
          }
        }
      } catch (err) {
        console.warn('Auto-update multi-platform social sync warning:', err);
      } finally {
        if (!silent) setIsRefreshing(false);
      }
    },
    [onArticlesSynced]
  );

  useEffect(() => {
    syncSocialFeeds(true, false);
  }, [syncSocialFeeds]);

  useEffect(() => {
    const timer = setInterval(() => {
      syncSocialFeeds(true, false);
    }, 45 * 1000);

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        syncSocialFeeds(true, false);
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
  }, [syncSocialFeeds]);

  const handlePublishNewPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postTitle.trim()) return;

    setIsSubmittingPost(true);
    setPostSuccessMsg(null);

    try {
      const res = await fetch('/api/instagram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: postAccount,
          title: postTitle.trim(),
          description: postDescription.trim() || postTitle.trim(),
          thumbnail: postThumbnail.trim() || undefined,
          pubDate: new Date().toISOString(),
        }),
      });

      const data = await res.json();
      if (data.success && data.article) {
        setLiveArticles((prev) => [data.article, ...prev]);
        if (onArticlesSynced) {
          onArticlesSynced([data.article]);
        }
        setPostSuccessMsg(`¡Publicación de @${postAccount} sincronizada en todo el dashboard!`);
        setPostTitle('');
        setPostDescription('');
        setPostThumbnail('');
        setTimeout(() => {
          setShowAddModal(false);
          setPostSuccessMsg(null);
        }, 1600);
      }
    } catch (err) {
      console.error('Error publishing social post:', err);
    } finally {
      setIsSubmittingPost(false);
    }
  };

  // Todas las publicaciones de redes y cuentas públicas ordenadas por fecha más reciente
  const socialArticles = useMemo(() => {
    const seen = new Set<string>();
    const list: Article[] = [];
    for (const a of liveArticles) {
      const isSocial =
        Boolean(a.socialPlatform) ||
        a.sourceType === 'instagram' ||
        a.sourceId?.startsWith('instagram-') ||
        a.id?.startsWith('ig-');
      if (!isSocial) continue;
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      list.push(a);
    }
    return list.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());
  }, [liveArticles]);

  // Conteo por plataforma
  const platformCounts = useMemo(() => {
    const counts: Record<SocialPlatform, number> = {
      instagram: 0,
      youtube: 0,
      telegram: 0,
      bluesky: 0,
      oficiales: 0,
    };
    socialArticles.forEach((a) => {
      counts[resolveArticlePlatform(a)] += 1;
    });
    return counts;
  }, [socialArticles]);

  // Cuentas disponibles (filtradas según plataforma seleccionada)
  const accounts = useMemo(() => {
    const accMap = new Map<
      string,
      { id: string; name: string; username: string; count: number; platform: SocialPlatform }
    >();
    socialArticles.forEach((art) => {
      const plat = resolveArticlePlatform(art);
      if (selectedPlatform !== 'all' && plat !== selectedPlatform) return;
      const uname = art.username || art.sourceId.replace(/^instagram-(?:yt-|tg-|bsky-)?/, '');
      if (!accMap.has(uname)) {
        accMap.set(uname, {
          id: art.sourceId,
          name: art.sourceName,
          username: uname,
          count: 1,
          platform: plat,
        });
      } else {
        accMap.get(uname)!.count += 1;
      }
    });
    return Array.from(accMap.values());
  }, [socialArticles, selectedPlatform]);

  const filteredArticles = useMemo(() => {
    return socialArticles.filter((art) => {
      const plat = resolveArticlePlatform(art);
      if (selectedPlatform !== 'all' && plat !== selectedPlatform) return false;

      const uname = art.username || art.sourceId.replace(/^instagram-(?:yt-|tg-|bsky-)?/, '');
      const matchesAccount =
        selectedAccount === 'all' || uname.toLowerCase() === selectedAccount.toLowerCase();

      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        art.title.toLowerCase().includes(q) ||
        (art.description || '').toLowerCase().includes(q) ||
        uname.toLowerCase().includes(q) ||
        art.sourceName.toLowerCase().includes(q) ||
        PLATFORM_META[plat].label.toLowerCase().includes(q);

      return matchesAccount && matchesSearch;
    });
  }, [socialArticles, selectedPlatform, selectedAccount, searchQuery]);

  const handleInstagramShare = async (art: Article, e: React.MouseEvent) => {
    e.stopPropagation();
    const username = art.username || art.sourceId.replace(/^instagram-(?:yt-|tg-|bsky-)?/, '');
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

  const renderFormattedCaption = (text: string) => {
    if (!text) return null;
    const parts = text.split(/(#[a-zA-Z0-9_áéíóúÁÉÍÓÚñÑ]+|@[a-zA-Z0-9_.]+)/g);
    return parts.map((part, index) => {
      if (part.startsWith('#')) {
        return (
          <span key={index} className="text-rose-500 dark:text-rose-400 font-semibold">
            {part}
          </span>
        );
      }
      if (part.startsWith('@')) {
        return (
          <span key={index} className="text-sky-600 dark:text-sky-400 font-semibold">
            {part}
          </span>
        );
      }
      return part;
    });
  };

  return (
    <div className="w-full flex flex-col gap-4 pb-12 animate-fadeIn relative">
      {/* Toast de actualización automática */}
      <AnimatePresence>
        {liveToast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-[var(--color-brand)] text-white text-xs font-bold px-4 py-2 rounded-full shadow-xl flex items-center gap-2 border border-white/20"
          >
            <Radio className="w-3.5 h-3.5 animate-pulse" />
            <span>{liveToast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. HEADER PRINCIPAL */}
      <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-surface-elevated border border-border-subtle rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[var(--color-brand)] via-[var(--color-accent)] to-[var(--color-brand)] p-[2px] shadow-md shrink-0">
            <div className="w-full h-full bg-surface-elevated rounded-[14px] flex items-center justify-center">
              <Share2 className="w-5 h-5 text-indigo-600" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-text-primary tracking-tight font-display">
                Redes Sociales & Cuentas Públicas
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                5 Plataformas en vivo
              </span>
            </div>
            <p className="text-xs text-text-secondary mt-0.5 tabular-nums">
              Instagram · YouTube · Telegram · Bluesky · Portales Oficiales TDF · Último chequeo:{' '}
              {lastSyncTime.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} hs
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto justify-end flex-wrap">
          <button
            type="button"
            onClick={() => syncSocialFeeds(false, true)}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-border-subtle hover:border-[var(--color-brand)]/40 text-text-primary bg-surface-sunken/50 hover:bg-surface-sunken active:scale-95 transition-all cursor-pointer"
            title="Buscar nuevas publicaciones en todas las plataformas"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-rose-500 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Sincronizando...' : 'Actualizar ahora'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] text-white active:scale-95 transition-all shadow-xs cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Publicar / Sincronizar</span>
          </button>
        </div>
      </header>

      {/* 2A. FILTRO POR PLATAFORMA */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-hide">
          <button
            type="button"
            onClick={() => {
              setSelectedPlatform('all');
              setSelectedAccount('all');
              onScrollToTop?.();
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
              selectedPlatform === 'all'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-surface-elevated text-text-secondary border border-border-subtle hover:border-slate-300'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Todas las Plataformas</span>
            <span className="px-1.5 py-0.5 rounded-full bg-black/15 text-[10px] tabular-nums">
              {socialArticles.length}
            </span>
          </button>

          {ALL_PLATFORMS.map((plat) => {
            const meta = PLATFORM_META[plat];
            const isActive = selectedPlatform === plat;
            return (
              <button
                key={plat}
                type="button"
                onClick={() => {
                  setSelectedPlatform(plat);
                  setSelectedAccount('all');
                  onScrollToTop?.();
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 border cursor-pointer ${
                  isActive
                    ? `${meta.activeTabClass} border-transparent`
                    : 'bg-surface-elevated border-border-subtle text-text-secondary hover:border-slate-300'
                }`}
              >
                <PlatformBadgeIcon platform={plat} className="w-3.5 h-3.5" />
                <span>{meta.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full tabular-nums ${
                    isActive ? 'bg-white/20 text-white' : 'bg-surface-sunken text-text-tertiary'
                  }`}
                >
                  {platformCounts[plat]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-text-tertiary absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar cuenta, plataforma o tema..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-8 py-2 rounded-xl text-xs bg-surface-elevated border border-border-subtle text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-[var(--color-brand)]/30 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-tertiary hover:text-text-primary text-xs cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* 2B. CHIPS DE CUENTAS DENTRO DE LA PLATAFORMA ACTIVA */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
        <button
          type="button"
          onClick={() => {
            setSelectedAccount('all');
            onScrollToTop?.();
          }}
          className={`px-3 py-1 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer border ${
            selectedAccount === 'all'
              ? 'bg-[var(--color-brand)]/10 border-[var(--color-brand)]/40 text-[var(--color-brand)]'
              : 'bg-surface-elevated border-border-subtle text-text-secondary hover:border-slate-300'
          }`}
        >
          Todas las cuentas ({accounts.length})
        </button>

        {accounts.map((acc) => {
          const isActive = selectedAccount.toLowerCase() === acc.username.toLowerCase();
          const pMeta = PLATFORM_META[acc.platform];
          return (
            <button
              key={`${acc.platform}-${acc.username}`}
              type="button"
              onClick={() => {
                setSelectedAccount(acc.username);
                onScrollToTop?.();
              }}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all flex items-center gap-1.5 border cursor-pointer ${
                isActive
                  ? 'bg-rose-500/10 border-rose-500/40 text-rose-600 shadow-xs'
                  : 'bg-surface-elevated border-border-subtle text-text-secondary hover:border-slate-300'
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${pMeta.dotClass}`} />
              <span>@{acc.username}</span>
              <span className="text-[10px] opacity-70 tabular-nums">({acc.count})</span>
            </button>
          );
        })}
      </div>

      {/* 3. GRILLA SCROLL DE PRINCIPIO A FIN CON EL MISMO SISTEMA DE TARJETAS */}
      {filteredArticles.length === 0 ? (
        <div className="w-full min-h-[280px] flex flex-col items-center justify-center p-8 bg-surface-elevated rounded-2xl border border-dashed border-border-subtle text-center">
          <Share2 className="w-10 h-10 text-text-tertiary mb-3 opacity-60" />
          <h3 className="text-sm font-bold text-text-primary">No se encontraron publicaciones</h3>
          <p className="text-xs text-text-secondary max-w-sm mt-1">
            Probá cambiar la plataforma o cuenta seleccionada, o limpiar el buscador.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
            {filteredArticles.map((art, idx) => {
              const platform = resolveArticlePlatform(art);
              const pMeta = PLATFORM_META[platform];
              const username = art.username || art.sourceId.replace(/^instagram-(?:yt-|tg-|bsky-)?/, '');
              const postUrl = art.link || `https://www.instagram.com/${username}`;
              const hasValidImage = Boolean(art.thumbnail) && !failedImages.has(art.id);
              const relativeAge = formatRelativeAge(art.pubDate, nowMs);
              const issuedLabel = formatIssuedDateTime(art.pubDate);
              const isIgCopied = copiedIgId === art.id;
              const isNewest = idx === 0 && selectedAccount === 'all' && selectedPlatform === 'all' && !searchQuery;

              return (
                <article
                  key={art.id}
                  onClick={() => setSelectedPost(art)}
                  className={`bg-surface-elevated border rounded-xl overflow-hidden shadow-xs hover:shadow-lg cursor-pointer group flex flex-col justify-between transition-all duration-200 select-none ${
                    hasValidImage ? '' : 'min-h-[265px]'
                  } ${
                    isNewest
                      ? 'border-rose-500/50 ring-1 ring-rose-500/20'
                      : 'border-border-subtle hover:border-[var(--color-brand)]/50 dark:hover:border-sky-400/50'
                  }`}
                >
                  <div className="flex flex-col flex-1 min-h-0">
                    {hasValidImage && (
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-200 dark:bg-slate-900 shrink-0">
                        <img
                          src={art.thumbnail}
                          alt={art.title || `@${username}`}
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
                        {isNewest && (
                          <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-600/90 text-white text-[9px] font-black uppercase tracking-wider shadow-sm">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                            Último
                          </span>
                        )}
                        <span
                          className={`absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border backdrop-blur-md shadow-xs ${pMeta.badgeClass}`}
                        >
                          <PlatformBadgeIcon platform={platform} className="w-2.5 h-2.5" />
                          <span>{pMeta.label}</span>
                        </span>
                      </div>
                    )}

                    <div className="p-3.5 flex flex-col flex-1 gap-1.5">
                      {!hasValidImage && (
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${pMeta.badgeClass}`}
                          >
                            <PlatformBadgeIcon platform={platform} className="w-2.5 h-2.5" />
                            <span>{pMeta.label}</span>
                          </span>
                        </div>
                      )}

                      <h3 className="text-[14px] font-bold text-text-primary group-hover:text-[var(--color-brand)] dark:group-hover:text-sky-400 leading-snug line-clamp-3 transition-colors">
                        {art.title}
                      </h3>

                      <div className="flex items-center gap-1.5 text-[11px] text-text-tertiary min-w-0">
                        {art.avatarUrl && (
                          <img
                            src={art.avatarUrl}
                            alt={username}
                            className="w-4 h-4 rounded-full object-cover shrink-0 border border-border-subtle"
                          />
                        )}
                        <span className="font-semibold text-text-secondary truncate">
                          {art.sourceName}
                        </span>
                        <span className="text-[10px] font-mono text-rose-500/90 truncate">
                          @{username}
                        </span>
                      </div>

                      {!hasValidImage && art.description && (
                        <p className="text-[12px] text-text-secondary leading-relaxed line-clamp-5 mt-1">
                          {art.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Barra inferior estilo Inoreader: tiempo relativo ("45m") + compartir optimizado */}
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
                            source: `${art.sourceName} (@${username})`,
                            pubDate: art.pubDate,
                            link: postUrl,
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
                          <InstagramIcon className="w-3.5 h-3.5" />
                        )}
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
                        aria-label="Compartir en Telegram"
                      >
                        <Send className="w-3.5 h-3.5 stroke-[1.8]" />
                      </button>

                      <a
                        href={postUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="p-1.5 rounded-lg text-text-tertiary hover:text-[var(--color-brand)] dark:hover:text-sky-400 hover:bg-surface-sunken transition-colors"
                        title="Abrir publicación original"
                        aria-label="Abrir publicación original"
                      >
                        <ExternalLink className="w-3.5 h-3.5 stroke-[1.8]" />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Pie de sección con botón Volver al inicio */}
          {onScrollToTop && (
            <div className="flex flex-col items-center justify-center gap-3 pt-6 pb-4 mt-2 border-t border-border-subtle/80">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-text-tertiary tabular-nums">
                Fin de publicaciones · {filteredArticles.length} mostradas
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
        </>
      )}

      {/* 4. MODAL DE LECTURA AMPLIADA */}
      <AnimatePresence>
        {selectedPost && (() => {
          const modalPlatform = resolveArticlePlatform(selectedPost);
          const modalPMeta = PLATFORM_META[modalPlatform];
          const modalUser =
            selectedPost.username || selectedPost.sourceId.replace(/^instagram-(?:yt-|tg-|bsky-)?/, '');
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
              <div className="fixed inset-0" onClick={() => setSelectedPost(null)} />
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                className="relative z-10 w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-surface-elevated border border-border-subtle rounded-3xl shadow-2xl"
              >
                <div className="sticky top-0 z-20 flex items-center justify-between gap-3 px-5 py-3.5 bg-surface-elevated/95 backdrop-blur-md border-b border-border-subtle">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {selectedPost.avatarUrl && (
                      <img
                        src={selectedPost.avatarUrl}
                        alt={selectedPost.sourceName}
                        className="w-8 h-8 rounded-full object-cover shrink-0 border border-border-subtle"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-text-primary truncate">
                          {selectedPost.sourceName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[9px] font-black uppercase border ${modalPMeta.badgeClass}`}
                        >
                          <PlatformBadgeIcon platform={modalPlatform} className="w-2.5 h-2.5" />
                          <span>{modalPMeta.label}</span>
                        </span>
                      </div>
                      <div className="text-[11px] text-text-tertiary tabular-nums">
                        @{modalUser} · {formatRelativeAge(selectedPost.pubDate, nowMs)} (
                        {formatIssuedDateTime(selectedPost.pubDate)})
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedPost(null)}
                    className="p-2 rounded-full bg-surface-sunken text-text-secondary hover:text-text-primary cursor-pointer"
                    aria-label="Cerrar"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {selectedPost.thumbnail && !failedImages.has(selectedPost.id) && (
                  <div className="w-full max-h-[380px] overflow-hidden bg-slate-900">
                    <img
                      src={selectedPost.thumbnail}
                      alt={selectedPost.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full max-h-[380px] object-cover"
                    />
                  </div>
                )}

                <div className="p-5 sm:p-6 space-y-4">
                  <h2 className="text-lg sm:text-xl font-black text-text-primary leading-snug">
                    {selectedPost.title}
                  </h2>
                  <div className="text-sm text-text-secondary leading-relaxed whitespace-pre-line">
                    {renderFormattedCaption(selectedPost.description)}
                  </div>

                  <div className="pt-4 border-t border-border-subtle flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          shareArticleToWhatsApp({
                            title: selectedPost.title,
                            description: selectedPost.description,
                            source: `${selectedPost.sourceName} (@${modalUser})`,
                            pubDate: selectedPost.pubDate,
                            link: selectedPost.link,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-600 text-emerald-700 dark:text-emerald-400 hover:text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handleInstagramShare(selectedPost, e)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-pink-500/15 hover:bg-pink-600 text-pink-700 dark:text-pink-400 hover:text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        {copiedIgId === selectedPost.id ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <InstagramIcon className="w-3.5 h-3.5" />
                            <span>Instagram</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          shareArticleToTelegram({
                            title: selectedPost.title,
                            source: `${selectedPost.sourceName} (@${modalUser})`,
                            pubDate: selectedPost.pubDate,
                            link: selectedPost.link,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-600 text-sky-700 dark:text-sky-400 hover:text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Telegram</span>
                      </button>
                    </div>

                    <a
                      href={selectedPost.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] text-white text-xs font-bold transition-colors"
                    >
                      <span>Ver publicación original</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* 5. MODAL / PUBLICAR O SINCRONIZAR NUEVO POST */}
      <AnimatePresence>
        {showAddModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
            <div className="fixed inset-0" onClick={() => setShowAddModal(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-xl bg-surface-elevated border border-border-subtle rounded-3xl p-6 shadow-2xl z-10 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-border-subtle pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[var(--color-brand)] via-[var(--color-accent)] to-[var(--color-brand)] p-[2px] shadow-sm">
                    <div className="w-full h-full bg-surface-elevated rounded-[14px] flex items-center justify-center">
                      <Share2 className="w-5 h-5 text-indigo-600" />
                    </div>
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-text-primary">
                      Publicación en Vivo al Dashboard
                    </h3>
                    <p className="text-[11px] text-text-secondary">
                      Al publicar se refleja automáticamente en Redes Sociales y en el Dashboard principal.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="p-1.5 rounded-lg text-text-tertiary hover:text-text-primary cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {postSuccessMsg ? (
                <div className="p-6 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl flex flex-col items-center justify-center text-center gap-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500" />
                  <h4 className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    {postSuccessMsg}
                  </h4>
                </div>
              ) : (
                <form onSubmit={handlePublishNewPost} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-text-primary">Cuenta emisora</label>
                    <select
                      value={postAccount}
                      onChange={(e) => setPostAccount(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-surface-sunken border border-border-subtle text-text-primary focus:outline-none focus:ring-2 focus:ring-[var(--color-brand)]/30"
                    >
                      <optgroup label="Instagram & Cuentas TDF">
                        <option value="findelmundo.gob.ar">@findelmundo.gob.ar (Gobierno TDF)</option>
                        <option value="justiciatdf">@justiciatdf (Poder Judicial TDF)</option>
                        <option value="la_gentetv">@la_gentetv (La Gente TV)</option>
                        <option value="informatetdf">@informatetdf (InforMate TDF)</option>
                        <option value="sumemostolhuin">@sumemostolhuin (Sumemos Tolhuin)</option>
                      </optgroup>
                      <optgroup label="YouTube">
                        <option value="TVPublicaFueguina">@TVPublicaFueguina (TV Pública Fueguina)</option>
                        <option value="info3noticias">@info3noticias (Info3 Noticias)</option>
                        <option value="GobiernodeTierradelFuego">@GobiernodeTierradelFuego (Gobierno TDF)</option>
                      </optgroup>
                      <optgroup label="Telegram & Bluesky">
                        <option value="PrensaGobiernoTDF">@PrensaGobiernoTDF (Prensa Gobierno TDF · Telegram)</option>
                        <option value="todonoticias">@todonoticias (TN Telegram)</option>
                        <option value="clarincom">@clarincom (Clarín Telegram)</option>
                        <option value="turismotdf.bsky.social">@turismotdf.bsky.social (Turismo TDF)</option>
                      </optgroup>
                      <optgroup label="Cuentas Oficiales & Medios TDF">
                        <option value="airelibrefm">@airelibrefm (Aire Libre FM 96.3)</option>
                        <option value="resumenpolicialtdf">@resumenpolicialtdf (Resumen Policial TDF)</option>
                        <option value="untdf_oficial">@untdf_oficial (UNTDF)</option>
                        <option value="municipiodetolhuin">@municipiodetolhuin (Municipio de Tolhuin)</option>
                      </optgroup>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-text-primary">Titular o extracto principal</label>
                    <input
                      type="text"
                      required
                      placeholder="Ej: Nuevo operativo de seguridad vial en Ruta 3"
                      value={postTitle}
                      onChange={(e) => setPostTitle(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-surface-sunken border border-border-subtle text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-[var(--color-brand)]/30"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-text-primary">Texto / Copy completo</label>
                    <textarea
                      rows={3}
                      placeholder="Escribí el contenido del posteo..."
                      value={postDescription}
                      onChange={(e) => setPostDescription(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-surface-sunken border border-border-subtle text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-[var(--color-brand)]/30 resize-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-text-primary">Imagen (URL, opcional)</label>
                    <input
                      type="text"
                      placeholder="https://..."
                      value={postThumbnail}
                      onChange={(e) => setPostThumbnail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-surface-sunken border border-border-subtle text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-[var(--color-brand)]/30"
                    />
                  </div>

                  <div className="pt-2 flex items-center justify-end gap-3">
                    <button
                      type="submit"
                      disabled={isSubmittingPost || !postTitle.trim()}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] text-white shadow-sm disabled:opacity-50 transition-all active:scale-95 cursor-pointer"
                    >
                      {isSubmittingPost ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Publicando...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>Publicar y Sincronizar</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
