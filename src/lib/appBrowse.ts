import { joinPath } from '@/lib/format';
import type { AppBrowseEntry, AppBucket, StorageListItem } from '@/lib/storageApi';

export const APPS_ROUTE_ROOT = '/apps';

const APP_VIEWER_PREFIX = 'app:';

/** Viewer hash bucket for an app storage preview (`app:notes`, `app:acme/notes`). */
export function appViewerBucket(appId: string): string {
  return `${APP_VIEWER_PREFIX}${appId}`;
}

export function parseAppViewerBucket(bucket: string): string | null {
  if (!bucket.startsWith(APP_VIEWER_PREFIX)) return null;
  const appId = bucket.slice(APP_VIEWER_PREFIX.length).trim();
  return appId || null;
}

export function isAppsBrowsePath(pathname: string): boolean {
  return pathname === APPS_ROUTE_ROOT || pathname.startsWith(`${APPS_ROUTE_ROOT}/`);
}

function encodePathSegments(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/');
}

/** Files URL for an app bucket and optional browse prefix. */
export function buildAppBrowsePath(appId: string, prefix = ''): string {
  const encodedApp = encodePathSegments(appId.trim());
  if (!encodedApp) return APPS_ROUTE_ROOT;
  const encodedPrefix = encodePathSegments(prefix);
  return encodedPrefix
    ? `${APPS_ROUTE_ROOT}/${encodedApp}/${encodedPrefix}`
    : `${APPS_ROUTE_ROOT}/${encodedApp}`;
}

function decodePath(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    })
    .join('/');
}

/**
 * Parse `/apps/{appId}` or `/apps/{appId}/{prefix}`.
 * App ids may contain one slash (`acme/notes`), so known ids are matched longest first.
 */
export function parseAppBrowsePath(
  pathname: string,
  knownAppIds: string[] = [],
): { appId: string; prefix: string } | null {
  if (!isAppsBrowsePath(pathname)) return null;
  const rest = decodePath(pathname.slice(APPS_ROUTE_ROOT.length));
  if (!rest) return null;

  const ids = [...knownAppIds].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const appId of ids) {
    if (rest === appId) return { appId, prefix: '' };
    if (rest.startsWith(`${appId}/`)) {
      return { appId, prefix: rest.slice(appId.length + 1) };
    }
  }

  const parts = rest.split('/').filter(Boolean);
  if (parts.length >= 2 && parts[1] !== 'company' && parts[1] !== 'users') {
    return { appId: `${parts[0]}/${parts[1]}`, prefix: parts.slice(2).join('/') };
  }
  return { appId: parts[0]!, prefix: parts.slice(1).join('/') };
}

export function appBucketLabel(app: Pick<AppBucket, 'app_id' | 'app_name'>): string {
  const name = app.app_name?.trim();
  return name || app.app_id;
}

/** Map a browse listing row onto the shared file table item shape. */
export function appBrowseEntryToItem(entry: AppBrowseEntry): StorageListItem {
  if (entry.type === 'folder') {
    return {
      id: null,
      name: entry.name,
      path: entry.path || undefined,
      metadata: null,
    };
  }
  return {
    id: entry.path || entry.name,
    name: entry.name,
    metadata: {
      size: entry.size,
      mimetype: entry.mime_type,
      lastModified: entry.updated_at,
    },
    updated_at: entry.updated_at ?? null,
  };
}

export function appBrowseItemPath(
  prefix: string,
  item: Pick<StorageListItem, 'name' | 'path'>,
): string {
  const carried = item.path?.trim();
  return carried || joinPath(prefix, item.name);
}
