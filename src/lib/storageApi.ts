import { shellui } from '@shellui/sdk';
import { resolveStorageServiceUrl } from '@/lib/serviceUrls';

export type BucketAccess = {
  audience: 'company' | 'owner' | 'connector' | 'restricted' | 'limited';
  readers: string;
  writers: string;
  owner_id?: number | null;
  shareable?: boolean;
  grants_enabled?: boolean;
  description?: string;
  can_write?: boolean;
  allowed_user_ids?: string[];
  allowed_group_ids?: string[];
  grant_count?: number;
};

export type Bucket = {
  id: string;
  name: string;
  display_name?: string;
  kind?: 'company' | 'user' | 'connector';
  public: boolean;
  access?: BucketAccess;
  created_at?: string;
  connector_provider?: string | null;
};

export type StorageListItem = {
  id: string | null;
  name: string;
  bucket_id?: string;
  folder_id?: string | null;
  metadata: {
    size?: number;
    mimetype?: string;
    lastModified?: string;
  } | null;
  updated_at?: string | null;
  created_at?: string | null;
  access?: BucketAccess;
};

export type AppBucket = {
  app_id: string;
  app_name?: string;
  bucket_name?: string;
  company_bytes?: number;
  user_bytes?: number;
  total_bytes?: number;
  object_count?: number;
  all_users_bytes?: number;
  updated_at?: string;
};

export type AppBrowseEntry = {
  name: string;
  path: string;
  type: 'folder' | 'file';
  size?: number;
  etag?: string;
  mime_type?: string;
  updated_at?: string;
};

export type AppBrowseListing = {
  prefix: string;
  entries: AppBrowseEntry[];
};

export type AppClearScope = 'me' | 'company' | 'all';

export type GrantSubjectType = 'user' | 'group' | 'company';
export type GrantResourceType = 'bucket' | 'folder' | 'object';
export type GrantPermission = 'read' | 'write' | 'admin';
export type GrantEffect = 'allow' | 'deny';

export type AccessGrant = {
  id: string;
  company_id: number;
  bucket: string;
  subject_type: GrantSubjectType;
  subject_id: string;
  resource_type: GrantResourceType;
  resource_id: string;
  permission: GrantPermission;
  effect: GrantEffect;
  created_by_id: number | null;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
  notes: string;
};

export type CreateAccessGrantInput = {
  bucket?: string;
  subject_type: GrantSubjectType;
  subject_id: string;
  resource_type: GrantResourceType;
  resource_id: string;
  permission: GrantPermission;
  effect: GrantEffect;
  expires_at?: string | null;
  notes?: string;
};

export type ObjectShareLink = {
  id: string;
  object_id: string;
  bucket: string;
  path: string;
  company_id: number;
  created_by_id: number;
  expires_at: string | null;
  max_downloads: number | null;
  download_count: number;
  revoked_at: string | null;
  created_at: string;
  notes: string;
  active: boolean;
  path_url: string;
  token?: string;
};

export type CreateShareLinkInput = {
  expires_at?: string | null;
  max_downloads?: number | null;
  notes?: string;
};

export class StorageApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'StorageApiError';
    this.status = status;
    this.code = code;
  }
}

function errorStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const status = (err as { status: unknown }).status;
    if (typeof status === 'number') return status;
  }
  return undefined;
}

/** 401 from storage-service — signed-out / expired session. */
export function isStorageAuthError(err: unknown): boolean {
  return errorStatus(err) === 401;
}

/** 403 ACL / permission denials (not session expiry). */
export function isStorageAccessDenied(err: unknown): boolean {
  return errorStatus(err) === 403;
}

/** Extract a human-readable message from a storage/SDK error. */
export function storageErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message: unknown }).message;
    if (typeof msg === 'string') return msg;
  }
  return '';
}

/** True when storage returned 401 because the JWT is past its expiry. */
export function isStorageSessionExpired(err: unknown): boolean {
  if (!isStorageAuthError(err)) return false;
  const msg = storageErrorMessage(err).toLowerCase();
  return (
    msg.includes('token has expired') ||
    msg.includes('token expired') ||
    msg.includes('jwt expired')
  );
}

type StorageErrorTranslate = (key: string) => string;

/**
 * Map storage errors to user-facing copy.
 * Expired sessions get a re-sign-in hint; other auth failures show the API detail
 * (e.g. JWKS verification errors) instead of a misleading "session expired" message.
 */
export function resolveStorageError(err: unknown, t: StorageErrorTranslate): string {
  if (isStorageAccessDenied(err)) return t('accessDenied');
  if (isStorageAuthError(err)) {
    if (isStorageSessionExpired(err)) return t('sessionExpired');
    const msg = storageErrorMessage(err);
    if (msg && msg !== 'Not authenticated') return msg;
    return t('sessionExpired');
  }
  const msg = storageErrorMessage(err);
  return msg || t('error');
}

/** storage-service base URL from host `storage.url` after `shellui.init()`, or dev env fallback. */
function storageBaseUrl(): string {
  const url = resolveStorageServiceUrl(shellui.initialSettings?.storage?.url);
  if (!url) {
    const devHint = import.meta.env.DEV ? ' or set VITE_STORAGE_URL for local dev.' : '';
    throw new Error(
      `Storage URL is not set. Configure storage.url in the host Shellui app (shellui.config.ts)${devHint}`,
    );
  }
  return url;
}

async function parseError(response: Response): Promise<StorageApiError> {
  let message = response.statusText || 'Request failed';
  let code: string | undefined;
  try {
    const body = (await response.json()) as { message?: string; error?: string; detail?: string };
    message = body.message || body.error || body.detail || message;
    code = body.error;
  } catch {
    /* ignore */
  }
  return new StorageApiError(message, response.status, code);
}

async function request<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !(init.body instanceof Blob)) {
    if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${storageBaseUrl()}${path}`, { ...init, headers });
  if (!response.ok) {
    throw await parseError(response);
  }

  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get('Content-Type') || '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return undefined as T;
}

async function requestBlob(path: string, token: string): Promise<Blob> {
  const headers = new Headers();
  headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${storageBaseUrl()}${path}`, { headers });
  if (!response.ok) {
    throw await parseError(response);
  }
  return await response.blob();
}

function encodedAppId(appId: string): string {
  return appId
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/');
}

function encodedBrowsePath(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function normalizeAppBucket(raw: unknown): AppBucket | null {
  const row = asRecord(raw);
  if (!row) return null;
  const appId = asString(row.app_id)?.trim() || '';
  if (!appId) return null;
  return {
    app_id: appId,
    app_name: asString(row.app_name) ?? asString(row.display_name) ?? asString(row.name),
    bucket_name: asString(row.bucket_name),
    company_bytes: asNumber(row.company_bytes),
    user_bytes: asNumber(row.user_bytes),
    total_bytes: asNumber(row.total_bytes),
    object_count: asNumber(row.object_count),
    all_users_bytes: asNumber(row.all_users_bytes),
    updated_at: asString(row.updated_at),
  };
}

function unwrapAppBucketList(body: unknown): AppBucket[] {
  const rows = Array.isArray(body)
    ? body
    : Array.isArray(asRecord(body)?.apps)
      ? (asRecord(body)!.apps as unknown[])
      : Array.isArray(asRecord(body)?.results)
        ? (asRecord(body)!.results as unknown[])
        : [];
  return rows.map(normalizeAppBucket).filter((row): row is AppBucket => row != null);
}

function normalizeBrowseEntry(raw: unknown): AppBrowseEntry | null {
  const row = asRecord(raw);
  if (!row) return null;
  const name = asString(row.name)?.trim() || '';
  if (!name) return null;
  const typeRaw = asString(row.type) || (row.id == null && row.size == null ? 'folder' : 'file');
  const type = typeRaw === 'folder' ? 'folder' : 'file';
  const path = asString(row.path)?.trim() || name;
  return {
    name,
    path,
    type,
    size: asNumber(row.size) ?? asNumber(asRecord(row.metadata)?.size),
    etag: asString(row.etag),
    mime_type:
      asString(row.mime_type) ??
      asString(row.mimetype) ??
      asString(asRecord(row.metadata)?.mimetype),
    updated_at: asString(row.updated_at) ?? asString(asRecord(row.metadata)?.lastModified),
  };
}

function unwrapBrowseListing(body: unknown, prefix: string): AppBrowseListing {
  if (Array.isArray(body)) {
    return {
      prefix,
      entries: body.map(normalizeBrowseEntry).filter((row): row is AppBrowseEntry => row != null),
    };
  }
  const record = asRecord(body);
  const rows = Array.isArray(record?.entries)
    ? record!.entries
    : Array.isArray(record?.items)
      ? record!.items
      : Array.isArray(record?.objects)
        ? record!.objects
        : [];
  return {
    prefix: asString(record?.prefix) ?? prefix,
    entries: (rows as unknown[])
      .map(normalizeBrowseEntry)
      .filter((row): row is AppBrowseEntry => row != null),
  };
}

/** Absolute URL for a share link `path_url` (e.g. `/storage/v1/share/link/{token}`). */
export function absoluteShareUrl(pathUrl: string): string {
  if (pathUrl.startsWith('http://') || pathUrl.startsWith('https://')) return pathUrl;
  return `${storageBaseUrl()}${pathUrl.startsWith('/') ? '' : '/'}${pathUrl}`;
}

export function pickDefaultBucket(buckets: Bucket[]): string {
  const company =
    buckets.find((b) => b.kind === 'company') || buckets.find((b) => b.name === 'company');
  return company?.name ?? buckets[0]?.name ?? '';
}

function encodedObjectPath(bucket: string, path: string): string {
  return `${encodeURIComponent(bucket)}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

// ---------------------------------------------------------------------------
// Access grants
// ---------------------------------------------------------------------------

export async function listAccessGrants(
  token: string,
  params: {
    resource_type?: GrantResourceType;
    resource_id?: string;
    bucket?: string;
    /** When true, response includes ``private_ancestor`` (parent folder privacy). */
    include_effective?: boolean;
  } = {},
): Promise<AccessGrant[]> {
  const result = await listAccessGrantsEffective(token, params);
  return result.grants;
}

export type AccessGrantsEffective = {
  grants: AccessGrant[];
  /** Nearest private parent folder path, if any. */
  private_ancestor: string | null;
};

export async function listAccessGrantsEffective(
  token: string,
  params: {
    resource_type?: GrantResourceType;
    resource_id?: string;
    bucket?: string;
    include_effective?: boolean;
  } = {},
): Promise<AccessGrantsEffective> {
  const query = new URLSearchParams();
  if (params.resource_type) query.set('resource_type', params.resource_type);
  if (params.resource_id) query.set('resource_id', params.resource_id);
  if (params.bucket) query.set('bucket', params.bucket);
  query.set('include_effective', '1');
  const qs = query.toString();
  const body = await request<AccessGrant[] | AccessGrantsEffective>(
    `/storage/v1/access/grant?${qs}`,
    token,
  );
  if (Array.isArray(body)) {
    return { grants: body, private_ancestor: null };
  }
  return {
    grants: body.grants || [],
    private_ancestor: body.private_ancestor ?? null,
  };
}

export async function createAccessGrant(
  token: string,
  input: CreateAccessGrantInput,
): Promise<AccessGrant> {
  return request<AccessGrant>('/storage/v1/access/grant', token, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function deleteAccessGrant(token: string, grantId: string): Promise<void> {
  await request(`/storage/v1/access/grant/${encodeURIComponent(grantId)}`, token, {
    method: 'DELETE',
  });
}

// ---------------------------------------------------------------------------
// Public share links (capability URLs)
// ---------------------------------------------------------------------------

export async function listShareLinks(
  token: string,
  bucket: string,
  path: string,
): Promise<ObjectShareLink[]> {
  return request<ObjectShareLink[]>(`/storage/v1/share/${encodedObjectPath(bucket, path)}`, token);
}

export async function createShareLink(
  token: string,
  bucket: string,
  path: string,
  input: CreateShareLinkInput,
): Promise<ObjectShareLink> {
  return request<ObjectShareLink>(`/storage/v1/share/${encodedObjectPath(bucket, path)}`, token, {
    method: 'POST',
    body: JSON.stringify({
      expires_at: input.expires_at ?? null,
      max_downloads: input.max_downloads ?? null,
      notes: input.notes ?? '',
    }),
  });
}

export async function revokeShareLink(token: string, shareToken: string): Promise<ObjectShareLink> {
  return request<ObjectShareLink>(
    `/storage/v1/share/link/${encodeURIComponent(shareToken)}`,
    token,
    { method: 'DELETE' },
  );
}

// ---------------------------------------------------------------------------
// Per-app storage (read-only browse in Files)
// ---------------------------------------------------------------------------

/** List company app buckets. Older storage-service builds return 404; treat that as empty. */
export async function listAppBuckets(token: string): Promise<AppBucket[]> {
  try {
    const body = await request<unknown>('/storage/v1/apps', token);
    return unwrapAppBucketList(body);
  } catch (err) {
    if (err instanceof StorageApiError && err.status === 404) return [];
    throw err;
  }
}

export async function browseAppBucket(
  token: string,
  appId: string,
  prefix = '',
): Promise<AppBrowseListing> {
  const query = new URLSearchParams();
  if (prefix) query.set('prefix', prefix);
  const qs = query.toString();
  const body = await request<unknown>(
    `/storage/v1/apps/${encodedAppId(appId)}/browse${qs ? `?${qs}` : ''}`,
    token,
  );
  return unwrapBrowseListing(body, prefix);
}

export async function downloadAppBrowseFile(
  token: string,
  appId: string,
  path: string,
): Promise<Blob> {
  return requestBlob(
    `/storage/v1/apps/${encodedAppId(appId)}/browse/${encodedBrowsePath(path)}`,
    token,
  );
}

export async function clearAppData(
  token: string,
  appId: string,
  scope: AppClearScope,
): Promise<{ deleted: number; scope: string }> {
  return request<{ deleted: number; scope: string }>(
    `/storage/v1/apps/${encodedAppId(appId)}/clear`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ scope }),
    },
  );
}
