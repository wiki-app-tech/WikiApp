'use client';

import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Folder,
  Globe,
  MapPin,
  Search,
} from 'lucide-react';
import type { Article, FeedSource } from '@/types';
import { cleanEditorialText } from '@/utils/tdfIntelligence';

interface TdfSourcesDirectoryProps {
  feeds: FeedSource[];
  articles: Article[];
  onFilterBySource?: (sourceName: string) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  general: 'Generales',
  noticias: 'Locales TDF',
  economia: 'Economía',
  deportes: 'Deportes',
  tecnologia: 'Tecnología',
  policial: 'Policiales',
  institucional: 'Institucional',
  turismo: 'Turismo',
  gremial: 'Gremiales',
  religion: 'Sociedad',
  otras: 'Otras',
};

function inferSourceCityGroup(feed: FeedSource): string {
  if (feed.scope === 'internacional') return 'Internacional';
  if (feed.scope === 'nacional') return 'Nacional (Argentina)';
  const hay = `${feed.name} ${feed.id} ${feed.url}`.toLowerCase();
  if (hay.includes('ushuaia') || hay.includes('findelmundo') || hay.includes('beagle')) {
    return 'Ushuaia';
  }
  if (hay.includes('rio-grande') || hay.includes('riogrande') || hay.includes('río grande') || hay.includes('airelibre') || hay.includes('sureno')) {
    return 'Río Grande';
  }
  if (hay.includes('tolhuin')) {
    return 'Tolhuin';
  }
  return 'Tierra del Fuego (Provincial)';
}

/**
 * Fase 4 #6: Directorio navegable de todas las fuentes incorporadas,
 * agrupado por ciudad/ámbito o por categoría.
 */
export default function TdfSourcesDirectory({
  feeds,
  articles,
  onFilterBySource,
}: TdfSourcesDirectoryProps) {
  const [groupBy, setGroupBy] = useState<'city' | 'category'>('city');
  const [query, setQuery] = useState('');

  const countsBySourceId = useMemo(() => {
    const map = new Map<string, number>();
    for (const art of articles) {
      map.set(art.sourceId, (map.get(art.sourceId) || 0) + 1);
    }
    return map;
  }, [articles]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const groups = new Map<string, FeedSource[]>();

    for (const feed of feeds) {
      const cleanName = cleanEditorialText(feed.name);
      if (q) {
        const hay = `${cleanName} ${feed.category} ${feed.scope} ${feed.url}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      const key =
        groupBy === 'city'
          ? inferSourceCityGroup(feed)
          : CATEGORY_LABELS[feed.category] || feed.category || 'Generales';

      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(feed);
    }

    const cityOrder = [
      'Ushuaia',
      'Río Grande',
      'Tolhuin',
      'Tierra del Fuego (Provincial)',
      'Nacional (Argentina)',
      'Internacional',
    ];

    return Array.from(groups.entries())
      .map(([label, list]) => ({
        label,
        items: [...list].sort((a, b) => a.name.localeCompare(b.name, 'es')),
      }))
      .sort((a, b) => {
        if (groupBy === 'city') {
          const iA = cityOrder.indexOf(a.label);
          const iB = cityOrder.indexOf(b.label);
          return (iA === -1 ? 99 : iA) - (iB === -1 ? 99 : iB);
        }
        return a.label.localeCompare(b.label, 'es');
      });
  }, [feeds, groupBy, query]);

  const totalVisible = grouped.reduce((acc, g) => acc + g.items.length, 0);

  return (
    <section className="space-y-5 pb-10">
      <header
        className="rounded-2xl border p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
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
            <BookOpen className="w-5 h-5" strokeWidth={1.5} />
          </span>
          <div>
            <h2
              className="text-[20px] font-bold leading-[1.35]"
              style={{ color: 'var(--color-text-primary)' }}
            >
              Directorio de Fuentes ({totalVisible})
            </h2>
            <p className="text-[12px]" style={{ color: 'var(--color-text-secondary)' }}>
              Todos los medios locales, nacionales, internacionales y cuentas oficiales incorporados en WikiApp TDF.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-xl border p-0.5"
            style={{
              backgroundColor: 'var(--color-surface-sunken)',
              borderColor: 'var(--color-border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => setGroupBy('city')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer"
              style={
                groupBy === 'city'
                  ? {
                      backgroundColor: 'var(--color-brand)',
                      color: 'var(--color-text-on-brand)',
                    }
                  : { color: 'var(--color-text-secondary)' }
              }
            >
              <MapPin className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Por ciudad / ámbito</span>
            </button>
            <button
              type="button"
              onClick={() => setGroupBy('category')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer"
              style={
                groupBy === 'category'
                  ? {
                      backgroundColor: 'var(--color-brand)',
                      color: 'var(--color-text-on-brand)',
                    }
                  : { color: 'var(--color-text-secondary)' }
              }
            >
              <Folder className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Por categoría</span>
            </button>
          </div>

          <div className="relative w-full sm:w-56">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
              strokeWidth={1.5}
              style={{ color: 'var(--color-text-secondary)' }}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar fuente..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl text-[12px] border focus:outline-none"
              style={{
                backgroundColor: 'var(--color-bg)',
                borderColor: 'var(--color-border-subtle)',
                color: 'var(--color-text-primary)',
              }}
            />
          </div>
        </div>
      </header>

      <div className="space-y-5">
        {grouped.map((group) => (
          <div key={group.label} className="space-y-2.5">
            <div
              className="flex items-center justify-between pb-1.5 border-b"
              style={{ borderColor: 'var(--color-border-subtle)' }}
            >
              <h3
                className="text-[16px] font-bold flex items-center gap-1.5"
                style={{ color: 'var(--color-brand)' }}
              >
                {groupBy === 'city' ? (
                  <MapPin className="w-4 h-4" strokeWidth={1.5} />
                ) : (
                  <Globe className="w-4 h-4" strokeWidth={1.5} />
                )}
                <span>{group.label}</span>
              </h3>
              <span
                className="text-[12px] font-semibold tabular-nums"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                {group.items.length} {group.items.length === 1 ? 'fuente' : 'fuentes'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {group.items.map((feed) => {
                const cleanName = cleanEditorialText(feed.name).replace(/[>»]+$/g, '').trim();
                const artCount = countsBySourceId.get(feed.id) || 0;
                const catLabel = CATEGORY_LABELS[feed.category] || feed.category || 'Generales';

                return (
                  <div
                    key={feed.id}
                    className="rounded-xl border p-3 flex items-center justify-between gap-2.5"
                    style={{
                      backgroundColor: 'var(--color-surface-elevated)',
                      borderColor: 'var(--color-border-subtle)',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onFilterBySource?.(cleanName)}
                        className="text-left text-[14px] font-semibold truncate block w-full hover:underline cursor-pointer"
                        style={{ color: 'var(--color-text-primary)' }}
                        title="Filtrar noticias de esta fuente"
                      >
                        {cleanName}
                      </button>
                      <p
                        className="text-[12px] tabular-nums"
                        style={{ color: 'var(--color-text-secondary)' }}
                      >
                        {catLabel} · {feed.type.toUpperCase()}
                        {artCount > 0 ? ` · ${artCount} notas` : ''}
                      </p>
                    </div>

                    <a
                      href={feed.originUrl || feed.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg shrink-0"
                      style={{
                        backgroundColor: 'var(--color-surface-sunken)',
                        color: 'var(--color-brand)',
                      }}
                      title={`Abrir ${cleanName}`}
                      aria-label={`Abrir ${cleanName}`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
