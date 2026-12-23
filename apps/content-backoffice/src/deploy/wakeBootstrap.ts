import { HttpError } from 'react-admin';

export const WAKE_READY_PATH = '/api/wake/ready';

const SERVICE_UNAVAILABLE_BODY = 'Service Unavailable';

export function isSafeSameOriginRedirectPath(path: string): boolean {
  if (!path.startsWith('/') || path.startsWith('//')) {
    return false;
  }
  if (path.includes('://') || path.includes('\\')) {
    return false;
  }
  try {
    const resolved = new URL(path, 'https://placeholder.local');
    return resolved.origin === 'https://placeholder.local';
  } catch {
    return false;
  }
}

export function resolveRedirectTarget(
  raw: string | null | undefined,
  fallback = '/backoffice/',
): string {
  const trimmed = (raw ?? '').trim();
  const candidate = trimmed || fallback;
  return isSafeSameOriginRedirectPath(candidate) ? candidate : fallback;
}

/** Current backoffice URL to return to after the static wake page finishes. */
export function currentBackofficeReturnPath(): string {
  if (typeof window === 'undefined') {
    return '/backoffice/';
  }
  const { pathname, search, hash } = window.location;
  const path = `${pathname}${search}${hash}`;
  return resolveRedirectTarget(path, '/backoffice/');
}

export function buildWakeLandingHref(nextPath?: string): string {
  const next = resolveRedirectTarget(
    nextPath ?? currentBackofficeReturnPath(),
    '/backoffice/',
  );
  const params = new URLSearchParams();
  params.set('next', next);
  return `/?${params.toString()}`;
}

let redirectScheduled = false;

/** Sends the browser to the static wake landing at site root (`/?next=…`). */
export function redirectToWakeLanding(nextPath?: string): void {
  if (import.meta.env.DEV || typeof window === 'undefined') {
    return;
  }
  if (redirectScheduled) {
    return;
  }
  redirectScheduled = true;
  window.location.replace(buildWakeLandingHref(nextPath));
}

export function isWakeBootstrapHttpResponse(
  status: number,
  body: unknown,
): boolean {
  if (status !== 503) {
    return false;
  }
  if (typeof body === 'string') {
    if (body.trim() === SERVICE_UNAVAILABLE_BODY) {
      return true;
    }
    if (body.includes('hidegen indul')) {
      return true;
    }
    return false;
  }
  if (body && typeof body === 'object' && 'ready' in body) {
    return (body as { ready: unknown }).ready === false;
  }
  return false;
}

export function isWakeBootstrapHttpError(error: unknown): boolean {
  if (!(error instanceof HttpError)) {
    return false;
  }
  return isWakeBootstrapHttpResponse(error.status, error.body);
}

export type WakeReadyProbeResult = 'ready' | 'bootstrapping' | 'unknown';

/** Probes `/api/wake/ready` (production cold-start signal). */
export async function probeWakeReady(
  strapiOrigin: string,
): Promise<WakeReadyProbeResult> {
  const url = `${strapiOrigin}${WAKE_READY_PATH}`;
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (response.ok) {
      try {
        const json: unknown = await response.json();
        if (
          json &&
          typeof json === 'object' &&
          (json as { ready?: unknown }).ready === true
        ) {
          return 'ready';
        }
      } catch {
        return 'unknown';
      }
      return 'unknown';
    }
    if (response.status === 503) {
      const text = await response.text();
      try {
        const json = JSON.parse(text) as unknown;
        if (isWakeBootstrapHttpResponse(503, json)) {
          return 'bootstrapping';
        }
      } catch {
        if (isWakeBootstrapHttpResponse(503, text)) {
          return 'bootstrapping';
        }
      }
      return 'bootstrapping';
    }
    if (response.status === 404) {
      return 'unknown';
    }
    return 'unknown';
  } catch {
    return 'bootstrapping';
  }
}

export type ContentHttpClientLike = (
  url: string,
  options?: { method?: string; body?: string | FormData },
) => Promise<{ json: unknown }>;

function isWakeProbeUrl(url: string): boolean {
  try {
    const pathname = new URL(url, 'http://placeholder').pathname;
    return pathname === '/api/wake' || pathname === '/api/wake/ready';
  } catch {
    return false;
  }
}

/** Redirects when Strapi answers with cold-start 503 (plain or `ready: false`). */
export function withWakeBootstrapGuard<T extends ContentHttpClientLike>(
  client: T,
): T {
  const wrapped = async (
    url: string,
    options?: { method?: string; body?: string | FormData },
  ) => {
    try {
      return await client(url, options);
    } catch (error) {
      if (!isWakeProbeUrl(url) && isWakeBootstrapHttpError(error)) {
        redirectToWakeLanding();
      }
      throw error;
    }
  };
  return wrapped as T;
}
