export interface ShareArticleInput {
  title: string;
  description?: string;
  source?: string;
  pubDate?: string;
  link?: string;
}

/**
 * Devuelve el tiempo transcurrido en formato compacto estilo Inoreader:
 * "ahora", "12m", "45m", "3h", "2d", "2sem" o fecha corta.
 */
export function formatRelativeAge(isoString?: string, nowMs: number = Date.now()): string {
  if (!isoString) return 'ahora';
  const parsed = new Date(isoString).getTime();
  if (isNaN(parsed)) return 'reciente';

  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 60) return 'ahora';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;

  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h`;

  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 7) return `${diffDays}d`;

  if (diffDays < 30) {
    const weeks = Math.floor(diffDays / 7);
    return `${weeks}sem`;
  }

  try {
    return new Date(parsed).toLocaleDateString('es-AR', {
      day: '2-digit',
      month: 'short',
    });
  } catch {
    return `${diffDays}d`;
  }
}

function cleanShortExcerpt(raw?: string, maxLen = 155): string {
  if (!raw) return '';
  const stripped = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped || stripped.length < 18) return '';
  if (stripped.length <= maxLen) return stripped;
  return `${stripped.slice(0, maxLen).replace(/\s+\S*$/, '')}…`;
}

function formatReadableAgeLabel(pubDate?: string): string {
  const rel = formatRelativeAge(pubDate);
  if (rel === 'ahora' || rel === 'reciente') return 'Recién publicado';
  if (/^\d+(m|h|d|sem)$/.test(rel)) return `Hace ${rel}`;
  return rel;
}

/**
 * Compartir optimizado en WhatsApp:
 * Titular destacado, bajada breve, fuente + tiempo y enlace limpio para vista previa.
 */
export function shareArticleToWhatsApp(input: ShareArticleInput): void {
  const title = (input.title || '').trim();
  const excerpt = cleanShortExcerpt(input.description, 150);
  const source = (input.source || 'WikiApp TDF').trim();
  const ageLabel = formatReadableAgeLabel(input.pubDate);
  const link = (input.link || '').trim();

  const lines: string[] = [`📰 *${title}*`];
  if (excerpt && excerpt.toLowerCase() !== title.toLowerCase()) {
    lines.push('', excerpt);
  }
  lines.push('', `🗞️ ${source} · 🕒 ${ageLabel}`);
  if (link) {
    lines.push(`🔗 ${link}`);
  }

  const text = lines.join('\n');
  if (typeof window !== 'undefined') {
    window.open(
      `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  }
}

/**
 * Compartir optimizado en Telegram (texto conciso + enlace para vista previa).
 */
export function shareArticleToTelegram(input: ShareArticleInput): void {
  const title = (input.title || '').trim();
  const source = (input.source || 'WikiApp TDF').trim();
  const ageLabel = formatReadableAgeLabel(input.pubDate);
  const link = (input.link || '').trim();

  const text = [`📰 *${title}*`, `🗞️ ${source} · 🕒 ${ageLabel}`].join('\n');
  if (typeof window !== 'undefined') {
    const shareUrl = link
      ? `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`
      : `https://t.me/share/url?url=&text=${encodeURIComponent(text)}`;
    window.open(shareUrl, '_blank', 'noopener,noreferrer');
  }
}

/**
 * Compartir optimizado para Instagram:
 * Arma copy editorial listo para publicación/historia/DM.
 * En móviles compatibles abre el menú nativo (para elegir Instagram directo);
 * en escritorio copia el texto listo al portapapeles.
 */
export async function shareArticleToInstagram(
  input: ShareArticleInput
): Promise<'shared' | 'copied' | 'failed'> {
  const title = (input.title || '').trim();
  const excerpt = cleanShortExcerpt(input.description, 175);
  const source = (input.source || 'WikiApp TDF').trim();
  const ageLabel = formatReadableAgeLabel(input.pubDate);
  const link = (input.link || '').trim();

  const lines: string[] = [`📰 ${title}`];
  if (excerpt && excerpt.toLowerCase() !== title.toLowerCase()) {
    lines.push('', excerpt);
  }
  lines.push('', `🗞️ Fuente: ${source} (${ageLabel})`);
  if (link) {
    lines.push(`🔗 ${link}`);
  }
  lines.push('', '#Noticias #TierraDelFuego #WikiAppTDF');

  const caption = lines.join('\n');

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title,
        text: caption,
        url: link || undefined,
      });
      return 'shared';
    } catch {
      // Si el usuario cancela o falla el share nativo, copiamos al portapapeles
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(caption);
      return 'copied';
    } catch {
      // Fallback abajo
    }
  }

  return 'failed';
}
