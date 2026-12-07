import express from 'express';
import {
  browseFDroidApps,
  FDroidApiError,
  fetchFDroidPackageDetail,
  getFeaturedFDroidApps,
  isValidFDroidPackageName,
  searchFDroidApps,
} from '../fdroidService.ts';
import { createRateLimiter } from '../rateLimit.ts';

const { Router } = express;

export const fdroidRoutes = Router();

const fdroidRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 60,
  keyPrefix: 'fdroid-catalog',
});

// GET /api/fdroid/featured — curated popular open-source apps on F-Droid
fdroidRoutes.get('/featured', fdroidRateLimiter, async (_req, res) => {
  try {
    const apps = await getFeaturedFDroidApps();
    return res.json({ apps });
  } catch (error) {
    if (error instanceof FDroidApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('GET /api/fdroid/featured error:', error);
    return res.status(500).json({ error: 'Unable to load featured F-Droid apps.' });
  }
});

// GET /api/fdroid/browse?category=... — browse hundreds of open-source F-Droid apps & categories
fdroidRoutes.get('/browse', fdroidRateLimiter, async (req, res) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category.slice(0, 64) : '';
    const apps = await browseFDroidApps(category);
    return res.json({ apps, category: category.trim() });
  } catch (error) {
    if (error instanceof FDroidApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('GET /api/fdroid/browse error:', error);
    return res.status(500).json({ error: 'Unable to browse F-Droid catalog.' });
  }
});

// GET /api/fdroid/search?q=... — live search against F-Droid open-source catalog
fdroidRoutes.get('/search', fdroidRateLimiter, async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const apps = await searchFDroidApps(q);
    return res.json({ apps, query: q.trim() });
  } catch (error) {
    if (error instanceof FDroidApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('GET /api/fdroid/search error:', error);
    return res.status(500).json({ error: 'Unable to search F-Droid catalog.' });
  }
});

// GET /api/fdroid/package/:packageName — detailed open-source app metadata & APK release links
fdroidRoutes.get('/package/:packageName', fdroidRateLimiter, async (req, res) => {
  try {
    const rawPkg = typeof req.params.packageName === 'string' ? req.params.packageName : '';
    if (!isValidFDroidPackageName(rawPkg)) {
      return res.status(400).json({ error: 'Invalid Android package identifier.' });
    }
    const verifySha = req.query.verifySha === '1' || req.query.verifySha === 'true';
    const pkg = await fetchFDroidPackageDetail(rawPkg, verifySha);
    return res.json({ package: pkg });
  } catch (error) {
    if (error instanceof FDroidApiError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('GET /api/fdroid/package/:packageName error:', error);
    return res.status(500).json({ error: 'Unable to load package metadata from F-Droid.' });
  }
});
