// Session bearer token held strictly in JS memory (never in localStorage or sessionStorage)
let inMemoryBearerToken: string | null = null;

export function setApiToken(token: string | null) {
  inMemoryBearerToken = token;
}

export function getApiToken(): string | null {
  return inMemoryBearerToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryBearerToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryBearerToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const msg =
      (data && typeof data.error === 'string' && data.error) ||
      (res.status === 429
        ? 'Rate limit reached. Please wait a moment and try again.'
        : res.status === 403
          ? 'You do not have permission to perform this action.'
          : res.status === 401
            ? 'Please sign in to continue.'
            : `Request failed (${res.status})`);
    throw new ApiError(msg, res.status);
  }

  return data as T;
}
