import { afterEach, describe, expect, it, vi } from 'vitest';

const { init } = vi.hoisted(() => ({
  init: vi.fn(async () => undefined),
}));

vi.mock('@shellui/sdk', () => ({
  shellui: {
    init,
    initialSettings: null,
    storage: { from: () => ({ upload: vi.fn() }) },
  },
  addMessageListener: () => () => undefined,
}));

vi.mock('react-dom/client', () => ({
  createRoot: () => ({
    render: () => undefined,
    unmount: () => undefined,
  }),
}));

import { bootstrap } from '@/bootstrap';

function framedWindow(): void {
  const self = window;
  vi.stubGlobal('window', {
    ...window,
    self,
    top: {},
    parent: {},
    location: window.location,
    document,
  });
}

function setParent(ancestor: string | null, referrer = ''): void {
  Object.defineProperty(document, 'referrer', { configurable: true, value: referrer });
  const ancestors = ancestor === undefined ? undefined : ancestor ? [ancestor] : [];
  Object.defineProperty(window.location, 'ancestorOrigins', {
    configurable: true,
    value: ancestors,
  });
}

describe('bootstrap parent allowlist', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    init.mockClear();
    Object.defineProperty(document, 'referrer', { configurable: true, value: '' });
    Reflect.deleteProperty(window.location, 'ancestorOrigins');
  });

  it('does not call shellui.init and does not fetch storage when the parent is https://evil.example', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    framedWindow();
    setParent('https://evil.example');
    document.body.innerHTML = '<div id="root"></div>';

    await bootstrap();

    expect(init).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('calls shellui.init for an allowlisted parent', async () => {
    framedWindow();
    setParent('https://admin.shellui.com');
    document.body.innerHTML = '<div id="root"></div>';

    await bootstrap();

    expect(init).toHaveBeenCalledTimes(1);
  });

  it('does not init when ancestorOrigins is missing and the referrer is empty', async () => {
    framedWindow();
    setParent(null, '');
    document.body.innerHTML = '<div id="root"></div>';

    await bootstrap();

    expect(init).not.toHaveBeenCalled();
  });
});
