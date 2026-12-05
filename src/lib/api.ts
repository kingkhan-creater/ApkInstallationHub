// Sealed GitHub session token held strictly in JS memory for embedded iframe fallback
let inMemoryGitHubSealedToken: string | null = null;

export function setGitHubSealedToken(token: string | null) {
  inMemoryGitHubSealedToken = token;
}

export function getGitHubSealedToken(): string | null {
  return inMemoryGitHubSealedToken;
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
  if (inMemoryGitHubSealedToken && !headers.has('X-GitHub-Sealed-Token')) {
    headers.set('X-GitHub-Sealed-Token', inMemoryGitHubSealedToken);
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
