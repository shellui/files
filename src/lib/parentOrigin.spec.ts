import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isAllowedParentOrigin,
  loadRuntimeParentOrigins,
  parentOriginsFromBody,
  readEmbeddingParentOrigin,
} from '@/lib/parentOrigin';

describe('readEmbeddingParentOrigin', () => {
  it('uses ancestorOrigins[0]', () => {
    expect(
      readEmbeddingParentOrigin({
        location: {
          ancestorOrigins: ['https://admin.shellui.com', 'https://dashboard.shellui.com'],
        },
        referrer: 'https://evil.example/phish',
      }),
    ).toBe('https://admin.shellui.com');
  });

  it('uses the referrer origin when ancestorOrigins is missing', () => {
    expect(
      readEmbeddingParentOrigin({
        location: {},
        referrer: 'https://dashboard.shellui.com/files',
      }),
    ).toBe('https://dashboard.shellui.com');
  });

  it('returns null for an opaque ancestor and does not use the referrer', () => {
    expect(
      readEmbeddingParentOrigin({
        location: { ancestorOrigins: ['null'] },
        referrer: 'https://admin.shellui.com/storage',
      }),
    ).toBeNull();
  });

  it('returns null when ancestorOrigins and the referrer are missing', () => {
    expect(readEmbeddingParentOrigin({ location: {}, referrer: '' })).toBeNull();
    expect(readEmbeddingParentOrigin({ referrer: '' })).toBeNull();
  });
});

describe('isAllowedParentOrigin', () => {
  it('allows official parents and build extras, and rejects an unknown origin', () => {
    expect(isAllowedParentOrigin('https://admin.shellui.com', [], false)).toBe(true);
    expect(isAllowedParentOrigin('https://dashboard.shellui.com', [], false)).toBe(true);
    expect(isAllowedParentOrigin('https://playground.shellui.com', [], false)).toBe(true);
    expect(isAllowedParentOrigin('https://files.example', ['https://files.example'], false)).toBe(
      true,
    );
    expect(isAllowedParentOrigin('https://evil.example', [], false)).toBe(false);
    expect(isAllowedParentOrigin(null, [], false)).toBe(false);
    expect(isAllowedParentOrigin('null', [], false)).toBe(false);
    expect(isAllowedParentOrigin('*', [], false)).toBe(false);
  });

  it('allows localhost only for a dev build', () => {
    expect(isAllowedParentOrigin('http://localhost:4000', [], true)).toBe(true);
    expect(isAllowedParentOrigin('http://127.0.0.1:5173', [], true)).toBe(true);
    expect(isAllowedParentOrigin('http://localhost:4000', [], false)).toBe(false);
    expect(isAllowedParentOrigin('https://evil.example', [], true)).toBe(false);
  });
});

describe('parent origins file', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ignores HTML and non-arrays', () => {
    expect(parentOriginsFromBody('<!doctype html><html></html>')).toEqual([]);
    expect(parentOriginsFromBody('{"origins":["https://evil.example"]}')).toEqual([]);
    expect(
      parentOriginsFromBody('["https://admin.example.com/","*","javascript:alert(1)"]'),
    ).toEqual(['https://admin.example.com']);
  });

  it('loads extra origins from a JSON array and ignores a failed fetch', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('["https://admin.example.com"]', { status: 200 }),
    );
    await expect(loadRuntimeParentOrigins(fetchImpl)).resolves.toEqual([
      'https://admin.example.com',
    ]);

    const missing = vi.fn(async () => new Response('nope', { status: 404 }));
    await expect(loadRuntimeParentOrigins(missing)).resolves.toEqual([]);
  });
});
