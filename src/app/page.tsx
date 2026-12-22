import DashboardShell from '@/components/DashboardShell';

// Prerender estático mínimo (<6 KB) para servir `/` en Cloudflare Workers Free Plan (<2 ms CPU, sin Error 1102).
// feeds.json y articles.json se cargan en el navegador directo desde Cloudflare Static Assets (0 ms CPU).
export const dynamic = 'force-static';

export default function Page() {
  return <DashboardShell />;
}
