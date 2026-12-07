import {
  computeRemoteApkSha256,
  detectArchitecture,
  extractSha256FromGitHubDigest,
  isSupportedApkAsset,
  isTrustedGitHubDownloadUrl,
  parseVersionInfo,
} from './apkMetadata.ts';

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
  permissions?: {
    admin?: boolean;
    maintain?: boolean;
    push?: boolean;
  };
}

export function verifyRepoOwnership(repo: GitHubRepoSummary, githubLogin: string): boolean {
  const loginLower = githubLogin.trim().toLowerCase();
  if (!loginLower) return false;
  if (repo.owner.trim().toLowerCase() === loginLower) {
    return true;
  }
  return Boolean(repo.permissions?.admin || repo.permissions?.maintain || repo.permissions?.push);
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

export interface InspectedApkAsset {
  githubAssetId: number;
  fileName: string;
  downloadUrl: string;
  sizeBytes: number;
  apkFileSha256: string;
  architecture: string;
  versionName: string;
  versionCode: number;
}

export interface InspectedRelease {
  githubReleaseId: number;
  tagName: string;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  githubReleaseUrl: string;
  isPrerelease: boolean;
  isDraft: boolean;
  versionName: string;
  versionCode: number;
  apkAssets: InspectedApkAsset[];
}

export class GitHubApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function parseGitHubRepoSlug(input: string): { owner: string; repo: string } | null {
  const cleaned = input.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  const urlMatch = cleaned.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)/i);
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2] };
  }
  const slashMatch = cleaned.match(/^([^/\s]+)\/([^/\s]+)$/);
  if (slashMatch) {
    return { owner: slashMatch[1], repo: slashMatch[2] };
  }
  return null;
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
        'GitHub temporarily limited API requests. Connect a GitHub account or try syncing again shortly.',
        429
      );
    }
  }
  if (res.status === 401 || res.status === 404) {
    throw new GitHubApiError(
      'This repository was not found or is not accessible. Check owner/repo or reconnect GitHub.',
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
      permissions?: { admin?: boolean; maintain?: boolean; push?: boolean };
    }>
  >(
    'https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member',
    token
  );

  return raw
    .filter((r) => !r.permissions || r.permissions.admin || r.permissions.maintain || r.permissions.push)
    .map((r) => ({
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
      permissions: r.permissions,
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
    permissions?: { admin?: boolean; maintain?: boolean; push?: boolean };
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
    permissions: r.permissions,
  };
}

export async function fetchGitHubReleases(
  owner: string,
  repo: string,
  token?: string
): Promise<GitHubReleaseRaw[]> {
  return githubFetch<GitHubReleaseRaw[]>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=20`,
    token
  );
}

export async function inspectRepositoryReleases(params: {
  owner: string;
  repo: string;
  token?: string;
  computeChecksums?: boolean;
}): Promise<{
  repository: GitHubRepoSummary;
  releases: InspectedRelease[];
  warnings: string[];
}> {
  const { owner, repo, token, computeChecksums = false } = params;
  const [repository, rawReleases] = await Promise.all([
    fetchGitHubRepo(owner, repo, token),
    fetchGitHubReleases(owner, repo, token),
  ]);

  const warnings: string[] = [];
  const releases: InspectedRelease[] = [];

  for (const rel of rawReleases) {
    if (rel.draft) continue;
    const versionInfo = parseVersionInfo(rel.tag_name);
    const validAssets = (rel.assets || []).filter(
      (a) => isSupportedApkAsset(a.name) && isTrustedGitHubDownloadUrl(a.browser_download_url)
    );

    if (validAssets.length === 0) {
      warnings.push(`Release ${rel.tag_name}: no supported .apk asset attached.`);
    }

    const apkAssets: InspectedApkAsset[] = [];
    for (const asset of validAssets) {
      let sha256 = extractSha256FromGitHubDigest(asset.digest);
      if (!sha256 && computeChecksums && apkAssets.length < 12) {
        sha256 = await computeRemoteApkSha256(asset.browser_download_url, asset.size, token);
      }
      const assetVersion = parseVersionInfo(rel.tag_name, asset.name);
      apkAssets.push({
        githubAssetId: asset.id,
        fileName: asset.name,
        downloadUrl: asset.browser_download_url,
        sizeBytes: asset.size,
        apkFileSha256: sha256,
        architecture: detectArchitecture(asset.name),
        versionName: assetVersion.versionName,
        versionCode: assetVersion.versionCode,
      });
    }

    releases.push({
      githubReleaseId: rel.id,
      tagName: rel.tag_name,
      releaseName: rel.name || rel.tag_name,
      releaseNotes: rel.body || '',
      publishedAt: rel.published_at || rel.created_at,
      githubReleaseUrl: rel.html_url,
      isPrerelease: rel.prerelease,
      isDraft: rel.draft,
      versionName: versionInfo.versionName,
      versionCode: versionInfo.versionCode,
      apkAssets,
    });
  }

  return { repository, releases, warnings };
}
