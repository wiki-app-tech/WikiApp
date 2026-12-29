'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import type { FeedSource } from '@/types';

const Dashboard = dynamic(() => import('./Dashboard'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[var(--color-bg)] text-[var(--color-text-primary)] gap-4 p-6">
      <div className="w-10 h-10 rounded-full border-3 border-[var(--color-brand)] border-t-transparent animate-spin" />
      <div className="text-center">
        <p className="text-sm font-bold tracking-tight text-[var(--color-brand)]">
          WikiApp TDF — Información al día
        </p>
        <p className="text-xs text-[var(--color-text-secondary)] mt-1">Cargando estado de rutas, alertas y noticias...</p>
      </div>
    </div>
  ),
});

export default function DashboardShell() {
  const [feeds, setFeeds] = useState<FeedSource[]>([]);

  useEffect(() => {
    fetch('/data/feeds.json')
      .then((res) => (res.ok ? res.json() : []))
      .then((parsed) => {
        if (Array.isArray(parsed)) setFeeds(parsed);
      })
      .catch((err) => console.warn('Could not load static feeds.json:', err));
  }, []);

  return <Dashboard initialArticles={[]} feeds={feeds} />;
}
