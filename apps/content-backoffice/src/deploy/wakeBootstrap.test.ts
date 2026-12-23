import { HttpError } from 'react-admin';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  buildWakeLandingHref,
  isSafeSameOriginRedirectPath,
  isWakeBootstrapHttpError,
  isWakeBootstrapHttpResponse,
  probeWakeReady,
  resolveRedirectTarget,
} from './wakeBootstrap';

describe('isSafeSameOriginRedirectPath', () => {
  it('accepts backoffice paths', () => {
    expect(isSafeSameOriginRedirectPath('/backoffice/')).toBe(true);
    expect(isSafeSameOriginRedirectPath('/backoffice/transactions')).toBe(true);
  });

  it('rejects open redirects', () => {
    expect(isSafeSameOriginRedirectPath('//evil.example')).toBe(false);
    expect(isSafeSameOriginRedirectPath('https://evil.example')).toBe(false);
  });
});

describe('resolveRedirectTarget', () => {
  it('falls back when unsafe', () => {
    expect(resolveRedirectTarget('//evil', '/backoffice/')).toBe(
      '/backoffice/',
    );
  });
});

describe('buildWakeLandingHref', () => {
  it('preserves next path in query', () => {
    expect(buildWakeLandingHref('/backoffice/transactions')).toBe(
      '/?next=%2Fbackoffice%2Ftransactions',
    );
  });
});

describe('isWakeBootstrapHttpResponse', () => {
  it('detects plain Service Unavailable', () => {
    expect(isWakeBootstrapHttpResponse(503, 'Service Unavailable')).toBe(true);
  });

  it('detects wake ready JSON', () => {
    expect(isWakeBootstrapHttpResponse(503, { ready: false })).toBe(true);
    expect(isWakeBootstrapHttpResponse(503, { ready: true })).toBe(false);
  });

  it('ignores unrelated 503 bodies', () => {
    expect(
      isWakeBootstrapHttpResponse(503, { error: 'LLM not configured' }),
    ).toBe(false);
  });

  it('detects cold-start HTML snippet', () => {
    expect(
      isWakeBootstrapHttpResponse(503, '<p>Az oldal éppen hidegen indul.</p>'),
    ).toBe(true);
  });
});

describe('isWakeBootstrapHttpError', () => {
  it('wraps HttpError status and body', () => {
    const err = new HttpError('n/a', 503, 'Service Unavailable');
    expect(isWakeBootstrapHttpError(err)).toBe(true);
  });
});

describe('probeWakeReady', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns ready when wake endpoint reports ready', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ ready: true }),
      }),
    );
    await expect(probeWakeReady('https://kor.example')).resolves.toBe('ready');
  });

  it('returns bootstrapping on plain 503', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        text: async () => 'Service Unavailable',
      }),
    );
    await expect(probeWakeReady('https://kor.example')).resolves.toBe(
      'bootstrapping',
    );
  });
});
