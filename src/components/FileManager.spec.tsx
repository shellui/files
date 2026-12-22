import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import { FileManager } from '@/components/FileManager';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TOKEN = 'test-token';

const { listBuckets, list, download } = vi.hoisted(() => ({
  listBuckets: vi.fn(),
  list: vi.fn(),
  download: vi.fn(),
}));

vi.mock('@/hooks/useShelluiAccessToken', () => ({
  useShelluiAccessSession: () => ({ token: TOKEN, sessionExpired: false }),
  useShelluiAccessToken: () => TOKEN,
}));

vi.mock('@shellui/sdk', () => ({
  shellui: {
    initialSettings: { storage: { url: 'http://storage.test' } },
    storage: {
      listBuckets,
      get: vi.fn(),
      from: () => ({
        list,
        download,
        rename: vi.fn(),
        createFolder: vi.fn(),
        remove: vi.fn(),
        removeFolder: vi.fn(),
        folderStats: vi.fn(),
        move: vi.fn(),
      }),
    },
    openModal: vi.fn(),
    openDrawer: vi.fn(),
    dialog: vi.fn(),
  },
  addMessageListener: () => () => undefined,
}));

const companyBucket = {
  id: 'bucket-company',
  name: 'company',
  display_name: 'Company',
  kind: 'company',
  public: false,
  access: {
    audience: 'company',
    can_write: true,
    grants_enabled: true,
    shareable: true,
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function renderManager(path = '/company') {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/"
            element={<FileManager />}
          />
          <Route
            path="/apps"
            element={<FileManager />}
          />
          <Route
            path="/apps/*"
            element={<FileManager />}
          />
          <Route
            path="/:bucket"
            element={<FileManager />}
          />
          <Route
            path="/:bucket/*"
            element={<FileManager />}
          />
        </Routes>
      </MemoryRouter>,
    );
  });
  return { container, root };
}

async function waitForText(container: HTMLElement, text: string) {
  await act(async () => {
    await vi.waitFor(() => {
      expect(container.textContent).toContain(text);
    });
  });
}

describe('FileManager apps sidebar', () => {
  let root: Root | null = null;
  const fetchMock = vi.fn();

  beforeAll(async () => {
    if (!i18n.isInitialized) {
      await new Promise((resolve) => {
        i18n.on('initialized', () => resolve(null));
      });
    }
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    fetchMock.mockReset();
    listBuckets.mockReset();
    list.mockReset();
    download.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    listBuckets.mockResolvedValue({ data: [companyBucket], error: null });
    list.mockResolvedValue({ data: [], error: null });
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('shows the Apps group and opens a read-only app bucket', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/storage/v1/apps')) {
        return jsonResponse([
          {
            app_id: 'notes',
            app_name: 'Notes',
            total_bytes: 2048,
            object_count: 2,
          },
        ]);
      }
      if (url.includes('/storage/v1/apps/notes/browse') && !url.includes('prefix=')) {
        return jsonResponse({
          prefix: '',
          entries: [
            { name: 'company', path: 'company', type: 'folder' },
            { name: '7', path: 'users/7', type: 'folder' },
          ],
        });
      }
      if (url.includes('/storage/v1/apps/notes/browse') && url.includes('prefix=company')) {
        return jsonResponse({
          prefix: 'company',
          entries: [
            {
              name: 'readme.txt',
              path: 'company/readme.txt',
              type: 'file',
              size: 12,
              mime_type: 'text/plain',
            },
          ],
        });
      }
      return jsonResponse({ message: `unexpected ${url}` }, 500);
    });

    const rendered = await renderManager('/company');
    root = rendered.root;
    await waitForText(rendered.container, 'Apps');
    expect(rendered.container.textContent).toContain('Notes');

    const notesButton = Array.from(rendered.container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Notes'),
    );
    expect(notesButton).toBeTruthy();
    await act(async () => {
      notesButton!.click();
    });
    await waitForText(rendered.container, 'company');
    expect(rendered.container.textContent).toContain('This app storage is read-only.');

    const upload = Array.from(rendered.container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Upload',
    );
    const newFolder = Array.from(rendered.container.querySelectorAll('button')).find(
      (button) => button.textContent === 'New folder',
    );
    expect(upload).toHaveProperty('disabled', true);
    expect(newFolder).toHaveProperty('disabled', true);

    const companyFolder = Array.from(rendered.container.querySelectorAll('button')).find(
      (button) => button.textContent === 'company',
    );
    expect(companyFolder).toBeTruthy();
    await act(async () => {
      companyFolder!.click();
    });
    await waitForText(rendered.container, 'readme.txt');

    const actionLabels = Array.from(rendered.container.querySelectorAll('button')).map(
      (button) => button.getAttribute('aria-label') || button.textContent,
    );
    expect(actionLabels).toContain('Download');
    expect(actionLabels).toContain('View');
    expect(actionLabels).not.toContain('Rename file');
    expect(actionLabels).not.toContain('Delete');
    expect(actionLabels).not.toContain('Share link');
    expect(actionLabels).not.toContain('Move to folder');
  });

  it('opens a member personal folder with prefix=users/7', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/storage/v1/apps')) {
        return jsonResponse([
          {
            app_id: 'notes',
            app_name: 'Notes',
            total_bytes: 512,
            object_count: 1,
          },
        ]);
      }
      if (url.includes('/storage/v1/apps/notes/browse') && !url.includes('prefix=')) {
        return jsonResponse({
          prefix: '',
          entries: [
            { name: 'company', path: 'company', type: 'folder' },
            { name: '7', path: 'users/7', type: 'folder' },
          ],
        });
      }
      if (url.includes('/storage/v1/apps/notes/browse') && url.includes('prefix=users%2F7')) {
        return jsonResponse({
          prefix: 'users/7',
          entries: [
            {
              name: 'mine.txt',
              path: 'users/7/files/mine.txt',
              type: 'file',
              size: 4,
              mime_type: 'text/plain',
            },
          ],
        });
      }
      if (url.includes('/storage/v1/apps/notes/browse') && url.includes('prefix=users/7')) {
        return jsonResponse({
          prefix: 'users/7',
          entries: [
            {
              name: 'mine.txt',
              path: 'users/7/files/mine.txt',
              type: 'file',
              size: 4,
              mime_type: 'text/plain',
            },
          ],
        });
      }
      return jsonResponse({ message: `unexpected ${url}` }, 500);
    });

    const rendered = await renderManager('/company');
    root = rendered.root;
    await waitForText(rendered.container, 'Notes');

    const notesButton = Array.from(rendered.container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Notes'),
    );
    expect(notesButton).toBeTruthy();
    await act(async () => {
      notesButton!.click();
    });
    await waitForText(rendered.container, '7');

    const personalFolder = Array.from(rendered.container.querySelectorAll('button')).find(
      (button) => button.textContent === '7',
    );
    expect(personalFolder).toBeTruthy();
    await act(async () => {
      personalFolder!.click();
    });
    await waitForText(rendered.container, 'mine.txt');

    const browseCalls = fetchMock.mock.calls
      .map((call) => String(call[0]))
      .filter((url) => url.includes('/storage/v1/apps/notes/browse'));
    expect(
      browseCalls.some((url) => url.includes('prefix=users%2F7') || url.includes('prefix=users/7')),
    ).toBe(true);
    expect(browseCalls.some((url) => /[?&]prefix=7(?:&|$)/.test(url))).toBe(false);
  });

  it('hides the Apps group when /storage/v1/apps is empty', async () => {
    fetchMock.mockResolvedValue(jsonResponse([]));
    const rendered = await renderManager('/company');
    root = rendered.root;
    await waitForText(rendered.container, 'Company');
    expect(rendered.container.textContent).not.toContain('Apps');
    expect(fetchMock).toHaveBeenCalled();
  });

  it('hides the Apps group when /storage/v1/apps returns 404', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'not_found' }, 404));
    const rendered = await renderManager('/company');
    root = rendered.root;
    await waitForText(rendered.container, 'Company');
    expect(rendered.container.textContent).not.toContain('Apps');
    expect(rendered.container.textContent).not.toContain('Something went wrong');
  });
});
