import express from 'express';
import { verifyGitHubWebhookSignature } from '../crypto.ts';

const { Router } = express;

export const webhookRoutes = Router();

const SUPPORTED_RELEASE_ACTIONS = new Set([
  'published',
  'edited',
  'deleted',
  'prereleased',
  'released',
]);

// Mounted BEFORE express.json() so req.body is raw Buffer
webhookRoutes.post('/github', (req, res) => {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
    const eventType = String(req.headers['x-github-event'] || '');
    const signature =
      typeof req.headers['x-hub-signature-256'] === 'string'
        ? req.headers['x-hub-signature-256']
        : undefined;

    if (!eventType || !signature) {
      return res.status(401).json({ error: 'Missing GitHub event or signature header.' });
    }

    const platformSecret = process.env.GITHUB_WEBHOOK_SECRET?.trim() || '';
    if (!platformSecret) {
      return res.status(503).json({
        error: 'GITHUB_WEBHOOK_SECRET is not configured. Use Sync GitHub Releases in the Developer Console.',
      });
    }

    if (!verifyGitHubWebhookSignature(rawBody, signature, platformSecret)) {
      return res.status(401).json({ error: 'Invalid GitHub webhook signature.' });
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

    if (eventType === 'ping') {
      return res.json({ ok: true, event: 'ping' });
    }

    if (eventType !== 'release' || !payload.action || !SUPPORTED_RELEASE_ACTIONS.has(payload.action)) {
      return res.json({ ok: true, ignored: true, event: eventType, action: payload.action || null });
    }

    return res.json({
      ok: true,
      acknowledged: true,
      event: eventType,
      action: payload.action,
      repository: payload.repository?.full_name || '',
      tagName: payload.release?.tag_name || '',
    });
  } catch (error) {
    console.error('GitHub webhook error:', error);
    return res.status(500).json({ error: 'Webhook processing failed.' });
  }
});
