import express from 'express';
const { Router } = express;
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { appRepositories, apps, auditLogs, githubAccounts, releases } from '../../db/schema.ts';
import { decryptSecret, verifyGitHubWebhookSignature } from '../crypto.ts';
import { syncAppReleasesFromGitHub } from '../githubService.ts';

export const webhookRoutes = Router();

const SUPPORTED_RELEASE_ACTIONS = new Set([
  'published',
  'edited',
  'deleted',
  'prereleased',
  'released',
]);

// Mounted BEFORE express.json() so req.body is raw Buffer
webhookRoutes.post('/github', async (req, res) => {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
    const eventType = String(req.headers['x-github-event'] || '');
    const signature = typeof req.headers['x-hub-signature-256'] === 'string'
      ? req.headers['x-hub-signature-256']
      : undefined;

    if (!eventType || !signature) {
      return res.status(401).json({ error: 'Missing GitHub event or signature header.' });
    }

    let payload: {
      action?: string;
      repository?: { id?: number; full_name?: string };
      release?: { id?: number; tag_name?: string };
    };

    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Invalid JSON webhook payload.' });
    }

    const repoGithubId = payload.repository?.id;
    if (!repoGithubId) {
      return res.status(400).json({ error: 'Missing repository identifier in payload.' });
    }

    const [repoRow] = await db
      .select()
      .from(appRepositories)
      .where(eq(appRepositories.githubRepositoryId, repoGithubId));

    if (!repoRow) {
      return res.status(404).json({ error: 'Repository not registered on APKHub.' });
    }

    const repoSecret = repoRow.webhookSecretEncrypted
      ? decryptSecret(repoRow.webhookSecretEncrypted)
      : '';
    const platformSecret = process.env.GITHUB_WEBHOOK_SECRET?.trim() || '';

    const validRepoSig = repoSecret ? verifyGitHubWebhookSignature(rawBody, signature, repoSecret) : false;
    const validPlatformSig = platformSecret
      ? verifyGitHubWebhookSignature(rawBody, signature, platformSecret)
      : false;

    if (!validRepoSig && !validPlatformSig) {
      return res.status(401).json({ error: 'Invalid GitHub webhook signature.' });
    }

    if (eventType === 'ping') {
      return res.json({ ok: true, event: 'ping' });
    }

    if (eventType !== 'release' || !payload.action || !SUPPORTED_RELEASE_ACTIONS.has(payload.action)) {
      return res.json({ ok: true, ignored: true, event: eventType, action: payload.action || null });
    }

    const [appRow] = await db.select().from(apps).where(eq(apps.id, repoRow.appId));
    if (!appRow) {
      return res.status(404).json({ error: 'Linked app not found.' });
    }

    if (payload.action === 'deleted' && payload.release?.id) {
      await db
        .update(releases)
        .set({ isDeletedUpstream: true, isLatest: false, updatedAt: new Date() })
        .where(eq(releases.githubReleaseId, payload.release.id));
    }

    // Look up developer GitHub token if available for authenticated sync
    const [ghRow] = await db
      .select()
      .from(githubAccounts)
      .where(eq(githubAccounts.githubUserId, repoGithubId));
    const accessToken = ghRow?.accessTokenEncrypted ? decryptSecret(ghRow.accessTokenEncrypted) : undefined;

    const syncResult = await syncAppReleasesFromGitHub(appRow.id, { accessToken });

    await db.insert(auditLogs).values({
      action: `webhook.release.${payload.action}`,
      targetType: 'app',
      targetId: String(appRow.id),
      metadataJson: {
        repository: repoRow.fullName,
        tagName: payload.release?.tag_name || '',
        newReleases: syncResult.newReleases,
      },
    });

    return res.json({ ok: true, syncResult });
  } catch (error) {
    console.error('GitHub webhook error:', error);
    return res.status(500).json({ error: 'Webhook processing failed.' });
  }
});
