import express from 'express';
import {
  fetchUserGitHubRepos,
  GitHubApiError,
  inspectRepositoryReleases,
  parseGitHubRepoSlug,
} from '../githubService.ts';
import { createRateLimiter } from '../rateLimit.ts';
import { extractGitHubSession } from './authRoutes.ts';

const { Router } = express;

export const githubRoutes = Router();

const githubRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 40,
  keyPrefix: 'github-proxy',
});

// GET /api/github/repos — list repositories for connected GitHub OAuth / PAT session
githubRoutes.get('/repos', githubRateLimiter, async (req, res) => {
  try {
    const ghSession = extractGitHubSession(req);
    if (!ghSession) {
      return res.json({ repos: [] });
    }
    const repos = await fetchUserGitHubRepos(ghSession.token);
    return res.json({ repos });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('GET /api/github/repos error:', error);
    return res.status(500).json({ error: 'Unable to fetch GitHub repositories.' });
  }
});

// GET /api/github/inspect?fullName=owner/repo — quick metadata & release preview (no heavy APK byte download)
githubRoutes.get('/inspect', githubRateLimiter, async (req, res) => {
  try {
    const fullName = typeof req.query.fullName === 'string' ? req.query.fullName : '';
    const parsed = parseGitHubRepoSlug(fullName);
    if (!parsed) {
      return res.status(400).json({ error: 'Enter a valid GitHub repository as owner/repo or https://github.com/owner/repo.' });
    }
    const ghSession = extractGitHubSession(req);
    const result = await inspectRepositoryReleases({
      owner: parsed.owner,
      repo: parsed.repo,
      token: ghSession?.token,
      computeChecksums: false,
    });
    return res.json(result);
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('GET /api/github/inspect error:', error);
    return res.status(500).json({ error: 'Unable to inspect repository on GitHub.' });
  }
});

// POST /api/github/sync-preview — inspects releases and computes SHA-256 digests in memory for APK assets
githubRoutes.post('/sync-preview', githubRateLimiter, async (req, res) => {
  try {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName : '';
    const parsed = parseGitHubRepoSlug(fullName);
    if (!parsed) {
      return res.status(400).json({ error: 'Valid repository owner/name is required.' });
    }
    const ghSession = extractGitHubSession(req);
    const result = await inspectRepositoryReleases({
      owner: parsed.owner,
      repo: parsed.repo,
      token: ghSession?.token,
      computeChecksums: true,
    });
    return res.json(result);
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('POST /api/github/sync-preview error:', error);
    return res.status(500).json({ error: 'Failed to synchronize releases from GitHub.' });
  }
});
