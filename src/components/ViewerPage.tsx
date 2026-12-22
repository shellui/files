import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { FileViewer, type ViewerTarget } from '@/components/FileViewer';
import { useShelluiAccessSession } from '@/hooks/useShelluiAccessToken';
import { appBrowseEntryToItem, parseAppViewerBucket } from '@/lib/appBrowse';
import { joinPath } from '@/lib/format';
import { closeAppDrawer } from '@/lib/modalRoutes';
import { unwrapStorage } from '@/lib/shellStorage';
import {
  browseAppBucket,
  downloadAppBrowseFile,
  isStorageAccessDenied,
  isStorageAuthError,
  resolveStorageError,
  type StorageListItem,
} from '@/lib/storageApi';
import { parseViewerHash, setViewerHash } from '@/lib/viewerRoute';
import { shellui } from '@shellui/sdk';

export function ViewerPage() {
  const { t } = useTranslation();
  const { token, sessionExpired } = useShelluiAccessSession();
  const [route, setRoute] = useState(() => parseViewerHash());
  const [siblings, setSiblings] = useState<ViewerTarget[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authFailed, setAuthFailed] = useState(false);

  useEffect(() => {
    const onHash = () => setRoute(parseViewerHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const prefix = useMemo(() => {
    if (!route?.path) return '';
    const parts = route.path.split('/').filter(Boolean);
    parts.pop();
    return parts.join('/');
  }, [route?.path]);

  const fileName = useMemo(() => {
    if (!route?.path) return '';
    const parts = route.path.split('/').filter(Boolean);
    return parts[parts.length - 1] || '';
  }, [route?.path]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!token || !route?.bucket || !route.path) {
        setSiblings([]);
        setLoadingList(false);
        if (sessionExpired) {
          setAuthFailed(true);
          setError(t('sessionExpired'));
        }
        return;
      }
      setLoadingList(true);
      setError(null);
      setAuthFailed(false);
      try {
        const appId = parseAppViewerBucket(route.bucket);
        const items = appId
          ? (await browseAppBucket(token, appId, prefix)).entries
              .filter((entry) => entry.type === 'file')
              .map(appBrowseEntryToItem)
          : (unwrapStorage(
              await shellui.storage.from(route.bucket).list(prefix, { limit: 200 }),
            ) as StorageListItem[]);
        if (cancelled) return;
        const next = items
          .filter((item) => item.id != null)
          .map((item) => ({
            item,
            path: joinPath(prefix, item.name),
          }));
        setSiblings(next);
      } catch (err) {
        if (!cancelled) {
          setSiblings([]);
          if (isStorageAuthError(err) || sessionExpired) {
            setAuthFailed(true);
            setError(resolveStorageError(err, t));
          } else if (isStorageAccessDenied(err)) {
            setError(t('accessDenied'));
          } else {
            setError(err instanceof Error ? err.message : t('error'));
          }
        }
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token, sessionExpired, route?.bucket, route?.path, prefix, t]);

  const target = useMemo(() => {
    // Never synthesize a preview target after auth failure — that would retry blob fetch.
    if (authFailed) return null;
    if (!route?.path || !fileName) return null;
    const fromList = siblings.find((s) => s.path === route.path);
    if (fromList) return fromList;
    if (error) return null;
    return {
      item: {
        id: 'pending',
        name: fileName,
        metadata: null,
      },
      path: route.path,
    } satisfies ViewerTarget;
  }, [authFailed, error, route?.path, fileName, siblings]);

  const handleClose = useCallback(() => {
    closeAppDrawer();
  }, []);

  const handleNavigate = useCallback(
    (next: ViewerTarget) => {
      if (!route?.bucket) return;
      setViewerHash(route.bucket, next.path);
    },
    [route?.bucket],
  );

  if (!route?.bucket || !route.path) {
    return (
      <div className="flex h-full min-h-screen items-center justify-center p-6 text-sm text-muted-foreground">
        {t('viewerMissingParams')}
      </div>
    );
  }

  if (sessionExpired || authFailed) {
    return (
      <div className="flex h-full min-h-screen items-center justify-center p-6 text-sm text-destructive">
        {error || t('sessionExpired')}
      </div>
    );
  }

  if (!token) {
    return (
      <div className="flex h-full min-h-screen items-center justify-center gap-2 p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t('waitingSession')}
      </div>
    );
  }

  if (loadingList && siblings.length === 0) {
    return (
      <div className="flex h-full min-h-screen items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t('viewerLoading')}
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full min-h-screen items-center justify-center p-6 text-sm text-destructive">
        {error}
      </div>
    );
  }

  if (!target) return null;

  const appId = parseAppViewerBucket(route.bucket);

  return (
    <FileViewer
      bucket={route.bucket}
      target={target}
      siblings={siblings.length > 0 ? siblings : [target]}
      onClose={handleClose}
      onNavigate={handleNavigate}
      variant="embedded"
      loadBlob={appId && token ? (path) => downloadAppBrowseFile(token, appId, path) : undefined}
    />
  );
}
