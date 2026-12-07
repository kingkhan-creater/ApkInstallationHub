import express from 'express';
import cookieParser from 'cookie-parser';
import { authRoutes, handleGitHubOAuthCallback } from './routes/authRoutes.ts';
import { githubRoutes } from './routes/githubRoutes.ts';
import { fdroidRoutes } from './routes/fdroidRoutes.ts';
import { webhookRoutes } from './routes/webhookRoutes.ts';
import { createRateLimiter } from './rateLimit.ts';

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

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Raw body parser MUST precede express.json() for GitHub Webhook HMAC verification
  app.use('/api/webhooks', express.raw({ type: 'application/json', limit: '2mb' }), webhookRoutes);

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Global API rate limit
  app.use(
    '/api',
    createRateLimiter({
      windowMs: 60 * 1000,
      maxRequests: 180,
      keyPrefix: 'api-global',
    })
  );

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'apkhub',
      storage: 'firestore',
      githubOAuthConfigured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    });
  });

  // GitHub OAuth Popup / Redirect Callbacks
  app.get(['/auth/github/callback', '/auth/github/callback/'], handleGitHubOAuthCallback);

  // Stateless API Routes (auth + GitHub API proxy + F-Droid catalog proxy + webhooks)
  app.use('/api/auth', authRoutes);
  app.use('/api/github', githubRoutes);
  app.use('/api/fdroid', fdroidRoutes);

  // SEO: robots.txt and sitemap.xml
  app.get('/robots.txt', (_req, res) => {
    const baseUrl = getAppBaseUrl();
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /dashboard\nDisallow: /admin\nDisallow: /api/\nSitemap: ${baseUrl}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', (_req, res) => {
    const baseUrl = getAppBaseUrl();
    const urls = [
      `<url><loc>${baseUrl}/</loc></url>`,
      `<url><loc>${baseUrl}/explore</loc></url>`,
      `<url><loc>${baseUrl}/install-guide</loc></url>`,
    ];
    res
      .type('application/xml')
      .send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
      );
  });

  // Global JSON error handler
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled Express error:', err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
