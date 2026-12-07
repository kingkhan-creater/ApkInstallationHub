import express from 'express';
import type { Request, Response } from 'express';
import {
  createOAuthState,
  decryptSecret,
  encryptSecret,
  verifyOAuthState,
} from '../crypto.ts';
import { createRateLimiter } from '../rateLimit.ts';

const { Router } = express;

export const authRoutes = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 40,
  keyPrefix: 'auth',
});

export const GITHUB_SESSION_COOKIE = 'apkhub_gh_session';

export interface SealedGitHubSessionPayload {
  token: string;
  login: string;
  avatarUrl: string;
  profileUrl: string;
  name: string;
  bio: string;
  exp: number;
}

function getAppBaseUrl(): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }
  return 'http://localhost:3000';
}

function getGitHubCallbackUrl(): string {
  return `${getAppBaseUrl()}/auth/github/callback`;
}

export function sealGitHubSession(payload: Omit<SealedGitHubSessionPayload, 'exp'>): string {
  const withExp: SealedGitHubSessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7,
  };
  return encryptSecret(JSON.stringify(withExp));
}

export function extractGitHubSession(req: Request): SealedGitHubSessionPayload | null {
  const headerToken =
    typeof req.headers['x-github-sealed-token'] === 'string'
      ? req.headers['x-github-sealed-token'].trim()
      : '';
  const cookieToken =
    typeof req.cookies?.[GITHUB_SESSION_COOKIE] === 'string'
      ? req.cookies[GITHUB_SESSION_COOKIE]
      : '';
  const sealed = headerToken || cookieToken;
  if (!sealed) return null;

  const decrypted = decryptSecret(sealed);
  if (!decrypted) return null;

  try {
    const parsed = JSON.parse(decrypted) as SealedGitHubSessionPayload;
    if (!parsed.token || !parsed.login || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function toPublicGitHubSummary(session: SealedGitHubSessionPayload | null) {
  if (!session) {
    return {
      connected: false,
      login: null,
      avatarUrl: null,
      profileUrl: null,
      name: null,
      bio: null,
    };
  }
  return {
    connected: true,
    login: session.login,
    avatarUrl: session.avatarUrl,
    profileUrl: session.profileUrl,
    name: session.name,
    bio: session.bio,
  };
}

function setGitHubSessionCookie(res: Response, sealed: string) {
  res.cookie(GITHUB_SESSION_COOKIE, sealed, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

// GET /api/auth/me — returns stateless GitHub OAuth session summary + OAuth config flags
authRoutes.get('/me', (req, res) => {
  const session = extractGitHubSession(req);
  res.json({
    github: toPublicGitHubSummary(session),
    githubOAuthConfigured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    githubCallbackUrl: getGitHubCallbackUrl(),
  });
});

// GET /api/auth/github/url — returns GitHub OAuth authorization URL
authRoutes.get('/github/url', authRateLimiter, (_req, res) => {
  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  const callbackUrl = getGitHubCallbackUrl();

  if (!clientId || !clientSecret) {
    return res.json({
      configured: false,
      callbackUrl,
      message: 'GitHub OAuth Client ID & Secret are not configured yet in environment secrets.',
    });
  }

  const state = createOAuthState();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    scope: 'read:user user:email public_repo',
    state,
  });

  res.json({
    configured: true,
    url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    callbackUrl,
  });
});

// POST /api/auth/github/pat — verify GitHub Personal Access Token & store AES-256-GCM sealed cookie
authRoutes.post('/github/pat', authRateLimiter, async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!token || token.length < 10) {
      return res.status(400).json({ error: 'Please provide a valid GitHub Personal Access Token.' });
    }

    const ghUserRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'APKHub-Platform/1.0',
      },
    });

    if (!ghUserRes.ok) {
      return res.status(401).json({
        error: "We couldn't connect your GitHub account. Please verify your token permissions and try again.",
      });
    }

    const ghUser = (await ghUserRes.json()) as {
      login: string;
      name: string | null;
      avatar_url: string;
      html_url: string;
      bio: string | null;
    };

    const sealed = sealGitHubSession({
      token,
      login: ghUser.login,
      avatarUrl: ghUser.avatar_url || '',
      profileUrl: ghUser.html_url || '',
      name: ghUser.name || ghUser.login,
      bio: ghUser.bio || '',
    });

    setGitHubSessionCookie(res, sealed);

    res.json({
      sealedToken: sealed,
      github: {
        connected: true,
        login: ghUser.login,
        avatarUrl: ghUser.avatar_url || '',
        profileUrl: ghUser.html_url || '',
        name: ghUser.name || ghUser.login,
        bio: ghUser.bio || '',
      },
    });
  } catch (error) {
    console.error('POST /api/auth/github/pat error:', error);
    res.status(500).json({ error: "We couldn't connect your GitHub account. Please try again." });
  }
});

// POST /api/auth/github/disconnect
authRoutes.post('/github/disconnect', (_req, res) => {
  res.clearCookie(GITHUB_SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
  });
  res.json({ ok: true });
});

// POST /api/auth/logout
authRoutes.post('/logout', (_req, res) => {
  res.clearCookie(GITHUB_SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
  });
  res.clearCookie('apkhub_session', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
  });
  res.json({ ok: true });
});

// OAuth popup / redirect callback handler (registered on /auth/github/callback and /auth/github/callback/)
export async function handleGitHubOAuthCallback(req: Request, res: Response) {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';

  const renderResultPage = (ok: boolean, message: string, sealedToken?: string) => {
    const safeMsg = message.replace(/[<>&'"]/g, '');
    const payload = {
      type: ok ? 'OAUTH_AUTH_SUCCESS' : 'OAUTH_AUTH_ERROR',
      sealedToken: sealedToken || null,
      error: ok ? null : safeMsg,
    };
    const fallbackPath = ok ? '/dashboard?ghConnected=1' : `/login?authError=${encodeURIComponent(safeMsg)}`;

    res.status(ok ? 200 : 400).send(`<!doctype html>
<html>
  <head><title>GitHub Authentication — APKHub</title></head>
  <body style="font-family: system-ui, sans-serif; padding: 32px; text-align: center; color: #0f172a;">
    <p>${safeMsg}</p>
    <script>
      (function () {
        var data = ${JSON.stringify(payload)};
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            var ch = new BroadcastChannel('apkhub_oauth');
            ch.postMessage(data);
            ch.close();
          }
        } catch (e) {}
        if (window.opener) {
          try {
            window.opener.postMessage(data, '*');
          } catch (e) {}
          window.close();
        } else {
          window.location.replace(${JSON.stringify(fallbackPath)});
        }
      })();
    </script>
  </body>
</html>`);
  };

  if (!code || !state) {
    return renderResultPage(false, "We couldn't connect your GitHub account. Missing authorization code.");
  }

  const stateCheck = verifyOAuthState(state);
  if (!stateCheck.valid) {
    return renderResultPage(false, "We couldn't connect your GitHub account. Invalid or expired OAuth state.");
  }

  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return renderResultPage(false, 'GitHub OAuth is not configured on this server.');
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: getGitHubCallbackUrl(),
      }),
    });

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      error_description?: string;
    };

    if (!tokenJson.access_token) {
      return renderResultPage(false, tokenJson.error_description || "We couldn't connect your GitHub account.");
    }

    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'APKHub-Platform/1.0',
      },
    });
    if (!userRes.ok) {
      return renderResultPage(false, "We couldn't retrieve your GitHub profile.");
    }

    const ghUser = (await userRes.json()) as {
      login: string;
      name: string | null;
      avatar_url: string;
      html_url: string;
      bio: string | null;
    };

    const sealed = sealGitHubSession({
      token: tokenJson.access_token,
      login: ghUser.login,
      avatarUrl: ghUser.avatar_url || '',
      profileUrl: ghUser.html_url || '',
      name: ghUser.name || ghUser.login,
      bio: ghUser.bio || '',
    });

    setGitHubSessionCookie(res, sealed);
    return renderResultPage(true, 'GitHub connected successfully. Redirecting...', sealed);
  } catch (error) {
    console.error('GitHub OAuth callback error:', error);
    return renderResultPage(false, "We couldn't connect your GitHub account. Please try again.");
  }
}
