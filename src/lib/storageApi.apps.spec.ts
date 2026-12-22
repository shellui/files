import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@shellui/sdk', () => ({
  shellui: {
    initialSettings: { storage: { url: 'http://storage.test' } },
  },
}));

import {
  browseAppBucket,
  downloadAppBrowseFile,
  listAppBuckets,
  StorageApiError,
} from '@/lib/storageApi';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('app storage API', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists app buckets from GET /storage/v1/apps', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse([
        {
          app_id: 'notes',
          app_name: 'Notes',
          total_bytes: 2048,
          object_count: 3,
        },
      ]),
    );

    await expect(listAppBuckets('token')).resolves.toEqual([
      expect.objectContaining({
        app_id: 'notes',
        app_name: 'Notes',
        total_bytes: 2048,
        object_count: 3,
      }),
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://storage.test/storage/v1/apps',
      expect.objectContaining({
        headers: expect.any(Headers),
      }),
    );
  });

  it('returns an empty list when /storage/v1/apps is missing', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'not_found' }, 404));
    await expect(listAppBuckets('token')).resolves.toEqual([]);
  });

  it('returns an empty list when /storage/v1/apps is empty', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    await expect(listAppBuckets('token')).resolves.toEqual([]);
  });

  it('browses an app bucket with a prefix query', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        prefix: 'company',
        entries: [
          { name: 'files', path: 'company/files', type: 'folder' },
          {
            name: 'readme.txt',
            path: 'company/readme.txt',
            type: 'file',
            size: 4,
            mime_type: 'text/plain',
          },
        ],
      }),
    );

    await expect(browseAppBucket('token', 'acme/notes', 'company')).resolves.toEqual({
      prefix: 'company',
      entries: [
        { name: 'files', path: 'company/files', type: 'folder' },
        {
          name: 'readme.txt',
          path: 'company/readme.txt',
          type: 'file',
          size: 4,
          mime_type: 'text/plain',
        },
      ],
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://storage.test/storage/v1/apps/acme/notes/browse?prefix=company',
    );
  });

  it('accepts a raw browse array', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse([{ name: 'company', path: 'company', type: 'folder' }]),
    );
    await expect(browseAppBucket('token', 'notes')).resolves.toEqual({
      prefix: '',
      entries: [{ name: 'company', path: 'company', type: 'folder' }],
    });
  });

  it('downloads a visible browse file', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('hello', { status: 200, headers: { 'Content-Type': 'text/plain' } }),
    );
    const blob = await downloadAppBrowseFile('token', 'notes', 'company/files/readme.txt');
    expect(blob.size).toBe(5);
    expect(blob.type).toBe('text/plain');
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://storage.test/storage/v1/apps/notes/browse/company/files/readme.txt',
    );
  });

  it('rethrows non-404 list errors', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'nope' }, 500));
    await expect(listAppBuckets('token')).rejects.toBeInstanceOf(StorageApiError);
  });
});
