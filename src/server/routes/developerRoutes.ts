import crypto from 'node:crypto';
import express from 'express';
const { Router } = express;
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  apkAssets,
  appRepositories,
  apps,
  appScreenshots,
  appTags,
  appVerifications,
  auditLogs,
  categories,
  developers,
  downloads,
  githubAccounts,
  notifications,
  releases,
  tags,
} from '../../db/schema.ts';
import { isSupportedApkAsset, detectArchitecture, parseVersionInfo } from '../apkMetadata.ts';
import { requireAuth, type AuthRequest } from '../authMiddleware.ts';
import { decryptSecret, encryptSecret } from '../crypto.ts';
import {
  fetchGitHubReleases,
  fetchGitHubRepo,
  fetchUserGitHubRepos,
  GitHubApiError,
  syncAppReleasesFromGitHub,
} from '../githubService.ts';

export const developerRoutes = Router();

developerRoutes.use(requireAuth);

async function getDeveloperToken(userId: number): Promise<string | undefined> {
  const [gh] = await db.select().from(githubAccounts).where(eq(githubAccounts.userId, userId));
  if (!gh || !gh.accessTokenEncrypted) return undefined;
  return decryptSecret(gh.accessTokenEncrypted) || undefined;
}

async function getOwnedApp(appId: number, developerId: number | null) {
  if (!developerId) return null;
  const [appRow] = await db
    .select()
    .from(apps)
    .where(and(eq(apps.id, appId), eq(apps.developerId, developerId)));
  return appRow ?? null;
}

// GET /api/developer/overview
developerRoutes.get('/overview', async (req: AuthRequest, res) => {
  try {
    const user = req.currentUser!;
    if (!user.developerId) {
      return res.json({ apps: [], totalDownloads: 0, totalReleases: 0, notifications: [] });
    }

    const [devRow, devApps, ghRow, notifRows] = await Promise.all([
      db.select().from(developers).where(eq(developers.id, user.developerId)),
      db.select().from(apps).where(eq(apps.developerId, user.developerId)).orderBy(desc(apps.updatedAt)),
      db.select().from(githubAccounts).where(eq(githubAccounts.userId, user.id)),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, user.id))
        .orderBy(desc(notifications.createdAt))
        .limit(15),
    ]);

    const appIds = devApps.map((a) => a.id);
    const repoRows = appIds.length
      ? await db.select().from(appRepositories).where(inArray(appRepositories.appId, appIds))
      : [];
    const relCounts = appIds.length
      ? await db
          .select({ appId: releases.appId, count: sql<number>`count(*)::int` })
          .from(releases)
          .where(inArray(releases.appId, appIds))
          .groupBy(releases.appId)
      : [];

    const repoMap = new Map(repoRows.map((r) => [r.appId, r]));
    const relCountMap = new Map(relCounts.map((r) => [r.appId, r.count]));
    const totalDownloads = devApps.reduce((sum, a) => sum + a.downloadCount, 0);
    const totalReleases = relCounts.reduce((sum, r) => sum + r.count, 0);

    res.json({
      developer: devRow[0] ?? null,
      githubAccount: ghRow[0]
        ? {
            githubLogin: ghRow[0].githubLogin,
            avatarUrl: ghRow[0].avatarUrl,
            profileUrl: ghRow[0].profileUrl,
            scopes: ghRow[0].scopes,
            connectedAt: ghRow[0].connectedAt,
          }
        : null,
      totalDownloads,
      totalReleases,
      apps: devApps.map((a) => ({
        ...a,
        repository: repoMap.get(a.id)
          ? {
              fullName: repoMap.get(a.id)!.fullName,
              htmlUrl: repoMap.get(a.id)!.htmlUrl,
              lastSyncedAt: repoMap.get(a.id)!.lastSyncedAt,
              syncStatus: repoMap.get(a.id)!.syncStatus,
              syncError: repoMap.get(a.id)!.syncError,
            }
          : null,
        releaseCount: relCountMap.get(a.id) ?? 0,
      })),
      notifications: notifRows,
    });
  } catch (error) {
    console.error('GET /api/developer/overview error:', error);
    res.status(500).json({ error: 'Failed to load developer dashboard.' });
  }
});

// GET /api/developer/github/repos — lists connected user's GitHub repositories
developerRoutes.get('/github/repos', async (req: AuthRequest, res) => {
  try {
    const token = await getDeveloperToken(req.currentUser!.id);
    if (!token) {
      return res.status(400).json({
        error: 'GitHub account is not connected yet. Connect GitHub or inspect a public repository by owner/name.',
        requiresGitHub: true,
      });
    }
    const repos = await fetchUserGitHubRepos(token);
    res.json({ repos });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to fetch GitHub repositories.' });
  }
});

// GET /api/developer/github/inspect?fullName=owner/repo — live GitHub API lookup of repository + releases
developerRoutes.get('/github/inspect', async (req: AuthRequest, res) => {
  try {
    const fullName = typeof req.query.fullName === 'string' ? req.query.fullName.trim() : '';
    const cleaned = fullName
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');

    const parts = cleaned.split('/');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return res.status(400).json({ error: 'Enter a repository as owner/repo or a GitHub repository URL.' });
    }

    const token = await getDeveloperToken(req.currentUser!.id);
    const [repoMeta, rawReleases] = await Promise.all([
      fetchGitHubRepo(parts[0], parts[1], token),
      fetchGitHubReleases(parts[0], parts[1], token),
    ]);

    const detectedReleases = rawReleases
      .filter((r) => !r.draft)
      .map((r) => {
        const apkAssetsList = (r.assets || [])
          .filter((a) => isSupportedApkAsset(a.name))
          .map((a) => ({
            githubAssetId: a.id,
            fileName: a.name,
            sizeBytes: a.size,
            downloadUrl: a.browser_download_url,
            architecture: detectArchitecture(a.name),
          }));
        const parsed = parseVersionInfo(r.tag_name);
        return {
          githubReleaseId: r.id,
          tagName: r.tag_name,
          releaseName: r.name || r.tag_name,
          releaseNotes: r.body || '',
          publishedAt: r.published_at || r.created_at,
          isPrerelease: r.prerelease,
          versionName: parsed.versionName,
          versionCode: parsed.versionCode,
          apkAssets: apkAssetsList,
        };
      });

    res.json({
      repository: repoMeta,
      releases: detectedReleases,
    });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    res.status(500).json({ error: 'Unable to inspect GitHub repository.' });
  }
});

// POST /api/developer/apps — Create new app listing from GitHub repository and sync releases
developerRoutes.post('/apps', async (req: AuthRequest, res) => {
  try {
    const user = req.currentUser!;
    if (!user.developerId) {
      return res.status(400).json({ error: 'Developer profile missing.' });
    }

    const repoFullName = typeof req.body?.repoFullName === 'string' ? req.body.repoFullName.trim() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const shortDescription = typeof req.body?.shortDescription === 'string' ? req.body.shortDescription.trim() : '';
    const fullDescription = typeof req.body?.fullDescription === 'string' ? req.body.fullDescription.trim() : '';
    const packageName = typeof req.body?.packageName === 'string' ? req.body.packageName.trim() : '';
    const categoryId = req.body?.categoryId ? Number(req.body.categoryId) : null;
    const websiteUrl = typeof req.body?.websiteUrl === 'string' ? req.body.websiteUrl.trim() : '';
    const privacyPolicyUrl = typeof req.body?.privacyPolicyUrl === 'string' ? req.body.privacyPolicyUrl.trim() : '';
    const supportUrl = typeof req.body?.supportUrl === 'string' ? req.body.supportUrl.trim() : '';
    const iconUrl = typeof req.body?.iconUrl === 'string' ? req.body.iconUrl.trim() : '';
    const publishImmediately = req.body?.publish !== false;
    const tagNames = Array.isArray(req.body?.tags)
      ? req.body.tags.filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 8)
      : [];
    const screenshotsInput = Array.isArray(req.body?.screenshots)
      ? req.body.screenshots
          .filter((s: unknown): s is { imageUrl: string; caption?: string } =>
            Boolean(s && typeof s === 'object' && typeof (s as { imageUrl?: unknown }).imageUrl === 'string')
          )
          .slice(0, 6)
      : [];

    if (!repoFullName.includes('/')) {
      return res.status(400).json({ error: 'Valid GitHub repository (owner/repo) is required.' });
    }
    if (!name || name.length < 2 || name.length > 80) {
      return res.status(400).json({ error: 'App name must be between 2 and 80 characters.' });
    }
    if (!packageName || !/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(packageName)) {
      return res.status(400).json({ error: 'Provide a valid Android package name (e.g., com.example.myapp).' });
    }
    if (!shortDescription || shortDescription.length < 8) {
      return res.status(400).json({ error: 'Short description must be at least 8 characters.' });
    }

    const [owner, repoName] = repoFullName.split('/');
    const token = await getDeveloperToken(user.id);
    const repoMeta = await fetchGitHubRepo(owner, repoName, token);

    const existingRepo = await db
      .select()
      .from(appRepositories)
      .where(eq(appRepositories.githubRepositoryId, repoMeta.id));
    if (existingRepo[0]) {
      return res.status(409).json({ error: 'This GitHub repository is already linked to an app listing.' });
    }

    const baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'android-app';
    let slug = baseSlug;
    const existingSlug = await db.select().from(apps).where(eq(apps.slug, slug));
    if (existingSlug[0]) {
      slug = `${baseSlug}-${Date.now().toString().slice(-4)}`;
    }

    const webhookSecret = crypto.randomBytes(24).toString('hex');

    const [createdApp] = await db
      .insert(apps)
      .values({
        developerId: user.developerId,
        categoryId: categoryId || null,
        slug,
        name,
        packageName,
        shortDescription,
        fullDescription: fullDescription || shortDescription,
        iconUrl,
        websiteUrl,
        privacyPolicyUrl,
        supportUrl,
        status: publishImmediately ? 'published' : 'draft',
        isDemo: false,
        publishedAt: publishImmediately ? new Date() : null,
      })
      .returning();

    await db.insert(appRepositories).values({
      appId: createdApp.id,
      githubRepositoryId: repoMeta.id,
      owner: repoMeta.owner,
      name: repoMeta.name,
      fullName: repoMeta.fullName,
      htmlUrl: repoMeta.htmlUrl,
      description: repoMeta.description,
      defaultBranch: repoMeta.defaultBranch,
      stargazersCount: repoMeta.stargazersCount,
      webhookSecretEncrypted: encryptSecret(webhookSecret),
      syncStatus: 'idle',
    });

    await db.insert(appVerifications).values({
      appId: createdApp.id,
      githubConnected: Boolean(token),
      repositoryVerified: true,
      platformReviewed: false,
    });

    for (const rawTag of tagNames) {
      const tName = rawTag.trim();
      const tSlug = tName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (!tSlug) continue;
      await db.insert(tags).values({ slug: tSlug, name: tName }).onConflictDoNothing();
      const [tagRow] = await db.select().from(tags).where(eq(tags.slug, tSlug));
      if (tagRow) {
        await db.insert(appTags).values({ appId: createdApp.id, tagId: tagRow.id }).onConflictDoNothing();
      }
    }

    if (screenshotsInput.length > 0) {
      await db.insert(appScreenshots).values(
        screenshotsInput.map((s: { imageUrl: string; caption?: string }, idx: number) => ({
          appId: createdApp.id,
          imageUrl: s.imageUrl,
          caption: s.caption || '',
          sortOrder: idx + 1,
        }))
      );
    }

    // Perform initial release sync from GitHub
    const syncResult = await syncAppReleasesFromGitHub(createdApp.id, {
      accessToken: token,
      notifyUserId: user.id,
    });

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      action: 'app.created',
      targetType: 'app',
      targetId: String(createdApp.id),
      metadataJson: { slug: createdApp.slug, repo: repoMeta.fullName },
    });

    res.status(201).json({
      app: createdApp,
      syncResult,
      webhookSecret,
    });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('POST /api/developer/apps error:', error);
    res.status(500).json({ error: 'Failed to create app listing.' });
  }
});

// GET /api/developer/apps/:id
developerRoutes.get('/apps/:id', async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const appRow = await getOwnedApp(appId, req.currentUser!.developerId);
    if (!appRow) {
      return res.status(404).json({ error: 'App not found or access denied.' });
    }

    const [repoRows, relRows, verRows, screenshotRows, tagRows] = await Promise.all([
      db.select().from(appRepositories).where(eq(appRepositories.appId, appId)),
      db.select().from(releases).where(eq(releases.appId, appId)).orderBy(desc(releases.publishedAt), desc(releases.id)),
      db.select().from(appVerifications).where(eq(appVerifications.appId, appId)),
      db.select().from(appScreenshots).where(eq(appScreenshots.appId, appId)).orderBy(appScreenshots.sortOrder),
      db
        .select({ name: tags.name, slug: tags.slug })
        .from(appTags)
        .innerJoin(tags, eq(appTags.tagId, tags.id))
        .where(eq(appTags.appId, appId)),
    ]);

    const relIds = relRows.map((r) => r.id);
    const assetRows = relIds.length
      ? await db.select().from(apkAssets).where(inArray(apkAssets.releaseId, relIds))
      : [];

    const repo = repoRows[0];

    res.json({
      app: appRow,
      repository: repo
        ? {
            id: repo.id,
            fullName: repo.fullName,
            htmlUrl: repo.htmlUrl,
            defaultBranch: repo.defaultBranch,
            stargazersCount: repo.stargazersCount,
            lastSyncedAt: repo.lastSyncedAt,
            syncStatus: repo.syncStatus,
            syncError: repo.syncError,
            webhookSecretConfigured: Boolean(repo.webhookSecretEncrypted),
          }
        : null,
      verification: verRows[0] ?? null,
      screenshots: screenshotRows,
      tags: tagRows,
      releases: relRows.map((r) => ({
        ...r,
        assets: assetRows.filter((a) => a.releaseId === r.id),
      })),
    });
  } catch (error) {
    console.error('GET /api/developer/apps/:id error:', error);
    res.status(500).json({ error: 'Failed to load app details.' });
  }
});

// PATCH /api/developer/apps/:id
developerRoutes.patch('/apps/:id', async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const appRow = await getOwnedApp(appId, req.currentUser!.developerId);
    if (!appRow) {
      return res.status(404).json({ error: 'App not found or access denied.' });
    }

    const updates: Partial<typeof apps.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
      updates.name = req.body.name.trim();
    }
    if (typeof req.body?.shortDescription === 'string') {
      updates.shortDescription = req.body.shortDescription.trim();
    }
    if (typeof req.body?.fullDescription === 'string') {
      updates.fullDescription = req.body.fullDescription.trim();
    }
    if (typeof req.body?.websiteUrl === 'string') updates.websiteUrl = req.body.websiteUrl.trim();
    if (typeof req.body?.privacyPolicyUrl === 'string') updates.privacyPolicyUrl = req.body.privacyPolicyUrl.trim();
    if (typeof req.body?.supportUrl === 'string') updates.supportUrl = req.body.supportUrl.trim();
    if (typeof req.body?.iconUrl === 'string') updates.iconUrl = req.body.iconUrl.trim();
    if (req.body?.categoryId !== undefined) {
      updates.categoryId = req.body.categoryId ? Number(req.body.categoryId) : null;
    }
    if (req.body?.status === 'published' || req.body?.status === 'unpublished' || req.body?.status === 'draft') {
      if (appRow.status === 'hidden' || appRow.status === 'rejected') {
        return res.status(403).json({ error: 'Cannot change status of an app moderated by an administrator.' });
      }
      updates.status = req.body.status;
      if (req.body.status === 'published' && !appRow.publishedAt) {
        updates.publishedAt = new Date();
      }
    }

    const [updated] = await db.update(apps).set(updates).where(eq(apps.id, appId)).returning();

    if (Array.isArray(req.body?.tags)) {
      await db.delete(appTags).where(eq(appTags.appId, appId));
      for (const raw of req.body.tags.slice(0, 8)) {
        if (typeof raw !== 'string' || !raw.trim()) continue;
        const tName = raw.trim();
        const tSlug = tName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        if (!tSlug) continue;
        await db.insert(tags).values({ slug: tSlug, name: tName }).onConflictDoNothing();
        const [tRow] = await db.select().from(tags).where(eq(tags.slug, tSlug));
        if (tRow) await db.insert(appTags).values({ appId, tagId: tRow.id }).onConflictDoNothing();
      }
    }

    res.json({ app: updated });
  } catch (error) {
    console.error('PATCH /api/developer/apps/:id error:', error);
    res.status(500).json({ error: 'Failed to update app.' });
  }
});

// POST /api/developer/apps/:id/sync — Manual Sync GitHub Releases
developerRoutes.post('/apps/:id/sync', async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const appRow = await getOwnedApp(appId, req.currentUser!.developerId);
    if (!appRow) {
      return res.status(404).json({ error: 'App not found or access denied.' });
    }
    const token = await getDeveloperToken(req.currentUser!.id);
    const result = await syncAppReleasesFromGitHub(appId, {
      accessToken: token,
      notifyUserId: req.currentUser!.id,
    });
    res.json({ syncResult: result });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('POST /api/developer/apps/:id/sync error:', error);
    res.status(500).json({ error: 'Failed to synchronize GitHub releases.' });
  }
});

// POST /api/developer/apps/:id/webhook-secret — rotate per-repo webhook secret
developerRoutes.post('/apps/:id/webhook-secret', async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const appRow = await getOwnedApp(appId, req.currentUser!.developerId);
    if (!appRow) {
      return res.status(404).json({ error: 'App not found or access denied.' });
    }
    const newSecret = crypto.randomBytes(24).toString('hex');
    await db
      .update(appRepositories)
      .set({ webhookSecretEncrypted: encryptSecret(newSecret), updatedAt: new Date() })
      .where(eq(appRepositories.appId, appId));
    res.json({ webhookSecret: newSecret });
  } catch (error) {
    console.error('Rotate webhook secret error:', error);
    res.status(500).json({ error: 'Failed to rotate webhook secret.' });
  }
});

// GET /api/developer/analytics
developerRoutes.get('/analytics', async (req: AuthRequest, res) => {
  try {
    const devId = req.currentUser!.developerId;
    if (!devId) return res.json({ byApp: [], recentEvents: [] });

    const devApps = await db.select().from(apps).where(eq(apps.developerId, devId));
    const appIds = devApps.map((a) => a.id);
    if (appIds.length === 0) return res.json({ byApp: [], recentEvents: [] });

    const recentEvents = await db
      .select({
        id: downloads.id,
        appId: downloads.appId,
        releaseId: downloads.releaseId,
        assetId: downloads.assetId,
        userAgentFamily: downloads.userAgentFamily,
        createdAt: downloads.createdAt,
      })
      .from(downloads)
      .where(inArray(downloads.appId, appIds))
      .orderBy(desc(downloads.createdAt))
      .limit(50);

    res.json({
      byApp: devApps.map((a) => ({
        appId: a.id,
        name: a.name,
        slug: a.slug,
        downloadCount: a.downloadCount,
        latestVersionName: a.latestVersionName,
      })),
      recentEvents,
    });
  } catch (error) {
    console.error('GET /api/developer/analytics error:', error);
    res.status(500).json({ error: 'Failed to load analytics.' });
  }
});

// PATCH /api/developer/profile
developerRoutes.patch('/profile', async (req: AuthRequest, res) => {
  try {
    const devId = req.currentUser!.developerId;
    if (!devId) return res.status(404).json({ error: 'Developer profile not found.' });

    const updates: Partial<typeof developers.$inferInsert> = { updatedAt: new Date() };
    if (typeof req.body?.displayName === 'string' && req.body.displayName.trim()) {
      updates.displayName = req.body.displayName.trim().slice(0, 80);
    }
    if (typeof req.body?.bio === 'string') {
      updates.bio = req.body.bio.trim().slice(0, 500);
    }
    if (typeof req.body?.websiteUrl === 'string') {
      updates.websiteUrl = req.body.websiteUrl.trim().slice(0, 255);
    }
    if (typeof req.body?.supportEmail === 'string') {
      updates.supportEmail = req.body.supportEmail.trim().slice(0, 120);
    }

    const [updated] = await db.update(developers).set(updates).where(eq(developers.id, devId)).returning();
    res.json({ developer: updated });
  } catch (error) {
    console.error('PATCH /api/developer/profile error:', error);
    res.status(500).json({ error: 'Failed to update developer profile.' });
  }
});

// POST /api/developer/notifications/read
developerRoutes.post('/notifications/read', async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.currentUser!.id));
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// GET /api/developer/categories (convenience helper)
developerRoutes.get('/categories', async (_req, res) => {
  const rows = await db.select().from(categories).orderBy(categories.sortOrder);
  res.json({ categories: rows });
});
