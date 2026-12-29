'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ExternalLink,
  Check,
  RefreshCw,
  MessageCircle,
  Send,
  X,
  ArrowRight,
  Share2,
  ChevronLeft,
  ChevronRight,
  Users,
} from 'lucide-react';
import type { Article, SocialPlatform } from '@/types';
import {
  formatRelativeAge,
  shareArticleToWhatsApp,
  shareArticleToTelegram,
  shareArticleToInstagram,
} from '@/utils/shareArticle';
import { cleanEditorialText, toSentenceCaseTitle } from '@/utils/tdfIntelligence';
import { formatIssuedDateTime } from './TdfThreeTierFeed';
import { PlatformBadgeIcon, resolveArticlePlatform } from './InstagramFeed';

const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  instagram: 'Instagram',
  youtube: 'YouTube',
  telegram: 'Telegram',
  bluesky: 'Bluesky',
  oficiales: 'Oficial TDF',
};

const SOCIAL_PAGE_SIZE = 8;

export const InstagramIcon = ({ className = 'w-4 h-4' }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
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

/**
 * Módulo único de redes sociales fueguinas con pestañas por cuenta.
 * Sin slider automático (autoplay desactivado por defecto) y sin ruido de hashtags.
 */
export default function HomeInstagramSection({
  articles,
  onViewFullFeed,
  onArticlesSynced,
}: HomeInstagramSectionProps) {
  const [liveArticles, setLiveArticles] = useState<Article[]>(articles);
  const [selectedAccount, setSelectedAccount] = useState<string>('all');
  const [page, setPage] = useState<number>(1);
  const [copiedIgId, setCopiedIgId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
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
    setPage(1);
  }, [selectedAccount]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpandedArticle(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const syncSocialFeed = useCallback(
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
            const nonSocial = prev.filter(
              (a) =>
                !a.socialPlatform &&
                a.sourceType !== 'instagram' &&
                !a.sourceId?.startsWith('instagram-') &&
                !a.id?.startsWith('ig-')
            );
            return [...freshList, ...nonSocial];
          });
          onArticlesSynced?.(freshList);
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
    syncSocialFeed(true, false);
  }, [syncSocialFeed]);

  const socialArticles = useMemo(() => {
    const list = liveArticles.filter(
      (a) =>
        Boolean(a.socialPlatform) ||
        a.sourceType === 'instagram' ||
        (a.sourceId && a.sourceId.startsWith('instagram-')) ||
        a.id?.startsWith('ig-')
    );
    return list.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());
  }, [liveArticles]);

  const accounts = useMemo(() => {
    const accMap = new Map<string, { id: string; name: string; username: string; count: number }>();
    socialArticles.forEach((art) => {
      const uname = art.username || art.sourceId.replace(/^instagram-(?:yt-|tg-|bsky-)?/, '');
      if (!accMap.has(uname)) {
        accMap.set(uname, {
          id: art.sourceId,
          name: cleanEditorialText(art.sourceName) || `@${uname}`,
          username: uname,
          count: 1,
        });
      } else {
        accMap.get(uname)!.count += 1;
      }
    });
    return Array.from(accMap.values());
  }, [socialArticles]);

  const filteredArticles = useMemo(() => {
    if (selectedAccount === 'all') return socialArticles;
    return socialArticles.filter((art) => {
      const uname = art.username || art.sourceId.replace(/^instagram-(?:yt-|tg-|bsky-)?/, '');
      return uname.toLowerCase() === selectedAccount.toLowerCase();
    });
  }, [socialArticles, selectedAccount]);

  const totalPages = Math.max(1, Math.ceil(filteredArticles.length / SOCIAL_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * SOCIAL_PAGE_SIZE;
    return filteredArticles.slice(start, start + SOCIAL_PAGE_SIZE);
  }, [filteredArticles, safePage]);

  const handleInstagramShare = async (art: Article, e: React.MouseEvent) => {
    e.stopPropagation();
    const username = art.username || art.sourceId.replace(/^instagram-(?:yt-|tg-|bsky-)?/, '');
    const postUrl = art.link || `https://www.instagram.com/${username}`;
    const res = await shareArticleToInstagram({
      title: toSentenceCaseTitle(art.title),
      description: cleanEditorialText(art.description || ''),
      source: `${art.sourceName} (@${username})`,
      pubDate: art.pubDate,
      link: postUrl,
    });
    if (res === 'copied') {
      setCopiedIgId(art.id);
      setTimeout(() => setCopiedIgId((c) => (c === art.id ? null : c)), 2200);
    }
  };

  if (socialArticles.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Redes sociales de cuentas fueguinas"
      className="w-full rounded-2xl border p-4 sm:p-5 shadow-xs space-y-4"
      style={{
        backgroundColor: 'var(--color-surface-elevated)',
        borderColor: 'var(--color-border-subtle)',
      }}
    >
      {/* Cabecera */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b"
        style={{ borderColor: 'var(--color-border-subtle)' }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-brand)',
            }}
          >
            <Share2 className="w-4 h-4" strokeWidth={1.5} />
          </div>
          <div>
            <h2
              className="text-[16px] sm:text-[20px] font-bold leading-[1.35]"
              style={{ color: 'var(--color-text-primary)' }}
            >
              Redes Sociales TDF
            </h2>
            <p className="text-[12px]" style={{ color: 'var(--color-text-secondary)' }}>
              Seleccioná una cuenta para ver sus publicaciones recientes (navegación manual)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => syncSocialFeed(false, true)}
            disabled={isRefreshing}
            className="p-2 rounded-xl border transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-brand)',
            }}
            title="Sincronizar publicaciones ahora"
            aria-label="Sincronizar publicaciones"
          >
            <RefreshCw
              className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
              strokeWidth={1.5}
            />
          </button>

          <button
            type="button"
            onClick={onViewFullFeed}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--color-brand)',
              color: 'var(--color-text-on-brand)',
            }}
          >
            <span>Ver todas</span>
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Pestañas por cuenta (role="tablist") */}
      <div
        role="tablist"
        aria-label="Cuentas de redes sociales"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedAccount === 'all'}
          onClick={() => setSelectedAccount('all')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold whitespace-nowrap border transition-colors cursor-pointer shrink-0"
          style={
            selectedAccount === 'all'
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
          <Users className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span>Todas ({socialArticles.length})</span>
        </button>

        {accounts.map((acc) => {
          const isActive = selectedAccount.toLowerCase() === acc.username.toLowerCase();
          return (
            <button
              key={acc.username}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSelectedAccount(acc.username)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold whitespace-nowrap border transition-colors cursor-pointer shrink-0"
              style={
                isActive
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
              <span>@{acc.username}</span>
              <span className="opacity-75 tabular-nums">({acc.count})</span>
            </button>
          );
        })}
      </div>

      {/* Grilla limpia por pestaña (sin autoplay ni slider automático) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {pageItems.map((art) => {
          const platform = resolveArticlePlatform(art);
          const username =
            art.username || art.sourceId?.replace(/^instagram-(?:yt-|tg-|bsky-)?/, '') || 'tdf';
          const postUrl = art.link || `https://www.instagram.com/${username}`;
          const hasValidImage = Boolean(art.thumbnail) && !failedImages.has(art.id);
          const relativeAge = formatRelativeAge(art.pubDate, nowMs);
          const issuedLabel = formatIssuedDateTime(art.pubDate);
          const cleanTitle = toSentenceCaseTitle(art.title);
          const cleanDesc = cleanEditorialText(art.description || '');
          const isIgCopied = copiedIgId === art.id;

          return (
            <article
              key={art.id}
              onClick={() => setExpandedArticle(art)}
              className="rounded-xl border overflow-hidden hover:border-[var(--color-accent)] cursor-pointer group flex flex-col justify-between transition-colors"
              style={{
                backgroundColor: 'var(--color-bg)',
                borderColor: 'var(--color-border-subtle)',
              }}
            >
              <div className="flex flex-col flex-1">
                {hasValidImage && (
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--color-surface-sunken)]">
                    <img
                      src={art.thumbnail}
                      alt={cleanTitle}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => new Set(prev).add(art.id))
                      }
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                    />
                  </div>
                )}

                <div className="p-3 flex flex-col flex-1 gap-1.5">
                  <h3
                    className="text-[14px] font-semibold leading-[1.4] line-clamp-3 group-hover:underline"
                    style={{ color: 'var(--color-text-primary)' }}
                  >
                    {cleanTitle}
                  </h3>
                  {!hasValidImage && cleanDesc && cleanDesc !== cleanTitle && (
                    <p
                      className="text-[12px] leading-[1.45] line-clamp-3"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      {cleanDesc}
                    </p>
                  )}
                </div>
              </div>

              <div
                className="px-3 py-2 border-t flex items-center justify-between gap-2"
                style={{
                  borderColor: 'var(--color-border-subtle)',
                  backgroundColor: 'var(--color-surface-elevated)',
                }}
              >
                <div
                  className="flex items-center gap-1.5 text-[12px] tabular-nums min-w-0"
                  style={{ color: 'var(--color-text-secondary)' }}
                  title={`${PLATFORM_LABELS[platform]} · ${issuedLabel}`}
                >
                  <PlatformBadgeIcon platform={platform} className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-semibold truncate">@{username}</span>
                  <span>·</span>
                  <time dateTime={art.pubDate} className="shrink-0">
                    {relativeAge}
                  </time>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      shareArticleToWhatsApp({
                        title: cleanTitle,
                        description: cleanDesc,
                        source: `${art.sourceName} (@${username})`,
                        pubDate: art.pubDate,
                        link: postUrl,
                      });
                    }}
                    className="p-1 rounded-md hover:opacity-80 cursor-pointer"
                    style={{ color: 'var(--color-text-secondary)' }}
                    title="Compartir en WhatsApp"
                    aria-label="Compartir en WhatsApp"
                  >
                    <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleInstagramShare(art, e)}
                    className="p-1 rounded-md hover:opacity-80 cursor-pointer"
                    style={{
                      color: isIgCopied ? 'var(--color-alert-info)' : 'var(--color-text-secondary)',
                    }}
                    title={isIgCopied ? 'Copiado' : 'Copiar para Instagram'}
                    aria-label="Copiar para Instagram"
                  >
                    {isIgCopied ? (
                      <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                    ) : (
                      <InstagramIcon className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      shareArticleToTelegram({
                        title: cleanTitle,
                        source: `${art.sourceName} (@${username})`,
                        pubDate: art.pubDate,
                        link: postUrl,
                      });
                    }}
                    className="p-1 rounded-md hover:opacity-80 cursor-pointer"
                    style={{ color: 'var(--color-text-secondary)' }}
                    title="Compartir en Telegram"
                    aria-label="Compartir en Telegram"
                  >
                    <Send className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Paginación del módulo social */}
      {totalPages > 1 && (
        <div
          className="pt-3 border-t flex items-center justify-between gap-2 text-[12px] tabular-nums"
          style={{
            borderColor: 'var(--color-border-subtle)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <span>
            Página {safePage} de {totalPages} ({filteredArticles.length} publicaciones)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold disabled:opacity-40 cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface-sunken)',
                borderColor: 'var(--color-border-subtle)',
                color: 'var(--color-text-primary)',
              }}
            >
              <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Anterior</span>
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold disabled:opacity-40 cursor-pointer"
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

      {/* Modal de detalle de publicación */}
      {expandedArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs">
          <div className="fixed inset-0" onClick={() => setExpandedArticle(null)} />
          <div
            className="relative z-10 w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border shadow-2xl"
            style={{
              backgroundColor: 'var(--color-surface-elevated)',
              borderColor: 'var(--color-border-subtle)',
            }}
          >
            <div
              className="sticky top-0 z-20 flex items-center justify-between px-4 py-3 border-b"
              style={{
                backgroundColor: 'var(--color-surface-elevated)',
                borderColor: 'var(--color-border-subtle)',
              }}
            >
              <div className="min-w-0">
                <div
                  className="text-[14px] font-bold truncate"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  {expandedArticle.sourceName}
                </div>
                <div
                  className="text-[12px] tabular-nums"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  @{expandedArticle.username || expandedArticle.sourceId.replace('instagram-', '')}{' '}
                  · {formatRelativeAge(expandedArticle.pubDate, nowMs)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExpandedArticle(null)}
                className="p-2 rounded-lg cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-surface-sunken)',
                  color: 'var(--color-text-secondary)',
                }}
                aria-label="Cerrar publicación"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            {expandedArticle.thumbnail && !failedImages.has(expandedArticle.id) && (
              <img
                src={expandedArticle.thumbnail}
                alt={toSentenceCaseTitle(expandedArticle.title)}
                referrerPolicy="no-referrer"
                className="w-full max-h-[360px] object-cover"
              />
            )}

            <div className="p-5 space-y-3">
              <h3
                className="text-[20px] font-bold leading-[1.35]"
                style={{ color: 'var(--color-text-primary)' }}
              >
                {toSentenceCaseTitle(expandedArticle.title)}
              </h3>
              <p
                className="text-[14px] leading-[1.5] whitespace-pre-line"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                {cleanEditorialText(expandedArticle.description || '')}
              </p>
              <div className="flex justify-end pt-2">
                <a
                  href={expandedArticle.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[12px] font-semibold"
                  style={{
                    backgroundColor: 'var(--color-brand)',
                    color: 'var(--color-text-on-brand)',
                  }}
                >
                  <span>Ver publicación original</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
