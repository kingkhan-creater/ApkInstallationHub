import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  apkAssets,
  appRepositories,
  apps,
  appVerifications,
  notifications,
  releases,
} from '../db/schema.ts';
import {
  computeRemoteApkSha256,
  detectArchitecture,
  extractSha256FromGitHubDigest,
  isSupportedApkAsset,
  isTrustedGitHubDownloadUrl,
  parseVersionInfo,
} from './apkMetadata.ts';
import { decryptSecret } from './crypto.ts';

export interface GitHubRepoSummary {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  htmlUrl: string;
  description: string;
  defaultBranch: string;
  stargazersCount: number;
  isPrivate: boolean;
  updatedAt: string;
}

export interface GitHubReleaseAssetRaw {
  id: number;
  name: string;
  browser_download_url: string;
  size: number;
  content_type: string;
  digest?: string | null;
}

export interface GitHubReleaseRaw {
  id: number;
  tag_name: string;
  name: string | null;
  body: string | null;
  published_at: string | null;
  created_at: string;
  html_url: string;
  prerelease: boolean;
  draft: boolean;
  assets: GitHubReleaseAssetRaw[];
}

export class GitHubApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

function buildGitHubHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'APKHub-Platform/1.0',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function githubFetch<T>(url: string, token?: string): Promise<T> {
  const res = await fetch(url, { headers: buildGitHubHeaders(token) });
  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers.get('x-ratelimit-remaining');
    if (remaining === '0' || res.status === 429) {
      throw new GitHubApiError(
        'GitHub temporarily limited API requests. Please try syncing again later.',
        429
      );
    }
  }
  if (res.status === 401 || res.status === 404) {
    throw new GitHubApiError(
      'This repository is no longer accessible from your GitHub account. Reconnect GitHub or select another repository.',
      res.status
    );
  }
  if (!res.ok) {
    throw new GitHubApiError(`GitHub API returned status ${res.status}.`, res.status);
  }
  return (await res.json()) as T;
}

export async function fetchUserGitHubRepos(token: string): Promise<GitHubRepoSummary[]> {
  const raw = await githubFetch<
    Array<{
      id: number;
      name: string;
      full_name: string;
      owner: { login: string };
      html_url: string;
      description: string | null;
      default_branch: string;
      stargazers_count: number;
      private: boolean;
      updated_at: string;
    }>
  >('https://api.github.com/user/repos?sort=updated&per_page=50&type=owner', token);

  return raw.map((r) => ({
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    owner: r.owner.login,
    htmlUrl: r.html_url,
    description: r.description || '',
    defaultBranch: r.default_branch || 'main',
    stargazersCount: r.stargazers_count || 0,
    isPrivate: r.private,
    updatedAt: r.updated_at,
  }));
}

export async function fetchGitHubRepo(
  owner: string,
  repo: string,
  token?: string
): Promise<GitHubRepoSummary> {
  const r = await githubFetch<{
    id: number;
    name: string;
    full_name: string;
    owner: { login: string };
    html_url: string;
    description: string | null;
    default_branch: string;
    stargazers_count: number;
    private: boolean;
    updated_at: string;
  }>(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, token);

  return {
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    owner: r.owner.login,
    htmlUrl: r.html_url,
    description: r.description || '',
    defaultBranch: r.default_branch || 'main',
    stargazersCount: r.stargazers_count || 0,
    isPrivate: r.private,
    updatedAt: r.updated_at,
  };
}

export async function fetchGitHubReleases(
  owner: string,
  repo: string,
  token?: string
): Promise<GitHubReleaseRaw[]> {
  return githubFetch<GitHubReleaseRaw[]>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=25`,
    token
  );
}

export interface SyncResult {
  syncedReleases: number;
  newReleases: number;
  apkAssetsIndexed: number;
  latestVersionName: string;
  warnings: string[];
}

export async function syncAppReleasesFromGitHub(
  appId: number,
  options?: { accessToken?: string; notifyUserId?: number }
): Promise<SyncResult> {
  const [appRow] = await db.select().from(apps).where(eq(apps.id, appId));
  if (!appRow) {
    throw new GitHubApiError('App not found.', 404);
  }

  const [repoRow] = await db.select().from(appRepositories).where(eq(appRepositories.appId, appId));
  if (!repoRow) {
    throw new GitHubApiError('No GitHub repository linked to this app.', 400);
  }

  // Never call real GitHub API for synthetic demo repositories
  if (appRow.isDemo) {
    await db
      .update(appRepositories)
      .set({ lastSyncedAt: new Date(), syncStatus: 'success', syncError: '', updatedAt: new Date() })
      .where(eq(appRepositories.id, repoRow.id));
    return {
      syncedReleases: 0,
      newReleases: 0,
      apkAssetsIndexed: 0,
      latestVersionName: appRow.latestVersionName,
      warnings: ['Demo listing uses sample metadata; connect a real GitHub repository to sync live releases.'],
    };
  }

  await db
    .update(appRepositories)
    .set({ syncStatus: 'syncing', syncError: '', updatedAt: new Date() })
    .where(eq(appRepositories.id, repoRow.id));

  const warnings: string[] = [];
  let newReleases = 0;
  let apkAssetsIndexed = 0;

  try {
    const token = options?.accessToken || undefined;
    const repoMeta = await fetchGitHubRepo(repoRow.owner, repoRow.name, token);
    const ghReleases = await fetchGitHubReleases(repoRow.owner, repoRow.name, token);

    await db
      .update(appRepositories)
      .set({
        stargazersCount: repoMeta.stargazersCount,
        description: repoMeta.description,
        defaultBranch: repoMeta.defaultBranch,
        updatedAt: new Date(),
      })
      .where(eq(appRepositories.id, repoRow.id));

    const existingReleases = await db.select().from(releases).where(eq(releases.appId, appId));
    const seenGithubReleaseIds = new Set<number>();

    // Determine previous known signing certificate fingerprint if any
    const previousAssets = await db
      .select({ signingCert: apkAssets.signingCertificateSha256 })
      .from(apkAssets)
      .innerJoin(releases, eq(apkAssets.releaseId, releases.id))
      .where(eq(releases.appId, appId))
      .orderBy(desc(apkAssets.createdAt))
      .limit(1);
    const prevSigningCert = previousAssets[0]?.signingCert || '';

    for (const ghRel of ghReleases) {
      if (ghRel.draft) continue;
      seenGithubReleaseIds.add(ghRel.id);

      const supportedAssets = (ghRel.assets || []).filter(
        (a) => isSupportedApkAsset(a.name) && isTrustedGitHubDownloadUrl(a.browser_download_url)
      );

      if (supportedAssets.length === 0) {
        warnings.push(`Release ${ghRel.tag_name}: This release does not contain a supported APK asset.`);
      }

      const existingRel = existingReleases.find((r) => r.githubReleaseId === ghRel.id);
      let releaseRecordId: number;

      if (existingRel) {
        await db
          .update(releases)
          .set({
            tagName: ghRel.tag_name,
            releaseName: ghRel.name || ghRel.tag_name,
            releaseNotes: ghRel.body || '',
            publishedAt: ghRel.published_at ? new Date(ghRel.published_at) : new Date(ghRel.created_at),
            githubReleaseUrl: ghRel.html_url,
            isPrerelease: ghRel.prerelease,
            isDraft: ghRel.draft,
            isDeletedUpstream: false,
            updatedAt: new Date(),
          })
          .where(eq(releases.id, existingRel.id));
        releaseRecordId = existingRel.id;
      } else {
        const [insertedRel] = await db
          .insert(releases)
          .values({
            appId,
            githubReleaseId: ghRel.id,
            tagName: ghRel.tag_name,
            releaseName: ghRel.name || ghRel.tag_name,
            releaseNotes: ghRel.body || '',
            publishedAt: ghRel.published_at ? new Date(ghRel.published_at) : new Date(ghRel.created_at),
            githubReleaseUrl: ghRel.html_url,
            isPrerelease: ghRel.prerelease,
            isDraft: ghRel.draft,
            isDeletedUpstream: false,
            isLatest: false,
          })
          .returning();
        releaseRecordId = insertedRel.id;
        newReleases += 1;
      }

      const versionInfo = parseVersionInfo(ghRel.tag_name);

      for (const asset of supportedAssets) {
        const existingAsset = await db
          .select()
          .from(apkAssets)
          .where(eq(apkAssets.githubAssetId, asset.id));

        // Preserve historical apk_file_sha256 if already calculated!
        let sha256 = existingAsset[0]?.apkFileSha256 || extractSha256FromGitHubDigest(asset.digest);
        if (!sha256) {
          sha256 = await computeRemoteApkSha256(asset.browser_download_url, asset.size, token);
        }

        const architecture = detectArchitecture(asset.name);
        const existingCert = existingAsset[0]?.signingCertificateSha256 || '';
        const signingIdentityChanged =
          Boolean(prevSigningCert && existingCert && prevSigningCert !== existingCert);

        if (existingAsset[0]) {
          await db
            .update(apkAssets)
            .set({
              fileName: asset.name,
              downloadUrl: asset.browser_download_url,
              sizeBytes: asset.size,
              contentType: asset.content_type || 'application/vnd.android.package-archive',
              apkFileSha256: existingAsset[0].apkFileSha256 || sha256,
              architecture,
              versionName: versionInfo.versionName,
              versionCode: versionInfo.versionCode,
              updatedAt: new Date(),
            })
            .where(eq(apkAssets.id, existingAsset[0].id));
        } else {
          await db.insert(apkAssets).values({
            releaseId: releaseRecordId,
            githubAssetId: asset.id,
            fileName: asset.name,
            downloadUrl: asset.browser_download_url,
            sizeBytes: asset.size,
            contentType: asset.content_type || 'application/vnd.android.package-archive',
            apkFileSha256: sha256,
            signingCertificateSha256: '',
            signingIdentityChanged,
            packageName: appRow.packageName,
            versionName: versionInfo.versionName,
            versionCode: versionInfo.versionCode,
            architecture,
          });
        }
        apkAssetsIndexed += 1;
      }
    }

    // Mark releases deleted upstream as unavailable without erasing historical records
    for (const rel of existingReleases) {
      if (!seenGithubReleaseIds.has(rel.githubReleaseId) && !rel.isDeletedUpstream) {
        await db
          .update(releases)
          .set({ isDeletedUpstream: true, isLatest: false, updatedAt: new Date() })
          .where(eq(releases.id, rel.id));
      }
    }

    // Recompute latest release pointer across active releases with APK assets
    const allUpdatedReleases = await db
      .select()
      .from(releases)
      .where(eq(releases.appId, appId))
      .orderBy(desc(releases.publishedAt), desc(releases.id));

    let latestRelId: number | null = null;
    let latestVersionName = appRow.latestVersionName;
    let latestVersionCode = appRow.latestVersionCode;

    for (const rel of allUpdatedReleases) {
      if (!rel.isDeletedUpstream && !rel.isDraft && !rel.isPrerelease) {
        const assetsForRel = await db.select().from(apkAssets).where(eq(apkAssets.releaseId, rel.id));
        if (assetsForRel.length > 0) {
          latestRelId = rel.id;
          const parsed = parseVersionInfo(rel.tagName);
          latestVersionName = parsed.versionName;
          latestVersionCode = parsed.versionCode;
          break;
        }
      }
    }

    for (const rel of allUpdatedReleases) {
      const shouldBeLatest = rel.id === latestRelId;
      if (rel.isLatest !== shouldBeLatest) {
        await db.update(releases).set({ isLatest: shouldBeLatest }).where(eq(releases.id, rel.id));
      }
    }

    await db
      .update(apps)
      .set({
        latestVersionName,
        latestVersionCode,
        updatedAt: new Date(),
      })
      .where(eq(apps.id, appId));

    await db
      .update(appRepositories)
      .set({
        lastSyncedAt: new Date(),
        syncStatus: 'success',
        syncError: '',
        updatedAt: new Date(),
      })
      .where(eq(appRepositories.id, repoRow.id));

    await db
      .insert(appVerifications)
      .values({
        appId,
        githubConnected: true,
        repositoryVerified: true,
      })
      .onConflictDoUpdate({
        target: appVerifications.appId,
        set: {
          githubConnected: true,
          repositoryVerified: true,
          updatedAt: new Date(),
        },
      });

    if (newReleases > 0 && options?.notifyUserId) {
      await db.insert(notifications).values({
        userId: options.notifyUserId,
        title: `Synced ${newReleases} new release${newReleases > 1 ? 's' : ''} for ${appRow.name}`,
        message: `Latest version is now ${latestVersionName} with ${apkAssetsIndexed} APK asset(s) indexed.`,
        type: 'release',
        linkUrl: `/dashboard/apps/${appId}/releases`,
      });
    }

    return {
      syncedReleases: seenGithubReleaseIds.size,
      newReleases,
      apkAssetsIndexed,
      latestVersionName,
      warnings,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'GitHub sync failed.';
    await db
      .update(appRepositories)
      .set({
        syncStatus: 'error',
        syncError: message,
        updatedAt: new Date(),
      })
      .where(eq(appRepositories.id, repoRow.id));
    throw error;
  }
}

export function getDecryptedRepoWebhookSecret(encrypted: string): string {
  return decryptSecret(encrypted);
}
