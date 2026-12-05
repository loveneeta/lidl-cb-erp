const ACCESS_TOKEN_KEY = 'lidl_cb_access_token';
const REFRESH_TOKEN_KEY = 'lidl_cb_refresh_token';

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function setTokens(accessToken: string, refreshToken?: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) {
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
}

export function clearTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

async function tryRefresh(): Promise<string | null> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;

  const res = await fetch('/api/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });

  if (!res.ok) {
    clearTokens();
    return null;
  }

  const json = await res.json();
  const newToken = json.data?.accessToken as string | undefined;
  if (newToken) {
    setTokens(newToken);
    return newToken;
  }
  return null;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res = await fetch(path, { ...options, headers });

  if (res.status === 401 && !path.includes('/auth/login') && !path.includes('/auth/refresh')) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      headers.set('Authorization', `Bearer ${refreshed}`);
      res = await fetch(path, { ...options, headers });
    }
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    let message = payload?.error?.message || `Request failed (${res.status})`;
    const details = payload?.error?.details as Record<string, string[] | undefined> | undefined;
    if (details && typeof details === 'object') {
      const fieldMsgs = Object.entries(details)
        .flatMap(([field, errs]) => (errs ?? []).map((e) => `${field}: ${e}`))
        .filter(Boolean);
      if (fieldMsgs.length > 0) {
        message = `${message} (${fieldMsgs.join('; ')})`;
      }
    }
    throw new Error(message);
  }

  return payload.data as T;
}
