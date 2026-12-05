import express from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { developers, developerVerifications, githubAccounts, users } from '../../db/schema.ts';
import { verifyFirebaseIdToken } from '../../lib/firebase-admin.ts';

const { Router } = express;
import {
  createOAuthState,
  encryptSecret,
  signSessionToken,
  verifyOAuthState,
} from '../crypto.ts';
import {
  isAdminEmail,
  optionalAuth,
  requireAuth,
  syncFirebaseUserToDb,
  type AuthRequest,
} from '../authMiddleware.ts';
import { createRateLimiter } from '../rateLimit.ts';

export const authRoutes = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'auth',
});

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

// GET /api/auth/me
authRoutes.get('/me', optionalAuth, (req: AuthRequest, res) => {
  res.json({
    user: req.currentUser ?? null,
    githubOAuthConfigured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    githubCallbackUrl: getGitHubCallbackUrl(),
  });
});

// POST /api/auth/firebase — verifies Firebase ID token and upserts DB user
authRoutes.post('/firebase', authRateLimiter, async (req, res) => {
  try {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : '';
    if (!idToken) {
      return res.status(400).json({ error: 'Firebase ID token is required.' });
    }

    let decoded;
    try {
      decoded = await verifyFirebaseIdToken(idToken);
    } catch (verifyErr) {
      console.error('Firebase token verification error:', verifyErr);
      return res.status(401).json({ error: 'Unable to verify Google Sign-In session.' });
    }

    if (!process.env.SQL_HOST) {
      return res.status(503).json({
        error:
          'Google Sign-In verified, but the database is not configured yet. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in Vercel Environment Variables.',
      });
    }

    const userRow = await syncFirebaseUserToDb({
      uid: decoded.uid,
      email: decoded.email || `${decoded.uid}@firebase.local`,
      name: decoded.name || '',
      avatarUrl: decoded.picture || '',
    });
    const sessionToken = signSessionToken({
      userId: userRow.id,
      uid: userRow.uid,
      role: userRow.role,
    });
    res.cookie('apkhub_session', sessionToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const [dev] = await db.select().from(developers).where(eq(developers.userId, userRow.id));
    const [gh] = await db.select().from(githubAccounts).where(eq(githubAccounts.userId, userRow.id));

    res.json({
      token: sessionToken,
      user: {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        name: userRow.name,
        avatarUrl: userRow.avatarUrl,
        role: userRow.role,
        isSuspended: userRow.isSuspended,
        developerId: dev?.id ?? null,
        developerUsername: dev?.username ?? null,
        githubConnected: Boolean(gh),
        githubLogin: gh?.githubLogin ?? null,
      },
    });
  } catch (error) {
    console.error('POST /api/auth/firebase DB error:', error);
    res.status(500).json({ error: 'Database error while saving your sign-in session. Verify SQL_* variables and schema.' });
  }
});

// GET /api/auth/github/url — returns direct GitHub OAuth authorization URL for popup flow
authRoutes.get('/github/url', authRateLimiter, optionalAuth, (req: AuthRequest, res) => {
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

  const state = createOAuthState(req.currentUser?.id);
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

// POST /api/auth/github/pat — connect GitHub account via Personal Access Token (verified live with api.github.com)
authRoutes.post('/github/pat', authRateLimiter, optionalAuth, async (req: AuthRequest, res) => {
  try {
    if (!process.env.SQL_HOST) {
      return res.status(503).json({
        error: 'Database is not configured yet. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in Vercel Environment Variables.',
      });
    }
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
      id: number;
      login: string;
      name: string | null;
      email: string | null;
      avatar_url: string;
      html_url: string;
      bio: string | null;
    };

    const scopesHeader = ghUserRes.headers.get('x-oauth-scopes') || 'public_repo,read:user';
    const result = await upsertGitHubAccountForUser({
      existingUserId: req.currentUser?.id ?? null,
      ghUser,
      accessToken: token,
      scopes: scopesHeader,
    });

    res.cookie('apkhub_session', result.sessionToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      token: result.sessionToken,
      user: result.user,
    });
  } catch (error) {
    console.error('POST /api/auth/github/pat error:', error);
    res.status(500).json({ error: "We couldn't connect your GitHub account. Please try again." });
  }
});

// POST /api/auth/logout
authRoutes.post('/logout', (_req, res) => {
  res.clearCookie('apkhub_session', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
  });
  res.json({ ok: true });
});

// POST /api/auth/github/disconnect
authRoutes.post('/github/disconnect', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.currentUser) return res.status(401).json({ error: 'Unauthorized' });
    await db.delete(githubAccounts).where(eq(githubAccounts.userId, req.currentUser.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Disconnect GitHub error:', error);
    res.status(500).json({ error: 'Failed to disconnect GitHub account.' });
  }
});

export async function upsertGitHubAccountForUser(params: {
  existingUserId: number | null;
  ghUser: {
    id: number;
    login: string;
    name: string | null;
    email: string | null;
    avatar_url: string;
    html_url: string;
    bio: string | null;
  };
  accessToken: string;
  scopes: string;
}) {
  const { ghUser, accessToken, scopes } = params;
  const email = ghUser.email || `${ghUser.login}@users.noreply.github.com`;
  const uid = `github:${ghUser.id}`;

  let targetUserId = params.existingUserId;
  let userRow: typeof users.$inferSelect | undefined;

  if (targetUserId) {
    const [found] = await db.select().from(users).where(eq(users.id, targetUserId));
    userRow = found;
  }

  if (!userRow) {
    // Check if githubAccount already linked to a user
    const [existingGh] = await db
      .select()
      .from(githubAccounts)
      .where(eq(githubAccounts.githubUserId, ghUser.id));
    if (existingGh) {
      const [found] = await db.select().from(users).where(eq(users.id, existingGh.userId));
      userRow = found;
    }
  }

  if (!userRow) {
    const role = isAdminEmail(email) ? 'admin' : 'developer';
    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        name: ghUser.name || ghUser.login,
        avatarUrl: ghUser.avatar_url || '',
        role,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          name: ghUser.name || ghUser.login,
          avatarUrl: ghUser.avatar_url || '',
          updatedAt: new Date(),
        },
      })
      .returning();
    userRow = created;
  }

  targetUserId = userRow.id;

  // Ensure developer profile
  const [existingDev] = await db.select().from(developers).where(eq(developers.userId, targetUserId));
  let devRow = existingDev;
  if (!devRow) {
    const cleanUsername = ghUser.login.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const [collision] = await db.select().from(developers).where(eq(developers.username, cleanUsername));
    const finalUsername = collision ? `${cleanUsername}-${targetUserId}` : cleanUsername;

    const [createdDev] = await db
      .insert(developers)
      .values({
        userId: targetUserId,
        username: finalUsername,
        displayName: ghUser.name || ghUser.login,
        bio: ghUser.bio || '',
        avatarUrl: ghUser.avatar_url || '',
      })
      .returning();
    devRow = createdDev;
  }

  await db
    .insert(developerVerifications)
    .values({
      developerId: devRow.id,
      githubConnected: true,
    })
    .onConflictDoUpdate({
      target: developerVerifications.developerId,
      set: {
        githubConnected: true,
        updatedAt: new Date(),
      },
    });

  // Store encrypted token server-side only (never returned to client)
  await db
    .insert(githubAccounts)
    .values({
      userId: targetUserId,
      githubUserId: ghUser.id,
      githubLogin: ghUser.login,
      avatarUrl: ghUser.avatar_url || '',
      profileUrl: ghUser.html_url || '',
      accessTokenEncrypted: encryptSecret(accessToken),
      scopes,
    })
    .onConflictDoUpdate({
      target: githubAccounts.userId,
      set: {
        githubUserId: ghUser.id,
        githubLogin: ghUser.login,
        avatarUrl: ghUser.avatar_url || '',
        profileUrl: ghUser.html_url || '',
        accessTokenEncrypted: encryptSecret(accessToken),
        scopes,
        updatedAt: new Date(),
      },
    });

  const sessionToken = signSessionToken({
    userId: userRow.id,
    uid: userRow.uid,
    role: userRow.role,
  });

  return {
    sessionToken,
    user: {
      id: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
      name: userRow.name,
      avatarUrl: userRow.avatarUrl,
      role: userRow.role,
      isSuspended: userRow.isSuspended,
      developerId: devRow.id,
      developerUsername: devRow.username,
      githubConnected: true,
      githubLogin: ghUser.login,
    },
  };
}

// OAuth popup / redirect callback handler (registered on /auth/github/callback and /auth/github/callback/)
export async function handleGitHubOAuthCallback(req: AuthRequest, res: import('express').Response) {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';

  const renderResultPage = (ok: boolean, message: string, token?: string) => {
    const safeMsg = message.replace(/[<>&'"]/g, '');
    const payload = {
      type: ok ? 'OAUTH_AUTH_SUCCESS' : 'OAUTH_AUTH_ERROR',
      token: token || null,
      error: ok ? null : safeMsg,
    };
    const fallbackPath = ok
      ? '/dashboard'
      : `/login?authError=${encodeURIComponent(safeMsg)}`;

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

  if (!process.env.SQL_HOST) {
    return renderResultPage(
      false,
      'Database is not configured on this deployment yet. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in Vercel Environment Variables.'
    );
  }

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
      scope?: string;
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
      id: number;
      login: string;
      name: string | null;
      email: string | null;
      avatar_url: string;
      html_url: string;
      bio: string | null;
    };

    if (!ghUser.email) {
      const emailsRes = await fetch('https://api.github.com/user/emails', {
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'APKHub-Platform/1.0',
        },
      });
      if (emailsRes.ok) {
        const emails = (await emailsRes.json()) as Array<{ email: string; primary: boolean; verified: boolean }>;
        const primary = emails.find((e) => e.primary && e.verified) || emails[0];
        if (primary) ghUser.email = primary.email;
      }
    }

    const result = await upsertGitHubAccountForUser({
      existingUserId: stateCheck.userId,
      ghUser,
      accessToken: tokenJson.access_token,
      scopes: tokenJson.scope || 'read:user,public_repo',
    });

    res.cookie('apkhub_session', result.sessionToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return renderResultPage(true, 'GitHub connected successfully. Closing window...', result.sessionToken);
  } catch (error) {
    console.error('GitHub OAuth callback error:', error);
    return renderResultPage(false, "We couldn't connect your GitHub account. Please try again.");
  }
}
