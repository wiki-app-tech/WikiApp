import type { Article, FeedSource } from '@/types';
import type { SmnAlert } from '@/app/api/alerts/route';
import type { UnifiedRoadSegment } from '@/app/api/roads/route';

export type TdfCity = 'all' | 'ushuaia' | 'rio_grande' | 'tolhuin';
export type AlertSeverity = 'critical' | 'warning' | 'info';
export type AlertType = 'wind' | 'road_cut' | 'road_caution' | 'weather' | 'general';
export type EditorialDecisionType = 'confirmed_critical' | 'downgraded_warning' | 'dismissed';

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
  /** Las alertas RSS críticas requieren confirmación editorial antes de publicarse como banner crítico */
  editorialConfirmed: boolean;
  /** Indica si la alerta amerita saltear el cooldown de 30 min de push (ej. Alerta Roja / evacuación / corte total) */
  isRealEmergency?: boolean;
  /** Palabras clave que dispararon la clasificación automática */
  matchedKeywords?: string[];
  isMockTodo?: boolean;
  link?: string;
}

export interface MergedSourceRef {
  name: string;
  link: string;
}

export interface DeduplicatedArticle extends Article {
  groupedSources: string[];
  mergedSources: MergedSourceRef[];
  detectedCity: 'ushuaia' | 'rio_grande' | 'tolhuin';
  autoCategory: string;
  urgencyLevel: AlertSeverity | 'normal';
  cleanTitle: string;
  cleanDescription: string;
  alertCandidate?: {
    severity: AlertSeverity;
    issuer: TdfAlertItem['issuer'];
    ttlHours: number | null;
  };
}

export interface PushPreferences {
  enabled: boolean;
  city: TdfCity;
}

export interface ArchivedArticlesSummary {
  active: Article[];
  archivedCount: number;
  archivedSamples: Array<{ id: string; title: string; pubDate: string; sourceName: string }>;
}

export const CITY_LABELS: Record<TdfCity, string> = {
  all: 'Toda TDF',
  ushuaia: 'Ushuaia',
  rio_grande: 'Río Grande',
  tolhuin: 'Tolhuin',
};

const EDITORIAL_DECISIONS_KEY = 'wikiapp_tdf_editorial_decisions';
const PUSH_PREFS_KEY = 'wikiapp_tdf_push_prefs';
const PUSH_COOLDOWN_MS = 30 * 60 * 1000;
export const ARTICLE_ARCHIVE_DAYS = 30;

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

const STOP_WORDS = new Set([
  'de', 'la', 'el', 'en', 'y', 'a', 'los', 'del', 'se', 'las', 'por', 'un',
  'para', 'con', 'no', 'una', 'su', 'al', 'lo', 'como', 'mas', 'pero', 'sus',
  'le', 'ya', 'o', 'fue', 'este', 'ha', 'si', 'porque', 'esta', 'son', 'entre',
  'tdf', 'tierra', 'fuego', 'hoy', 'noticia', 'noticias', 'informate', 'sobre',
  'ante', 'desde', 'hasta', 'tras', 'hacia', 'nuevo', 'nueva', 'nuevos', 'nuevas'
]);

function extractInformativeTokens(text: string): string[] {
  const normalized = cleanEditorialText(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ');

  return normalized
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOP_WORDS.has(w));
}

/**
 * Genera una huella de texto (fingerprint) normalizada para fusionar notas duplicadas
 */
export function computeTextFingerprint(title: string, _description: string = ''): string {
  const tokens = extractInformativeTokens(title).slice(0, 8);
  if (tokens.length < 3) {
    return cleanEditorialText(title)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 42);
  }
  return tokens.join('-');
}

function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length < 3 || tokensB.length < 3) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Clasificación automática de categoría por palabras clave sobre título y descripción.
 * Respeta la categoría específica del feed si ya tiene una distinta a "general".
 */
export function classifyArticleCategory(
  article: Article,
  feedCategory?: string
): string {
  if (feedCategory && feedCategory !== 'general') {
    return feedCategory;
  }
  const text = cleanEditorialText(`${article.title} ${article.description || ''}`).toLowerCase();

  if (/(dólar|dolar|inflación|inflacion|paritaria|impuesto|salario|economía|economia|mercado|bcra|presupuesto|comercio|pyme|tarifa)/.test(text)) {
    return 'economia';
  }
  if (/(policía|policia|detenido|robo|hurto|accidente|choque|vuelco|allanamiento|juzgado|fiscal|comisaría|comisaria|incendio|bomberos)/.test(text)) {
    return 'policial';
  }
  if (/(fútbol|futbol|básquet|basquet|rugby|torneo|campeonato|selección|seleccion|atletismo|maratón|maraton|deporte|goles|liga)/.test(text)) {
    return 'deportes';
  }
  if (/(inteligencia artificial|ciberseguridad|tecnología|tecnologia|software|internet|fibra óptica|aplicación|aplicacion|app|satélite|satelite)/.test(text)) {
    return 'tecnologia';
  }
  if (/(turismo|crucero|puerto ushuaia|aeropuerto|cerro castor|temporada invernal|sendero|parque nacional|hotel|visitantes)/.test(text)) {
    return 'turismo';
  }
  if (/(sindicato|gremio|paro|sutef|ate|uom|docentes|medida de fuerza|asamblea gremial|trabajadores)/.test(text)) {
    return 'gremial';
  }
  if (/(legislatura|concejo deliberante|municipio|intendente|gobernador|decreto|boletín oficial|boletin oficial|ministerio|ordenanza)/.test(text)) {
    return 'institucional';
  }
  if (/(ushuaia|río grande|rio grande|tolhuin|tierra del fuego|fueguin|garibaldi|ruta 3)/.test(text)) {
    return 'noticias';
  }

  return feedCategory || 'general';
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
 * Clasifica un artículo entrante en candidata a alerta por palabras clave:
 * ("alerta", "corte", "ráfagas", "obligatorio", etc.).
 * Las candidatas críticas detectadas desde feeds RSS nacen con editorialConfirmed = false
 * para exigir confirmación editorial antes de publicarse como banner crítico.
 */
export function classifyIncomingAlert(
  article: Article,
  sourceName: string = '',
  ttlOverrides?: Partial<Record<AlertType, AlertTtlPolicy>>
): TdfAlertItem | null {
  const fullText = cleanEditorialText(`${article.title} ${article.description || ''}`);
  const lower = fullText.toLowerCase();

  const pubMs = new Date(article.pubDate).getTime() || Date.now();
  const policies = { ...ALERT_TTL_CONFIG, ...ttlOverrides };

  const matchedKeywords: string[] = [];

  const criticalKeywords = [
    'corte total',
    'corte de ruta',
    'ruta cortada',
    'intransitable',
    'cierre total',
    'alerta roja',
    'alerta meteorológica',
    'evacuación',
    'emergencia',
  ];

  const warningKeywords = [
    'alerta',
    'corte',
    'ráfagas',
    'rafagas',
    'obligatorio',
    'obligatoria',
    'extrema precaución',
    'cubiertas de invierno',
    'portación obligatoria',
    'calzada con hielo',
    'escarcha',
    'alerta amarilla',
    'alerta naranja',
    'viento fuerte',
  ];

  const infoKeywords = [
    'aviso preventivo',
    'aviso de defensa civil',
    'defensa civil informa',
    'operativo vial',
    'desvío programado',
  ];

  // Restringir clasificación de alertas a notas vinculadas con TDF / Patagonia austral / vialidad
  const isTdfRelevant =
    /(tierra del fuego|ushuaia|río grande|rio grande|tolhuin|garibaldi|ruta 3|rn 3|defensa civil|vialidad|beagle|fueguin)/i.test(
      `${fullText} ${sourceName} ${article.sourceId}`
    );
  if (!isTdfRelevant) return null;

  for (const kw of criticalKeywords) {
    if (lower.includes(kw)) matchedKeywords.push(kw);
  }
  const hasStrongGusts =
    (lower.includes('ráfagas') || lower.includes('rafagas')) &&
    /(85|90|95|100|110|120)\s*km/.test(lower);
  if (hasStrongGusts) matchedKeywords.push('ráfagas >85 km/h');

  const isCritical = matchedKeywords.length > 0;

  if (!isCritical) {
    for (const kw of warningKeywords) {
      if (lower.includes(kw)) matchedKeywords.push(kw);
    }
  }
  const isWarning = !isCritical && matchedKeywords.length > 0;

  if (!isCritical && !isWarning) {
    for (const kw of infoKeywords) {
      if (lower.includes(kw)) matchedKeywords.push(kw);
    }
  }
  const isInfo = !isCritical && !isWarning && matchedKeywords.length > 0;

  if (!isCritical && !isWarning && !isInfo) {
    return null;
  }

  const isRoadCut =
    lower.includes('corte total') ||
    lower.includes('corte de ruta') ||
    lower.includes('ruta cortada') ||
    lower.includes('intransitable') ||
    lower.includes('cierre total');

  const isWind =
    lower.includes('viento') ||
    lower.includes('ráfaga') ||
    lower.includes('rafaga') ||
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

  const expiresAtMs =
    policy.mode === 'until_update' || policy.hours === null
      ? null
      : pubMs + policy.hours * 3600 * 1000;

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
    // Fase 3 #1: las candidatas críticas provenientes de RSS requieren confirmación editorial
    editorialConfirmed: severity !== 'critical',
    isRealEmergency:
      lower.includes('alerta roja') || lower.includes('evacuación') || lower.includes('corte total'),
    matchedKeywords: Array.from(new Set(matchedKeywords)),
    link: article.link,
  };
}

/**
 * Persistencia local de decisiones editoriales sobre candidatas a alerta crítica.
 * TODO: Conectar con almacenamiento compartido (Cloudflare KV / D1 / API editorial) para
 * que las confirmaciones editoriales se sincronicen entre todos los lectores.
 */
export function loadEditorialDecisions(): Record<string, EditorialDecisionType> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(EDITORIAL_DECISIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveEditorialDecision(
  alertId: string,
  decision: EditorialDecisionType
): Record<string, EditorialDecisionType> {
  const current = loadEditorialDecisions();
  const next = { ...current, [alertId]: decision };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(EDITORIAL_DECISIONS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

/**
 * Aplica las decisiones editoriales separando:
 * - confirmedAlerts: listas para mostrarse según su nivel (crítico/precaución/info)
 * - pendingCandidates: candidatas críticas desde feeds RSS pendientes de aprobación editorial
 */
export function applyEditorialDecisions(
  alerts: TdfAlertItem[],
  decisions: Record<string, EditorialDecisionType>
): { confirmedAlerts: TdfAlertItem[]; pendingCandidates: TdfAlertItem[] } {
  const confirmedAlerts: TdfAlertItem[] = [];
  const pendingCandidates: TdfAlertItem[] = [];

  for (const alert of alerts) {
    const decision = decisions[alert.id];
    if (decision === 'dismissed') {
      continue;
    }
    if (decision === 'confirmed_critical') {
      confirmedAlerts.push({
        ...alert,
        severity: 'critical',
        isDismissible: false,
        editorialConfirmed: true,
      });
      continue;
    }
    if (decision === 'downgraded_warning') {
      confirmedAlerts.push({
        ...alert,
        severity: 'warning',
        isDismissible: true,
        editorialConfirmed: true,
      });
      continue;
    }

    if (alert.severity === 'critical' && !alert.editorialConfirmed) {
      pendingCandidates.push(alert);
    } else {
      confirmedAlerts.push(alert);
    }
  }

  return { confirmedAlerts, pendingCandidates };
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
      isRealEmergency: smn.level === 'rojo',
      link: 'https://www.smn.gob.ar/alertas',
    });
  }

  return out;
}

/**
 * Convierte segmentos del endpoint unificado /api/roads con incidentes viales en alertas
 */
export function mapRoadsToTdfAlerts(
  segments: UnifiedRoadSegment[],
  syncedAtIso?: string
): TdfAlertItem[] {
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
      isRealEmergency: isCut && /cortada|intransitable|corte total/i.test(seg.status),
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

export function filterAlertsByCity(alerts: TdfAlertItem[], city: TdfCity): TdfAlertItem[] {
  if (city === 'all') return alerts;
  return alerts.filter((a) => a.city === city || a.city === 'all');
}

export function filterRoadsByCity(
  segments: UnifiedRoadSegment[],
  city: TdfCity
): UnifiedRoadSegment[] {
  if (city === 'all') return segments;
  return segments.filter((s) => s.cities.includes(city) || s.cities.includes('all'));
}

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
 * Fase 3 #6: Separa notas vigentes (<= 30 días) de notas archivadas automáticamente (> 30 días)
 */
export function partitionArticlesByAge(
  articles: Article[],
  maxAgeDays: number = ARTICLE_ARCHIVE_DAYS,
  nowMs: number = Date.now()
): ArchivedArticlesSummary {
  const maxAgeMs = maxAgeDays * 24 * 60 * 60 * 1000;
  const active: Article[] = [];
  const archivedSamples: ArchivedArticlesSummary['archivedSamples'] = [];
  let archivedCount = 0;

  for (const article of articles) {
    const pubMs = new Date(article.pubDate).getTime();
    if (!Number.isNaN(pubMs) && nowMs - pubMs > maxAgeMs) {
      archivedCount += 1;
      if (archivedSamples.length < 8) {
        archivedSamples.push({
          id: article.id,
          title: toSentenceCaseTitle(article.title),
          pubDate: article.pubDate,
          sourceName: article.sourceName || 'Medio',
        });
      }
      continue;
    }
    active.push(article);
  }

  return { active, archivedCount, archivedSamples };
}

/**
 * Fase 3 #2 y #6:
 * 1. Archiva automáticamente notas con más de 30 días.
 * 2. Deduplica notas idénticas o casi idénticas de distintas fuentes (fingerprint + similitud Jaccard)
 *    fusionándolas en una sola tarjeta con todas sus fuentes agrupadas.
 * 3. Clasifica automáticamente categoría y urgencia, y limpia hashtags.
 */
export function deduplicateAndEnrichArticles(
  articles: Article[],
  feedsMap: Map<string, FeedSource>
): DeduplicatedArticle[] {
  const { active } = partitionArticlesByAge(articles, ARTICLE_ARCHIVE_DAYS);
  const byFingerprint = new Map<string, { item: DeduplicatedArticle; tokens: string[] }>();

  for (const article of active) {
    const feed = feedsMap.get(article.sourceId);
    const rawSourceName = feed?.name || article.sourceName || 'Medio TDF';
    const sourceName = cleanEditorialText(rawSourceName).replace(/[>»]+$/g, '').trim() || 'Medio TDF';
    const fp = computeTextFingerprint(article.title, article.description);
    const tokens = extractInformativeTokens(article.title);

    // 1) Coincidencia exacta por fingerprint
    let matchedEntry = byFingerprint.get(fp);

    // 2) Coincidencia por similitud semántica de tokens (>= 0.62) para titulares casi idénticos de distintos medios
    if (!matchedEntry && tokens.length >= 4) {
      for (const candidate of byFingerprint.values()) {
        if (jaccardSimilarity(tokens, candidate.tokens) >= 0.62) {
          matchedEntry = candidate;
          break;
        }
      }
    }

    if (matchedEntry) {
      const existing = matchedEntry.item;
      if (!existing.groupedSources.includes(sourceName)) {
        existing.groupedSources.push(sourceName);
        existing.mergedSources.push({ name: sourceName, link: article.link });
      }
      if (!existing.thumbnail && article.thumbnail) {
        existing.thumbnail = article.thumbnail;
      }
      // Conservar la descripción más completa
      const cleanIncomingDesc = cleanEditorialText(article.description || '');
      if (cleanIncomingDesc.length > existing.cleanDescription.length) {
        existing.cleanDescription = cleanIncomingDesc;
      }
      continue;
    }

    const detectedCity = detectTdfCity(
      article.title,
      article.description,
      sourceName,
      article.sourceId
    );
    const autoCategory = classifyArticleCategory(article, feed?.category || article.sourceCategory);
    const alertCandidateObj = classifyIncomingAlert(article, sourceName);

    const enriched: DeduplicatedArticle = {
      ...article,
      groupedSources: [sourceName],
      mergedSources: [{ name: sourceName, link: article.link }],
      detectedCity,
      autoCategory,
      urgencyLevel: alertCandidateObj ? alertCandidateObj.severity : 'normal',
      cleanTitle: cleanEditorialText(article.title),
      cleanDescription: cleanEditorialText(article.description || ''),
      alertCandidate: alertCandidateObj
        ? {
            severity: alertCandidateObj.severity,
            issuer: alertCandidateObj.issuer,
            ttlHours: alertCandidateObj.ttlHours,
          }
        : undefined,
    };

    byFingerprint.set(fp, { item: enriched, tokens });
  }

  return Array.from(byFingerprint.values())
    .map((e) => e.item)
    .sort((a, b) => {
      const tA = new Date(a.pubDate).getTime() || 0;
      const tB = new Date(b.pubDate).getTime() || 0;
      return tB - tA;
    });
}

/* ════════════════════════════════════════════════════════════════
   NOTIFICACIONES PUSH SEGMENTADAS POR CIUDAD (FASE 3 #3)
   Solo alertas críticas · Máx. 1 cada 30 min salvo emergencia real
   ════════════════════════════════════════════════════════════════ */

export function loadPushPreferences(): PushPreferences {
  if (typeof window === 'undefined') return { enabled: false, city: 'all' };
  try {
    const raw = localStorage.getItem(PUSH_PREFS_KEY);
    if (!raw) return { enabled: false, city: 'all' };
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed?.enabled),
      city: ['all', 'ushuaia', 'rio_grande', 'tolhuin'].includes(parsed?.city)
        ? parsed.city
        : 'all',
    };
  } catch {
    return { enabled: false, city: 'all' };
  }
}

export function savePushPreferences(prefs: PushPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PUSH_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function canSendSegmentedPush(
  city: TdfCity,
  alertId: string,
  isRealEmergency: boolean = false
): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const sentIdsRaw = localStorage.getItem('wikiapp_tdf_sent_push_ids');
    const sentIds: string[] = sentIdsRaw ? JSON.parse(sentIdsRaw) : [];
    if (sentIds.includes(alertId)) return false;

    if (!isRealEmergency) {
      const lastSentTime = Number(localStorage.getItem(`wikiapp_tdf_last_push_ts_${city}`) || '0');
      if (Date.now() - lastSentTime < PUSH_COOLDOWN_MS) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function triggerSegmentedCriticalPush(
  alert: TdfAlertItem,
  userCity: TdfCity
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  if (alert.severity !== 'critical' || !alert.editorialConfirmed) return false;
  if (userCity !== 'all' && alert.city !== 'all' && alert.city !== userCity) return false;
  if (!canSendSegmentedPush(userCity, alert.id, Boolean(alert.isRealEmergency))) return false;

  const title = `${alert.isRealEmergency ? 'EMERGENCIA · ' : 'Alerta crítica · '}${alert.issuer}`;
  const body = `${toSentenceCaseTitle(alert.title)} (${CITY_LABELS[alert.city]} · ${alert.syncedAt})`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: '/icons/icon-192x192.png',
          badge: '/icons/icon-192x192.png',
          tag: alert.id,
        });
      } else {
        new Notification(title, {
          body,
          icon: '/icons/icon-192x192.png',
          tag: alert.id,
        });
      }
    } else {
      new Notification(title, {
        body,
        icon: '/icons/icon-192x192.png',
        tag: alert.id,
      });
    }

    const sentIdsRaw = localStorage.getItem('wikiapp_tdf_sent_push_ids');
    const sentIds: string[] = sentIdsRaw ? JSON.parse(sentIdsRaw) : [];
    const nextSentIds = [...sentIds.slice(-40), alert.id];
    localStorage.setItem('wikiapp_tdf_sent_push_ids', JSON.stringify(nextSentIds));
    localStorage.setItem(`wikiapp_tdf_last_push_ts_${userCity}`, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}
