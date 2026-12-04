import express from 'express';
const { Router } = express;
import { desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  apkAssets,
  appRepositories,
  apps,
  appVerifications,
  auditLogs,
  categories,
  developers,
  developerVerifications,
  featuredApps,
  platformSettings,
  releases,
  reports,
  users,
} from '../../db/schema.ts';
import { requireAdmin, requireAuth, type AuthRequest } from '../authMiddleware.ts';
import { hashIpAddress } from '../crypto.ts';

export const adminRoutes = Router();

adminRoutes.use(requireAuth, requireAdmin);

async function logAdminAction(
  req: AuthRequest,
  action: string,
  targetType: string,
  targetId: string,
  metadataJson: Record<string, unknown> = {}
) {
  const ip =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
      : undefined) ||
    req.ip ||
    'unknown';
  await db.insert(auditLogs).values({
    actorUserId: req.currentUser!.id,
    action,
    targetType,
    targetId,
    metadataJson,
    ipHash: hashIpAddress(ip),
  });
}

// GET /api/admin/overview
adminRoutes.get('/overview', async (_req, res) => {
  try {
    const [
      [appCountRow],
      [devCountRow],
      [downloadSumRow],
      [pendingReviewRow],
      [openReportsRow],
      recentReleases,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(apps),
      db.select({ count: sql<number>`count(*)::int` }).from(developers).where(eq(developers.isSuspended, false)),
      db.select({ total: sql<number>`coalesce(sum(${apps.downloadCount}), 0)::int` }).from(apps),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(appVerifications)
        .where(eq(appVerifications.platformReviewed, false)),
      db.select({ count: sql<number>`count(*)::int` }).from(reports).where(eq(reports.status, 'open')),
      db
        .select({
          id: releases.id,
          tagName: releases.tagName,
          releaseName: releases.releaseName,
          publishedAt: releases.publishedAt,
          appId: apps.id,
          appName: apps.name,
          appSlug: apps.slug,
        })
        .from(releases)
        .innerJoin(apps, eq(releases.appId, apps.id))
        .orderBy(desc(releases.createdAt))
        .limit(8),
    ]);

    res.json({
      metrics: {
        totalApps: appCountRow?.count ?? 0,
        activeDevelopers: devCountRow?.count ?? 0,
        totalDownloads: downloadSumRow?.total ?? 0,
        pendingReviews: pendingReviewRow?.count ?? 0,
        openReports: openReportsRow?.count ?? 0,
      },
      recentReleases,
    });
  } catch (error) {
    console.error('GET /api/admin/overview error:', error);
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

// GET /api/admin/apps
adminRoutes.get('/apps', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const rows = await db
      .select()
      .from(apps)
      .where(
        q
          ? or(ilike(apps.name, `%${q}%`), ilike(apps.packageName, `%${q}%`), ilike(apps.slug, `%${q}%`))
          : status
            ? eq(apps.status, status)
            : undefined
      )
      .orderBy(desc(apps.updatedAt))
      .limit(100);

    const appIds = rows.map((a) => a.id);
    const devIds = [...new Set(rows.map((a) => a.developerId))];
    const [devRows, verRows, featRows, repoRows] = await Promise.all([
      devIds.length ? db.select().from(developers).where(inArray(developers.id, devIds)) : Promise.resolve([]),
      appIds.length ? db.select().from(appVerifications).where(inArray(appVerifications.appId, appIds)) : Promise.resolve([]),
      appIds.length ? db.select().from(featuredApps).where(inArray(featuredApps.appId, appIds)) : Promise.resolve([]),
      appIds.length ? db.select().from(appRepositories).where(inArray(appRepositories.appId, appIds)) : Promise.resolve([]),
    ]);

    const devMap = new Map(devRows.map((d) => [d.id, d]));
    const verMap = new Map(verRows.map((v) => [v.appId, v]));
    const featMap = new Map(featRows.map((f) => [f.appId, f]));
    const repoMap = new Map(repoRows.map((r) => [r.appId, r]));

    res.json({
      apps: rows.map((a) => ({
        ...a,
        developer: devMap.get(a.developerId) ?? null,
        verification: verMap.get(a.id) ?? null,
        featured: featMap.get(a.id) ?? null,
        repository: repoMap.get(a.id)
          ? { fullName: repoMap.get(a.id)!.fullName, htmlUrl: repoMap.get(a.id)!.htmlUrl }
          : null,
      })),
    });
  } catch (error) {
    console.error('GET /api/admin/apps error:', error);
    res.status(500).json({ error: 'Failed to load apps for moderation.' });
  }
});

// GET /api/admin/apps/:id — inspect app + release metadata + checksums
adminRoutes.get('/apps/:id', async (req, res) => {
  try {
    const appId = Number(req.params.id);
    const [appRow] = await db.select().from(apps).where(eq(apps.id, appId));
    if (!appRow) return res.status(404).json({ error: 'App not found.' });

    const [devRows, verRows, relRows] = await Promise.all([
      db.select().from(developers).where(eq(developers.id, appRow.developerId)),
      db.select().from(appVerifications).where(eq(appVerifications.appId, appId)),
      db.select().from(releases).where(eq(releases.appId, appId)).orderBy(desc(releases.publishedAt)),
    ]);
    const relIds = relRows.map((r) => r.id);
    const assetRows = relIds.length ? await db.select().from(apkAssets).where(inArray(apkAssets.releaseId, relIds)) : [];

    res.json({
      app: appRow,
      developer: devRows[0] ?? null,
      verification: verRows[0] ?? null,
      releases: relRows.map((r) => ({ ...r, assets: assetRows.filter((a) => a.releaseId === r.id) })),
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load app inspection data.' });
  }
});

// PATCH /api/admin/apps/:id/moderate
adminRoutes.patch('/apps/:id/moderate', async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const [appRow] = await db.select().from(apps).where(eq(apps.id, appId));
    if (!appRow) return res.status(404).json({ error: 'App not found.' });

    const allowedStatuses = new Set(['published', 'unpublished', 'hidden', 'rejected', 'pending_review']);
    if (typeof req.body?.status === 'string' && allowedStatuses.has(req.body.status)) {
      await db
        .update(apps)
        .set({ status: req.body.status, updatedAt: new Date() })
        .where(eq(apps.id, appId));
      await logAdminAction(req, `app.status.${req.body.status}`, 'app', String(appId), {
        slug: appRow.slug,
      });
    }

    if (typeof req.body?.platformReviewed === 'boolean') {
      await db
        .insert(appVerifications)
        .values({
          appId,
          platformReviewed: req.body.platformReviewed,
          reviewedBy: req.currentUser!.id,
          reviewNotes: typeof req.body.reviewNotes === 'string' ? req.body.reviewNotes : '',
          reviewedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: appVerifications.appId,
          set: {
            platformReviewed: req.body.platformReviewed,
            reviewedBy: req.currentUser!.id,
            reviewNotes: typeof req.body.reviewNotes === 'string' ? req.body.reviewNotes : '',
            reviewedAt: new Date(),
            updatedAt: new Date(),
          },
        });
      await logAdminAction(req, 'app.verification.updated', 'app', String(appId), {
        platformReviewed: req.body.platformReviewed,
      });
    }

    if (typeof req.body?.featured === 'boolean') {
      if (req.body.featured) {
        await db
          .insert(featuredApps)
          .values({
            appId,
            position: Number(req.body.position) || 1,
            label: typeof req.body.featureLabel === 'string' && req.body.featureLabel.trim()
              ? req.body.featureLabel.trim()
              : 'Featured',
            featuredBy: req.currentUser!.id,
          })
          .onConflictDoUpdate({
            target: featuredApps.appId,
            set: {
              position: Number(req.body.position) || 1,
              label: typeof req.body.featureLabel === 'string' && req.body.featureLabel.trim()
                ? req.body.featureLabel.trim()
                : 'Featured',
            },
          });
        await logAdminAction(req, 'app.featured', 'app', String(appId));
      } else {
        await db.delete(featuredApps).where(eq(featuredApps.appId, appId));
        await logAdminAction(req, 'app.unfeatured', 'app', String(appId));
      }
    }

    const [updated] = await db.select().from(apps).where(eq(apps.id, appId));
    res.json({ app: updated });
  } catch (error) {
    console.error('PATCH /api/admin/apps/:id/moderate error:', error);
    res.status(500).json({ error: 'Moderation update failed.' });
  }
});

// DELETE /api/admin/apps/:id
adminRoutes.delete('/apps/:id', async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const [appRow] = await db.select().from(apps).where(eq(apps.id, appId));
    if (!appRow) return res.status(404).json({ error: 'App not found.' });

    await db.delete(apps).where(eq(apps.id, appId));
    await logAdminAction(req, 'app.deleted', 'app', String(appId), { name: appRow.name, slug: appRow.slug });
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete app listing.' });
  }
});

// GET /api/admin/developers
adminRoutes.get('/developers', async (_req, res) => {
  try {
    const devRows = await db.select().from(developers).orderBy(desc(developers.createdAt));
    const userIds = devRows.map((d) => d.userId);
    const userRows = userIds.length ? await db.select().from(users).where(inArray(users.id, userIds)) : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    res.json({
      developers: devRows.map((d) => ({
        ...d,
        userEmail: userMap.get(d.userId)?.email ?? '',
        role: userMap.get(d.userId)?.role ?? 'developer',
      })),
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load developers.' });
  }
});

// PATCH /api/admin/developers/:id
adminRoutes.patch('/developers/:id', async (req: AuthRequest, res) => {
  try {
    const devId = Number(req.params.id);
    const [dev] = await db.select().from(developers).where(eq(developers.id, devId));
    if (!dev) return res.status(404).json({ error: 'Developer not found.' });

    const updates: Partial<typeof developers.$inferInsert> = { updatedAt: new Date() };
    if (typeof req.body?.isVerified === 'boolean') updates.isVerified = req.body.isVerified;
    if (typeof req.body?.isFeatured === 'boolean') updates.isFeatured = req.body.isFeatured;
    if (typeof req.body?.isSuspended === 'boolean') {
      updates.isSuspended = req.body.isSuspended;
      await db.update(users).set({ isSuspended: req.body.isSuspended }).where(eq(users.id, dev.userId));
    }

    const [updated] = await db.update(developers).set(updates).where(eq(developers.id, devId)).returning();

    if (typeof req.body?.isVerified === 'boolean') {
      await db
        .insert(developerVerifications)
        .values({
          developerId: devId,
          identityVerified: req.body.isVerified,
          verifiedBy: req.currentUser!.id,
          verifiedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: developerVerifications.developerId,
          set: {
            identityVerified: req.body.isVerified,
            verifiedBy: req.currentUser!.id,
            verifiedAt: new Date(),
            updatedAt: new Date(),
          },
        });
    }

    await logAdminAction(req, 'developer.updated', 'developer', String(devId), updates);
    res.json({ developer: updated });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update developer.' });
  }
});

// GET /api/admin/reports
adminRoutes.get('/reports', async (_req, res) => {
  try {
    const reportRows = await db.select().from(reports).orderBy(desc(reports.createdAt)).limit(100);
    const appIds = [...new Set(reportRows.map((r) => r.appId))];
    const appRows = appIds.length ? await db.select().from(apps).where(inArray(apps.id, appIds)) : [];
    const devIds = [...new Set(appRows.map((a) => a.developerId))];
    const devRows = devIds.length ? await db.select().from(developers).where(inArray(developers.id, devIds)) : [];

    const appMap = new Map(appRows.map((a) => [a.id, a]));
    const devMap = new Map(devRows.map((d) => [d.id, d]));

    res.json({
      reports: reportRows.map((r) => {
        const app = appMap.get(r.appId);
        const dev = app ? devMap.get(app.developerId) : undefined;
        return {
          id: r.id,
          reason: r.reason,
          details: r.details,
          status: r.status,
          adminNotes: r.adminNotes,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          app: app ? { id: app.id, name: app.name, slug: app.slug, status: app.status } : null,
          developer: dev ? { id: dev.id, username: dev.username, displayName: dev.displayName } : null,
        };
      }),
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load reports.' });
  }
});

// PATCH /api/admin/reports/:id
adminRoutes.patch('/reports/:id', async (req: AuthRequest, res) => {
  try {
    const reportId = Number(req.params.id);
    const status = typeof req.body?.status === 'string' ? req.body.status : undefined;
    const adminNotes = typeof req.body?.adminNotes === 'string' ? req.body.adminNotes : undefined;

    const updates: Partial<typeof reports.$inferInsert> = {
      updatedAt: new Date(),
      resolvedBy: req.currentUser!.id,
    };
    if (status && ['open', 'investigating', 'resolved', 'dismissed'].includes(status)) {
      updates.status = status;
    }
    if (adminNotes !== undefined) {
      updates.adminNotes = adminNotes;
    }

    const [updated] = await db.update(reports).set(updates).where(eq(reports.id, reportId)).returning();
    if (!updated) return res.status(404).json({ error: 'Report not found.' });

    await logAdminAction(req, 'report.updated', 'report', String(reportId), { status: updated.status });
    res.json({ report: updated });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update report.' });
  }
});

// POST /api/admin/categories
adminRoutes.post('/categories', async (req: AuthRequest, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    if (!name) return res.status(400).json({ error: 'Category name is required.' });
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const [created] = await db
      .insert(categories)
      .values({ slug, name, description, sortOrder: Number(req.body?.sortOrder) || 10 })
      .returning();
    await logAdminAction(req, 'category.created', 'category', String(created.id), { name });
    res.status(201).json({ category: created });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create category.' });
  }
});

// DELETE /api/admin/categories/:id
adminRoutes.delete('/categories/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db.delete(categories).where(eq(categories.id, id));
    await logAdminAction(req, 'category.deleted', 'category', String(id));
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete category.' });
  }
});

// GET /api/admin/audit-logs
adminRoutes.get('/audit-logs', async (_req, res) => {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100);
    res.json({ logs: rows });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

// GET & PATCH /api/admin/settings
adminRoutes.get('/settings', async (_req, res) => {
  try {
    const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, 'general'));
    res.json({ settings: row?.valueJson ?? {} });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load platform settings.' });
  }
});

adminRoutes.patch('/settings', async (req: AuthRequest, res) => {
  try {
    const valueJson = typeof req.body?.settings === 'object' && req.body.settings ? req.body.settings : {};
    const [updated] = await db
      .insert(platformSettings)
      .values({ key: 'general', valueJson, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: { valueJson, updatedAt: new Date() },
      })
      .returning();
    await logAdminAction(req, 'settings.updated', 'platform_settings', 'general', valueJson);
    res.json({ settings: updated.valueJson });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});
