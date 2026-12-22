/**
 * Parents allowed to embed Files and call `shellui.init()`.
 * GitHub Pages cannot set `frame-ancestors`, so this list is what the published host trusts.
 * The Docker image appends exact `FRAME_ANCESTORS` origins from `/parent-origins.json`.
 */

export const OFFICIAL_PARENT_ORIGINS = [
  'https://admin.shellui.com',
  'https://dashboard.shellui.com',
  'https://playground.shellui.com',
] as const;

const EXACT_ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?$/;
const MAX_PARENT_ORIGINS_BODY = 16_000;

export function normalizeExactOrigin(value: string): string | null {
  const trimmed = value.trim().replace(/\/+$/, '');
  if (!EXACT_ORIGIN.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    if (url.origin !== trimmed) return null;
    if (url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function parseParentOriginsPayload(data: unknown): string[] {
  if (!Array.isArray(data)) return [];
  const origins: string[] = [];
  for (const entry of data) {
    if (typeof entry !== 'string') continue;
    const origin = normalizeExactOrigin(entry);
    if (origin) origins.push(origin);
  }
  return origins;
}

/** Parse a same-origin `/parent-origins.json` body. Anything else yields no extra origins. */
export function parentOriginsFromBody(body: string): string[] {
  const trimmed = body.trim();
  if (!trimmed.startsWith('[') || trimmed.length > MAX_PARENT_ORIGINS_BODY) return [];
  try {
    return parseParentOriginsPayload(JSON.parse(trimmed) as unknown);
  } catch {
    return [];
  }
}

type LocationLike = { ancestorOrigins?: ArrayLike<string> | null };
type DocLike = { location?: LocationLike | null; referrer?: string };

/**
 * Parent origin from `ancestorOrigins[0]`, otherwise the referrer origin.
 * A missing list falls through to the referrer. An empty, `null`, or opaque first ancestor does not.
 */
export function readEmbeddingParentOrigin(doc: DocLike = document): string | null {
  const list = doc.location?.ancestorOrigins;
  if (list && list.length > 0) {
    const first = list[0];
    if (typeof first !== 'string' || !first || first === 'null') return null;
    return first;
  }
  const referrer = doc.referrer;
  if (!referrer) return null;
  try {
    const origin = new URL(referrer).origin;
    if (!origin || origin === 'null') return null;
    return origin;
  } catch {
    return null;
  }
}

function isLocalDevOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return (
      url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

export function isAllowedParentOrigin(
  origin: string | null | undefined,
  extra: readonly string[] = [],
  dev: boolean = import.meta.env.DEV,
): boolean {
  if (!origin) return false;
  const exact = normalizeExactOrigin(origin);
  if (!exact) return false;
  if (dev && isLocalDevOrigin(exact)) return true;
  if ((OFFICIAL_PARENT_ORIGINS as readonly string[]).includes(exact)) return true;
  return extra.includes(exact);
}

export async function loadRuntimeParentOrigins(
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<string[]> {
  try {
    const response = await fetchImpl('/parent-origins.json', { cache: 'no-store' });
    if (!response.ok) return [];
    return parentOriginsFromBody(await response.text());
  } catch {
    return [];
  }
}
