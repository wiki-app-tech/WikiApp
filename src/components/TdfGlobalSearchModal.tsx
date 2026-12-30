'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Bookmark,
  BookmarkCheck,
  Clock,
  ExternalLink,
  Search,
  X,
} from 'lucide-react';
import type { Article, FeedSource } from '@/types';
import {
  ARTICLE_ARCHIVE_DAYS,
  cleanEditorialText,
  toSentenceCaseTitle,
} from '@/utils/tdfIntelligence';
import { formatIssuedDateTime } from './TdfThreeTierFeed';

interface TdfGlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  allArticles: Article[];
  feedsMap: Map<string, FeedSource>;
  initialQuery?: string;
  onSelectArticle: (article: Article) => void;
  isArticleSaved: (id: string) => boolean;
  onToggleSave: (article: Article) => void;
}

const MAX_RESULTS = 40;

/**
 * Fase 4 #2: Búsqueda global por palabra clave sobre TODO el histórico de notas
 * (incluyendo notas archivadas con más de 30 días).
 */
export default function TdfGlobalSearchModal({
  isOpen,
  onClose,
  allArticles,
  feedsMap,
  initialQuery = '',
  onSelectArticle,
  isArticleSaved,
  onToggleSave,
}: TdfGlobalSearchModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [scope, setScope] = useState<'all' | 'provincial' | 'nacional' | 'internacional'>('all');
  const [includeArchived, setIncludeArchived] = useState<boolean>(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      if (initialQuery) setQuery(initialQuery);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen, initialQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const { results, totalMatches } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = Date.now();
    const maxActiveAgeMs = ARTICLE_ARCHIVE_DAYS * 24 * 60 * 60 * 1000;

    const matched: Array<{ article: Article; isArchived: boolean; sourceName: string }> = [];

    for (const art of allArticles) {
      const feed = feedsMap.get(art.sourceId);
      const artScope = feed?.scope || art.sourceScope || 'nacional';
      if (scope !== 'all' && artScope !== scope) continue;

      const pubMs = new Date(art.pubDate).getTime();
      const isArchived = !Number.isNaN(pubMs) && now - pubMs > maxActiveAgeMs;
      if (!includeArchived && isArchived) continue;

      const sourceName = feed?.name || art.sourceName || 'Medio';
      if (q) {
        const hay = cleanEditorialText(
          `${art.title} ${art.description || ''} ${sourceName}`
        ).toLowerCase();
        if (!hay.includes(q)) continue;
      }

      matched.push({ article: art, isArchived, sourceName });
    }

    matched.sort((a, b) => {
      const tA = new Date(a.article.pubDate).getTime() || 0;
      const tB = new Date(b.article.pubDate).getTime() || 0;
      return tB - tA;
    });

    return {
      results: matched.slice(0, MAX_RESULTS),
      totalMatches: matched.length,
    };
  }, [allArticles, feedsMap, query, scope, includeArchived]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-start justify-center p-3 sm:p-6 pt-10 sm:pt-16 bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Búsqueda global en todo el histórico de notas"
    >
      <div className="fixed inset-0" onClick={onClose} />

      <div
        className="relative z-10 w-full max-w-3xl max-h-[82vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden"
        style={{
          backgroundColor: 'var(--color-surface-elevated)',
          borderColor: 'var(--color-border-subtle)',
        }}
      >
        {/* Buscador principal */}
        <div
          className="px-4 py-3.5 border-b space-y-3"
          style={{ borderColor: 'var(--color-border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <Search
              className="w-5 h-5 shrink-0"
              strokeWidth={1.5}
              style={{ color: 'var(--color-brand)' }}
            />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por palabra clave en todo el histórico (títulos, texto, fuentes)..."
              className="flex-1 bg-transparent text-[16px] focus:outline-none"
              style={{ color: 'var(--color-text-primary)' }}
            />
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface-sunken)',
                color: 'var(--color-text-secondary)',
              }}
              aria-label="Cerrar búsqueda global"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
              {(
                [
                  { id: 'all', label: 'Todo' },
                  { id: 'provincial', label: 'TDF' },
                  { id: 'nacional', label: 'Nacional' },
                  { id: 'internacional', label: 'Internacional' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setScope(s.id)}
                  className="px-2.5 py-1 rounded-lg font-semibold border cursor-pointer"
                  style={
                    scope === s.id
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
                  {s.label}
                </button>
              ))}
            </div>

            <label
              className="inline-flex items-center gap-1.5 font-semibold cursor-pointer"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />
              <Archive className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Incluir archivadas (&gt;30 días)</span>
            </label>
          </div>
        </div>

        {/* Lista de resultados */}
        <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: 'var(--color-border-subtle)' }}>
          {results.length === 0 ? (
            <div
              className="p-10 text-center text-[14px]"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              No se encontraron notas para &ldquo;{query}&rdquo; en el histórico disponible ({allArticles.length} notas indexadas).
            </div>
          ) : (
            results.map(({ article, isArchived, sourceName }) => {
              const saved = isArticleSaved(article.id);
              const title = toSentenceCaseTitle(article.title);
              return (
                <div
                  key={`global-${article.id}`}
                  onClick={() => {
                    onSelectArticle(article);
                    onClose();
                  }}
                  className="px-4 py-3 flex items-start justify-between gap-3 cursor-pointer hover:bg-[var(--color-surface-sunken)] transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3
                      className="text-[14px] font-semibold leading-[1.4] line-clamp-2"
                      style={{ color: 'var(--color-text-primary)' }}
                    >
                      {title}
                    </h3>
                    <div
                      className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] tabular-nums"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      <span className="font-semibold">{sourceName}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" strokeWidth={1.5} />
                        {formatIssuedDateTime(article.pubDate)}
                      </span>
                      {isArchived && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded font-semibold"
                          style={{
                            backgroundColor: 'var(--color-surface-sunken)',
                            color: 'var(--color-text-secondary)',
                          }}
                        >
                          <Archive className="w-3 h-3" strokeWidth={1.5} />
                          Histórico
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSave(article);
                      }}
                      className="p-1.5 rounded-lg cursor-pointer"
                      style={{
                        color: saved ? 'var(--color-brand)' : 'var(--color-text-secondary)',
                      }}
                      title={saved ? 'Quitar de Leer más tarde' : 'Guardar para leer más tarde'}
                      aria-label={saved ? 'Quitar de guardadas' : 'Guardar'}
                    >
                      {saved ? (
                        <BookmarkCheck className="w-4 h-4" strokeWidth={1.5} />
                      ) : (
                        <Bookmark className="w-4 h-4" strokeWidth={1.5} />
                      )}
                    </button>
                    {article.link && (
                      <a
                        href={article.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="p-1.5 rounded-lg"
                        style={{ color: 'var(--color-text-secondary)' }}
                        aria-label="Abrir fuente original"
                      >
                        <ExternalLink className="w-4 h-4" strokeWidth={1.5} />
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pie con resumen de cobertura */}
        <div
          className="px-4 py-2.5 border-t flex items-center justify-between text-[12px] tabular-nums"
          style={{
            backgroundColor: 'var(--color-surface-sunken)',
            borderColor: 'var(--color-border-subtle)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <span>
            {totalMatches} {totalMatches === 1 ? 'resultado' : 'resultados'} en {allArticles.length}{' '}
            notas del histórico
          </span>
          <span>Esc para cerrar · Ctrl+K para abrir</span>
        </div>
      </div>
    </div>
  );
}
