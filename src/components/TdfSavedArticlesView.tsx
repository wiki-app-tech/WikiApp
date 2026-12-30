'use client';

import React, { useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  Folder,
  Trash2,
} from 'lucide-react';
import type { Article } from '@/types';
import type { SavedArticle } from '@/hooks/useSavedArticles';
import type { UserFolder } from '@/hooks/useUserFolders';
import { cleanEditorialText, toSentenceCaseTitle } from '@/utils/tdfIntelligence';
import { formatIssuedDateTime } from './TdfThreeTierFeed';

interface TdfSavedArticlesViewProps {
  savedArticles: SavedArticle[];
  folders: UserFolder[];
  getFoldersForArticle: (articleId: string) => string[];
  onToggleArticleInFolder: (folderId: string, articleId: string) => void;
  onUnsave: (articleId: string) => void;
  onSelectArticle: (article: Article) => void;
}

/**
 * Fase 4 #3: Vista "Guardar / Leer más tarde" con contador de pendientes y asignación a carpetas.
 */
export default function TdfSavedArticlesView({
  savedArticles,
  folders,
  getFoldersForArticle,
  onToggleArticleInFolder,
  onUnsave,
  onSelectArticle,
}: TdfSavedArticlesViewProps) {
  const [selectedFolderId, setSelectedFolderId] = useState<string>('all');

  const visibleSaved =
    selectedFolderId === 'all'
      ? savedArticles
      : savedArticles.filter((art) => {
          const folder = folders.find((f) => f.id === selectedFolderId);
          return folder ? folder.articleIds.includes(art.id) : true;
        });

  return (
    <section className="space-y-5 pb-10">
      <header
        className="rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{
          backgroundColor: 'var(--color-surface-elevated)',
          borderColor: 'var(--color-border-subtle)',
        }}
      >
        <div className="flex items-center gap-3">
          <span
            className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-brand)',
            }}
          >
            <Bookmark className="w-5 h-5" strokeWidth={1.5} />
          </span>
          <div>
            <h2
              className="text-[20px] font-bold leading-[1.35]"
              style={{ color: 'var(--color-text-primary)' }}
            >
              Leer más tarde ({savedArticles.length})
            </h2>
            <p className="text-[12px]" style={{ color: 'var(--color-text-secondary)' }}>
              Notas guardadas localmente para retomar cuando quieras y organizar en tus carpetas.
            </p>
          </div>
        </div>

        {folders.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
            <button
              type="button"
              onClick={() => setSelectedFolderId('all')}
              className="px-3 py-1.5 rounded-lg text-[12px] font-semibold border cursor-pointer shrink-0"
              style={
                selectedFolderId === 'all'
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
              Todas ({savedArticles.length})
            </button>
            {folders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => setSelectedFolderId(folder.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] font-semibold border cursor-pointer shrink-0"
                style={
                  selectedFolderId === folder.id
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
                <Folder className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>{folder.name}</span>
              </button>
            ))}
          </div>
        )}
      </header>

      {visibleSaved.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed p-10 text-center space-y-2"
          style={{
            backgroundColor: 'var(--color-surface-elevated)',
            borderColor: 'var(--color-border-subtle)',
          }}
        >
          <Bookmark
            className="w-8 h-8 mx-auto opacity-60"
            strokeWidth={1.5}
            style={{ color: 'var(--color-text-secondary)' }}
          />
          <h3 className="text-[16px] font-bold" style={{ color: 'var(--color-text-primary)' }}>
            No tenés notas pendientes guardadas
          </h3>
          <p className="text-[14px]" style={{ color: 'var(--color-text-secondary)' }}>
            Tocá el ícono de marcador en cualquier noticia para sumarla a tu lista de lectura.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleSaved.map((art) => {
            const assignedFolders = getFoldersForArticle(art.id);
            return (
              <article
                key={art.id}
                onClick={() => onSelectArticle(art)}
                className="rounded-xl border p-4 flex flex-col gap-3 cursor-pointer hover:border-[var(--color-accent)] transition-colors"
                style={{
                  backgroundColor: 'var(--color-surface-elevated)',
                  borderColor: 'var(--color-border-subtle)',
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3
                      className="text-[16px] font-bold leading-[1.4]"
                      style={{ color: 'var(--color-text-primary)' }}
                    >
                      {toSentenceCaseTitle(art.title)}
                    </h3>
                    {art.description && (
                      <p
                        className="text-[14px] leading-[1.45] line-clamp-2"
                        style={{ color: 'var(--color-text-secondary)' }}
                      >
                        {cleanEditorialText(art.description)}
                      </p>
                    )}
                    <p
                      className="text-[12px] tabular-nums"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      {art.sourceName || 'Medio TDF'} · {formatIssuedDateTime(art.pubDate)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {art.link && (
                      <a
                        href={art.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="p-2 rounded-lg"
                        style={{
                          backgroundColor: 'var(--color-surface-sunken)',
                          color: 'var(--color-brand)',
                        }}
                        title="Abrir nota original"
                      >
                        <ExternalLink className="w-4 h-4" strokeWidth={1.5} />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUnsave(art.id);
                      }}
                      className="p-2 rounded-lg cursor-pointer"
                      style={{
                        backgroundColor: 'var(--color-surface-sunken)',
                        color: 'var(--color-alert-critical)',
                      }}
                      title="Quitar de Leer más tarde"
                      aria-label="Quitar de Leer más tarde"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>

                {/* Etiquetado rápido en carpetas personalizadas */}
                {folders.length > 0 && (
                  <div
                    className="flex flex-wrap items-center gap-1.5 pt-2 border-t"
                    style={{ borderColor: 'var(--color-border-subtle)' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span
                      className="text-[12px] font-semibold mr-1"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      Carpetas:
                    </span>
                    {folders.map((folder) => {
                      const active = assignedFolders.includes(folder.id);
                      return (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => onToggleArticleInFolder(folder.id, art.id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[12px] font-semibold border cursor-pointer"
                          style={
                            active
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
                          <Folder className="w-3 h-3" strokeWidth={1.5} />
                          <span>{folder.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
