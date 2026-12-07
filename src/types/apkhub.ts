export interface AuthUser {
  uid: string;
  email: string;
  name: string;
  avatarUrl: string;
  role: 'visitor' | 'developer' | 'admin' | string;
  isSuspended: boolean;
  developerUsername: string | null;
  githubConnected: boolean;
  githubLogin: string | null;
  githubAvatarUrl?: string | null;
  githubProfileUrl?: string | null;
  firebaseSignedIn: boolean;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  iconName: string;
  sortOrder: number;
}

export interface VerificationSummary {
  githubConnected: boolean;
  repositoryVerified: boolean;
  platformReviewed: boolean;
}

export interface AppCardItem {
  id: string;
  slug: string;
  name: string;
  packageName: string;
  shortDescription: string;
  iconUrl: string;
  latestVersionName: string;
  latestVersionCode: number;
  downloadCount: number;
  isDemo: boolean;
  publishedAt: string | null;
  updatedAt: string;
  category: { id: string; name: string; slug: string } | null;
  developer: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    isVerified: boolean;
  } | null;
  verification: VerificationSummary;
  showRepoPublicly?: boolean;
  sourceType?: 'github' | 'fdroid' | string;
  detailPath?: string;
  featured: { label: string; position: number } | null;
  tags: Array<{ name: string; slug: string }>;
}

export interface FDroidSearchItem {
  packageName: string;
  name: string;
  summary: string;
  iconUrl: string;
  fdroidUrl: string;
  categoryName?: string;
}

export interface FDroidReleaseAsset {
  versionName: string;
  versionCode: number;
  publishedAt: string;
  fileName: string;
  downloadUrl: string;
  sizeBytes: number;
  apkFileSha256: string;
  architectures: string[];
  minSdk: number;
  whatsNew: string;
}

export interface FDroidPackageDetail {
  packageName: string;
  name: string;
  summary: string;
  description: string;
  iconUrl: string;
  fdroidUrl: string;
  authorName: string;
  licenseName: string;
  websiteUrl: string;
  sourceCodeUrl: string;
  screenshots: string[];
  suggestedVersionCode: number;
  releases: FDroidReleaseAsset[];
}

export interface ApkAssetItem {
  id: string;
  fileName: string;
  downloadUrl: string;
  sizeBytes: number;
  apkFileSha256: string;
  signingCertificateSha256: string;
  signingIdentityChanged: boolean;
  packageName: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number;
  architecture: 'universal' | 'arm64-v8a' | 'armeabi-v7a' | 'x86_64' | 'x86' | string;
}

export interface ReleaseItem {
  id: string;
  tagName: string;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string | null;
  githubReleaseUrl: string;
  isPrerelease: boolean;
  isDeletedUpstream: boolean;
  isLatest: boolean;
  isEnabled?: boolean;
  assets: ApkAssetItem[];
}

export interface AppDetailData extends AppCardItem {
  fullDescription: string;
  websiteUrl: string;
  privacyPolicyUrl: string;
  supportUrl: string;
  developer: {
    id: string;
    username: string;
    displayName: string;
    bio: string;
    websiteUrl: string;
    avatarUrl: string;
    isVerified: boolean;
  } | null;
  repository: {
    fullName: string;
    htmlUrl: string;
    stargazersCount: number;
    defaultBranch: string;
    lastSyncedAt: string | null;
  } | null;
  screenshots: Array<{
    id: string;
    imageUrl: string;
    caption: string;
    sortOrder: number;
  }>;
  releases: ReleaseItem[];
}

export interface DeveloperProfileData {
  developer: {
    id: string;
    username: string;
    displayName: string;
    bio: string;
    websiteUrl: string;
    avatarUrl: string;
    isVerified: boolean;
    createdAt: string;
    verification: {
      githubConnected: boolean;
      identityVerified: boolean;
    };
  };
  apps: AppCardItem[];
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function fdroidItemToAppCard(item: FDroidSearchItem): AppCardItem {
  return {
    id: `fdroid_live:${item.packageName}`,
    slug: item.packageName,
    name: item.name,
    packageName: item.packageName,
    shortDescription: item.summary,
    iconUrl: item.iconUrl,
    latestVersionName: '',
    latestVersionCode: 0,
    downloadCount: 0,
    isDemo: false,
    publishedAt: null,
    updatedAt: new Date().toISOString(),
    category: {
      id: 'open-source',
      slug: 'open-source',
      name: item.categoryName || 'Open Source',
    },
    developer: null,
    verification: {
      githubConnected: false,
      repositoryVerified: true,
      platformReviewed: false,
    },
    showRepoPublicly: true,
    sourceType: 'fdroid',
    detailPath: `/apps/fdroid/${encodeURIComponent(item.packageName)}`,
    featured: null,
    tags: [{ name: 'Open Source', slug: 'open-source' }],
  };
}
