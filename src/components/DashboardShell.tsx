'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import type { FeedSource } from '@/types';

const Dashboard = dynamic(() => import('./Dashboard'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0a0c10] text-slate-700 dark:text-slate-200 gap-4 p-6">
      <div className="w-10 h-10 rounded-full border-3 border-[#0f4c81] border-t-transparent animate-spin" />
      <div className="text-center">
        <p className="text-sm font-black uppercase tracking-widest text-[#0f4c81] dark:text-sky-400">
          WikiApp TDF
        </p>
        <p className="text-xs text-slate-500 mt-1">Cargando información al día...</p>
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
