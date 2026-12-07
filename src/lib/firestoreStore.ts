import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import type {
  ApkAssetItem,
  AppCardItem,
  AppDetailData,
  AuthUser,
  Category,
  DeveloperProfileData,
  FDroidPackageDetail,
  ReleaseItem,
} from '../types/apkhub.ts';

export const ADMIN_EMAILS = new Set(['king.khan648k@gmail.com']);

export function isAdminEmail(email?: string | null): boolean {
  return Boolean(email && ADMIN_EMAILS.has(email.trim().toLowerCase()));
}

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'developer-tools',
    slug: 'developer-tools',
    name: 'Developer Tools',
    description: 'Git clients, terminal utilities, and Android debugging companions',
    iconName: 'Terminal',
    sortOrder: 1,
  },
  {
    id: 'productivity',
    slug: 'productivity',
    name: 'Productivity',
    description: 'Local-first notes, markdown editors, and task managers',
    iconName: 'CheckSquare',
    sortOrder: 2,
  },
  {
    id: 'utilities',
    slug: 'utilities',
    name: 'Utilities',
    description: 'File tools, network analyzers, and system monitors',
    iconName: 'Wrench',
    sortOrder: 3,
  },
  {
    id: 'media',
    slug: 'media',
    name: 'Media & Audio',
    description: 'Offline music players, recorders, and podcast apps',
    iconName: 'Headphones',
    sortOrder: 4,
  },
  {
    id: 'security-privacy',
    slug: 'security-privacy',
    name: 'Security & Privacy',
    description: '2FA authenticators, password vaults, and firewall tools',
    iconName: 'Shield',
    sortOrder: 5,
  },
  {
    id: 'open-source-games',
    slug: 'open-source-games',
    name: 'Open Source Games',
    description: 'Community-built indie Android games with source on GitHub',
    iconName: 'Gamepad2',
    sortOrder: 6,
  },
];

function truncate(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

export function slugify(val: string, maxLen = 64): string {
  const cleaned = val
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const fallback = cleaned || 'item';
  return fallback.slice(0, maxLen).replace(/-$/, '') || 'item';
}

export function sanitizeValidId(val: string, maxLen = 100): string {
  const cleaned = val
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return (cleaned || `id_${Date.now()}`).slice(0, maxLen);
}

function timestampToIso(val: unknown): string {
  if (!val) return new Date(0).toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return new Date(0).toISOString();
}

function sanitizeTags(tags: string[]): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of tags) {
    const t = truncate(raw, 40);
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(t);
    if (unique.length >= 10) break;
  }
  return unique;
}

const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

function sanitizeImageRef(val: unknown, maxLen: number): string {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (s.length > maxLen) return '';
  if (/^https?:\/\//i.test(s) || SAFE_DATA_IMAGE_RE.test(s)) {
    return s;
  }
  return '';
}

function sanitizeScreenshots(items: Array<{ imageUrl: string; caption?: string }>): string[] {
  const out: string[] = [];
  for (const item of items) {
    const raw = String(item.imageUrl ?? '').trim();
    if (!raw || raw.length > 500 || !/^https?:\/\//i.test(raw)) continue;
    out.push(raw);
    if (out.length >= 8) break;
  }
  return out;
}

function sanitizeMediaEntries(
  items: Array<{ imageUrl: string; caption?: string }>
): Array<{ imageUrl: string; caption: string }> {
  const out: Array<{ imageUrl: string; caption: string }> = [];
  for (const item of items) {
    const cleanUrl = sanitizeImageRef(item.imageUrl, 120000);
    if (!cleanUrl) continue;
    out.push({
      imageUrl: cleanUrl,
      caption: truncate(item.caption || '', 120),
    });
    if (out.length >= 6) break;
  }
  return out;
}

export interface GitHubSessionSummary {
  connected: boolean;
  login: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
  name: string | null;
  bio: string | null;
}

export interface SyncedReleaseInput {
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
  apkAssets: Array<{
    githubAssetId: number;
    fileName: string;
    downloadUrl: string;
    sizeBytes: number;
    apkFileSha256: string;
    architecture: string;
    versionName: string;
    versionCode: number;
  }>;
}

export interface RepoPreviewInput {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  htmlUrl: string;
  description: string;
  defaultBranch: string;
  stargazersCount: number;
}

interface RawAppDoc {
  ownerUid: string;
  developerUsername: string;
  developerDisplayName: string;
  developerAvatarUrl: string;
  developerIsVerified: boolean;
  categorySlug: string;
  categoryName: string;
  slug: string;
  name: string;
  packageName: string;
  shortDescription: string;
  fullDescription: string;
  iconUrl: string;
  websiteUrl: string;
  privacyPolicyUrl: string;
  supportUrl: string;
  status: string;
  isDemo: boolean;
  featuredLabel: string;
  featuredPosition: number;
  githubConnected: boolean;
  repositoryVerified: boolean;
  platformReviewed: boolean;
  showRepoPublicly?: boolean;
  sourceType?: string;
  repoId: number;
  repoFullName: string;
  repoHtmlUrl: string;
  repoOwner: string;
  repoName: string;
  repoDefaultBranch: string;
  repoStargazersCount: number;
  latestVersionName: string;
  latestVersionCode: number;
  downloadCount: number;
  tags: string[];
  screenshots: string[];
  lastSyncedAt: unknown;
  publishedAt: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

function mapRawAppToCard(id: string, data: RawAppDoc): AppCardItem {
  const pubIso = timestampToIso(data.publishedAt);
  return {
    id,
    slug: data.slug,
    name: data.name,
    packageName: data.packageName,
    shortDescription: data.shortDescription,
    iconUrl: data.iconUrl,
    latestVersionName: data.latestVersionName,
    latestVersionCode: data.latestVersionCode,
    downloadCount: Number(data.downloadCount || 0),
    isDemo: Boolean(data.isDemo),
    publishedAt: pubIso === new Date(0).toISOString() ? null : pubIso,
    updatedAt: timestampToIso(data.updatedAt),
    category: data.categorySlug
      ? { id: data.categorySlug, slug: data.categorySlug, name: data.categoryName || data.categorySlug }
      : null,
    developer: {
      id: data.ownerUid,
      username: data.developerUsername,
      displayName: data.developerDisplayName,
      avatarUrl: data.developerAvatarUrl,
      isVerified: Boolean(data.developerIsVerified),
    },
    verification: {
      githubConnected: Boolean(data.githubConnected),
      repositoryVerified: Boolean(data.repositoryVerified),
      platformReviewed: Boolean(data.platformReviewed),
    },
    showRepoPublicly: data.showRepoPublicly !== false,
    sourceType: data.sourceType || 'github',
    featured: data.featuredLabel
      ? { label: data.featuredLabel, position: Number(data.featuredPosition || 0) }
      : null,
    tags: (Array.isArray(data.tags) ? data.tags : []).map((t) => ({
      name: t,
      slug: slugify(t, 40),
    })),
  };
}

const uidSyncQueues = new Map<string, Promise<unknown>>();

async function withUidLock<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  const prev = uidSyncQueues.get(uid) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  uidSyncQueues.set(uid, next);
  try {
    return await next;
  } finally {
    if (uidSyncQueues.get(uid) === next) {
      uidSyncQueues.delete(uid);
    }
  }
}

async function getDocFresh(ref: ReturnType<typeof doc>) {
  try {
    return await getDocFromServer(ref);
  } catch {
    return await getDoc(ref);
  }
}

/**
 * Synchronizes a Firebase-authenticated user (verified Google email) into
 * `/users/{uid}`, `/developers/{uid}`, and (for admin emails) `/admins/{uid}`.
 * Serialized per `uid` so concurrent `onAuthStateChanged` + `signInWithPopup`
 * calls never race on `setDoc` and violate immutable `createdAt` update rules.
 */
export async function syncFirebaseUserToFirestore(
  fbUser: FirebaseUser,
  githubSession?: GitHubSessionSummary | null
): Promise<AuthUser> {
  return withUidLock(fbUser.uid, async () => {
    const uid = fbUser.uid;
    if (!fbUser.emailVerified) {
      throw new Error('Your Google or GitHub account email must be verified before saving to Firestore.');
    }

    const email = truncate(fbUser.email || `${uid}@firebase.local`, 254);
    const name = truncate(fbUser.displayName || githubSession?.name || email.split('@')[0] || 'Developer', 120);
    const avatarUrl = truncate(fbUser.photoURL || githubSession?.avatarUrl || '', 500);
    const adminFlag = Boolean(fbUser.emailVerified && isAdminEmail(email));

    const hasGitHubProvider = fbUser.providerData.some((p) => p.providerId === 'github.com');
    const reloadScreenName = (fbUser as { reloadUserInfo?: { screenName?: string } }).reloadUserInfo?.screenName || null;
    const effectiveGitHub: GitHubSessionSummary | null = githubSession?.connected
      ? githubSession
      : hasGitHubProvider && reloadScreenName
        ? {
            connected: true,
            login: reloadScreenName,
            avatarUrl: fbUser.photoURL || null,
            profileUrl: `https://github.com/${reloadScreenName}`,
            name: fbUser.displayName || reloadScreenName,
            bio: null,
          }
        : githubSession || null;

    const userRef = doc(db, 'users', uid);
    let userRole: 'developer' | 'admin' = adminFlag ? 'admin' : 'developer';
    let isSuspended = false;

    try {
      const snap = await getDocFresh(userRef);
      if (!snap.exists()) {
        try {
          await setDoc(userRef, {
            uid,
            email,
            name,
            avatarUrl,
            role: userRole,
            isSuspended: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (createErr) {
          // Handle rare cross-tab race where another tab created users/{uid} milliseconds earlier
          const retrySnap = await getDocFresh(userRef);
          if (!retrySnap.exists()) throw createErr;
          const existing = retrySnap.data() as { role?: string; isSuspended?: boolean };
          if (existing.role === 'admin' || adminFlag) userRole = 'admin';
          isSuspended = Boolean(existing.isSuspended);
          await updateDoc(userRef, {
            email,
            name,
            avatarUrl,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        const existing = snap.data() as { role?: string; isSuspended?: boolean };
        if (existing.role === 'admin' || adminFlag) userRole = 'admin';
        isSuspended = Boolean(existing.isSuspended);
        await updateDoc(userRef, {
          email,
          name,
          avatarUrl,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }

    if (adminFlag) {
      const adminRef = doc(db, 'admins', uid);
      try {
        const adminSnap = await getDocFresh(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid,
            email,
            createdAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-fatal if admin check differs
      }
    }

    const devRef = doc(db, 'developers', uid);
    let developerUsername = slugify(effectiveGitHub?.login || email.split('@')[0] || `dev-${uid.slice(0, 6)}`, 64);
    let githubConnected = Boolean(effectiveGitHub?.connected);
    let githubLogin = effectiveGitHub?.login || null;
    let githubProfileUrl = effectiveGitHub?.profileUrl || null;

    const createDeveloperDoc = async () => {
      await setDoc(devRef, {
        uid,
        username: developerUsername,
        displayName: truncate(name || developerUsername, 100),
        bio: truncate(effectiveGitHub?.bio || '', 600),
        websiteUrl: truncate(githubProfileUrl || '', 300),
        avatarUrl,
        githubConnected,
        githubLogin: truncate(githubLogin || '', 100),
        githubProfileUrl: truncate(githubProfileUrl || '', 300),
        isVerified: false,
        isFeatured: false,
        showOnHome: false,
        isSuspended: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    };

    const reconcileExistingDeveloper = async (devData: {
      username?: string;
      githubConnected?: boolean;
      githubLogin?: string;
      githubProfileUrl?: string;
      isSuspended?: boolean;
    }) => {
      developerUsername = devData.username || developerUsername;
      if (devData.isSuspended) isSuspended = true;

      if (effectiveGitHub?.connected && (!devData.githubConnected || devData.githubLogin !== effectiveGitHub.login)) {
        await updateDoc(devRef, {
          githubConnected: true,
          githubLogin: truncate(effectiveGitHub.login || '', 100),
          githubProfileUrl: truncate(effectiveGitHub.profileUrl || '', 300),
          avatarUrl: avatarUrl || truncate(effectiveGitHub.avatarUrl || '', 500),
          updatedAt: serverTimestamp(),
        });
        githubConnected = true;
        githubLogin = effectiveGitHub.login;
        githubProfileUrl = effectiveGitHub.profileUrl;
      } else {
        githubConnected = Boolean(effectiveGitHub?.connected || devData.githubConnected);
        githubLogin = effectiveGitHub?.login || devData.githubLogin || null;
        githubProfileUrl = effectiveGitHub?.profileUrl || devData.githubProfileUrl || null;
      }
    };

    try {
      const devSnap = await getDocFresh(devRef);
      if (!devSnap.exists()) {
        try {
          await createDeveloperDoc();
        } catch (createErr) {
          const retryDevSnap = await getDocFresh(devRef);
          if (!retryDevSnap.exists()) throw createErr;
          await reconcileExistingDeveloper(
            retryDevSnap.data() as {
              username?: string;
              githubConnected?: boolean;
              githubLogin?: string;
              githubProfileUrl?: string;
              isSuspended?: boolean;
            }
          );
        }
      } else {
        await reconcileExistingDeveloper(
          devSnap.data() as {
            username?: string;
            githubConnected?: boolean;
            githubLogin?: string;
            githubProfileUrl?: string;
            isSuspended?: boolean;
          }
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `developers/${uid}`);
    }

    return {
      uid,
      email,
      name,
      avatarUrl,
      role: userRole,
      isSuspended,
      developerUsername,
      githubConnected,
      githubLogin,
      githubAvatarUrl: effectiveGitHub?.avatarUrl || avatarUrl || null,
      githubProfileUrl,
      firebaseSignedIn: true,
    };
  });
}

export async function linkGitHubToDeveloperProfile(
  uid: string,
  githubSession: GitHubSessionSummary
): Promise<void> {
  if (!githubSession.connected || !githubSession.login) return;
  const devRef = doc(db, 'developers', uid);
  try {
    await updateDoc(devRef, {
      githubConnected: true,
      githubLogin: truncate(githubSession.login, 100),
      githubProfileUrl: truncate(githubSession.profileUrl || '', 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `developers/${uid}`);
  }
}

export async function unlinkGitHubFromDeveloperProfile(uid: string): Promise<void> {
  const devRef = doc(db, 'developers', uid);
  try {
    await updateDoc(devRef, {
      githubConnected: false,
      githubLogin: '',
      githubProfileUrl: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `developers/${uid}`);
  }
}

// ---------- PUBLIC CATALOG QUERIES ----------

export async function fetchCategories(): Promise<Category[]> {
  try {
    const snap = await getDocs(query(collection(db, 'categories'), limit(50)));
    if (snap.empty) {
      return DEFAULT_CATEGORIES;
    }
    const items: Category[] = snap.docs.map((d) => {
      const data = d.data() as Omit<Category, 'id'>;
      return {
        id: d.id,
        slug: data.slug || d.id,
        name: data.name,
        description: data.description || '',
        iconName: data.iconName || 'Folder',
        sortOrder: Number(data.sortOrder || 0),
      };
    });
    return items.sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }
}

async function fetchPublishedAppsBounded(maxItems = 100): Promise<AppCardItem[]> {
  try {
    const q = query(collection(db, 'apps'), where('status', '==', 'published'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapRawAppToCard(d.id, d.data() as RawAppDoc));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'apps');
  }
}

export interface PlatformSettingsState {
  platformName: string;
  allowPublicDemoApps: boolean;
  requireAdminReviewBeforePublish: boolean;
  showFDroidCatalog: boolean;
}

const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsState = {
  platformName: 'APKHub',
  allowPublicDemoApps: true,
  requireAdminReviewBeforePublish: false,
  showFDroidCatalog: true,
};

export async function fetchPublicPlatformSettings(): Promise<PlatformSettingsState> {
  try {
    const snap = await getDoc(doc(db, 'platformSettings', 'global'));
    if (!snap.exists()) return { ...DEFAULT_PLATFORM_SETTINGS };
    const data = snap.data() as Partial<PlatformSettingsState>;
    return {
      platformName: data.platformName || 'APKHub',
      allowPublicDemoApps: data.allowPublicDemoApps ?? true,
      requireAdminReviewBeforePublish: data.requireAdminReviewBeforePublish ?? false,
      showFDroidCatalog: data.showFDroidCatalog ?? true,
    };
  } catch {
    return { ...DEFAULT_PLATFORM_SETTINGS };
  }
}

function sortAppsWithDeveloperPriority(
  items: AppCardItem[],
  compareFn: (a: AppCardItem, b: AppCardItem) => number
): AppCardItem[] {
  const developerApps = items.filter((a) => a.sourceType !== 'fdroid').sort(compareFn);
  const fdroidApps = items.filter((a) => a.sourceType === 'fdroid').sort(compareFn);
  return [...developerApps, ...fdroidApps];
}

export async function fetchHomeCatalog() {
  const [categories, publishedApps, devSnap, settings] = await Promise.all([
    fetchCategories(),
    fetchPublishedAppsBounded(80),
    getDocs(query(collection(db, 'developers'), where('isSuspended', '==', false), limit(30))).catch((error) =>
      handleFirestoreError(error, OperationType.LIST, 'developers')
    ),
    fetchPublicPlatformSettings(),
  ]);

  const visibleApps = publishedApps.filter((app) => {
    if (!settings.allowPublicDemoApps && app.isDemo) return false;
    if (!settings.showFDroidCatalog && app.sourceType === 'fdroid') return false;
    return true;
  });

  const byNewest = sortAppsWithDeveloperPriority(
    visibleApps,
    (a, b) => new Date(b.publishedAt || b.updatedAt).getTime() - new Date(a.publishedAt || a.updatedAt).getTime()
  );
  const byUpdated = sortAppsWithDeveloperPriority(
    visibleApps,
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  const byPopular = sortAppsWithDeveloperPriority(visibleApps, (a, b) => b.downloadCount - a.downloadCount);
  const featured = sortAppsWithDeveloperPriority(
    visibleApps.filter((a) => a.featured !== null),
    (a, b) => (a.featured?.position ?? 99) - (b.featured?.position ?? 99)
  );

  const featuredDevelopers = devSnap.docs
    .filter((d) => Boolean((d.data() as { showOnHome?: boolean }).showOnHome))
    .map((d) => {
      const data = d.data() as {
        username: string;
        displayName: string;
        bio: string;
        avatarUrl: string;
        isVerified: boolean;
        isFeatured: boolean;
      };
      return {
        id: d.id,
        username: data.username,
        displayName: data.displayName,
        bio: data.bio || '',
        avatarUrl: data.avatarUrl || '',
        isVerified: Boolean(data.isVerified),
        isFeatured: Boolean(data.isFeatured),
      };
    })
    .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured))
    .slice(0, 8)
    .map(({ isFeatured: _omit, ...rest }) => rest);

  return {
    categories,
    showFDroidCatalog: settings.showFDroidCatalog,
    featured: featured.slice(0, 6),
    newReleases: byNewest.slice(0, 6),
    recentlyUpdated: byUpdated.slice(0, 6),
    popularApps: byPopular.slice(0, 6),
    featuredDevelopers,
  };
}

export async function searchPublishedApps(params: {
  q?: string;
  category?: string;
  tag?: string;
  sort?: string;
  page?: number;
  limitCount?: number;
}) {
  const [all, settings] = await Promise.all([
    fetchPublishedAppsBounded(140),
    fetchPublicPlatformSettings(),
  ]);
  const qLower = (params.q || '').trim().toLowerCase();
  const catSlug = (params.category || '').trim().toLowerCase();
  const tagSlug = (params.tag || '').trim().toLowerCase();

  let filtered = all.filter((app) => {
    if (!settings.allowPublicDemoApps && app.isDemo) return false;
    if (!settings.showFDroidCatalog && app.sourceType === 'fdroid') return false;
    if (catSlug && app.category?.slug.toLowerCase() !== catSlug) return false;
    if (tagSlug && !app.tags.some((t) => t.slug.toLowerCase() === tagSlug)) return false;
    if (qLower) {
      const haystack = [
        app.name,
        app.shortDescription,
        app.packageName,
        app.slug,
        app.developer?.displayName || '',
        app.developer?.username || '',
        ...app.tags.map((t) => t.name),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(qLower)) return false;
    }
    return true;
  });

  if (params.sort === 'popular') {
    filtered = sortAppsWithDeveloperPriority(filtered, (a, b) => b.downloadCount - a.downloadCount);
  } else if (params.sort === 'updated') {
    filtered = sortAppsWithDeveloperPriority(
      filtered,
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  } else {
    filtered = sortAppsWithDeveloperPriority(
      filtered,
      (a, b) => new Date(b.publishedAt || b.updatedAt).getTime() - new Date(a.publishedAt || a.updatedAt).getTime()
    );
  }

  const page = Math.max(1, params.page || 1);
  const perPage = Math.max(1, Math.min(48, params.limitCount || 12));
  const start = (page - 1) * perPage;
  const sliced = filtered.slice(start, start + perPage);

  return {
    apps: sliced,
    total: filtered.length,
    hasMore: start + sliced.length < filtered.length,
    showFDroidCatalog: settings.showFDroidCatalog,
  };
}

async function fetchReleasesAndAssetsForApp(appId: string): Promise<ReleaseItem[]> {
  try {
    const [relSnap, assetSnap] = await Promise.all([
      getDocs(query(collection(db, 'apps', appId, 'releases'), limit(35))),
      getDocs(query(collection(db, 'apps', appId, 'assets'), limit(120))),
    ]);

    const assetsByReleaseId = new Map<string, ApkAssetItem[]>();
    for (const d of assetSnap.docs) {
      const data = d.data() as {
        releaseId: string;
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
        architecture: string;
      };
      const arr = assetsByReleaseId.get(data.releaseId) || [];
      arr.push({
        id: d.id,
        fileName: data.fileName,
        downloadUrl: data.downloadUrl,
        sizeBytes: Number(data.sizeBytes || 0),
        apkFileSha256: data.apkFileSha256 || '',
        signingCertificateSha256: data.signingCertificateSha256 || '',
        signingIdentityChanged: Boolean(data.signingIdentityChanged),
        packageName: data.packageName || '',
        versionName: data.versionName || '',
        versionCode: Number(data.versionCode || 0),
        minSdk: Number(data.minSdk || 24),
        targetSdk: Number(data.targetSdk || 35),
        architecture: data.architecture || 'universal',
      });
      assetsByReleaseId.set(data.releaseId, arr);
    }

    const releases: ReleaseItem[] = relSnap.docs.map((d) => {
      const data = d.data() as {
        tagName: string;
        releaseName: string;
        releaseNotes: string;
        publishedAt: unknown;
        githubReleaseUrl: string;
        isPrerelease: boolean;
        isDeletedUpstream: boolean;
        isLatest: boolean;
        isEnabled?: boolean;
      };
      return {
        id: d.id,
        tagName: data.tagName,
        releaseName: data.releaseName || data.tagName,
        releaseNotes: data.releaseNotes || '',
        publishedAt: timestampToIso(data.publishedAt),
        githubReleaseUrl: data.githubReleaseUrl || '',
        isPrerelease: Boolean(data.isPrerelease),
        isDeletedUpstream: Boolean(data.isDeletedUpstream),
        isLatest: Boolean(data.isLatest),
        isEnabled: data.isEnabled !== false,
        assets: assetsByReleaseId.get(d.id) || [],
      };
    });

    return releases.sort(
      (a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime()
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `apps/${appId}/releases`);
  }
}

async function fetchAppMediaScreenshots(
  appId: string,
  legacyScreenshots: string[]
): Promise<Array<{ id: string; imageUrl: string; caption: string; sortOrder: number }>> {
  try {
    const mediaSnap = await getDocs(query(collection(db, 'apps', appId, 'media'), limit(10)));
    if (!mediaSnap.empty) {
      return mediaSnap.docs
        .map((d) => {
          const data = d.data() as {
            imageUrl: string;
            caption?: string;
            sortOrder?: number;
          };
          return {
            id: d.id,
            imageUrl: data.imageUrl,
            caption: data.caption || '',
            sortOrder: Number(data.sortOrder ?? 0),
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder);
    }
  } catch {
    // Fall back gracefully to legacy screenshots field
  }

  return legacyScreenshots.map((url, idx) => ({
    id: `shot_${idx + 1}`,
    imageUrl: url,
    caption: `Screen ${idx + 1}`,
    sortOrder: idx,
  }));
}

async function saveAppMediaScreenshots(
  appId: string,
  ownerUid: string,
  items: Array<{ imageUrl: string; caption?: string }>
): Promise<void> {
  const sanitized = sanitizeMediaEntries(items);
  try {
    const existing = await getDocs(query(collection(db, 'apps', appId, 'media'), limit(16)));
    for (const d of existing.docs) {
      await deleteDoc(doc(db, 'apps', appId, 'media', d.id));
    }
    for (let idx = 0; idx < sanitized.length; idx += 1) {
      const entry = sanitized[idx];
      const mediaId = `shot_${idx + 1}`;
      await setDoc(doc(db, 'apps', appId, 'media', mediaId), {
        appId,
        ownerUid,
        kind: 'screenshot',
        imageUrl: entry.imageUrl,
        caption: entry.caption,
        sortOrder: idx,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `apps/${appId}/media`);
  }
}

export async function fetchPublicAppBySlug(slug: string): Promise<AppDetailData | null> {
  try {
    let snap = await getDocs(
      query(collection(db, 'apps'), where('status', '==', 'published'), where('slug', '==', slug), limit(1))
    );
    if (snap.empty && auth.currentUser?.uid) {
      snap = await getDocs(
        query(
          collection(db, 'apps'),
          where('ownerUid', '==', auth.currentUser.uid),
          where('slug', '==', slug),
          limit(1)
        )
      );
    }
    if (snap.empty) return null;

    const appDoc = snap.docs[0];
    const raw = appDoc.data() as RawAppDoc;
    const base = mapRawAppToCard(appDoc.id, raw);

    let devBio = '';
    let devWebsite = '';
    try {
      const devSnap = await getDoc(doc(db, 'developers', raw.ownerUid));
      if (devSnap.exists()) {
        const d = devSnap.data() as { bio?: string; websiteUrl?: string };
        devBio = d.bio || '';
        devWebsite = d.websiteUrl || '';
      }
    } catch {
      // Non-fatal
    }

    const [allReleases, screenshots] = await Promise.all([
      fetchReleasesAndAssetsForApp(appDoc.id),
      fetchAppMediaScreenshots(appDoc.id, Array.isArray(raw.screenshots) ? raw.screenshots : []),
    ]);

    const showRepoPublicly = raw.showRepoPublicly !== false;
    const visibleReleases = allReleases
      .filter((r) => r.isEnabled !== false)
      .map((r) => (showRepoPublicly ? r : { ...r, githubReleaseUrl: '' }));
    const publicWebsiteUrl =
      !showRepoPublicly && raw.websiteUrl && raw.websiteUrl === raw.repoHtmlUrl
        ? ''
        : raw.websiteUrl || '';

    return {
      ...base,
      showRepoPublicly,
      fullDescription: raw.fullDescription || raw.shortDescription,
      websiteUrl: publicWebsiteUrl,
      privacyPolicyUrl: raw.privacyPolicyUrl || '',
      supportUrl: raw.supportUrl || '',
      developer: {
        id: raw.ownerUid,
        username: raw.developerUsername,
        displayName: raw.developerDisplayName,
        bio: devBio,
        websiteUrl: devWebsite,
        avatarUrl: raw.developerAvatarUrl,
        isVerified: Boolean(raw.developerIsVerified),
      },
      repository:
        showRepoPublicly && raw.repoFullName
          ? {
              fullName: raw.repoFullName,
              htmlUrl: raw.repoHtmlUrl,
              stargazersCount: Number(raw.repoStargazersCount || 0),
              defaultBranch: raw.repoDefaultBranch || 'main',
              lastSyncedAt: timestampToIso(raw.lastSyncedAt),
            }
          : null,
      screenshots,
      releases: visibleReleases,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `apps/${slug}`);
  }
}

export async function fetchDeveloperProfileByUsername(username: string): Promise<DeveloperProfileData | null> {
  try {
    const devSnap = await getDocs(
      query(
        collection(db, 'developers'),
        where('isSuspended', '==', false),
        where('username', '==', username),
        limit(1)
      )
    );
    if (devSnap.empty) return null;

    const devDoc = devSnap.docs[0];
    const devData = devDoc.data() as {
      uid: string;
      username: string;
      displayName: string;
      bio: string;
      websiteUrl: string;
      avatarUrl: string;
      githubConnected: boolean;
      isVerified: boolean;
      createdAt: unknown;
    };

    const appsSnap = await getDocs(
      query(collection(db, 'apps'), where('status', '==', 'published'), limit(100))
    );
    const devApps = appsSnap.docs
      .filter((d) => (d.data() as RawAppDoc).ownerUid === devDoc.id)
      .map((d) => mapRawAppToCard(d.id, d.data() as RawAppDoc));

    return {
      developer: {
        id: devDoc.id,
        username: devData.username,
        displayName: devData.displayName,
        bio: devData.bio || '',
        websiteUrl: devData.websiteUrl || '',
        avatarUrl: devData.avatarUrl || '',
        isVerified: Boolean(devData.isVerified),
        createdAt: timestampToIso(devData.createdAt),
        verification: {
          githubConnected: Boolean(devData.githubConnected),
          identityVerified: Boolean(devData.isVerified),
        },
      },
      apps: devApps,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `developers/${username}`);
  }
}

export async function recordDownloadAndResolveAsset(params: {
  appId: string;
  releaseId: string;
  asset: ApkAssetItem;
  isDemo: boolean;
}): Promise<{ downloadUrl: string; fileName: string; isDemo: boolean }> {
  const { appId, releaseId, asset, isDemo } = params;
  const uid = auth.currentUser?.uid;
  const emailVerified = Boolean(auth.currentUser?.emailVerified);

  if (uid && emailVerified) {
    const ua = navigator.userAgent || '';
    const family = ua.includes('Android')
      ? 'Android'
      : ua.includes('Windows')
        ? 'Windows'
        : ua.includes('Mac')
          ? 'macOS'
          : ua.includes('Linux')
            ? 'Linux'
            : 'Web';
    try {
      const eventId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await setDoc(doc(db, 'downloadEvents', eventId), {
        appId,
        releaseId,
        assetId: asset.id,
        userId: uid,
        userAgentFamily: truncate(family, 32),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'apps', appId), {
        downloadCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Never block direct APK download if telemetry write is throttled
    }
  }

  return {
    downloadUrl: asset.downloadUrl,
    fileName: asset.fileName,
    isDemo,
  };
}

export async function submitAppReport(params: {
  appId: string;
  appName: string;
  appSlug: string;
  reason: string;
  details: string;
}): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) {
    throw new Error('Please sign in with a verified Google account to submit a safety report.');
  }

  const allowedReasons = new Set([
    'malware',
    'fake_app',
    'copyright',
    'scam',
    'broken_apk',
    'misleading',
    'other',
  ]);
  const reason = allowedReasons.has(params.reason) ? params.reason : 'other';
  const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  try {
    await setDoc(doc(db, 'reports', reportId), {
      appId: params.appId,
      appName: truncate(params.appName, 100),
      appSlug: truncate(params.appSlug, 100),
      reporterUid: uid,
      reason,
      details: truncate(params.details, 2000),
      status: 'open',
      resolutionNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return 'Thank you. Your report has been saved for administrator review.';
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${reportId}`);
  }
}

// ---------- DEVELOPER CONSOLE OPERATIONS ----------

export async function fetchDeveloperDashboardData(uid: string) {
  try {
    const [devSnap, appsSnap, dlSnap] = await Promise.all([
      getDoc(doc(db, 'developers', uid)),
      getDocs(query(collection(db, 'apps'), where('ownerUid', '==', uid), limit(100))),
      getDocs(query(collection(db, 'downloadEvents'), where('userId', '==', uid), limit(40))).catch(() => null),
    ]);

    const devData = devSnap.exists()
      ? (devSnap.data() as {
          username: string;
          displayName: string;
          bio: string;
          websiteUrl: string;
          avatarUrl: string;
          githubConnected: boolean;
          githubLogin: string;
          githubProfileUrl: string;
          isVerified: boolean;
          showOnHome?: boolean;
          createdAt: unknown;
        })
      : null;

    const appRows = await Promise.all(
      appsSnap.docs.map(async (d) => {
        const raw = d.data() as RawAppDoc;
        const relSnap = await getDocs(query(collection(db, 'apps', d.id, 'releases'), limit(30)));
        return {
          id: d.id,
          slug: raw.slug,
          name: raw.name,
          packageName: raw.packageName,
          iconUrl: raw.iconUrl,
          status: raw.status,
          latestVersionName: raw.latestVersionName,
          downloadCount: Number(raw.downloadCount || 0),
          releaseCount: relSnap.size,
          updatedAt: timestampToIso(raw.updatedAt),
          repository: raw.repoFullName
            ? {
                fullName: raw.repoFullName,
                htmlUrl: raw.repoHtmlUrl,
                lastSyncedAt: timestampToIso(raw.lastSyncedAt),
                syncStatus: 'success',
                syncError: '',
              }
            : null,
        };
      })
    );

    const totalDownloads = appRows.reduce((sum, a) => sum + a.downloadCount, 0);
    const totalReleases = appRows.reduce((sum, a) => sum + a.releaseCount, 0);

    return {
      developer: devData
        ? {
            id: uid,
            username: devData.username,
            displayName: devData.displayName,
            bio: devData.bio || '',
            websiteUrl: devData.websiteUrl || '',
            isVerified: Boolean(devData.isVerified),
            showOnHome: Boolean(devData.showOnHome),
            githubConnected: Boolean(devData.githubConnected),
            githubLogin: devData.githubLogin || '',
            githubProfileUrl: devData.githubProfileUrl || '',
            avatarUrl: devData.avatarUrl || '',
          }
        : null,
      totalDownloads,
      totalReleases,
      apps: appRows,
      recentEvents: dlSnap
        ? dlSnap.docs.map((d) => {
            const ev = d.data() as {
              appId: string;
              releaseId: string;
              assetId: string;
              userAgentFamily: string;
              createdAt: unknown;
            };
            return {
              id: d.id,
              appId: ev.appId,
              releaseId: ev.releaseId,
              assetId: ev.assetId,
              userAgentFamily: ev.userAgentFamily,
              createdAt: timestampToIso(ev.createdAt),
            };
          })
        : [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'apps');
  }
}

export async function updateDeveloperProfileDoc(
  uid: string,
  updates: {
    displayName: string;
    bio: string;
    websiteUrl: string;
    showOnHome?: boolean;
  }
) {
  try {
    await updateDoc(doc(db, 'developers', uid), {
      displayName: truncate(updates.displayName, 100) || 'Developer',
      bio: truncate(updates.bio, 600),
      websiteUrl: truncate(updates.websiteUrl, 300),
      ...(typeof updates.showOnHome === 'boolean' ? { showOnHome: updates.showOnHome } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `developers/${uid}`);
  }
}

export async function createAppWithSyncedReleases(params: {
  ownerUid: string;
  repository: RepoPreviewInput;
  releases: SyncedReleaseInput[];
  selectedReleaseIds?: number[];
  defaultReleaseId?: number | null;
  name: string;
  packageName: string;
  shortDescription: string;
  fullDescription: string;
  category: Category | null;
  tags: string[];
  websiteUrl: string;
  privacyPolicyUrl: string;
  supportUrl: string;
  iconUrl: string;
  screenshots: Array<{ imageUrl: string; caption?: string }>;
  showRepoPublicly?: boolean;
  publish: boolean;
}): Promise<{ id: string; slug: string }> {
  const { ownerUid, repository, releases } = params;
  const showRepoPublicly = params.showRepoPublicly !== false;
  const devSnap = await getDoc(doc(db, 'developers', ownerUid));
  if (!devSnap.exists()) {
    throw new Error('Developer profile not initialized yet. Please sign in with Google or GitHub again.');
  }
  const devData = devSnap.data() as {
    username: string;
    displayName: string;
    avatarUrl: string;
    isVerified: boolean;
  };

  const nonDraftReleases = releases.filter((r) => !r.isDraft);
  const selectedSet = params.selectedReleaseIds ? new Set(params.selectedReleaseIds) : null;
  const enabledReleases = selectedSet
    ? nonDraftReleases.filter((r) => selectedSet.has(r.githubReleaseId))
    : nonDraftReleases;

  let latestRel =
    (params.defaultReleaseId
      ? enabledReleases.find((r) => r.githubReleaseId === params.defaultReleaseId && r.apkAssets.length > 0)
      : undefined) ||
    enabledReleases.find((r) => !r.isPrerelease && r.apkAssets.length > 0) ||
    enabledReleases.find((r) => r.apkAssets.length > 0);

  const latestVersionName = latestRel ? truncate(latestRel.versionName, 64) : '';
  const latestVersionCode = latestRel ? Number(latestRel.versionCode || 0) : 0;

  const baseSlug = slugify(params.name || repository.name, 88);
  const suffix = Math.random().toString(36).slice(2, 6);
  const slug = `${baseSlug}-${suffix}`;
  const appId = sanitizeValidId(`app_${baseSlug}_${suffix}`, 100);

  const sanitizedTags = sanitizeTags(params.tags);
  const sanitizedShots = sanitizeScreenshots(params.screenshots);
  const cleanIconUrl = sanitizeImageRef(params.iconUrl, 24000);

  const rawWebsite = truncate(params.websiteUrl, 300);
  const finalWebsite = showRepoPublicly ? rawWebsite || truncate(repository.htmlUrl, 300) : rawWebsite === repository.htmlUrl ? '' : rawWebsite;

  const appDocPayload = {
    ownerUid,
    developerUsername: truncate(devData.username, 64),
    developerDisplayName: truncate(devData.displayName, 100),
    developerAvatarUrl: truncate(devData.avatarUrl || '', 500),
    developerIsVerified: Boolean(devData.isVerified),
    categorySlug: truncate(params.category?.slug || 'utilities', 64),
    categoryName: truncate(params.category?.name || 'Utilities', 64),
    slug,
    name: truncate(params.name, 100) || repository.name,
    packageName: truncate(params.packageName, 150),
    shortDescription:
      truncate(params.shortDescription, 220) ||
      truncate(repository.description, 220) ||
      'Android application on APKHub',
    fullDescription: truncate(params.fullDescription || params.shortDescription, 8000),
    iconUrl: cleanIconUrl,
    websiteUrl: finalWebsite,
    privacyPolicyUrl: truncate(params.privacyPolicyUrl, 300),
    supportUrl: truncate(params.supportUrl, 300),
    status: params.publish ? 'published' : 'draft',
    isDemo: false,
    featuredLabel: '',
    featuredPosition: 0,
    githubConnected: true,
    repositoryVerified: nonDraftReleases.length > 0,
    platformReviewed: false,
    showRepoPublicly,
    repoId: Number(repository.id || 0),
    repoFullName: truncate(repository.fullName, 200),
    repoHtmlUrl: truncate(repository.htmlUrl, 300),
    repoOwner: truncate(repository.owner, 100),
    repoName: truncate(repository.name, 100),
    repoDefaultBranch: truncate(repository.defaultBranch || 'main', 100),
    repoStargazersCount: Number(repository.stargazersCount || 0),
    latestVersionName,
    latestVersionCode,
    downloadCount: 0,
    tags: sanitizedTags,
    screenshots: sanitizedShots,
    lastSyncedAt: serverTimestamp(),
    publishedAt: params.publish ? serverTimestamp() : Timestamp.fromMillis(0),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Master Gate: await parent apps/{appId} write BEFORE writing subcollections!
  try {
    await setDoc(doc(db, 'apps', appId), appDocPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `apps/${appId}`);
  }

  if (params.screenshots.some((s) => s.imageUrl.trim())) {
    await saveAppMediaScreenshots(appId, ownerUid, params.screenshots);
  }

  for (const rel of nonDraftReleases) {
    const releaseId = sanitizeValidId(`rel_${rel.githubReleaseId}`, 100);
    const isEnabled = selectedSet ? selectedSet.has(rel.githubReleaseId) : true;
    const isLatest = Boolean(isEnabled && latestRel && rel.githubReleaseId === latestRel.githubReleaseId);
    const publishedDate = rel.publishedAt ? new Date(rel.publishedAt) : new Date();
    const publishedTs = Number.isNaN(publishedDate.getTime())
      ? Timestamp.now()
      : Timestamp.fromDate(publishedDate);

    try {
      await setDoc(doc(db, 'apps', appId, 'releases', releaseId), {
        appId,
        ownerUid,
        githubReleaseId: Number(rel.githubReleaseId),
        tagName: truncate(rel.tagName, 64) || 'v1.0.0',
        releaseName: truncate(rel.releaseName || rel.tagName, 150),
        releaseNotes: truncate(rel.releaseNotes, 15000),
        githubReleaseUrl: truncate(rel.githubReleaseUrl, 400),
        isPrerelease: Boolean(rel.isPrerelease),
        isDraft: false,
        isDeletedUpstream: false,
        isLatest,
        isEnabled,
        publishedAt: publishedTs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `apps/${appId}/releases/${releaseId}`);
    }

    for (const asset of rel.apkAssets) {
      const assetId = sanitizeValidId(`asset_${asset.githubAssetId}`, 100);
      try {
        await setDoc(doc(db, 'apps', appId, 'assets', assetId), {
          appId,
          releaseId,
          ownerUid,
          githubAssetId: Number(asset.githubAssetId),
          fileName: truncate(asset.fileName, 200),
          downloadUrl: truncate(asset.downloadUrl, 600),
          sizeBytes: Math.max(0, Number(asset.sizeBytes || 0)),
          apkFileSha256: truncate(asset.apkFileSha256, 64),
          signingCertificateSha256: '',
          signingIdentityChanged: false,
          packageName: truncate(params.packageName, 150),
          versionName: truncate(asset.versionName || rel.versionName, 64),
          versionCode: Number(asset.versionCode || rel.versionCode || 1),
          minSdk: 24,
          targetSdk: 35,
          architecture: truncate(asset.architecture || 'universal', 32),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `apps/${appId}/assets/${assetId}`);
      }
    }
  }

  return { id: appId, slug };
}

export async function fetchManagedAppDetail(appId: string) {
  try {
    const appSnap = await getDoc(doc(db, 'apps', appId));
    if (!appSnap.exists()) return null;
    const raw = appSnap.data() as RawAppDoc;
    const [releases, screenshots] = await Promise.all([
      fetchReleasesAndAssetsForApp(appId),
      fetchAppMediaScreenshots(appId, Array.isArray(raw.screenshots) ? raw.screenshots : []),
    ]);
    return {
      app: {
        id: appSnap.id,
        ownerUid: raw.ownerUid,
        slug: raw.slug,
        name: raw.name,
        packageName: raw.packageName,
        shortDescription: raw.shortDescription,
        fullDescription: raw.fullDescription,
        iconUrl: raw.iconUrl || '',
        websiteUrl: raw.websiteUrl,
        privacyPolicyUrl: raw.privacyPolicyUrl,
        supportUrl: raw.supportUrl,
        status: raw.status,
        showRepoPublicly: raw.showRepoPublicly !== false,
        isDemo: Boolean(raw.isDemo),
        latestVersionName: raw.latestVersionName,
      },
      repository: raw.repoFullName
        ? {
            owner: raw.repoOwner,
            name: raw.repoName,
            fullName: raw.repoFullName,
            htmlUrl: raw.repoHtmlUrl,
            lastSyncedAt: timestampToIso(raw.lastSyncedAt),
            syncStatus: 'success',
            syncError: '',
          }
        : null,
      screenshots,
      releases,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `apps/${appId}`);
  }
}

export async function saveSyncedReleasesForExistingApp(params: {
  appId: string;
  ownerUid: string;
  packageName: string;
  repository: RepoPreviewInput;
  releases: SyncedReleaseInput[];
}) {
  const { appId, ownerUid, packageName, repository, releases } = params;
  const nonDraft = releases.filter((r) => !r.isDraft);

  const [existingRelSnap, existingAssetSnap] = await Promise.all([
    getDocs(query(collection(db, 'apps', appId, 'releases'), limit(50))),
    getDocs(query(collection(db, 'apps', appId, 'assets'), limit(150))),
  ]);

  const existingReleasesById = new Map(
    existingRelSnap.docs.map((d) => [d.id, d.data() as { isEnabled?: boolean; isLatest?: boolean }])
  );
  const existingAssetsById = new Map(
    existingAssetSnap.docs.map((d) => [d.id, d.data() as { apkFileSha256?: string }])
  );

  // Preserve developer's custom default release if it is still enabled & has APKs; else fall back to newest enabled
  let latestRel = nonDraft.find((r) => {
    const prev = existingReleasesById.get(sanitizeValidId(`rel_${r.githubReleaseId}`, 100));
    return Boolean(prev?.isLatest && prev?.isEnabled !== false && r.apkAssets.length > 0);
  });
  if (!latestRel) {
    latestRel = nonDraft.find((r) => {
      const prev = existingReleasesById.get(sanitizeValidId(`rel_${r.githubReleaseId}`, 100));
      const enabled = prev ? prev.isEnabled !== false : true;
      return enabled && !r.isPrerelease && r.apkAssets.length > 0;
    });
  }
  if (!latestRel) {
    latestRel = nonDraft.find((r) => {
      const prev = existingReleasesById.get(sanitizeValidId(`rel_${r.githubReleaseId}`, 100));
      const enabled = prev ? prev.isEnabled !== false : true;
      return enabled && r.apkAssets.length > 0;
    });
  }

  const seenReleaseIds = new Set<string>();
  let newReleases = 0;
  let apkAssetsIndexed = 0;

  for (const rel of nonDraft) {
    const releaseId = sanitizeValidId(`rel_${rel.githubReleaseId}`, 100);
    seenReleaseIds.add(releaseId);
    const prevRel = existingReleasesById.get(releaseId);
    const isEnabled = prevRel ? prevRel.isEnabled !== false : true;
    const isLatest = Boolean(isEnabled && latestRel && rel.githubReleaseId === latestRel.githubReleaseId);
    const publishedDate = rel.publishedAt ? new Date(rel.publishedAt) : new Date();
    const publishedTs = Number.isNaN(publishedDate.getTime())
      ? Timestamp.now()
      : Timestamp.fromDate(publishedDate);

    const relRef = doc(db, 'apps', appId, 'releases', releaseId);
    if (prevRel) {
      await updateDoc(relRef, {
        tagName: truncate(rel.tagName, 64) || 'v1.0.0',
        releaseName: truncate(rel.releaseName || rel.tagName, 150),
        releaseNotes: truncate(rel.releaseNotes, 15000),
        githubReleaseUrl: truncate(rel.githubReleaseUrl, 400),
        isPrerelease: Boolean(rel.isPrerelease),
        isDraft: false,
        isDeletedUpstream: false,
        isLatest,
        isEnabled,
        publishedAt: publishedTs,
        updatedAt: serverTimestamp(),
      });
    } else {
      newReleases += 1;
      await setDoc(relRef, {
        appId,
        ownerUid,
        githubReleaseId: Number(rel.githubReleaseId),
        tagName: truncate(rel.tagName, 64) || 'v1.0.0',
        releaseName: truncate(rel.releaseName || rel.tagName, 150),
        releaseNotes: truncate(rel.releaseNotes, 15000),
        githubReleaseUrl: truncate(rel.githubReleaseUrl, 400),
        isPrerelease: Boolean(rel.isPrerelease),
        isDraft: false,
        isDeletedUpstream: false,
        isLatest,
        isEnabled: true,
        publishedAt: publishedTs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const asset of rel.apkAssets) {
      const assetId = sanitizeValidId(`asset_${asset.githubAssetId}`, 100);
      const assetRef = doc(db, 'apps', appId, 'assets', assetId);
      const prev = existingAssetsById.get(assetId);
      const preservedSha256 =
        prev?.apkFileSha256 && prev.apkFileSha256.length > 0
          ? prev.apkFileSha256
          : truncate(asset.apkFileSha256, 64);

      if (prev) {
        await updateDoc(assetRef, {
          fileName: truncate(asset.fileName, 200),
          downloadUrl: truncate(asset.downloadUrl, 600),
          sizeBytes: Math.max(0, Number(asset.sizeBytes || 0)),
          apkFileSha256: preservedSha256,
          signingCertificateSha256: '',
          signingIdentityChanged: false,
          packageName: truncate(packageName, 150),
          versionName: truncate(asset.versionName || rel.versionName, 64),
          versionCode: Number(asset.versionCode || rel.versionCode || 1),
          minSdk: 24,
          targetSdk: 35,
          architecture: truncate(asset.architecture || 'universal', 32),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(assetRef, {
          appId,
          releaseId,
          ownerUid,
          githubAssetId: Number(asset.githubAssetId),
          fileName: truncate(asset.fileName, 200),
          downloadUrl: truncate(asset.downloadUrl, 600),
          sizeBytes: Math.max(0, Number(asset.sizeBytes || 0)),
          apkFileSha256: preservedSha256,
          signingCertificateSha256: '',
          signingIdentityChanged: false,
          packageName: truncate(packageName, 150),
          versionName: truncate(asset.versionName || rel.versionName, 64),
          versionCode: Number(asset.versionCode || rel.versionCode || 1),
          minSdk: 24,
          targetSdk: 35,
          architecture: truncate(asset.architecture || 'universal', 32),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      apkAssetsIndexed += 1;
    }
  }

  // Mark upstream-deleted releases without erasing historical records
  for (const existingId of existingReleasesById.keys()) {
    if (!seenReleaseIds.has(existingId)) {
      await updateDoc(doc(db, 'apps', appId, 'releases', existingId), {
        isDeletedUpstream: true,
        isLatest: false,
        updatedAt: serverTimestamp(),
      });
    }
  }

  const latestVersionName = latestRel ? truncate(latestRel.versionName, 64) : '';
  const latestVersionCode = latestRel ? Number(latestRel.versionCode || 0) : 0;

  await updateDoc(doc(db, 'apps', appId), {
    githubConnected: true,
    repositoryVerified: nonDraft.length > 0,
    repoDefaultBranch: truncate(repository.defaultBranch || 'main', 100),
    repoStargazersCount: Number(repository.stargazersCount || 0),
    latestVersionName,
    latestVersionCode,
    lastSyncedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return {
    syncedReleases: nonDraft.length,
    newReleases,
    apkAssetsIndexed,
    latestVersionName,
  };
}

export async function setReleaseVisibility(appId: string, releaseId: string, isEnabled: boolean) {
  try {
    const releases = await fetchReleasesAndAssetsForApp(appId);
    const target = releases.find((r) => r.id === releaseId);
    if (!target) return;

    await updateDoc(doc(db, 'apps', appId, 'releases', releaseId), {
      isEnabled,
      isLatest: isEnabled ? target.isLatest : false,
      updatedAt: serverTimestamp(),
    });

    // If disabling current default, promote another enabled release with APKs
    if (!isEnabled && target.isLatest) {
      const replacement = releases.find(
        (r) => r.id !== releaseId && r.isEnabled !== false && !r.isDeletedUpstream && r.assets.length > 0
      );
      if (replacement) {
        await updateDoc(doc(db, 'apps', appId, 'releases', replacement.id), {
          isLatest: true,
          updatedAt: serverTimestamp(),
        });
        const primary = replacement.assets[0];
        await updateDoc(doc(db, 'apps', appId), {
          latestVersionName: truncate(primary?.versionName || replacement.tagName.replace(/^v/i, ''), 64),
          latestVersionCode: Number(primary?.versionCode || 0),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'apps', appId), {
          latestVersionName: '',
          latestVersionCode: 0,
          updatedAt: serverTimestamp(),
        });
      }
    } else if (isEnabled && !releases.some((r) => r.isLatest && r.isEnabled !== false)) {
      if (target.assets.length > 0 && !target.isDeletedUpstream) {
        await setDefaultReleaseForApp(appId, releaseId);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `apps/${appId}/releases/${releaseId}`);
  }
}

export async function setDefaultReleaseForApp(appId: string, releaseId: string) {
  try {
    const releases = await fetchReleasesAndAssetsForApp(appId);
    const target = releases.find((r) => r.id === releaseId);
    if (!target) return;

    for (const rel of releases) {
      const shouldBeLatest = rel.id === releaseId;
      if (rel.isLatest !== shouldBeLatest || (shouldBeLatest && rel.isEnabled === false)) {
        await updateDoc(doc(db, 'apps', appId, 'releases', rel.id), {
          isLatest: shouldBeLatest,
          ...(shouldBeLatest ? { isEnabled: true } : {}),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const primary = target.assets[0];
    await updateDoc(doc(db, 'apps', appId), {
      latestVersionName: truncate(primary?.versionName || target.tagName.replace(/^v/i, ''), 64),
      latestVersionCode: Number(primary?.versionCode || 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `apps/${appId}/releases/${releaseId}`);
  }
}

export async function updateAppListingSettings(
  appId: string,
  updates: {
    ownerUid?: string;
    name: string;
    packageName?: string;
    shortDescription: string;
    fullDescription: string;
    iconUrl?: string;
    screenshots?: Array<{ imageUrl: string; caption?: string }>;
    showRepoPublicly?: boolean;
    status: 'draft' | 'published';
  }
) {
  try {
    const payload: Record<string, unknown> = {
      name: truncate(updates.name, 100),
      shortDescription: truncate(updates.shortDescription, 220),
      fullDescription: truncate(updates.fullDescription, 8000),
      status: updates.status === 'published' ? 'published' : 'draft',
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.showRepoPublicly === 'boolean') {
      payload.showRepoPublicly = updates.showRepoPublicly;
    }
    if (typeof updates.packageName === 'string') {
      payload.packageName = truncate(updates.packageName, 150);
    }
    if (typeof updates.iconUrl === 'string') {
      payload.iconUrl = sanitizeImageRef(updates.iconUrl, 24000);
    }
    if (Array.isArray(updates.screenshots)) {
      payload.screenshots = sanitizeScreenshots(updates.screenshots);
    }
    if (updates.status === 'published') {
      payload.publishedAt = serverTimestamp();
    }
    await updateDoc(doc(db, 'apps', appId), payload);
    if (Array.isArray(updates.screenshots) && updates.ownerUid) {
      await saveAppMediaScreenshots(appId, updates.ownerUid, updates.screenshots);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `apps/${appId}`);
  }
}

export async function deleteDeveloperAppDoc(appId: string) {
  try {
    await deleteDoc(doc(db, 'apps', appId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `apps/${appId}`);
  }
}

// ---------- ADMIN CONSOLE OPERATIONS ----------

async function writeAuditLog(action: string, targetType: string, targetId: string, summary: string) {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) return;
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      actorUid,
      action: truncate(action, 100),
      targetType: truncate(targetType, 64),
      targetId: truncate(targetId, 128),
      summary: truncate(summary, 500),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }
}

export async function fetchAdminDashboardData() {
  try {
    const [appsSnap, devsSnap, reportsSnap, categories, logsSnap, settingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'apps'), limit(150))),
      getDocs(query(collection(db, 'developers'), limit(150))),
      getDocs(query(collection(db, 'reports'), limit(100))),
      fetchCategories(),
      getDocs(query(collection(db, 'auditLogs'), limit(80))),
      getDoc(doc(db, 'platformSettings', 'global')),
    ]);

    const apps = appsSnap.docs.map((d) => {
      const raw = d.data() as RawAppDoc;
      return {
        ...mapRawAppToCard(d.id, raw),
        status: raw.status,
        repository: raw.repoFullName
          ? { fullName: raw.repoFullName, htmlUrl: raw.repoHtmlUrl }
          : null,
      };
    });

    const developers = devsSnap.docs.map((d) => {
      const data = d.data() as {
        username: string;
        displayName: string;
        isVerified: boolean;
        isFeatured: boolean;
        isSuspended: boolean;
        createdAt: unknown;
      };
      return {
        id: d.id,
        username: data.username,
        displayName: data.displayName,
        isVerified: Boolean(data.isVerified),
        isFeatured: Boolean(data.isFeatured),
        isSuspended: Boolean(data.isSuspended),
        createdAt: timestampToIso(data.createdAt),
      };
    });

    const reports = reportsSnap.docs.map((d) => {
      const r = d.data() as {
        appId: string;
        appName: string;
        appSlug: string;
        reporterUid: string;
        reason: string;
        details: string;
        status: string;
        resolutionNotes: string;
        createdAt: unknown;
      };
      return {
        id: d.id,
        appId: r.appId,
        appName: r.appName,
        appSlug: r.appSlug,
        reporterUid: r.reporterUid,
        reason: r.reason,
        details: r.details || '',
        status: r.status,
        resolutionNotes: r.resolutionNotes || '',
        createdAt: timestampToIso(r.createdAt),
      };
    });

    const logs = logsSnap.docs
      .map((d) => {
        const l = d.data() as {
          actorUid: string;
          action: string;
          targetType: string;
          targetId: string;
          summary: string;
          createdAt: unknown;
        };
        return {
          id: d.id,
          actorUid: l.actorUid,
          action: l.action,
          targetType: l.targetType,
          targetId: l.targetId,
          summary: l.summary || '',
          createdAt: timestampToIso(l.createdAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const totalDownloads = apps.reduce((sum, a) => sum + a.downloadCount, 0);
    const pendingReviews = apps.filter((a) => a.status === 'pending_review').length;
    const openReports = reports.filter((r) => r.status === 'open' || r.status === 'reviewing').length;

    const settingsData = settingsSnap.exists()
      ? (settingsSnap.data() as {
          platformName?: string;
          allowPublicDemoApps?: boolean;
          requireAdminReviewBeforePublish?: boolean;
          showFDroidCatalog?: boolean;
        })
      : {
          platformName: 'APKHub',
          allowPublicDemoApps: true,
          requireAdminReviewBeforePublish: false,
          showFDroidCatalog: true,
        };

    return {
      metrics: {
        totalApps: apps.length,
        activeDevelopers: developers.filter((d) => !d.isSuspended).length,
        totalDownloads,
        pendingReviews,
        openReports,
      },
      apps,
      developers,
      reports,
      categories,
      logs,
      settings: {
        platformName: settingsData.platformName || 'APKHub',
        allowPublicDemoApps: settingsData.allowPublicDemoApps ?? true,
        requireAdminReviewBeforePublish: settingsData.requireAdminReviewBeforePublish ?? false,
        showFDroidCatalog: settingsData.showFDroidCatalog ?? true,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin');
  }
}

export async function adminModerateAppDoc(
  appId: string,
  payload: {
    status?: 'draft' | 'pending_review' | 'published' | 'suspended' | 'rejected';
    platformReviewed?: boolean;
    featured?: boolean;
    featuredLabel?: string;
  }
) {
  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (payload.status) {
    updates.status = payload.status;
    if (payload.status === 'published') {
      updates.publishedAt = serverTimestamp();
    }
  }
  if (typeof payload.platformReviewed === 'boolean') {
    updates.platformReviewed = payload.platformReviewed;
  }
  if (typeof payload.featured === 'boolean') {
    updates.featuredLabel = payload.featured ? truncate(payload.featuredLabel || 'Featured', 40) : '';
    updates.featuredPosition = payload.featured ? 1 : 0;
  }
  try {
    await updateDoc(doc(db, 'apps', appId), updates);
    await writeAuditLog('app.moderate', 'app', appId, JSON.stringify(payload));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `apps/${appId}`);
  }
}

export async function adminDeleteAppDoc(appId: string) {
  try {
    await deleteDoc(doc(db, 'apps', appId));
    await writeAuditLog('app.delete', 'app', appId, 'Administrator deleted app listing');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `apps/${appId}`);
  }
}

export async function adminToggleDeveloperFlag(
  devUid: string,
  field: 'isVerified' | 'isFeatured' | 'isSuspended',
  value: boolean
) {
  try {
    await updateDoc(doc(db, 'developers', devUid), {
      [field]: value,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(`developer.${field}`, 'developer', devUid, `Set ${field}=${String(value)}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `developers/${devUid}`);
  }
}

export async function adminCreateCategory(name: string, description: string) {
  const slug = slugify(name, 64);
  const catId = sanitizeValidId(slug, 64);
  try {
    await setDoc(doc(db, 'categories', catId), {
      slug,
      name: truncate(name, 64),
      description: truncate(description, 300),
      iconName: 'Folder',
      sortOrder: 50,
    });
    await writeAuditLog('category.create', 'category', catId, name);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `categories/${catId}`);
  }
}

export async function adminDeleteCategory(categoryId: string) {
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
    await writeAuditLog('category.delete', 'category', categoryId, 'Removed category');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function adminUpdateReport(
  reportId: string,
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed',
  resolutionNotes: string
) {
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      resolutionNotes: truncate(resolutionNotes, 1000),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog('report.update', 'report', reportId, `Status set to ${status}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function adminSavePlatformSettings(settings: {
  platformName: string;
  allowPublicDemoApps: boolean;
  requireAdminReviewBeforePublish: boolean;
  showFDroidCatalog?: boolean;
}) {
  try {
    await setDoc(doc(db, 'platformSettings', 'global'), {
      key: 'global',
      platformName: truncate(settings.platformName || 'APKHub', 64),
      allowPublicDemoApps: Boolean(settings.allowPublicDemoApps),
      requireAdminReviewBeforePublish: Boolean(settings.requireAdminReviewBeforePublish),
      showFDroidCatalog: settings.showFDroidCatalog ?? true,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog('settings.update', 'platformSettings', 'global', 'Updated platform settings');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platformSettings/global');
  }
}

export async function adminSetFDroidCatalogEnabled(enabled: boolean): Promise<void> {
  const current = await fetchPublicPlatformSettings();
  await adminSavePlatformSettings({
    ...current,
    showFDroidCatalog: enabled,
  });
  await writeAuditLog(
    'fdroid.toggle',
    'platformSettings',
    'global',
    enabled ? 'Enabled F-Droid catalog visibility' : 'Disabled F-Droid catalog visibility'
  );
}

export async function adminRemoveAllFDroidApps(): Promise<{ deletedCount: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid || !isAdminEmail(auth.currentUser?.email)) {
    throw new Error('Only administrators can remove F-Droid listings.');
  }

  try {
    // 1) Immediately turn off live & directory F-Droid visibility for all visitors
    await adminSetFDroidCatalogEnabled(false);

    // 2) Delete any imported F-Droid app listings (plus their subcollections) from Firestore
    const fdroidSnap = await getDocs(
      query(collection(db, 'apps'), where('sourceType', '==', 'fdroid'), limit(150))
    );

    let deletedCount = 0;
    for (const appDoc of fdroidSnap.docs) {
      const appId = appDoc.id;
      const [relSnap, assetSnap, mediaSnap] = await Promise.all([
        getDocs(query(collection(db, 'apps', appId, 'releases'), limit(40))),
        getDocs(query(collection(db, 'apps', appId, 'assets'), limit(80))),
        getDocs(query(collection(db, 'apps', appId, 'media'), limit(16))),
      ]);
      for (const d of assetSnap.docs) await deleteDoc(doc(db, 'apps', appId, 'assets', d.id));
      for (const d of relSnap.docs) await deleteDoc(doc(db, 'apps', appId, 'releases', d.id));
      for (const d of mediaSnap.docs) await deleteDoc(doc(db, 'apps', appId, 'media', d.id));
      await deleteDoc(doc(db, 'apps', appId));
      deletedCount += 1;
    }

    await writeAuditLog(
      'fdroid.remove_all',
      'platform',
      'fdroid',
      `Disabled F-Droid catalog and removed ${deletedCount} imported F-Droid apps`
    );

    return { deletedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'apps');
  }
}

/**
 * Explicit admin-only action to seed default categories and 3 showcase demo apps
 * cleanly once (<= 10 docs). Never triggered automatically on public page mount.
 */
export async function adminSeedCatalog(): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid || !isAdminEmail(auth.currentUser?.email)) {
    throw new Error('Only administrators can seed the default directory.');
  }

  // Ensure admin developer profile exists
  const devSnap = await getDoc(doc(db, 'developers', uid));
  const devData = devSnap.exists()
    ? (devSnap.data() as { username: string; displayName: string; avatarUrl: string })
    : { username: 'apkhub-official', displayName: 'APKHub Showcase', avatarUrl: '' };

  for (const cat of DEFAULT_CATEGORIES) {
    await setDoc(doc(db, 'categories', cat.id), {
      slug: cat.slug,
      name: cat.name,
      description: cat.description,
      iconName: cat.iconName,
      sortOrder: cat.sortOrder,
    });
  }

  const demoApps = [
    {
      id: 'demo_pocketgit',
      slug: 'pocketgit-demo',
      name: 'PocketGit (Demo)',
      packageName: 'dev.apkhub.demo.pocketgit',
      categorySlug: 'developer-tools',
      categoryName: 'Developer Tools',
      shortDescription: 'Lightweight mobile Git client for inspecting commits, diffs, and release tags on Android.',
      fullDescription:
        'Demo listing showcasing APKHub release tracking. Inspect commit graphs, compare branches, and review pull requests on Android.',
      latestVersionName: '2.4.1',
      latestVersionCode: 20401,
      featuredLabel: 'Featured',
      featuredPosition: 1,
      tags: ['Git', 'Developer Tools', 'Open Source'],
      sha: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    },
    {
      id: 'demo_localnotes',
      slug: 'localnotes-demo',
      name: 'LocalNotes (Demo)',
      packageName: 'dev.apkhub.demo.localnotes',
      categorySlug: 'productivity',
      categoryName: 'Productivity',
      shortDescription: 'Offline-first encrypted Markdown notebook with Git-friendly folder sync.',
      fullDescription:
        'Demo listing demonstrating APK architecture variants and SHA-256 checksum transparency.',
      latestVersionName: '1.9.0',
      latestVersionCode: 10900,
      featuredLabel: 'Editor Pick',
      featuredPosition: 2,
      tags: ['Markdown', 'Offline', 'Notes'],
      sha: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    },
    {
      id: 'demo_netprobe',
      slug: 'netprobe-demo',
      name: 'NetProbe (Demo)',
      packageName: 'dev.apkhub.demo.netprobe',
      categorySlug: 'utilities',
      categoryName: 'Utilities',
      shortDescription: 'DNS, TLS certificate, and latency diagnostics toolkit for Android engineers.',
      fullDescription:
        'Demo listing illustrating direct GitHub Releases metadata and historical version archives.',
      latestVersionName: '3.1.2',
      latestVersionCode: 30102,
      featuredLabel: '',
      featuredPosition: 0,
      tags: ['Networking', 'TLS', 'Utilities'],
      sha: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
    },
  ];

  for (const d of demoApps) {
    await setDoc(doc(db, 'apps', d.id), {
      ownerUid: uid,
      developerUsername: devData.username,
      developerDisplayName: devData.displayName,
      developerAvatarUrl: devData.avatarUrl || '',
      developerIsVerified: true,
      categorySlug: d.categorySlug,
      categoryName: d.categoryName,
      slug: d.slug,
      name: d.name,
      packageName: d.packageName,
      shortDescription: d.shortDescription,
      fullDescription: d.fullDescription,
      iconUrl: '',
      websiteUrl: 'https://github.com/apkhub-demo',
      privacyPolicyUrl: '',
      supportUrl: '',
      status: 'published',
      isDemo: true,
      featuredLabel: d.featuredLabel,
      featuredPosition: d.featuredPosition,
      githubConnected: true,
      repositoryVerified: true,
      platformReviewed: true,
      repoId: 0,
      repoFullName: `apkhub-demo/${d.slug}`,
      repoHtmlUrl: `https://github.com/apkhub-demo/${d.slug}`,
      repoOwner: 'apkhub-demo',
      repoName: d.slug,
      repoDefaultBranch: 'main',
      repoStargazersCount: 120,
      latestVersionName: d.latestVersionName,
      latestVersionCode: d.latestVersionCode,
      downloadCount: 0,
      tags: d.tags,
      screenshots: [],
      lastSyncedAt: serverTimestamp(),
      publishedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const relId = `rel_${d.id}_v1`;
    await setDoc(doc(db, 'apps', d.id, 'releases', relId), {
      appId: d.id,
      ownerUid: uid,
      githubReleaseId: 1,
      tagName: `v${d.latestVersionName}`,
      releaseName: `Release v${d.latestVersionName}`,
      releaseNotes: 'Sample showcase release demonstrating APKHub SHA-256 verification and architecture selection.',
      githubReleaseUrl: `https://github.com/apkhub-demo/${d.slug}/releases`,
      isPrerelease: false,
      isDraft: false,
      isDeletedUpstream: false,
      isLatest: true,
      isEnabled: true,
      publishedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'apps', d.id, 'assets', `asset_${d.id}_universal`), {
      appId: d.id,
      releaseId: relId,
      ownerUid: uid,
      githubAssetId: 1,
      fileName: `${d.slug}-v${d.latestVersionName}-universal.apk`,
      downloadUrl: `https://github.com/apkhub-demo/${d.slug}/releases/download/v${d.latestVersionName}/${d.slug}-universal.apk`,
      sizeBytes: 6420000,
      apkFileSha256: d.sha,
      signingCertificateSha256: '',
      signingIdentityChanged: false,
      packageName: d.packageName,
      versionName: d.latestVersionName,
      versionCode: d.latestVersionCode,
      minSdk: 24,
      targetSdk: 35,
      architecture: 'universal',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await writeAuditLog('catalog.seed', 'platform', 'catalog', 'Seeded default categories and 3 demo apps');
  return 'Seeded 6 categories and 3 demo showcase listings into Firestore.';
}

export function inferFDroidCategorySlug(detail: FDroidPackageDetail): string {
  const hay = `${detail.packageName} ${detail.name} ${detail.summary} ${detail.description}`.toLowerCase();
  if (/(browser|privacy|security|vault|password|pgp|otp|2fa|firewall|tor|vpn)/.test(hay)) {
    return 'security-privacy';
  }
  if (/(video|audio|music|podcast|youtube|gallery|photo|media|player|stream|radio)/.test(hay)) {
    return 'media';
  }
  if (/(git|terminal|ssh|debug|code|editor|ide|adb)/.test(hay)) {
    return 'developer-tools';
  }
  if (/(note|markdown|calendar|todo|task|office|reader|document)/.test(hay)) {
    return 'productivity';
  }
  if (/(game|chess|puzzle|arcade|sudoku)/.test(hay)) {
    return 'open-source-games';
  }
  return 'utilities';
}

export async function adminImportFDroidApp(
  detail: FDroidPackageDetail,
  categorySlugOverride?: string
): Promise<{ id: string; slug: string; updated: boolean }> {
  const uid = auth.currentUser?.uid;
  if (!uid || !isAdminEmail(auth.currentUser?.email)) {
    throw new Error('Only administrators can import F-Droid apps into the APKHub directory.');
  }

  const devRef = doc(db, 'developers', uid);
  let devSnap = await getDoc(devRef);
  if (!devSnap.exists()) {
    await setDoc(devRef, {
      uid,
      username: 'apkhub-official',
      displayName: truncate(auth.currentUser?.displayName || 'APKHub Admin', 100),
      bio: 'Curated open-source Android software maintainer on APKHub.',
      websiteUrl: 'https://f-droid.org',
      avatarUrl: truncate(auth.currentUser?.photoURL || '', 500),
      githubConnected: false,
      githubLogin: '',
      githubProfileUrl: '',
      isVerified: true,
      isFeatured: false,
      showOnHome: false,
      isSuspended: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    devSnap = await getDoc(devRef);
  }

  const devData = devSnap.data() as {
    username: string;
    displayName: string;
    avatarUrl: string;
  };

  const targetCatSlug = categorySlugOverride || inferFDroidCategorySlug(detail);
  const matchedCat =
    DEFAULT_CATEGORIES.find((c) => c.slug === targetCatSlug) || DEFAULT_CATEGORIES[2];

  const appId = sanitizeValidId(`fdroid_${detail.packageName}`, 100);
  const pkgTail = detail.packageName.split('.').filter(Boolean).pop() || 'app';
  const slug = `${slugify(detail.name || detail.packageName, 70)}-${slugify(pkgTail, 24)}`;

  const ghMatch = detail.sourceCodeUrl.match(/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)/i);
  const repoOwner = ghMatch ? truncate(ghMatch[1], 100) : 'fdroid';
  const repoName = ghMatch ? truncate(ghMatch[2].replace(/\.git$/i, ''), 100) : truncate(detail.packageName, 100);
  const repoFullName = ghMatch ? truncate(`${repoOwner}/${repoName}`, 200) : truncate(`fdroid/${detail.packageName}`, 200);
  const repoHtmlUrl = truncate(detail.sourceCodeUrl || detail.fdroidUrl, 300);

  const releasesToSave = detail.releases.slice(0, 5);
  const latestRel =
    releasesToSave.find((r) => r.versionCode === detail.suggestedVersionCode) || releasesToSave[0];

  const cleanIconUrl = sanitizeImageRef(detail.iconUrl, 24000);
  const sanitizedShots = sanitizeScreenshots(
    detail.screenshots.map((imageUrl, idx) => ({ imageUrl, caption: `Screenshot ${idx + 1}` }))
  );
  const tags = sanitizeTags([
    'Open Source',
    'F-Droid',
    detail.licenseName.split(/\s+/)[0] || '',
    matchedCat.name,
  ]);

  const fullDescParts = [
    detail.description || detail.summary,
    detail.licenseName ? `License: ${detail.licenseName}` : '',
    detail.authorName ? `Upstream Author: ${detail.authorName}` : '',
    `F-Droid Listing: ${detail.fdroidUrl}`,
  ].filter(Boolean);

  const appRef = doc(db, 'apps', appId);
  const existingAppSnap = await getDoc(appRef);
  const isUpdate = existingAppSnap.exists();

  if (isUpdate) {
    await updateDoc(appRef, {
      categorySlug: matchedCat.slug,
      categoryName: matchedCat.name,
      name: truncate(detail.name, 100) || detail.packageName,
      packageName: truncate(detail.packageName, 150),
      shortDescription: truncate(detail.summary, 220) || 'Open-source Android app from F-Droid',
      fullDescription: truncate(fullDescParts.join('\n\n'), 8000),
      iconUrl: cleanIconUrl,
      websiteUrl: truncate(detail.websiteUrl || detail.fdroidUrl, 300),
      sourceType: 'fdroid',
      githubConnected: false,
      repositoryVerified: true,
      platformReviewed: true,
      showRepoPublicly: true,
      repoFullName,
      repoHtmlUrl,
      repoOwner,
      repoName,
      latestVersionName: truncate(latestRel?.versionName || '', 64),
      latestVersionCode: Number(latestRel?.versionCode || 0),
      tags,
      screenshots: sanitizedShots,
      lastSyncedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(appRef, {
      ownerUid: uid,
      developerUsername: truncate(devData.username, 64) || 'apkhub-official',
      developerDisplayName: truncate(detail.authorName || devData.displayName, 100) || 'F-Droid Open Source',
      developerAvatarUrl: truncate(devData.avatarUrl || '', 500),
      developerIsVerified: true,
      categorySlug: matchedCat.slug,
      categoryName: matchedCat.name,
      slug,
      name: truncate(detail.name, 100) || detail.packageName,
      packageName: truncate(detail.packageName, 150),
      shortDescription: truncate(detail.summary, 220) || 'Open-source Android app from F-Droid',
      fullDescription: truncate(fullDescParts.join('\n\n'), 8000),
      iconUrl: cleanIconUrl,
      websiteUrl: truncate(detail.websiteUrl || detail.fdroidUrl, 300),
      privacyPolicyUrl: '',
      supportUrl: truncate(detail.fdroidUrl, 300),
      status: 'published',
      isDemo: false,
      featuredLabel: '',
      featuredPosition: 0,
      githubConnected: false,
      repositoryVerified: true,
      platformReviewed: true,
      showRepoPublicly: true,
      sourceType: 'fdroid',
      repoId: 0,
      repoFullName,
      repoHtmlUrl,
      repoOwner,
      repoName,
      repoDefaultBranch: 'main',
      repoStargazersCount: 0,
      latestVersionName: truncate(latestRel?.versionName || '', 64),
      latestVersionCode: Number(latestRel?.versionCode || 0),
      downloadCount: 0,
      tags,
      screenshots: sanitizedShots,
      lastSyncedAt: serverTimestamp(),
      publishedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (detail.screenshots.length > 0) {
    await saveAppMediaScreenshots(
      appId,
      uid,
      detail.screenshots.slice(0, 6).map((imageUrl, idx) => ({
        imageUrl,
        caption: `Screen ${idx + 1}`,
      }))
    );
  }

  const effectiveOwnerUid = isUpdate
    ? ((existingAppSnap.data() as { ownerUid?: string }).ownerUid || uid)
    : uid;

  for (const rel of releasesToSave) {
    const releaseId = sanitizeValidId(`rel_${rel.versionCode}`, 100);
    const assetId = sanitizeValidId(`asset_${rel.versionCode}`, 100);
    const isLatest = Boolean(latestRel && rel.versionCode === latestRel.versionCode);
    const publishedDate = rel.publishedAt ? new Date(rel.publishedAt) : new Date();
    const publishedTs = Number.isNaN(publishedDate.getTime())
      ? Timestamp.now()
      : Timestamp.fromDate(publishedDate);

    const relRef = doc(db, 'apps', appId, 'releases', releaseId);
    const existingRel = await getDoc(relRef);
    if (existingRel.exists()) {
      await updateDoc(relRef, {
        tagName: truncate(`v${rel.versionName}`, 64),
        releaseName: truncate(`Version ${rel.versionName}`, 150),
        releaseNotes: truncate(rel.whatsNew || `Official F-Droid build (${detail.licenseName}).`, 15000),
        githubReleaseUrl: truncate(detail.fdroidUrl, 400),
        isLatest,
        isEnabled: true,
        publishedAt: publishedTs,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(relRef, {
        appId,
        ownerUid: effectiveOwnerUid,
        githubReleaseId: Number(rel.versionCode || 1),
        tagName: truncate(`v${rel.versionName}`, 64),
        releaseName: truncate(`Version ${rel.versionName}`, 150),
        releaseNotes: truncate(rel.whatsNew || `Official F-Droid build (${detail.licenseName}).`, 15000),
        githubReleaseUrl: truncate(detail.fdroidUrl, 400),
        isPrerelease: false,
        isDraft: false,
        isDeletedUpstream: false,
        isLatest,
        isEnabled: true,
        publishedAt: publishedTs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const assetRef = doc(db, 'apps', appId, 'assets', assetId);
    const existingAsset = await getDoc(assetRef);
    const primaryArch =
      rel.architectures.length > 1 || rel.architectures[0] === 'universal'
        ? 'universal'
        : rel.architectures[0] || 'universal';

    if (existingAsset.exists()) {
      const prevSha = (existingAsset.data() as { apkFileSha256?: string }).apkFileSha256 || '';
      await updateDoc(assetRef, {
        fileName: truncate(rel.fileName, 200),
        downloadUrl: truncate(rel.downloadUrl, 600),
        sizeBytes: Math.max(0, Number(rel.sizeBytes || 0)),
        apkFileSha256: prevSha || truncate(rel.apkFileSha256, 64),
        packageName: truncate(detail.packageName, 150),
        versionName: truncate(rel.versionName, 64),
        versionCode: Number(rel.versionCode || 1),
        minSdk: Number(rel.minSdk || 24),
        targetSdk: 35,
        architecture: truncate(primaryArch, 32),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(assetRef, {
        appId,
        releaseId,
        ownerUid: effectiveOwnerUid,
        githubAssetId: Number(rel.versionCode || 1),
        fileName: truncate(rel.fileName, 200),
        downloadUrl: truncate(rel.downloadUrl, 600),
        sizeBytes: Math.max(0, Number(rel.sizeBytes || 0)),
        apkFileSha256: truncate(rel.apkFileSha256, 64),
        signingCertificateSha256: '',
        signingIdentityChanged: false,
        packageName: truncate(detail.packageName, 150),
        versionName: truncate(rel.versionName, 64),
        versionCode: Number(rel.versionCode || 1),
        minSdk: Number(rel.minSdk || 24),
        targetSdk: 35,
        architecture: truncate(primaryArch, 32),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  await writeAuditLog(
    'fdroid.import',
    'app',
    appId,
    `${isUpdate ? 'Updated' : 'Imported'} F-Droid package ${detail.packageName}`
  );

  return {
    id: appId,
    slug: isUpdate ? ((existingAppSnap.data() as { slug?: string }).slug || slug) : slug,
    updated: isUpdate,
  };
}
