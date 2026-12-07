import type { FDroidPackageDetail, FDroidReleaseAsset, FDroidSearchItem } from '../types/apkhub.ts';
import { computeRemoteApkSha256, isTrustedFDroidDownloadUrl, parseHumanSizeBytes } from './apkMetadata.ts';

const PACKAGE_NAME_RE = /^[a-zA-Z0-9_.]+$/;
const CACHE_TTL_MS = 10 * 60 * 1000;

export class FDroidApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.statusCode = statusCode;
  }
}

export const CURATED_FDROID_PACKAGES: Array<{
  packageName: string;
  name: string;
  summary: string;
  categorySlug: string;
}> = [
  {
    packageName: 'org.schabi.newpipe',
    name: 'NewPipe',
    summary: 'Lightweight privacy-friendly video & audio player frontend',
    categorySlug: 'media',
  },
  {
    packageName: 'org.localsend.localsend_app',
    name: 'LocalSend',
    summary: 'Share files securely with nearby devices over local Wi-Fi without internet',
    categorySlug: 'utilities',
  },
  {
    packageName: 'de.danoeh.antennapod',
    name: 'AntennaPod',
    summary: 'Open-source podcast player and subscription manager',
    categorySlug: 'media',
  },
  {
    packageName: 'org.breezyweather',
    name: 'Breezy Weather',
    summary: 'Material Design weather app with multiple open forecast providers',
    categorySlug: 'utilities',
  },
  {
    packageName: 'org.fossify.gallery',
    name: 'Fossify Gallery',
    summary: 'Offline photo and video organizer with built-in image editor',
    categorySlug: 'media',
  },
  {
    packageName: 'org.mozilla.fennec_fdroid',
    name: 'Fennec F-Droid',
    summary: 'Privacy-enhanced open-source mobile browser based on Firefox',
    categorySlug: 'security-privacy',
  },
  {
    packageName: 'app.organicmaps',
    name: 'Organic Maps',
    summary: 'Offline OpenStreetMap turn-by-turn navigation without trackers',
    categorySlug: 'utilities',
  },
];

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const searchCache = new Map<string, CacheEntry<FDroidSearchItem[]>>();
const browseCache = new Map<string, CacheEntry<FDroidSearchItem[]>>();
const packageCache = new Map<string, CacheEntry<FDroidPackageDetail>>();

const APKHUB_CATEGORY_TO_FDROID_SLUGS: Record<string, { slugs: string[]; categoryName: string }> = {
  'developer-tools': { slugs: ['development', 'code-forge'], categoryName: 'Developer Tools' },
  productivity: { slugs: ['note', 'task', 'writing'], categoryName: 'Productivity' },
  utilities: { slugs: ['system', 'file-manager', 'calculator'], categoryName: 'Utilities' },
  media: { slugs: ['multimedia', 'gallery', 'local-media-player'], categoryName: 'Media & Audio' },
  'security-privacy': { slugs: ['security', 'password-2fa', 'vpn-proxy'], categoryName: 'Security & Privacy' },
  'open-source-games': { slugs: ['casual-game', 'puzzle-game', 'action-game'], categoryName: 'Open Source Games' },
};

export function isValidFDroidPackageName(packageName: string): boolean {
  const cleaned = String(packageName || '').trim();
  return cleaned.length >= 3 && cleaned.length <= 150 && PACKAGE_NAME_RE.test(cleaned);
}

export function decodeHtmlEntities(input: string): string {
  return String(input || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#124;/g, '|')
    .replace(/&nbsp;/g, ' ');
}

export function htmlToPlainText(html: string): string {
  return decodeHtmlEntities(
    String(html || '')
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/\s*(p|li|div|h[1-6]|tr)\s*>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function androidVersionToSdk(versionStr: string): number {
  const num = parseFloat(versionStr);
  if (!Number.isFinite(num)) return 24;
  if (num >= 15) return 35;
  if (num >= 14) return 34;
  if (num >= 13) return 33;
  if (num >= 12) return 31;
  if (num >= 11) return 30;
  if (num >= 10) return 29;
  if (num >= 9) return 28;
  if (num >= 8.1) return 27;
  if (num >= 8) return 26;
  if (num >= 7.1) return 25;
  if (num >= 7) return 24;
  if (num >= 6) return 23;
  if (num >= 5) return 21;
  return 21;
}

export function normalizeFDroidAssetUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    return `https://f-droid.org${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    if (!isTrustedFDroidDownloadUrl(trimmed)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function parseFDroidDirectoryHtml(html: string, defaultCategoryName = 'Open Source'): FDroidSearchItem[] {
  const blocks = String(html || '').split(/<a class="package-header"/).slice(1);
  const items: FDroidSearchItem[] = [];
  const seen = new Set<string>();

  for (const block of blocks) {
    const pkgMatch = block.match(/href="\/en\/packages\/([a-zA-Z0-9_.]+)\/"/);
    const packageName = pkgMatch?.[1] || '';
    if (!isValidFDroidPackageName(packageName) || seen.has(packageName)) continue;
    seen.add(packageName);

    const iconMatch = block.match(/<img class="package-icon"[^>]*src="([^"]+)"/);
    const nameMatch = block.match(/<h4 class="package-name"[^>]*>([\s\S]*?)<\/h4>/);
    const summaryMatch = block.match(/<span class="package-summary"[^>]*>([\s\S]*?)<\/span>/);

    const iconUrl = normalizeFDroidAssetUrl(iconMatch?.[1] || '');
    const name = htmlToPlainText(nameMatch?.[1] || '') || packageName;
    const summary = htmlToPlainText(summaryMatch?.[1] || '') || 'Open-source Android app on F-Droid';

    items.push({
      packageName,
      name,
      summary,
      iconUrl,
      fdroidUrl: `https://f-droid.org/en/packages/${packageName}/`,
      categoryName: defaultCategoryName,
    });
  }

  return items;
}

export function parseFDroidSearchResponse(payload: unknown): FDroidSearchItem[] {
  const rawApps =
    payload && typeof payload === 'object' && Array.isArray((payload as { apps?: unknown[] }).apps)
      ? (payload as { apps: unknown[] }).apps
      : [];

  const items: FDroidSearchItem[] = [];
  const seen = new Set<string>();

  for (const entry of rawApps) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as { name?: unknown; summary?: unknown; icon?: unknown; url?: unknown };
    const urlStr = typeof row.url === 'string' ? row.url.trim() : '';
    const pkgMatch = urlStr.match(/\/packages\/([a-zA-Z0-9_.]+)\/?$/);
    const packageName = pkgMatch?.[1] || '';
    if (!isValidFDroidPackageName(packageName) || seen.has(packageName)) continue;
    seen.add(packageName);

    const iconUrl = typeof row.icon === 'string' && /^https:\/\//i.test(row.icon) ? row.icon.trim() : '';
    items.push({
      packageName,
      name: decodeHtmlEntities(typeof row.name === 'string' ? row.name.trim() : packageName) || packageName,
      summary: decodeHtmlEntities(typeof row.summary === 'string' ? row.summary.trim() : '') || 'Open-source Android app on F-Droid',
      iconUrl,
      fdroidUrl: `https://f-droid.org/en/packages/${packageName}/`,
      categoryName: 'Open Source',
    });
    if (items.length >= 40) break;
  }

  return items;
}

export function parseFDroidPackageHtml(
  packageName: string,
  html: string,
  apiMeta?: { suggestedVersionCode?: number } | null
): FDroidPackageDetail {
  const nameMatch = html.match(/<h3 class="package-name"[^>]*>([\s\S]*?)<\/h3>/);
  const summaryMatch = html.match(/<div class="package-summary"[^>]*>([\s\S]*?)<\/div>/);
  const descMatch = html.match(/<div class="package-description"[^>]*>([\s\S]*?)<\/div>/);
  const iconMatch = html.match(/<img class="package-icon"[^>]*src="([^"]+)"/);
  const whatsNewTopMatch = html.match(
    /<div class="package-whats-new"[^>]*id="whats_new"[^>]*>[\s\S]*?<div dir="auto">([\s\S]*?)<\/div>/
  );
  const authorMatch = html.match(/id="author"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/);
  const licenseMatch = html.match(/id="license"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/);
  const websiteMatch = html.match(/id="website"[\s\S]*?<a[^>]*href="([^"]+)"/);
  const sourceMatch = html.match(/id="source_code"[\s\S]*?<a[^>]*href="([^"]+)"/);

  const shotSet = new Set<string>();
  const phoneShots: string[] = [];
  const otherShots: string[] = [];
  for (const m of html.matchAll(/<li class="js_slide screenshot">\s*<img[^>]*src="([^"]+)"/g)) {
    const clean = normalizeFDroidAssetUrl(m[1]);
    if (!clean || shotSet.has(clean)) continue;
    shotSet.add(clean);
    if (clean.includes('phoneScreenshots')) phoneShots.push(clean);
    else otherShots.push(clean);
  }
  const screenshots = [...phoneShots, ...otherShots].slice(0, 6);

  const chunks = html.split(/<li class="package-version"[^>]*>/).slice(1);
  const releases: FDroidReleaseAsset[] = [];

  for (const chunk of chunks) {
    const versionBlockMatch = chunk.match(/<b>\s*Version\s+([^<]+)<\/b>\s*\((\d+)\)/i);
    if (!versionBlockMatch) continue;
    const versionName = decodeHtmlEntities(versionBlockMatch[1].trim());
    const versionCode = parseInt(versionBlockMatch[2], 10) || 1;

    const dlMatch = chunk.match(
      /<p class="package-version-download">[\s\S]*?<a href="(https:\/\/[^"]+\.apk)">[\s\S]*?<\/a>[\s\S]*?<\/b>\s*([0-9.,]+\s*(?:KiB|MiB|GiB|KB|MB|GB|B))/i
    );
    const fallbackDlMatch = !dlMatch
      ? chunk.match(/<p class="package-version-download">[\s\S]*?<a href="(https:\/\/[^"]+\.apk)">/i)
      : null;

    const rawDl = dlMatch?.[1] || fallbackDlMatch?.[1] || '';
    const downloadUrl = normalizeFDroidAssetUrl(rawDl);
    if (!downloadUrl) continue;

    const sizeBytes = dlMatch?.[2] ? parseHumanSizeBytes(dlMatch[2]) : 0;
    const addedMatch = chunk.match(/Added on\s+([A-Za-z]+\s+\d+,\s+\d{4})/);
    const publishedDate = addedMatch?.[1] ? new Date(addedMatch[1]) : new Date();
    const publishedAt = Number.isNaN(publishedDate.getTime())
      ? new Date().toISOString()
      : publishedDate.toISOString();

    const architectures = [...chunk.matchAll(/<code class="package-nativecode">([^<]+)<\/code>/g)].map((m) =>
      m[1].trim()
    );
    const androidReqMatch = chunk.match(/requires Android\s+([0-9.]+)/i);
    const minSdk = androidReqMatch?.[1] ? androidVersionToSdk(androidReqMatch[1]) : 24;

    const chunkWhatsNewMatch = chunk.match(
      /<div class="package-whats-new"[^>]*>[\s\S]*?<div dir="auto">([\s\S]*?)<\/div>/
    );
    const whatsNewRaw =
      chunkWhatsNewMatch?.[1] || (releases.length === 0 ? whatsNewTopMatch?.[1] || '' : '');

    const fileName = downloadUrl.split('/').pop() || `${packageName}_${versionCode}.apk`;

    releases.push({
      versionName,
      versionCode,
      publishedAt,
      fileName,
      downloadUrl,
      sizeBytes,
      apkFileSha256: '',
      architectures: architectures.length > 0 ? architectures : ['universal'],
      minSdk,
      whatsNew: htmlToPlainText(whatsNewRaw),
    });

    if (releases.length >= 6) break;
  }

  return {
    packageName,
    name: htmlToPlainText(nameMatch?.[1] || '') || packageName,
    summary: htmlToPlainText(summaryMatch?.[1] || '') || 'Open-source Android application on F-Droid',
    description: htmlToPlainText(descMatch?.[1] || '') || '',
    iconUrl: normalizeFDroidAssetUrl(iconMatch?.[1] || ''),
    fdroidUrl: `https://f-droid.org/en/packages/${packageName}/`,
    authorName: htmlToPlainText(authorMatch?.[1] || '') || 'F-Droid Contributor',
    licenseName: htmlToPlainText(licenseMatch?.[1] || '') || 'Open Source',
    websiteUrl: websiteMatch?.[1] && /^https?:\/\//i.test(websiteMatch[1]) ? websiteMatch[1].trim() : '',
    sourceCodeUrl: sourceMatch?.[1] && /^https?:\/\//i.test(sourceMatch[1]) ? sourceMatch[1].trim() : '',
    screenshots,
    suggestedVersionCode: Number(apiMeta?.suggestedVersionCode || releases[0]?.versionCode || 0),
    releases,
  };
}

export async function getFeaturedFDroidApps(): Promise<FDroidSearchItem[]> {
  const cached = searchCache.get('__featured__');
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  // Enrich with real icon URLs cleanly while keeping fast cold-start latency
  const details = await Promise.all(
    CURATED_FDROID_PACKAGES.map(async (item) => {
      try {
        const detail = await fetchFDroidPackageDetail(item.packageName, false);
        return {
          packageName: detail.packageName,
          name: detail.name || item.name,
          summary: detail.summary || item.summary,
          iconUrl: detail.iconUrl,
          fdroidUrl: detail.fdroidUrl,
        } satisfies FDroidSearchItem;
      } catch {
        return {
          packageName: item.packageName,
          name: item.name,
          summary: item.summary,
          iconUrl: '',
          fdroidUrl: `https://f-droid.org/en/packages/${item.packageName}/`,
        } satisfies FDroidSearchItem;
      }
    })
  );

  searchCache.set('__featured__', { expiresAt: Date.now() + CACHE_TTL_MS, value: details });
  return details;
}

export async function searchFDroidApps(rawQuery: string): Promise<FDroidSearchItem[]> {
  const query = String(rawQuery || '').trim();
  if (!query) {
    return browseFDroidApps();
  }

  const cacheKey = query.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const url = `https://search.f-droid.org/api/search_apps?q=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'APKHub-FDroidCatalog/1.0',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new FDroidApiError(`F-Droid search returned HTTP ${response.status}.`, 502);
    }
    const json = (await response.json()) as unknown;
    const parsed = parseFDroidSearchResponse(json);
    searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, value: parsed });
    return parsed;
  } catch (err) {
    if (err instanceof FDroidApiError) throw err;
    throw new FDroidApiError('Unable to reach F-Droid search catalog right now.', 502);
  } finally {
    clearTimeout(timeout);
  }
}

export async function browseFDroidApps(categorySlug?: string): Promise<FDroidSearchItem[]> {
  const cleanCat = String(categorySlug || '').trim().toLowerCase();
  const cacheKey = cleanCat || '__all__';
  const cached = browseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const mappedCat = cleanCat ? APKHUB_CATEGORY_TO_FDROID_SLUGS[cleanCat] : undefined;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const merged: FDroidSearchItem[] = [];
    const seen = new Set<string>();
    const addItems = (list: FDroidSearchItem[]) => {
      for (const item of list) {
        if (seen.has(item.packageName)) continue;
        seen.add(item.packageName);
        merged.push(item);
      }
    };

    if (mappedCat) {
      // Include matching curated apps first, then live F-Droid category pages
      const matchingCurated = CURATED_FDROID_PACKAGES.filter((c) => c.categorySlug === cleanCat);
      if (matchingCurated.length > 0) {
        const featured = await getFeaturedFDroidApps().catch(() => []);
        const curatedMap = new Map(featured.map((f) => [f.packageName, f]));
        addItems(
          matchingCurated
            .map((c) => curatedMap.get(c.packageName))
            .filter((x): x is FDroidSearchItem => Boolean(x))
            .map((x) => ({ ...x, categoryName: mappedCat.categoryName }))
        );
      }

      const pageResults = await Promise.all(
        mappedCat.slugs.slice(0, 2).map(async (fdSlug) => {
          const res = await fetch(`https://f-droid.org/en/categories/${encodeURIComponent(fdSlug)}/`, {
            headers: { 'User-Agent': 'APKHub-FDroidCatalog/1.0', Accept: 'text/html' },
            signal: controller.signal,
          }).catch(() => null);
          if (!res || !res.ok) return [];
          const html = await res.text();
          return parseFDroidDirectoryHtml(html, mappedCat.categoryName);
        })
      );
      for (const list of pageResults) addItems(list);
    } else if (!cleanCat) {
      // Mix curated popular F-Droid picks first + full 348-app F-Droid directory page
      const [featured, dirRes] = await Promise.all([
        getFeaturedFDroidApps().catch(() => []),
        fetch('https://f-droid.org/en/packages/', {
          headers: { 'User-Agent': 'APKHub-FDroidCatalog/1.0', Accept: 'text/html' },
          signal: controller.signal,
        }).catch(() => null),
      ]);
      addItems(featured);
      if (dirRes && dirRes.ok) {
        const html = await dirRes.text();
        addItems(parseFDroidDirectoryHtml(html, 'Open Source'));
      }
    }

    browseCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, value: merged });
    return merged;
  } catch (err) {
    if (err instanceof FDroidApiError) throw err;
    throw new FDroidApiError('Unable to load F-Droid directory right now.', 502);
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchFDroidPackageDetail(
  rawPackageName: string,
  verifySha = false
): Promise<FDroidPackageDetail> {
  const packageName = String(rawPackageName || '').trim();
  if (!isValidFDroidPackageName(packageName)) {
    throw new FDroidApiError('Invalid Android package name.', 400);
  }

  const cached = packageCache.get(packageName);
  let detail: FDroidPackageDetail | null = cached && cached.expiresAt > Date.now() ? cached.value : null;

  if (!detail) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const pageUrl = `https://f-droid.org/en/packages/${encodeURIComponent(packageName)}/`;
      const apiUrl = `https://f-droid.org/api/v1/packages/${encodeURIComponent(packageName)}`;

      const [pageRes, apiRes] = await Promise.all([
        fetch(pageUrl, {
          headers: { 'User-Agent': 'APKHub-FDroidCatalog/1.0', Accept: 'text/html' },
          signal: controller.signal,
        }),
        fetch(apiUrl, {
          headers: { 'User-Agent': 'APKHub-FDroidCatalog/1.0', Accept: 'application/json' },
          signal: controller.signal,
        }).catch(() => null),
      ]);

      if (pageRes.status === 404) {
        throw new FDroidApiError(`F-Droid package "${packageName}" was not found.`, 404);
      }
      if (!pageRes.ok) {
        throw new FDroidApiError(`F-Droid returned HTTP ${pageRes.status} for ${packageName}.`, 502);
      }

      const html = await pageRes.text();
      const apiMeta =
        apiRes && apiRes.ok ? ((await apiRes.json()) as { suggestedVersionCode?: number }) : null;

      detail = parseFDroidPackageHtml(packageName, html, apiMeta);
      packageCache.set(packageName, { expiresAt: Date.now() + CACHE_TTL_MS, value: detail });
    } catch (err) {
      if (err instanceof FDroidApiError) throw err;
      throw new FDroidApiError('Unable to load package details from F-Droid.', 502);
    } finally {
      clearTimeout(timeout);
    }
  }

  if (verifySha && detail.releases.length > 0) {
    const latest = detail.releases[0];
    if (!latest.apkFileSha256 && latest.sizeBytes <= 48 * 1024 * 1024) {
      const sha = await computeRemoteApkSha256(latest.downloadUrl, latest.sizeBytes || 0, undefined, 9000);
      if (sha) {
        latest.apkFileSha256 = sha;
      }
    }
  }

  return detail;
}
