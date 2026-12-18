import { promises as fs } from 'fs';
import path from 'path';
import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * Lee un archivo JSON ubicado bajo `public/` (ej. `data/feeds.json`).
 * Funciona tanto en Node.js local (filesystem) como en Cloudflare Workers (binding `ASSETS`).
 */
export async function readPublicJson<T = any>(
  relativePathFromPublic: string,
  requestUrl?: string
): Promise<T | null> {
  const cleanRel = relativePathFromPublic.replace(/^\/+/, '').replace(/^public\//, '');

  // 1. Intentar leer desde el filesystem local (desarrollo / servidor Node)
  try {
    const fullPath = path.join(process.cwd(), 'public', cleanRel);
    const content = await fs.readFile(fullPath, 'utf8');
    return JSON.parse(content) as T;
  } catch {
    // En Cloudflare Workers `public/` se sirve mediante el binding ASSETS
  }

  // 2. Intentar leer desde el binding ASSETS de Cloudflare Workers via OpenNext
  try {
    const ctx = await getCloudflareContext({ async: true });
    const assets = (ctx?.env as { ASSETS?: { fetch: typeof fetch } } | undefined)?.ASSETS;
    if (assets && typeof assets.fetch === 'function') {
      const origin = requestUrl ? new URL(requestUrl).origin : 'http://assets.local';
      const assetUrl = new URL(`/${cleanRel}`, origin);
      const res = await assets.fetch(new Request(assetUrl.toString()));
      if (res.ok) {
        return (await res.json()) as T;
      }
    }
  } catch {
    // Continuar al fallback HTTP
  }

  // 3. Fallback por HTTP contra el mismo origen si existe requestUrl
  if (requestUrl) {
    try {
      const assetUrl = new URL(`/${cleanRel}`, new URL(requestUrl).origin);
      const res = await fetch(assetUrl.toString());
      if (res.ok) {
        return (await res.json()) as T;
      }
    } catch {
      // Ignorar
    }
  }

  return null;
}

/**
 * Intenta escribir un JSON bajo `public/` en entornos con filesystem escribible (desarrollo local).
 * En Cloudflare Workers (filesystem de solo lectura) devuelve `false` sin lanzar error.
 */
export async function tryWritePublicJson(
  relativePathFromPublic: string,
  data: unknown
): Promise<boolean> {
  const cleanRel = relativePathFromPublic.replace(/^\/+/, '').replace(/^public\//, '');
  try {
    const fullPath = path.join(process.cwd(), 'public', cleanRel);
    await fs.writeFile(fullPath, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

