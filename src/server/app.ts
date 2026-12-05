import express from 'express';
import cookieParser from 'cookie-parser';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { apps, developers } from '../db/schema.ts';
import { publicRoutes } from './routes/publicRoutes.ts';
import { authRoutes, handleGitHubOAuthCallback } from './routes/authRoutes.ts';
import { developerRoutes } from './routes/developerRoutes.ts';
import { webhookRoutes } from './routes/webhookRoutes.ts';
import { adminRoutes } from './routes/adminRoutes.ts';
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
      dbConfigured: Boolean(process.env.SQL_HOST),
    });
  });

  // GitHub OAuth Popup Callbacks (both with and without trailing slash)
  app.get(['/auth/github/callback', '/auth/github/callback/'], handleGitHubOAuthCallback);

  // Core API Routes (mount specific prefixes before general /api public router)
  app.use('/api/auth', authRoutes);
  app.use('/api/developer', developerRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', publicRoutes);

  // SEO: robots.txt and dynamic sitemap.xml
  app.get('/robots.txt', (_req, res) => {
    const baseUrl = getAppBaseUrl();
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /dashboard\nDisallow: /admin\nDisallow: /api/\nSitemap: ${baseUrl}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', async (_req, res) => {
    const baseUrl = getAppBaseUrl();
    try {
      const [publishedApps, activeDevs] = await Promise.all([
        db.select({ slug: apps.slug, updatedAt: apps.updatedAt }).from(apps).where(eq(apps.status, 'published')),
        db.select({ username: developers.username, updatedAt: developers.updatedAt }).from(developers),
      ]);
      const urls = [
        `<url><loc>${baseUrl}/</loc></url>`,
        `<url><loc>${baseUrl}/explore</loc></url>`,
        `<url><loc>${baseUrl}/install-guide</loc></url>`,
        ...publishedApps.map(
          (a) =>
            `<url><loc>${baseUrl}/apps/${encodeURIComponent(a.slug)}</loc><lastmod>${a.updatedAt.toISOString()}</lastmod></url>`
        ),
        ...activeDevs.map(
          (d) =>
            `<url><loc>${baseUrl}/developers/${encodeURIComponent(d.username)}</loc><lastmod>${d.updatedAt.toISOString()}</lastmod></url>`
        ),
      ];
      res
        .type('application/xml')
        .send(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
        );
    } catch {
      res
        .type('application/xml')
        .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${baseUrl}/</loc></url></urlset>`);
    }
  });

  // Global JSON error handler so API errors never fall back to non-JSON HTML responses
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled Express error:', err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
