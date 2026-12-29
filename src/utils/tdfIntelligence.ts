import type { Article, FeedSource } from '@/types';
import type { SmnAlert } from '@/app/api/alerts/route';
import type { UnifiedRoadSegment } from '@/app/api/roads/route';

export type TdfCity = 'all' | 'ushuaia' | 'rio_grande' | 'tolhuin';
export type AlertSeverity = 'critical' | 'warning' | 'info';
export type AlertType = 'wind' | 'road_cut' | 'road_caution' | 'weather' | 'general';

export interface AlertTtlPolicy {
  mode: 'hours' | 'until_update';
  hours: number | null;
  label: string;
}

/**
 * Configuración centralizada y editable de TTL por tipo de alerta.
 * - wind / weather: vencen automáticamente a las 6 horas (o fecha oficial SMN si existe).
 * - road_cut: permanecen vigentes hasta nueva actualización oficial del organismo emisor.
 * - road_caution: 12 horas.
 * - general: 8 horas.
 */
export const ALERT_TTL_CONFIG: Record<AlertType, AlertTtlPolicy> = {
  wind: { mode: 'hours', hours: 6, label: 'TTL 6 h' },
  road_cut: { mode: 'until_update', hours: null, label: 'Hasta nueva actualización' },
  road_caution: { mode: 'hours', hours: 12, label: 'TTL 12 h' },
  weather: { mode: 'hours', hours: 6, label: 'TTL 6 h' },
  general: { mode: 'hours', hours: 8, label: 'TTL 8 h' },
};

export interface TdfAlertItem {
  id: string;
  title: string;
  description: string;
  severity: AlertSeverity;
  city: 'ushuaia' | 'rio_grande' | 'tolhuin' | 'all';
  issuer:
    | 'Defensa Civil TDF'
    | 'Defensa Civil Ushuaia'
    | 'Vialidad Nacional'
    | 'Vialidad Provincial'
    | 'SMN Oficial';
  syncedAt: string;
  createdAtMs: number;
  ttlMode: 'hours' | 'until_update';
  ttlHours: number | null;
  ttlLabel: string;
  /** null cuando ttlMode === 'until_update' (no expira por reloj hasta cierre de la fuente) */
  expiresAtMs: number | null;
  type: AlertType;
  /** Las alertas críticas no son descartables por el usuario hasta que la fuente las cierre */
  isDismissible: boolean;
  editorialConfirmed: boolean;
  isMockTodo?: boolean;
  link?: string;
}

export interface DeduplicatedArticle extends Article {
  groupedSources: string[];
  detectedCity: 'ushuaia' | 'rio_grande' | 'tolhuin';
  cleanTitle: string;
  cleanDescription: string;
  alertCandidate?: {
    severity: AlertSeverity;
    issuer: TdfAlertItem['issuer'];
    ttlHours: number | null;
  };
}

export const CITY_LABELS: Record<TdfCity, string> = {
  all: 'Toda TDF',
  ushuaia: 'Ushuaia',
  rio_grande: 'Río Grande',
  tolhuin: 'Tolhuin',
};

export function formatHourAr(dateInput: Date | string | number): string {
  try {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return 'En vivo';
    return (
      d.toLocaleTimeString('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }) + ' hs'
    );
  } catch {
    return 'En vivo';
  }
}

export function formatRemainingTtl(alert: TdfAlertItem, nowMs: number = Date.now()): string {
  if (alert.ttlMode === 'until_update' || alert.expiresAtMs === null) {
    return 'Hasta nueva actualización';
  }
  const diffMs = alert.expiresAtMs - nowMs;
  if (diffMs <= 0) return 'Vencida';
  const totalMins = Math.ceil(diffMs / 60000);
  if (totalMins < 60) return `Vence en ${totalMins} min`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `Vence en ${hrs}h ${mins}m` : `Vence en ${hrs}h`;
}

/**
 * Elimina etiquetas HTML, decodifica entidades HTML y limpia hashtags sueltos
 */
export function cleanEditorialText(raw: string = ''): string {
  return raw
    .replace(/<[^>]*>?/gm, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&gt;/gi, '')
    .replace(/&lt;/gi, '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#8211;|&#8212;/g, '—')
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/#[a-zA-Z0-9_áéíóúÁÉÍÓÚñÑ]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Convierte títulos en MAYÚSCULAS GRITADAS a mayúscula de sentencia (Sentence case)
 */
export function toSentenceCaseTitle(raw: string = ''): string {
  const cleaned = cleanEditorialText(raw);
  if (!cleaned) return '';
  const upperCount = (cleaned.match(/[A-ZÁÉÍÓÚÑ]/g) || []).length;
  const alphaCount = (cleaned.match(/[a-zA-ZáéíóúÁÉÍÓÚñÑ]/g) || []).length;
  if (alphaCount > 8 && upperCount / alphaCount > 0.65) {
    const lower = cleaned.toLowerCase();
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Genera una huella de texto (fingerprint) normalizada para fusionar notas duplicadas
 */
export function computeTextFingerprint(title: string, description: string = ''): string {
  const stopWords = new Set([
    'de', 'la', 'el', 'en', 'y', 'a', 'los', 'del', 'se', 'las', 'por', 'un',
    'para', 'con', 'no', 'una', 'su', 'al', 'lo', 'como', 'mas', 'pero', 'sus',
    'le', 'ya', 'o', 'fue', 'este', 'ha', 'si', 'porque', 'esta', 'son', 'entre',
    'tdf', 'tierra', 'fuego', 'hoy', 'noticia', 'noticias', 'informate'
  ]);

  const normalized = cleanEditorialText(`${title} ${description ? '' : ''}`)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ');

  const tokens = normalized
    .split(/\s+/)
    .filter((w) => w.length > 3 && !stopWords.has(w))
    .slice(0, 8);

  if (tokens.length < 3) {
    return normalized.replace(/\s+/g, '').slice(0, 42);
  }
  return tokens.join('-');
}

/**
 * Detecta a qué ciudad de Tierra del Fuego corresponde una nota o alerta
 */
export function detectTdfCity(
  title: string,
  description: string = '',
  sourceName: string = '',
  sourceId: string = ''
): 'ushuaia' | 'rio_grande' | 'tolhuin' {
  const hay = `${title} ${description} ${sourceName} ${sourceId}`.toLowerCase();

  if (
    hay.includes('tolhuin') ||
    hay.includes('corazón de la isla') ||
    hay.includes('corazon de la isla') ||
    hay.includes('fagnano') ||
    hay.includes('khami')
  ) {
    return 'tolhuin';
  }

  if (
    hay.includes('río grande') ||
    hay.includes('rio grande') ||
    hay.includes('san sebastián') ||
    hay.includes('san sebastian') ||
    hay.includes('margen sur') ||
    hay.includes('chacabuco') ||
    hay.includes('cabo domingo')
  ) {
    return 'rio_grande';
  }

  return 'ushuaia';
}

/**
 * Detecta ciudad fueguina a partir de coordenadas GPS del navegador.
 * Retorna null si las coordenadas están fuera de Tierra del Fuego.
 */
export function detectCityFromCoords(lat: number, lon: number): 'ushuaia' | 'rio_grande' | 'tolhuin' | null {
  // Bounding box amplio de Tierra del Fuego
  if (lat > -52.2 || lat < -56.2 || lon > -63.0 || lon < -71.0) {
    return null;
  }
  if (lat > -54.15) return 'rio_grande';
  if (lat >= -54.65) return 'tolhuin';
  return 'ushuaia';
}

/**
 * Detecta organismo oficial emisor para trazabilidad de alertas
 */
export function detectOfficialIssuer(text: string, sourceName: string = ''): TdfAlertItem['issuer'] {
  const hay = `${text} ${sourceName}`.toLowerCase();
  if (hay.includes('servicio meteorológico') || hay.includes('smn')) {
    return 'SMN Oficial';
  }
  if (hay.includes('defensa civil ushuaia') || (hay.includes('defensa civil') && hay.includes('ushuaia'))) {
    return 'Defensa Civil Ushuaia';
  }
  if (hay.includes('defensa civil')) {
    return 'Defensa Civil TDF';
  }
  if (hay.includes('vialidad nacional')) {
    return 'Vialidad Nacional';
  }
  if (hay.includes('vialidad provincial') || hay.includes('dpv') || hay.includes('vialidad')) {
    return 'Vialidad Provincial';
  }
  return 'Defensa Civil TDF';
}

/**
 * Clasifica un artículo entrante en alerta si cumple reglas de palabras clave.
 * Aplica TTL configurable según tipo (viento 6h, corte de ruta hasta actualización, etc.).
 */
export function classifyIncomingAlert(
  article: Article,
  sourceName: string = '',
  ttlOverrides?: Partial<Record<AlertType, AlertTtlPolicy>>
): TdfAlertItem | null {
  const fullText = `${article.title} ${article.description || ''}`;
  const lower = fullText.toLowerCase();

  const pubMs = new Date(article.pubDate).getTime() || Date.now();
  const policies = { ...ALERT_TTL_CONFIG, ...ttlOverrides };

  // Nivel Crítico (rojo)
  const isRoadCut =
    lower.includes('corte total') ||
    lower.includes('corte de ruta') ||
    lower.includes('ruta cortada') ||
    lower.includes('intransitable') ||
    lower.includes('cierre total');

  const isCritical =
    isRoadCut ||
    lower.includes('alerta roja') ||
    lower.includes('alerta meteorológica roja') ||
    (lower.includes('ráfagas') &&
      (lower.includes('90') || lower.includes('100') || lower.includes('110'))) ||
    lower.includes('evacuación');

  // Nivel Precaución (ámbar)
  const isWarning =
    lower.includes('extrema precaución') ||
    lower.includes('cubiertas de invierno') ||
    lower.includes('portación obligatoria') ||
    lower.includes('uso obligatorio') ||
    lower.includes('calzada con hielo') ||
    lower.includes('escarcha') ||
    lower.includes('alerta amarilla') ||
    lower.includes('alerta naranja') ||
    lower.includes('viento fuerte') ||
    (lower.includes('ruta 3') && lower.includes('precaución'));

  // Nivel Informativo (verde azulado)
  const isInfo =
    lower.includes('aviso preventivo') ||
    lower.includes('aviso de defensa civil') ||
    lower.includes('defensa civil informa') ||
    lower.includes('operativo vial') ||
    lower.includes('desvío programado');

  if (!isCritical && !isWarning && !isInfo) {
    return null;
  }

  const isWind =
    lower.includes('viento') ||
    lower.includes('ráfaga') ||
    lower.includes('temporal');

  const type: AlertType = isRoadCut
    ? 'road_cut'
    : isWind
    ? 'wind'
    : isWarning && (lower.includes('ruta') || lower.includes('calzada') || lower.includes('garibaldi'))
    ? 'road_caution'
    : isCritical || isWarning
    ? 'weather'
    : 'general';

  const policy = policies[type];
  const severity: AlertSeverity = isCritical ? 'critical' : isWarning ? 'warning' : 'info';

  // Los cortes de ruta de feeds se consideran vigentes hasta nueva actualización (con salvaguarda de 48h en noticias RSS viejas)
  const expiresAtMs =
    policy.mode === 'until_update' || policy.hours === null
      ? null
      : pubMs + policy.hours * 3600 * 1000;

  // Evitar resucitar noticias RSS de hace semanas como cortes activos
  if (policy.mode === 'until_update' && Date.now() - pubMs > 48 * 3600 * 1000) {
    return null;
  }

  const city = detectTdfCity(article.title, article.description, sourceName, article.sourceId);
  const issuer = detectOfficialIssuer(fullText, sourceName);

  return {
    id: `rss-alert-${article.id}`,
    title: toSentenceCaseTitle(article.title),
    description: cleanEditorialText(article.description || article.title),
    severity,
    city,
    issuer,
    syncedAt: formatHourAr(pubMs),
    createdAtMs: pubMs,
    ttlMode: policy.mode,
    ttlHours: policy.hours,
    ttlLabel: policy.label,
    expiresAtMs,
    type,
    isDismissible: severity !== 'critical',
    editorialConfirmed: true,
    link: article.link,
  };
}

/**
 * Convierte alertas reales del Sistema de Alerta Temprana (SMN /api/alerts) al modelo TdfAlertItem
 */
export function mapSmnAlertsToTdfAlerts(
  smnAlerts: SmnAlert[],
  syncedAtIso?: string
): TdfAlertItem[] {
  const syncLabel = formatHourAr(syncedAtIso || Date.now());
  const out: TdfAlertItem[] = [];

  for (const smn of smnAlerts) {
    if (!smn.isTdf) continue;

    const severity: AlertSeverity =
      smn.level === 'rojo' || smn.level === 'naranja'
        ? 'critical'
        : smn.level === 'amarillo'
        ? 'warning'
        : 'info';

    const textLower = `${smn.event} ${smn.headline} ${smn.description}`.toLowerCase();
    const type: AlertType = textLower.includes('viento') ? 'wind' : 'weather';
    const policy = ALERT_TTL_CONFIG[type];

    const onsetMs = smn.onset ? Date.parse(smn.onset) : Date.now();
    const createdAtMs = Number.isNaN(onsetMs) ? Date.now() : onsetMs;

    const smnExpiresMs = smn.expires ? Date.parse(smn.expires) : NaN;
    const expiresAtMs = !Number.isNaN(smnExpiresMs)
      ? smnExpiresMs
      : createdAtMs + (policy.hours || 6) * 3600 * 1000;

    let city: TdfAlertItem['city'] = 'all';
    if (smn.tdfCities.length === 1) {
      const c = smn.tdfCities[0];
      city = c === 'riogrande' ? 'rio_grande' : c === 'tolhuin' ? 'tolhuin' : 'ushuaia';
    }

    out.push({
      id: `smn-${smn.id}`,
      title: toSentenceCaseTitle(`${smn.levelLabel}: ${smn.event} en ${smn.areaDesc || 'Tierra del Fuego'}`),
      description: cleanEditorialText(smn.description || smn.instruction || smn.headline),
      severity,
      city,
      issuer: 'SMN Oficial',
      syncedAt: syncLabel,
      createdAtMs,
      ttlMode: 'hours',
      ttlHours: policy.hours,
      ttlLabel: policy.label,
      expiresAtMs,
      type,
      isDismissible: severity !== 'critical',
      editorialConfirmed: true,
      link: 'https://www.smn.gob.ar/alertas',
    });
  }

  return out;
}

/**
 * Convierte segmentos del endpoint unificado /api/roads con incidentes viales en alertas
 * trazables (sin duplicar partes viales hardcodeados).
 */
export function mapRoadsToTdfAlerts(
  segments: UnifiedRoadSegment[],
  syncedAtIso?: string
): TdfAlertItem[] {
  const syncLabel = formatHourAr(syncedAtIso || Date.now());
  const now = Date.now();
  const out: TdfAlertItem[] = [];

  for (const seg of segments) {
    if (seg.severity === 'ok') continue;

    const isCut = seg.severity === 'critical';
    const type: AlertType = isCut ? 'road_cut' : 'road_caution';
    const policy = ALERT_TTL_CONFIG[type];
    const city: TdfAlertItem['city'] = seg.cities.length === 1 ? seg.cities[0] : 'all';

    out.push({
      id: `road-${seg.id}`,
      title: toSentenceCaseTitle(`${seg.routeName} (${seg.segment}): ${seg.status}`),
      description: cleanEditorialText(seg.details),
      severity: seg.severity,
      city,
      issuer: seg.issuer,
      syncedAt: formatHourAr(seg.syncedAt || syncedAtIso || now),
      createdAtMs: now,
      ttlMode: policy.mode,
      ttlHours: policy.hours,
      ttlLabel: policy.label,
      expiresAtMs: policy.mode === 'until_update' || policy.hours === null ? null : now + policy.hours * 3600 * 1000,
      type,
      isDismissible: !isCut,
      editorialConfirmed: true,
      isMockTodo: seg.isMockTodo,
      link: seg.officialUrl,
    });
  }

  return out;
}

/**
 * Separa alertas activas de alertas archivadas automáticamente por vencimiento de TTL.
 */
export function partitionAlertsByTtl(
  alerts: TdfAlertItem[],
  nowMs: number = Date.now()
): { active: TdfAlertItem[]; archived: TdfAlertItem[] } {
  const active: TdfAlertItem[] = [];
  const archived: TdfAlertItem[] = [];

  for (const alert of alerts) {
    if (alert.ttlMode === 'until_update' || alert.expiresAtMs === null) {
      active.push(alert);
    } else if (alert.expiresAtMs > nowMs) {
      active.push(alert);
    } else {
      archived.push(alert);
    }
  }

  const severityOrder: Record<AlertSeverity, number> = { critical: 0, warning: 1, info: 2 };
  active.sort((a, b) => {
    if (severityOrder[a.severity] !== severityOrder[b.severity]) {
      return severityOrder[a.severity] - severityOrder[b.severity];
    }
    return b.createdAtMs - a.createdAtMs;
  });

  return { active, archived };
}

/**
 * Filtra alertas por ciudad seleccionada (o devuelve todas si city === 'all')
 */
export function filterAlertsByCity(alerts: TdfAlertItem[], city: TdfCity): TdfAlertItem[] {
  if (city === 'all') return alerts;
  return alerts.filter((a) => a.city === city || a.city === 'all');
}

/**
 * Filtra tramos de ruta por ciudad seleccionada
 */
export function filterRoadsByCity(
  segments: UnifiedRoadSegment[],
  city: TdfCity
): UnifiedRoadSegment[] {
  if (city === 'all') return segments;
  return segments.filter((s) => s.cities.includes(city) || s.cities.includes('all'));
}

/**
 * Consolida y deduplica alertas provenientes de SMN, feeds RSS y módulo unificado de rutas
 */
export function collectUnifiedTdfAlerts(params: {
  articles: Article[];
  feedsMap: Map<string, FeedSource>;
  smnAlerts: SmnAlert[];
  roadSegments: UnifiedRoadSegment[];
  syncedAtIso?: string;
}): TdfAlertItem[] {
  const { articles, feedsMap, smnAlerts, roadSegments, syncedAtIso } = params;

  const fromSmn = mapSmnAlertsToTdfAlerts(smnAlerts, syncedAtIso);
  const fromRoads = mapRoadsToTdfAlerts(roadSegments, syncedAtIso);
  const fromRss: TdfAlertItem[] = [];

  for (const art of articles) {
    const sourceName = feedsMap.get(art.sourceId)?.name || art.sourceName || 'Fuente Oficial';
    const classified = classifyIncomingAlert(art, sourceName);
    if (classified) {
      fromRss.push(classified);
    }
  }

  const combined = [...fromSmn, ...fromRoads, ...fromRss];
  const seen = new Set<string>();
  return combined.filter((item) => {
    const fp = `${item.severity}-${computeTextFingerprint(item.title)}`;
    if (seen.has(fp)) return false;
    seen.add(fp);
    return true;
  });
}

/**
 * Helper retrocompatible para llamadas existentes
 */
export function getActiveTdfAlerts(
  articles: Article[],
  feedsMap: Map<string, FeedSource>,
  selectedCity: TdfCity,
  _syncTimeLabel?: string,
  smnAlerts: SmnAlert[] = [],
  roadSegments: UnifiedRoadSegment[] = [],
  nowMs: number = Date.now()
): TdfAlertItem[] {
  const all = collectUnifiedTdfAlerts({ articles, feedsMap, smnAlerts, roadSegments });
  const { active } = partitionAlertsByTtl(all, nowMs);
  return filterAlertsByCity(active, selectedCity);
}

/**
 * Procesa el feed de artículos:
 * 1. Archiva automáticamente notas de más de 30 días.
 * 2. Deduplica notas repetidas por distintas fuentes y agrupa sus nombres en `groupedSources`.
 * 3. Limpia hashtags sueltos y detecta la ciudad fueguina correspondiente.
 */
export function deduplicateAndEnrichArticles(
  articles: Article[],
  feedsMap: Map<string, FeedSource>
): DeduplicatedArticle[] {
  const now = Date.now();
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

  const byFingerprint = new Map<string, DeduplicatedArticle>();

  for (const article of articles) {
    const pubMs = new Date(article.pubDate).getTime();
    if (!isNaN(pubMs) && now - pubMs > THIRTY_DAYS_MS) {
      continue;
    }

    const feed = feedsMap.get(article.sourceId);
    const rawSourceName = feed?.name || article.sourceName || 'Medio TDF';
    const sourceName = cleanEditorialText(rawSourceName).replace(/[>»]+$/g, '').trim() || 'Medio TDF';
    const fp = computeTextFingerprint(article.title, article.description);

    if (byFingerprint.has(fp)) {
      const existing = byFingerprint.get(fp)!;
      if (!existing.groupedSources.includes(sourceName)) {
        existing.groupedSources.push(sourceName);
      }
      if (!existing.thumbnail && article.thumbnail) {
        existing.thumbnail = article.thumbnail;
      }
      continue;
    }

    const detectedCity = detectTdfCity(
      article.title,
      article.description,
      sourceName,
      article.sourceId
    );

    const enriched: DeduplicatedArticle = {
      ...article,
      groupedSources: [sourceName],
      detectedCity,
      cleanTitle: cleanEditorialText(article.title),
      cleanDescription: cleanEditorialText(article.description || ''),
    };

    byFingerprint.set(fp, enriched);
  }

  return Array.from(byFingerprint.values()).sort((a, b) => {
    const tA = new Date(a.pubDate).getTime() || 0;
    const tB = new Date(b.pubDate).getTime() || 0;
    return tB - tA;
  });
}

const PUSH_COOLDOWN_MS = 30 * 60 * 1000;

export function canSendSegmentedPush(city: TdfCity, alertId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastSentId = localStorage.getItem('wikiapp_tdf_last_push_id');
    if (lastSentId === alertId) return false;

    const lastSentTime = Number(localStorage.getItem(`wikiapp_tdf_last_push_ts_${city}`) || '0');
    if (Date.now() - lastSentTime < PUSH_COOLDOWN_MS) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function triggerSegmentedCriticalPush(alert: TdfAlertItem, userCity: TdfCity): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  if (alert.severity !== 'critical') return false;
  if (userCity !== 'all' && alert.city !== 'all' && alert.city !== userCity) return false;
  if (!canSendSegmentedPush(userCity, alert.id)) return false;

  try {
    new Notification(`Alerta Crítica · ${alert.issuer}`, {
      body: `${alert.title} (Sincronizado: ${alert.syncedAt})`,
      icon: '/icons/icon-192x192.png',
      tag: alert.id,
    });
    localStorage.setItem('wikiapp_tdf_last_push_id', alert.id);
    localStorage.setItem(`wikiapp_tdf_last_push_ts_${userCity}`, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}
