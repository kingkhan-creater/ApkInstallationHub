import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BarChart3,
  ExternalLink,
  Github,
  LayoutGrid,
  LogOut,
  Plus,
  RefreshCw,
  Settings,
  User,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import {
  fetchDeveloperDashboardData,
  fetchManagedAppDetail,
  saveSyncedReleasesForExistingApp,
  updateDeveloperProfileDoc,
  type RepoPreviewInput,
  type SyncedReleaseInput,
} from '../../lib/firestoreStore.ts';
import { formatDate } from '../../types/apkhub.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { AppIcon } from '../../components/AppVisuals.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { EmptyState, ErrorState, LoadingState, UnauthorizedState } from '../../components/StateViews.tsx';

interface DashboardOverview {
  developer: {
    id: string;
    username: string;
    displayName: string;
    bio: string;
    websiteUrl: string;
    isVerified: boolean;
    githubConnected: boolean;
    githubLogin: string;
    githubProfileUrl: string;
    avatarUrl: string;
  } | null;
  totalDownloads: number;
  totalReleases: number;
  apps: Array<{
    id: string;
    slug: string;
    name: string;
    packageName: string;
    iconUrl: string;
    status: string;
    latestVersionName: string;
    downloadCount: number;
    releaseCount: number;
    updatedAt: string;
    repository: {
      fullName: string;
      htmlUrl: string;
      lastSyncedAt: string | null;
      syncStatus: string;
      syncError: string;
    } | null;
  }>;
  recentEvents: Array<{
    id: string;
    appId: string;
    releaseId: string;
    assetId: string;
    userAgentFamily: string;
    createdAt: string;
  }>;
}

export function DeveloperDashboardScreen() {
  const { user, loading: authLoading, loginWithGoogle, logout } = useAuth();
  const location = useLocation();

  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);

  // Profile form state
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);

  const section = location.pathname.includes('/analytics')
    ? 'analytics'
    : location.pathname.includes('/profile')
      ? 'profile'
      : location.pathname.includes('/settings')
        ? 'settings'
        : location.pathname.includes('/apps')
          ? 'apps'
          : 'overview';

  const loadDashboard = useCallback(async () => {
    if (!user || !user.firebaseSignedIn) return;
    setLoading(true);
    setError(null);
    try {
      const overviewRes = await fetchDeveloperDashboardData(user.uid);
      setData(overviewRes);
      if (overviewRes.developer) {
        setDisplayName(overviewRes.developer.displayName);
        setBio(overviewRes.developer.bio);
        setWebsiteUrl(overviewRes.developer.websiteUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load developer dashboard.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user?.firebaseSignedIn) {
      void loadDashboard();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [user, authLoading, loadDashboard]);

  const handleSyncApp = async (appId: string) => {
    if (!user?.firebaseSignedIn) return;
    setSyncingId(appId);
    setSyncBanner(null);
    try {
      const detail = await fetchManagedAppDetail(appId);
      if (!detail) throw new Error('App listing not found.');
      if (detail.app.isDemo) {
        setSyncBanner('Demo showcase apps use sample release data. Connect your own GitHub repo to sync live releases.');
        return;
      }
      if (!detail.repository?.fullName) {
        throw new Error('No GitHub repository linked to this app.');
      }
      const preview = await apiRequest<{
        repository: RepoPreviewInput;
        releases: SyncedReleaseInput[];
      }>('/api/github/sync-preview', {
        method: 'POST',
        body: JSON.stringify({ fullName: detail.repository.fullName }),
      });

      const saved = await saveSyncedReleasesForExistingApp({
        appId,
        ownerUid: user.uid,
        packageName: detail.app.packageName,
        repository: preview.repository,
        releases: preview.releases,
      });

      setSyncBanner(
        `Sync complete: ${saved.syncedReleases} release(s) checked, ${saved.newReleases} new release(s), ${saved.apkAssetsIndexed} APK asset(s). Latest: v${saved.latestVersionName || '—'}.`
      );
      await loadDashboard();
    } catch (err) {
      setSyncBanner(err instanceof Error ? err.message : 'Failed to sync GitHub releases.');
    } finally {
      setSyncingId(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.firebaseSignedIn) return;
    setSavingProfile(true);
    setProfileMessage(null);
    try {
      await updateDeveloperProfileDoc(user.uid, { displayName, bio, websiteUrl });
      setProfileMessage('Developer profile updated.');
      await loadDashboard();
    } catch (err) {
      setProfileMessage(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  if (authLoading || (user?.firebaseSignedIn && loading)) {
    return <LoadingState message="Loading developer console..." />;
  }

  if (!user) {
    return (
      <UnauthorizedState
        title="Developer Sign In Required"
        description="Sign in with Google and connect GitHub to publish apps, manage repositories, and synchronize APK releases."
      />
    );
  }

  if (!user.firebaseSignedIn) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
            <Github className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            GitHub Connected (@{user.githubLogin})
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Finish signing in with your Google account to unlock your Firestore Developer Console, save app listings, and sync APK releases.
          </p>
          <button
            type="button"
            onClick={() => void loginWithGoogle()}
            className="w-full py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
          >
            Complete Sign-In with Google
          </button>
        </div>
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={loadDashboard} />;
  }

  const navItems = [
    { to: '/dashboard', label: 'Overview', id: 'overview', icon: LayoutGrid },
    { to: '/dashboard/apps', label: 'My Apps', id: 'apps', icon: Plus },
    { to: '/dashboard/analytics', label: 'Analytics', id: 'analytics', icon: BarChart3 },
    { to: '/dashboard/github', label: 'GitHub', id: 'github', icon: Github },
    { to: '/dashboard/profile', label: 'Profile', id: 'profile', icon: User },
    { to: '/dashboard/settings', label: 'Settings', id: 'settings', icon: Settings },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <SeoHead
        title="Developer Console — APKHub"
        description="Manage your published Android apps, synchronize GitHub Releases, and view download analytics."
        canonicalPath="/dashboard"
      />

      <div className="flex flex-col lg:flex-row gap-8">
        <aside className="lg:w-64 shrink-0 space-y-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 mb-4">
            <div className="font-display font-bold text-sm text-slate-900 truncate">
              {data?.developer?.displayName || user.name}
            </div>
            <div className="text-xs font-mono text-slate-500 truncate mt-0.5">
              @{data?.developer?.username || user.developerUsername}
            </div>
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between">
              <span>{user.githubConnected ? `GitHub: @${user.githubLogin}` : 'GitHub not linked'}</span>
            </div>
          </div>

          <nav aria-label="Developer navigation" className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <div className="flex-1 min-w-0 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                {section === 'analytics'
                  ? 'Download Analytics'
                  : section === 'profile'
                    ? 'Developer Profile'
                    : section === 'settings'
                      ? 'Account Settings'
                      : section === 'apps'
                        ? 'My Applications'
                        : 'Developer Console'}
              </h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Sync releases directly from GitHub and monitor verified APK listings.
              </p>
            </div>
            <Link
              to="/dashboard/apps/new"
              className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors inline-flex items-center gap-2 self-start sm:self-auto whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add App
            </Link>
          </div>

          {syncBanner && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
              {syncBanner}
            </div>
          )}

          {section === 'overview' && data && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="text-xs text-slate-500">Published &amp; Draft Apps</div>
                <div className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                  {data.apps.length}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="text-xs text-slate-500">Indexed Releases</div>
                <div className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                  {data.totalReleases}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="text-xs text-slate-500">Download Clicks</div>
                <div className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                  {data.totalDownloads.toLocaleString()}
                </div>
              </div>
            </div>
          )}

          {(section === 'overview' || section === 'apps') && data && (
            <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="font-display font-bold text-base text-slate-900">Connected Apps</h2>
                <span className="text-xs text-slate-500 tabular-nums">{data.apps.length} total</span>
              </div>

              {data.apps.length === 0 ? (
                <div className="p-8">
                  <EmptyState
                    title="No apps published yet"
                    description="Connect a GitHub repository with Android APK releases to create your first public app listing."
                    actionLabel="Publish Your First App"
                    actionTo="/dashboard/apps/new"
                  />
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.apps.map((app) => (
                    <div
                      key={app.id}
                      className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <AppIcon name={app.name} iconUrl={app.iconUrl} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Link
                              to={`/dashboard/apps/${app.id}/releases`}
                              className="font-display font-semibold text-sm text-slate-900 hover:text-emerald-700 truncate"
                            >
                              {app.name}
                            </Link>
                            <span className="text-xs text-slate-500 capitalize">· {app.status}</span>
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                            <span className="font-mono">{app.packageName}</span>
                            {app.repository && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{app.repository.fullName}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{app.releaseCount} releases</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{app.downloadCount.toLocaleString()} downloads</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={syncingId === app.id}
                          onClick={() => handleSyncApp(app.id)}
                          className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${syncingId === app.id ? 'animate-spin' : ''}`} />
                          Sync GitHub Releases
                        </button>
                        <Link
                          to={`/dashboard/apps/${app.id}/releases`}
                          className="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                        >
                          Manage
                        </Link>
                        {app.status === 'published' && (
                          <Link
                            to={`/apps/${app.slug}`}
                            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900"
                            aria-label={`View public page for ${app.name}`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {section === 'analytics' && data && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100">
                  <h2 className="font-display font-bold text-base text-slate-900">Downloads by Application</h2>
                </div>
                {data.apps.length === 0 ? (
                  <div className="p-6 text-sm text-slate-500">No applications created yet.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="text-left font-medium px-6 py-3">Application</th>
                          <th className="text-left font-medium px-6 py-3">Latest Version</th>
                          <th className="text-right font-medium px-6 py-3">Download Clicks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.apps.map((row) => (
                          <tr key={row.id}>
                            <td className="px-6 py-3 font-medium text-slate-900">{row.name}</td>
                            <td className="px-6 py-3 font-mono text-xs text-slate-600">
                              {row.latestVersionName ? `v${row.latestVersionName}` : '—'}
                            </td>
                            <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-900">
                              {row.downloadCount.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100">
                  <h2 className="font-display font-bold text-base text-slate-900">Recent Download Activity</h2>
                </div>
                {data.recentEvents.length === 0 ? (
                  <div className="p-6 text-sm text-slate-500">No download click events recorded yet.</div>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {data.recentEvents.slice(0, 20).map((ev) => (
                      <div key={ev.id} className="px-6 py-3 flex items-center justify-between">
                        <span className="font-mono text-slate-700">
                          {ev.assetId} · {ev.userAgentFamily}
                        </span>
                        <span className="text-slate-500">{formatDate(ev.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {section === 'profile' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="font-display font-bold text-lg text-slate-900 mb-4">Public Developer Profile</h2>
              <form onSubmit={handleSaveProfile} className="space-y-4 max-w-xl">
                <div>
                  <label htmlFor="dev-display-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Display Name
                  </label>
                  <input
                    id="dev-display-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="dev-bio" className="block text-xs font-medium text-slate-700 mb-1">
                    Bio
                  </label>
                  <textarea
                    id="dev-bio"
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full p-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="dev-website" className="block text-xs font-medium text-slate-700 mb-1">
                    Website URL
                  </label>
                  <input
                    id="dev-website"
                    type="url"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://example.dev"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                {profileMessage && (
                  <p className="text-xs font-medium text-emerald-700">{profileMessage}</p>
                )}
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </form>
            </section>
          )}

          {section === 'settings' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
              <div>
                <h2 className="font-display font-bold text-lg text-slate-900">Account Settings</h2>
                <p className="text-xs text-slate-500 mt-1">Manage your active session and GitHub connection.</p>
              </div>
              <dl className="divide-y divide-slate-100 text-sm border-y border-slate-100">
                <div className="py-3 flex justify-between">
                  <dt className="text-slate-500">Email</dt>
                  <dd className="text-slate-900">{user.email}</dd>
                </div>
                <div className="py-3 flex justify-between">
                  <dt className="text-slate-500">Role</dt>
                  <dd className="font-mono text-slate-900">{user.role}</dd>
                </div>
                <div className="py-3 flex justify-between">
                  <dt className="text-slate-500">GitHub Integration</dt>
                  <dd className="text-slate-900">
                    {user.githubConnected ? `@${user.githubLogin}` : 'Not connected'}
                  </dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/dashboard/github"
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                >
                  Manage GitHub Integration
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  className="px-4 py-2.5 rounded-xl border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
