import express from 'express';
const { Router } = express;
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { ensureSeeded } from '../../db/seed.ts';
import {
  apkAssets,
  appRepositories,
  apps,
  appScreenshots,
  appTags,
  appVerifications,
  categories,
  developers,
  developerVerifications,
  downloads,
  featuredApps,
  releases,
  reports,
  tags,
} from '../../db/schema.ts';
import { isTrustedGitHubDownloadUrl } from '../apkMetadata.ts';
import { hashIpAddress } from '../crypto.ts';
import { createRateLimiter } from '../rateLimit.ts';
import { optionalAuth, type AuthRequest } from '../authMiddleware.ts';

export const publicRoutes = Router();

const trackRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'download-track',
});

const reportRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: 'report-submit',
});

publicRoutes.use((_req, res, next) => {
  if (!process.env.SQL_HOST) {
    return res.status(503).json({
      error:
        'Database is not configured yet. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in Vercel Environment Variables and push the Drizzle schema.',
    });
  }
  return next();
});

async function serializeAppCards(appRows: Array<typeof apps.$inferSelect>) {
  if (appRows.length === 0) return [];
  const appIds = appRows.map((a) => a.id);
  const devIds = [...new Set(appRows.map((a) => a.developerId))];
  const catIds = [...new Set(appRows.map((a) => a.categoryId).filter((v): v is number => v !== null))];

  const [devRows, catRows, verRows, featRows, tagLinks] = await Promise.all([
    db.select().from(developers).where(inArray(developers.id, devIds)),
    catIds.length ? db.select().from(categories).where(inArray(categories.id, catIds)) : Promise.resolve([]),
    db.select().from(appVerifications).where(inArray(appVerifications.appId, appIds)),
    db.select().from(featuredApps).where(inArray(featuredApps.appId, appIds)),
    db
      .select({
        appId: appTags.appId,
        name: tags.name,
        slug: tags.slug,
      })
      .from(appTags)
      .innerJoin(tags, eq(appTags.tagId, tags.id))
      .where(inArray(appTags.appId, appIds)),
  ]);

  const devMap = new Map(devRows.map((d) => [d.id, d]));
  const catMap = new Map(catRows.map((c) => [c.id, c]));
  const verMap = new Map(verRows.map((v) => [v.appId, v]));
  const featMap = new Map(featRows.map((f) => [f.appId, f]));

  return appRows.map((app) => {
    const dev = devMap.get(app.developerId);
    const cat = app.categoryId ? catMap.get(app.categoryId) : undefined;
    const ver = verMap.get(app.id);
    const feat = featMap.get(app.id);
    const appTagList = tagLinks.filter((t) => t.appId === app.id).map((t) => ({ name: t.name, slug: t.slug }));

    return {
      id: app.id,
      slug: app.slug,
      name: app.name,
      packageName: app.packageName,
      shortDescription: app.shortDescription,
      iconUrl: app.iconUrl,
      latestVersionName: app.latestVersionName,
      latestVersionCode: app.latestVersionCode,
      downloadCount: app.downloadCount,
      isDemo: app.isDemo,
      publishedAt: app.publishedAt,
      updatedAt: app.updatedAt,
      category: cat ? { id: cat.id, name: cat.name, slug: cat.slug } : null,
      developer: dev
        ? {
            id: dev.id,
            username: dev.username,
            displayName: dev.displayName,
            avatarUrl: dev.avatarUrl,
            isVerified: dev.isVerified,
          }
        : null,
      verification: {
        githubConnected: ver?.githubConnected ?? false,
        repositoryVerified: ver?.repositoryVerified ?? false,
        platformReviewed: ver?.platformReviewed ?? false,
      },
      featured: feat ? { label: feat.label, position: feat.position } : null,
      tags: appTagList,
    };
  });
}

// GET /api/categories
publicRoutes.get('/categories', async (_req, res) => {
  try {
    if (!process.env.SQL_HOST) {
      return res.status(503).json({
        error: 'Database is not configured. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in environment variables.',
      });
    }
    await ensureSeeded();
    const rows = await db.select().from(categories).orderBy(categories.sortOrder, categories.name);
    res.json({ categories: rows });
  } catch (error) {
    console.error('GET /api/categories error:', error);
    res.status(500).json({ error: 'Failed to load categories.' });
  }
});

// GET /api/home — curated home feed for public landing page
publicRoutes.get('/home', async (_req, res) => {
  try {
    if (!process.env.SQL_HOST) {
      return res.status(503).json({
        error: 'Database is not configured yet. Add SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in Vercel Environment Variables and push the Drizzle schema.',
      });
    }
    await ensureSeeded();
    const publishedFilter = eq(apps.status, 'published');

    const [cats, newestRaw, popularRaw, recentlyUpdatedRaw, featuredRaw, featuredDevs] = await Promise.all([
      db.select().from(categories).orderBy(categories.sortOrder),
      db.select().from(apps).where(publishedFilter).orderBy(desc(apps.publishedAt), desc(apps.id)).limit(6),
      db.select().from(apps).where(publishedFilter).orderBy(desc(apps.downloadCount)).limit(6),
      db.select().from(apps).where(publishedFilter).orderBy(desc(apps.updatedAt)).limit(6),
      db
        .select({ app: apps })
        .from(featuredApps)
        .innerJoin(apps, eq(featuredApps.appId, apps.id))
        .where(publishedFilter)
        .orderBy(featuredApps.position)
        .limit(4),
      db
        .select()
        .from(developers)
        .where(and(eq(developers.isSuspended, false), eq(developers.isFeatured, true)))
        .limit(4),
    ]);

    const [newest, popular, recentlyUpdated, featured] = await Promise.all([
      serializeAppCards(newestRaw),
      serializeAppCards(popularRaw),
      serializeAppCards(recentlyUpdatedRaw),
      serializeAppCards(featuredRaw.map((f) => f.app)),
    ]);

    res.json({
      categories: cats,
      featured,
      newReleases: newest,
      recentlyUpdated,
      popularApps: popular,
      featuredDevelopers: featuredDevs.map((d) => ({
        id: d.id,
        username: d.username,
        displayName: d.displayName,
        bio: d.bio,
        avatarUrl: d.avatarUrl,
        isVerified: d.isVerified,
      })),
    });
  } catch (error) {
    console.error('GET /api/home error:', error);
    res.status(500).json({ error: 'Failed to load home catalog.' });
  }
});

// GET /api/apps & GET /api/search
async function handleListApps(req: AuthRequest, res: import('express').Response) {
  try {
    await ensureSeeded();
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const categorySlug = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const tagSlug = typeof req.query.tag === 'string' ? req.query.tag.trim() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(48, Math.max(1, parseInt(String(req.query.limit || '18'), 10) || 18));
    const offset = (page - 1) * limit;

    const conditions = [eq(apps.status, 'published')];

    if (categorySlug) {
      const [cat] = await db.select().from(categories).where(eq(categories.slug, categorySlug));
      if (!cat) {
        return res.json({ apps: [], total: 0, page, limit, hasMore: false });
      }
      conditions.push(eq(apps.categoryId, cat.id));
    }

    if (tagSlug) {
      const [tagRow] = await db.select().from(tags).where(eq(tags.slug, tagSlug));
      if (!tagRow) {
        return res.json({ apps: [], total: 0, page, limit, hasMore: false });
      }
      const linked = await db.select({ appId: appTags.appId }).from(appTags).where(eq(appTags.tagId, tagRow.id));
      const ids = linked.map((l) => l.appId);
      if (ids.length === 0) {
        return res.json({ apps: [], total: 0, page, limit, hasMore: false });
      }
      conditions.push(inArray(apps.id, ids));
    }

    if (q) {
      const pattern = `%${q}%`;
      const matchingDevs = await db
        .select({ id: developers.id })
        .from(developers)
        .where(or(ilike(developers.displayName, pattern), ilike(developers.username, pattern)));
      const matchingTags = await db
        .select({ appId: appTags.appId })
        .from(appTags)
        .innerJoin(tags, eq(appTags.tagId, tags.id))
        .where(ilike(tags.name, pattern));

      const searchBranches = [
        ilike(apps.name, pattern),
        ilike(apps.shortDescription, pattern),
        ilike(apps.packageName, pattern),
      ];
      if (matchingDevs.length > 0) {
        searchBranches.push(inArray(apps.developerId, matchingDevs.map((d) => d.id)));
      }
      if (matchingTags.length > 0) {
        searchBranches.push(inArray(apps.id, matchingTags.map((t) => t.appId)));
      }
      const combined = or(...searchBranches);
      if (combined) conditions.push(combined);
    }

    const orderBy =
      sort === 'popular'
        ? desc(apps.downloadCount)
        : sort === 'updated'
          ? desc(apps.updatedAt)
          : desc(apps.publishedAt);

    const whereExpr = conditions.length === 1 ? conditions[0] : and(...conditions);

    const [totalRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(apps)
      .where(whereExpr);
    const total = totalRow?.count ?? 0;

    const rows = await db.select().from(apps).where(whereExpr).orderBy(orderBy, desc(apps.id)).limit(limit).offset(offset);
    const serialized = await serializeAppCards(rows);

    res.json({
      apps: serialized,
      total,
      page,
      limit,
      hasMore: offset + serialized.length < total,
    });
  } catch (error) {
    console.error('GET /api/apps error:', error);
    res.status(500).json({ error: 'Failed to search applications.' });
  }
}

publicRoutes.get('/apps', handleListApps);
publicRoutes.get('/search', handleListApps);

// GET /api/apps/:slug
publicRoutes.get('/apps/:slug', async (req, res) => {
  try {
    await ensureSeeded();
    const { slug } = req.params;
    const [appRow] = await db.select().from(apps).where(eq(apps.slug, slug));
    if (!appRow || appRow.status !== 'published') {
      return res.status(404).json({ error: 'Application not found.' });
    }

    const [devRows, catRows, repoRows, verRows, screenshotRows, tagRows, releaseRows] = await Promise.all([
      db.select().from(developers).where(eq(developers.id, appRow.developerId)),
      appRow.categoryId ? db.select().from(categories).where(eq(categories.id, appRow.categoryId)) : Promise.resolve([]),
      db.select().from(appRepositories).where(eq(appRepositories.appId, appRow.id)),
      db.select().from(appVerifications).where(eq(appVerifications.appId, appRow.id)),
      db.select().from(appScreenshots).where(eq(appScreenshots.appId, appRow.id)).orderBy(appScreenshots.sortOrder),
      db
        .select({ name: tags.name, slug: tags.slug })
        .from(appTags)
        .innerJoin(tags, eq(appTags.tagId, tags.id))
        .where(eq(appTags.appId, appRow.id)),
      db
        .select()
        .from(releases)
        .where(and(eq(releases.appId, appRow.id), eq(releases.isDraft, false)))
        .orderBy(desc(releases.isLatest), desc(releases.publishedAt), desc(releases.id)),
    ]);

    const releaseIds = releaseRows.map((r) => r.id);
    const assetRows = releaseIds.length
      ? await db.select().from(apkAssets).where(inArray(apkAssets.releaseId, releaseIds))
      : [];

    const releasesWithAssets = releaseRows.map((rel) => ({
      id: rel.id,
      tagName: rel.tagName,
      releaseName: rel.releaseName,
      releaseNotes: rel.releaseNotes,
      publishedAt: rel.publishedAt,
      githubReleaseUrl: rel.githubReleaseUrl,
      isPrerelease: rel.isPrerelease,
      isDeletedUpstream: rel.isDeletedUpstream,
      isLatest: rel.isLatest,
      assets: assetRows
        .filter((a) => a.releaseId === rel.id)
        .map((a) => ({
          id: a.id,
          fileName: a.fileName,
          downloadUrl: a.downloadUrl,
          sizeBytes: a.sizeBytes,
          apkFileSha256: a.apkFileSha256,
          signingCertificateSha256: a.signingCertificateSha256,
          signingIdentityChanged: a.signingIdentityChanged,
          packageName: a.packageName,
          versionName: a.versionName,
          versionCode: a.versionCode,
          minSdk: a.minSdk,
          targetSdk: a.targetSdk,
          architecture: a.architecture,
        })),
    }));

    const dev = devRows[0];
    const repo = repoRows[0];
    const ver = verRows[0];

    res.json({
      app: {
        id: appRow.id,
        slug: appRow.slug,
        name: appRow.name,
        packageName: appRow.packageName,
        shortDescription: appRow.shortDescription,
        fullDescription: appRow.fullDescription,
        iconUrl: appRow.iconUrl,
        websiteUrl: appRow.websiteUrl,
        privacyPolicyUrl: appRow.privacyPolicyUrl,
        supportUrl: appRow.supportUrl,
        isDemo: appRow.isDemo,
        latestVersionName: appRow.latestVersionName,
        latestVersionCode: appRow.latestVersionCode,
        downloadCount: appRow.downloadCount,
        publishedAt: appRow.publishedAt,
        updatedAt: appRow.updatedAt,
        category: catRows[0] ? { id: catRows[0].id, name: catRows[0].name, slug: catRows[0].slug } : null,
        developer: dev
          ? {
              id: dev.id,
              username: dev.username,
              displayName: dev.displayName,
              bio: dev.bio,
              websiteUrl: dev.websiteUrl,
              avatarUrl: dev.avatarUrl,
              isVerified: dev.isVerified,
            }
          : null,
        repository: repo
          ? {
              fullName: repo.fullName,
              htmlUrl: repo.htmlUrl,
              stargazersCount: repo.stargazersCount,
              defaultBranch: repo.defaultBranch,
              lastSyncedAt: repo.lastSyncedAt,
            }
          : null,
        verification: {
          githubConnected: ver?.githubConnected ?? false,
          repositoryVerified: ver?.repositoryVerified ?? false,
          platformReviewed: ver?.platformReviewed ?? false,
        },
        screenshots: screenshotRows,
        tags: tagRows,
        releases: releasesWithAssets,
      },
    });
  } catch (error) {
    console.error('GET /api/apps/:slug error:', error);
    res.status(500).json({ error: 'Failed to load application details.' });
  }
});

// GET /api/apps/:slug/releases (dedicated endpoint for Kotlin companion app & release history)
publicRoutes.get('/apps/:slug/releases', async (req, res) => {
  try {
    await ensureSeeded();
    const [appRow] = await db.select().from(apps).where(eq(apps.slug, req.params.slug));
    if (!appRow || appRow.status !== 'published') {
      return res.status(404).json({ error: 'Application not found.' });
    }
    const releaseRows = await db
      .select()
      .from(releases)
      .where(and(eq(releases.appId, appRow.id), eq(releases.isDraft, false)))
      .orderBy(desc(releases.isLatest), desc(releases.publishedAt), desc(releases.id));

    const releaseIds = releaseRows.map((r) => r.id);
    const assetRows = releaseIds.length
      ? await db.select().from(apkAssets).where(inArray(apkAssets.releaseId, releaseIds))
      : [];

    res.json({
      appSlug: appRow.slug,
      packageName: appRow.packageName,
      latestVersionName: appRow.latestVersionName,
      latestVersionCode: appRow.latestVersionCode,
      releases: releaseRows.map((r) => ({
        ...r,
        assets: assetRows.filter((a) => a.releaseId === r.id),
      })),
    });
  } catch (error) {
    console.error('GET /api/apps/:slug/releases error:', error);
    res.status(500).json({ error: 'Failed to load release history.' });
  }
});

// GET /api/developers/:username
publicRoutes.get('/developers/:username', async (req, res) => {
  try {
    await ensureSeeded();
    const [dev] = await db.select().from(developers).where(eq(developers.username, req.params.username));
    if (!dev || dev.isSuspended) {
      return res.status(404).json({ error: 'Developer profile not found.' });
    }
    const [devVer, devApps] = await Promise.all([
      db.select().from(developerVerifications).where(eq(developerVerifications.developerId, dev.id)),
      db
        .select()
        .from(apps)
        .where(and(eq(apps.developerId, dev.id), eq(apps.status, 'published')))
        .orderBy(desc(apps.updatedAt)),
    ]);

    const serializedApps = await serializeAppCards(devApps);

    res.json({
      developer: {
        id: dev.id,
        username: dev.username,
        displayName: dev.displayName,
        bio: dev.bio,
        websiteUrl: dev.websiteUrl,
        avatarUrl: dev.avatarUrl,
        isVerified: dev.isVerified,
        createdAt: dev.createdAt,
        verification: {
          githubConnected: devVer[0]?.githubConnected ?? false,
          identityVerified: devVer[0]?.identityVerified ?? false,
        },
      },
      apps: serializedApps,
    });
  } catch (error) {
    console.error('GET /api/developers/:username error:', error);
    res.status(500).json({ error: 'Failed to load developer profile.' });
  }
});

// POST /api/downloads/track — tracks genuine download-click event and validates GitHub Release URL
publicRoutes.post('/downloads/track', trackRateLimiter, async (req, res) => {
  try {
    const assetId = Number(req.body?.assetId);
    if (!Number.isInteger(assetId) || assetId <= 0) {
      return res.status(400).json({ error: 'Valid assetId is required.' });
    }

    const [asset] = await db.select().from(apkAssets).where(eq(apkAssets.id, assetId));
    if (!asset) {
      return res.status(404).json({ error: 'APK asset not found.' });
    }

    const [rel] = await db.select().from(releases).where(eq(releases.id, asset.releaseId));
    if (!rel || rel.isDeletedUpstream) {
      return res.status(410).json({ error: 'This release has been removed on GitHub and is no longer available.' });
    }

    const [appRow] = await db.select().from(apps).where(eq(apps.id, rel.appId));
    if (!appRow || appRow.status !== 'published') {
      return res.status(404).json({ error: 'Application is unavailable.' });
    }

    if (!isTrustedGitHubDownloadUrl(asset.downloadUrl)) {
      return res.status(400).json({ error: 'Invalid release asset source URL.' });
    }

    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : undefined) ||
      req.ip ||
      'unknown';
    const ua = String(req.headers['user-agent'] || '').toLowerCase();
    const uaFamily = ua.includes('android')
      ? 'android'
      : ua.includes('iphone') || ua.includes('ipad')
        ? 'ios'
        : ua.includes('windows') || ua.includes('macintosh') || ua.includes('linux')
          ? 'desktop'
          : 'other';

    await db.insert(downloads).values({
      appId: appRow.id,
      releaseId: rel.id,
      assetId: asset.id,
      eventType: 'download_clicked',
      ipHash: hashIpAddress(ip),
      userAgentFamily: uaFamily,
    });

    await db
      .update(apps)
      .set({ downloadCount: sql`${apps.downloadCount} + 1` })
      .where(eq(apps.id, appRow.id));

    res.json({
      downloadUrl: asset.downloadUrl,
      fileName: asset.fileName,
      sizeBytes: asset.sizeBytes,
      apkFileSha256: asset.apkFileSha256,
      isDemo: appRow.isDemo,
      source: 'GitHub Release',
    });
  } catch (error) {
    console.error('POST /api/downloads/track error:', error);
    res.status(500).json({ error: 'Failed to prepare download.' });
  }
});

// POST /api/reports
const ALLOWED_REPORT_REASONS = new Set([
  'malware',
  'fake_app',
  'copyright',
  'scam',
  'broken_apk',
  'misleading',
  'other',
]);

publicRoutes.post('/reports', reportRateLimiter, optionalAuth, async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.body?.appId);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const details = typeof req.body?.details === 'string' ? req.body.details.trim().slice(0, 2000) : '';

    if (!Number.isInteger(appId) || appId <= 0) {
      return res.status(400).json({ error: 'Valid appId is required.' });
    }
    if (!ALLOWED_REPORT_REASONS.has(reason)) {
      return res.status(400).json({ error: 'Please select a valid report reason.' });
    }

    const [appRow] = await db.select().from(apps).where(eq(apps.id, appId));
    if (!appRow) {
      return res.status(404).json({ error: 'Application not found.' });
    }

    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : undefined) ||
      req.ip ||
      'unknown';

    await db.insert(reports).values({
      appId: appRow.id,
      reporterUserId: req.currentUser?.id ?? null,
      reason,
      details,
      reporterIpHash: hashIpAddress(ip),
      status: 'open',
    });

    res.status(201).json({
      message: 'Thanks. Your report has been received.',
    });
  } catch (error) {
    console.error('POST /api/reports error:', error);
    res.status(500).json({ error: 'Unable to submit report right now.' });
  }
});
