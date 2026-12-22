import { describe, expect, it } from 'vitest';
import {
  appBrowseEntryToItem,
  appBrowseItemPath,
  appBucketLabel,
  appViewerBucket,
  buildAppBrowsePath,
  isAppsBrowsePath,
  parseAppBrowsePath,
  parseAppViewerBucket,
} from '@/lib/appBrowse';

describe('app browse routes', () => {
  it('detects the apps path prefix', () => {
    expect(isAppsBrowsePath('/apps')).toBe(true);
    expect(isAppsBrowsePath('/apps/notes')).toBe(true);
    expect(isAppsBrowsePath('/company')).toBe(false);
  });

  it('builds and parses app browse paths, including slash app ids', () => {
    expect(buildAppBrowsePath('notes')).toBe('/apps/notes');
    expect(buildAppBrowsePath('acme/notes', 'company/files')).toBe(
      '/apps/acme/notes/company/files',
    );
    expect(parseAppBrowsePath('/apps/notes/company', ['notes'])).toEqual({
      appId: 'notes',
      prefix: 'company',
    });
    expect(parseAppBrowsePath('/apps/acme/notes/users/7', ['notes', 'acme/notes'])).toEqual({
      appId: 'acme/notes',
      prefix: 'users/7',
    });
  });

  it('maps browse entries onto file list items', () => {
    expect(appBrowseEntryToItem({ name: 'company', path: 'company', type: 'folder' })).toEqual({
      id: null,
      name: 'company',
      path: 'company',
      metadata: null,
    });
    expect(appBrowseEntryToItem({ name: '7', path: 'users/7', type: 'folder' })).toEqual({
      id: null,
      name: '7',
      path: 'users/7',
      metadata: null,
    });
    expect(appBrowseItemPath('', { name: '7', path: 'users/7' })).toBe('users/7');
    expect(appBrowseItemPath('', { name: '7' })).toBe('7');
    expect(
      appBrowseEntryToItem({
        name: 'readme.txt',
        path: 'company/files/readme.txt',
        type: 'file',
        size: 12,
        mime_type: 'text/plain',
        updated_at: '2026-12-01T00:00:00Z',
      }),
    ).toMatchObject({
      id: 'company/files/readme.txt',
      name: 'readme.txt',
      metadata: { size: 12, mimetype: 'text/plain' },
    });
  });

  it('encodes viewer buckets and prefers the stored app name', () => {
    expect(appViewerBucket('acme/notes')).toBe('app:acme/notes');
    expect(parseAppViewerBucket('app:acme/notes')).toBe('acme/notes');
    expect(parseAppViewerBucket('company')).toBeNull();
    expect(appBucketLabel({ app_id: 'notes', app_name: 'Notes' })).toBe('Notes');
    expect(appBucketLabel({ app_id: 'notes', app_name: '' })).toBe('notes');
  });
});
