import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  Database,
  Flag,
  FolderKanban,
  Globe,
  LayoutDashboard,
  Package,
  PackagePlus,
  Search,
  Settings,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import {
  adminCreateCategory,
  adminDeleteCategory,
  adminImportFDroidApp,
  adminModerateAppDoc,
  adminRemoveAllFDroidApps,
  adminSavePlatformSettings,
  adminSeedCatalog,
  adminSetFDroidCatalogEnabled,
  adminToggleDeveloperFlag,
  fetchAdminDashboardData,
  sanitizeValidId,
} from '../../lib/firestoreStore.ts';
import {
  formatDate,
  type Category,
  type FDroidPackageDetail,
  type FDroidSearchItem,
} from '../../types/apkhub.ts';
import { AppIcon } from '../../components/AppVisuals.tsx';
import { useAuth } from '../auth/AuthContext.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { ErrorState, ForbiddenState, LoadingState, UnauthorizedState } from '../../components/StateViews.tsx';

interface AdminMetrics {
  totalApps: number;
  activeDevelopers: number;
  totalDownloads: number;
  pendingReviews: number;
  openReports: number;
}

interface AdminDeveloperRow {
  id: string;
  username: string;
  displayName: string;
  isVerified: boolean;
  isFeatured: boolean;
  isSuspended: boolean;
  createdAt: string;
}

interface AuditLogRow {
  id: string;
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export function AdminDashboardScreen() {
  const { user, loading: authLoading } = useAuth();
  const location = useLocation();

  const section = location.pathname.includes('/fdroid')
    ? 'fdroid'
    : location.pathname.includes('/developers')
      ? 'developers'
      : location.pathname.includes('/categories')
        ? 'categories'
        : location.pathname.includes('/featured')
          ? 'featured'
          : location.pathname.includes('/audit-logs')
            ? 'audit-logs'
            : location.pathname.includes('/settings')
              ? 'settings'
              : 'overview';

  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [developers, setDevelopers] = useState<AdminDeveloperRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [platformName, setPlatformName] = useState('APKHub');
  const [allowPublicDemoApps, setAllowPublicDemoApps] = useState(true);
  const [requireAdminReviewBeforePublish, setRequireAdminReviewBeforePublish] = useState(false);
  const [showFDroidCatalog, setShowFDroidCatalog] = useState(true);
  const [apps, setApps] = useState<
    Array<{
      id: string;
      name: string;
      slug: string;
      status: string;
      sourceType?: string;
      latestVersionName: string;
      featured: { label: string } | null;
    }>
  >([]);

  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [removingFDroid, setRemovingFDroid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [fdroidQuery, setFdroidQuery] = useState('');
  const [fdroidCategory, setFdroidCategory] = useState('');
  const [fdroidResults, setFdroidResults] = useState<FDroidSearchItem[]>([]);
  const [fdroidLimit, setFdroidLimit] = useState(30);
  const [fdroidLoading, setFdroidLoading] = useState(false);
  const [importingPkg, setImportingPkg] = useState<string | null>(null);
  const [packProgress, setPackProgress] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user || !user.firebaseSignedIn || user.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminDashboardData();
      setMetrics(res.metrics);
      setDevelopers(res.developers);
      setCategories(res.categories);
      setLogs(res.logs);
      setApps(res.apps);
      setPlatformName(res.settings.platformName || 'APKHub');
      setAllowPublicDemoApps(res.settings.allowPublicDemoApps ?? true);
      setRequireAdminReviewBeforePublish(res.settings.requireAdminReviewBeforePublish ?? false);
      setShowFDroidCatalog(res.settings.showFDroidCatalog ?? true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user?.firebaseSignedIn && user.role === 'admin') void loadData();
    else if (!authLoading) setLoading(false);
  }, [user, authLoading, loadData]);

  const toggleDevFlag = async (devId: string, field: 'isVerified' | 'isFeatured' | 'isSuspended', value: boolean) => {
    try {
      await adminToggleDeveloperFlag(devId, field, value);
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to update developer.');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await adminCreateCategory(newCatName.trim(), newCatDesc.trim());
      setNewCatName('');
      setNewCatDesc('');
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to create category.');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await adminDeleteCategory(id);
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to delete category.');
    }
  };

  const handleToggleFeatured = async (appId: string, featured: boolean) => {
    try {
      await adminModerateAppDoc(appId, { featured, featuredLabel: 'Featured' });
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to update featured state.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminSavePlatformSettings({
        platformName,
        allowPublicDemoApps,
        requireAdminReviewBeforePublish,
        showFDroidCatalog,
      });
      setStatusMessage('Platform settings saved to Firestore.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const handleRemoveAllFDroid = async () => {
    setRemovingFDroid(true);
    setStatusMessage(null);
    try {
      const result = await adminRemoveAllFDroidApps();
      setShowFDroidCatalog(false);
      setStatusMessage(
        result.deletedCount > 0
          ? `F-Droid catalog turned off and ${result.deletedCount} imported F-Droid app(s) removed from APKHub.`
          : 'F-Droid catalog turned off. Users now only see APKHub developer apps.'
      );
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to remove F-Droid apps.');
    } finally {
      setRemovingFDroid(false);
    }
  };

  const handleEnableFDroidCatalog = async () => {
    setRemovingFDroid(true);
    setStatusMessage(null);
    try {
      await adminSetFDroidCatalogEnabled(true);
      setShowFDroidCatalog(true);
      setStatusMessage('F-Droid catalog re-enabled (APKHub developer apps still appear first).');
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to enable F-Droid catalog.');
    } finally {
      setRemovingFDroid(false);
    }
  };

  const handleSeedCatalog = async () => {
    setSeeding(true);
    setStatusMessage(null);
    try {
      const msg = await adminSeedCatalog();
      setStatusMessage(msg);
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to seed catalog.');
    } finally {
      setSeeding(false);
    }
  };

  const loadFDroidResults = useCallback(async (searchTerm: string, catSlug = '') => {
    setFdroidLoading(true);
    setFdroidLimit(30);
    try {
      const endpoint = searchTerm.trim()
        ? `/api/fdroid/search?q=${encodeURIComponent(searchTerm.trim())}`
        : `/api/fdroid/browse${catSlug ? `?category=${encodeURIComponent(catSlug)}` : ''}`;
      const res = await fetch(endpoint);
      const ct = res.headers.get('content-type') || '';
      const json = ct.includes('application/json')
        ? ((await res.json()) as { apps?: FDroidSearchItem[]; error?: string })
        : null;
      if (!res.ok || !json) throw new Error(json?.error || 'Failed to fetch F-Droid catalog.');
      setFdroidResults(json.apps || []);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to search F-Droid catalog.');
    } finally {
      setFdroidLoading(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'fdroid' && fdroidResults.length === 0 && !fdroidLoading) {
      void loadFDroidResults('', fdroidCategory);
    }
  }, [section, fdroidResults.length, fdroidLoading, fdroidCategory, loadFDroidResults]);

  const handleImportFDroidPackage = async (packageName: string) => {
    setImportingPkg(packageName);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/fdroid/package/${encodeURIComponent(packageName)}?verifySha=1`);
      const ct = res.headers.get('content-type') || '';
      const json = ct.includes('application/json')
        ? ((await res.json()) as { package?: FDroidPackageDetail; error?: string })
        : null;
      if (!res.ok || !json?.package) {
        throw new Error(json?.error || `Failed to load ${packageName} metadata.`);
      }
      const saved = await adminImportFDroidApp(json.package, fdroidCategory || undefined);
      setStatusMessage(
        `${saved.updated ? 'Updated' : 'Imported'} ${json.package.name} (${packageName}) into APKHub directory.`
      );
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : `Failed to import ${packageName}.`);
    } finally {
      setImportingPkg(null);
    }
  };

  const handleImportVisibleBatch = async (maxItems = 20) => {
    const existingIds = new Set(apps.map((a) => a.id));
    const candidates = fdroidResults
      .filter((item) => !existingIds.has(sanitizeValidId(`fdroid_${item.packageName}`, 100)))
      .slice(0, maxItems);
    if (candidates.length === 0) {
      setStatusMessage('All currently visible apps are already imported in Firestore.');
      return;
    }
    setFdroidLoading(true);
    setStatusMessage(null);
    try {
      let importedCount = 0;
      for (let i = 0; i < candidates.length; i += 1) {
        const item = candidates[i];
        setPackProgress(`Importing ${i + 1} / ${candidates.length}: ${item.name}...`);
        try {
          const pkgRes = await fetch(`/api/fdroid/package/${encodeURIComponent(item.packageName)}?verifySha=1`);
          const ct = pkgRes.headers.get('content-type') || '';
          const pkgJson = ct.includes('application/json')
            ? ((await pkgRes.json()) as { package?: FDroidPackageDetail })
            : null;
          if (pkgRes.ok && pkgJson?.package && pkgJson.package.releases.length > 0) {
            await adminImportFDroidApp(pkgJson.package, fdroidCategory || undefined);
            importedCount += 1;
          }
        } catch {
          // Continue remaining items
        }
      }
      setStatusMessage(`Imported ${importedCount} open-source apps from F-Droid into Firestore.`);
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to import open-source batch.');
    } finally {
      setPackProgress(null);
      setFdroidLoading(false);
    }
  };

  if (authLoading || (user?.firebaseSignedIn && user.role === 'admin' && loading)) {
    return <LoadingState message="Loading admin console..." />;
  }
  if (!user || !user.firebaseSignedIn) return <UnauthorizedState />;
  if (user.role !== 'admin') {
    return <ForbiddenState message="Administrator role is required to access moderation and platform settings." />;
  }
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  const adminNav = [
    { to: '/admin', label: 'Overview', id: 'overview', icon: LayoutDashboard },
    { to: '/admin/fdroid', label: 'F-Droid Import', id: 'fdroid', icon: Globe },
    { to: '/admin/apps', label: 'Apps', id: 'apps', icon: Package },
    { to: '/admin/reports', label: 'Reports', id: 'reports', icon: Flag },
    { to: '/admin/developers', label: 'Developers', id: 'developers', icon: Users },
    { to: '/admin/categories', label: 'Categories', id: 'categories', icon: FolderKanban },
    { to: '/admin/featured', label: 'Featured', id: 'featured', icon: Star },
    { to: '/admin/audit-logs', label: 'Audit Logs', id: 'audit-logs', icon: Activity },
    { to: '/admin/settings', label: 'Settings', id: 'settings', icon: Settings },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <SeoHead title="Admin Console — APKHub" description="Platform moderation, reports, and developer administration." />

      <div className="flex flex-col lg:flex-row gap-8">
        <aside className="lg:w-60 shrink-0">
          <div className="font-display font-bold text-xs text-slate-500 px-3 mb-2">Administration</div>
          <nav aria-label="Admin navigation" className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
            {adminNav.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 ${
                    active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white hover:text-slate-900'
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
          {statusMessage && (
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-800">
              {statusMessage}
            </div>
          )}

          {section === 'overview' && metrics && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">Admin Overview</h1>
                  <p className="text-sm text-slate-500 mt-0.5">Firestore moderation queue, catalog health, and directory tools</p>
                </div>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedCatalog}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 hover:bg-slate-50 inline-flex items-center gap-2 self-start sm:self-auto disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5 text-emerald-700" />
                  {seeding ? 'Seeding Firestore...' : 'Seed Default Categories & Demo Apps'}
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                {[
                  { label: 'Total Apps', val: metrics.totalApps },
                  { label: 'Active Developers', val: metrics.activeDevelopers },
                  { label: 'Downloads', val: metrics.totalDownloads },
                  { label: 'Pending Reviews', val: metrics.pendingReviews },
                  { label: 'Open Reports', val: metrics.openReports },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">{kpi.label}</div>
                    <div className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                      {kpi.val.toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>

              <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="font-display font-bold text-base text-slate-900">Apps in Directory</h2>
                  <Link to="/admin/apps" className="text-xs font-semibold text-emerald-700">
                    Moderate Apps
                  </Link>
                </div>
                <div className="divide-y divide-slate-100 text-sm">
                  {apps.slice(0, 8).map((a) => (
                    <div key={a.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                      <div>
                        <Link to={`/admin/apps/${a.id}`} className="font-semibold text-slate-900 hover:text-emerald-700">
                          {a.name}
                        </Link>
                        <span className="font-mono text-xs text-slate-500 ml-2">
                          {a.latestVersionName ? `v${a.latestVersionName}` : a.status}
                        </span>
                      </div>
                      <span className="text-xs capitalize text-slate-500">{a.status}</span>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {section === 'developers' && (
            <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100">
                <h1 className="font-display font-bold text-lg text-slate-900">Developers ({developers.length})</h1>
              </div>
              <div className="divide-y divide-slate-100">
                {developers.map((dev) => (
                  <div key={dev.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-sm text-slate-900">
                        {dev.displayName} <span className="font-mono text-xs text-slate-500">@{dev.username}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Joined {formatDate(dev.createdAt)}
                        {dev.isSuspended && ' · SUSPENDED'}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => toggleDevFlag(dev.id, 'isVerified', !dev.isVerified)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          dev.isVerified ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-300 text-slate-700'
                        }`}
                      >
                        {dev.isVerified ? 'Verified' : 'Verify'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleDevFlag(dev.id, 'isFeatured', !dev.isFeatured)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          dev.isFeatured ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-700'
                        }`}
                      >
                        {dev.isFeatured ? 'Featured' : 'Feature'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleDevFlag(dev.id, 'isSuspended', !dev.isSuspended)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          dev.isSuspended ? 'border-red-300 bg-red-50 text-red-800' : 'border-red-200 text-red-700'
                        }`}
                      >
                        {dev.isSuspended ? 'Unsuspend' : 'Suspend'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {section === 'categories' && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-slate-200 bg-white p-6">
                <h1 className="font-display font-bold text-lg text-slate-900 mb-4">Manage Categories</h1>
                <form onSubmit={handleCreateCategory} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Category name"
                    className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    required
                  />
                  <input
                    type="text"
                    value={newCatDesc}
                    onChange={(e) => setNewCatDesc(e.target.value)}
                    placeholder="Short description"
                    className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                  <button
                    type="submit"
                    className="h-10 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                  >
                    Add Category
                  </button>
                </form>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                {categories.map((cat) => (
                  <div key={cat.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-sm text-slate-900">{cat.name}</div>
                      <div className="text-xs text-slate-500">{cat.description}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(cat.id)}
                      className="p-2 text-red-700 hover:bg-red-50 rounded-lg"
                      aria-label={`Delete ${cat.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </section>
            </div>
          )}

          {section === 'featured' && (
            <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100">
                <h1 className="font-display font-bold text-lg text-slate-900">Featured Apps</h1>
              </div>
              <div className="divide-y divide-slate-100">
                {apps.map((app) => (
                  <div key={app.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-sm text-slate-900">{app.name}</div>
                      <div className="text-xs font-mono text-slate-500">{app.slug}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleFeatured(app.id, !app.featured)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border ${
                        app.featured ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300 text-slate-700'
                      }`}
                    >
                      {app.featured ? 'Featured' : 'Feature App'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {section === 'audit-logs' && (
            <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100">
                <h1 className="font-display font-bold text-lg text-slate-900">Audit Logs</h1>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {logs.length === 0 ? (
                  <div className="p-6 text-slate-500">No audit events recorded yet.</div>
                ) : (
                  logs.map((log) => (
                    <div key={log.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-slate-900">{log.action}</span>
                        <span className="text-slate-500 ml-2">
                          {log.targetType} #{log.targetId}
                        </span>
                      </div>
                      <span className="text-slate-400">{formatDate(log.createdAt)}</span>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {section === 'fdroid' && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h1 className="font-display font-bold text-xl text-slate-900">
                      F-Droid Open-Source Importer ({fdroidResults.length} available)
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                      APKHub developer apps always appear first. You can hide and remove all F-Droid apps in 1 click anytime.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                    {showFDroidCatalog ? (
                      <button
                        type="button"
                        disabled={removingFDroid || Boolean(packProgress)}
                        onClick={() => void handleRemoveAllFDroid()}
                        className="px-4 py-2.5 rounded-xl border border-red-300 bg-red-50 text-red-800 text-xs font-semibold hover:bg-red-100 inline-flex items-center gap-2 disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                        {removingFDroid ? 'Removing F-Droid...' : 'Remove All F-Droid Apps'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={removingFDroid}
                        onClick={() => void handleEnableFDroidCatalog()}
                        className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                      >
                        {removingFDroid ? 'Enabling...' : 'Enable F-Droid in Store'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(packProgress) || Boolean(importingPkg) || fdroidResults.length === 0}
                      onClick={() => void handleImportVisibleBatch(20)}
                      className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-2 disabled:opacity-50"
                    >
                      <PackagePlus className="w-4 h-4" />
                      {packProgress || 'Import Next 20 Apps'}
                    </button>
                  </div>
                </div>

                {!showFDroidCatalog && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                    F-Droid catalog is currently <strong>OFF</strong> for store visitors. Only APKHub developer apps are visible on Home &amp; Explore.
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadFDroidResults(fdroidQuery, fdroidCategory);
                  }}
                  className="flex flex-col sm:flex-row gap-3"
                >
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={fdroidQuery}
                      onChange={(e) => setFdroidQuery(e.target.value)}
                      placeholder="Search F-Droid apps (e.g. calculator, music, gallery, browser)..."
                      className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <select
                    value={fdroidCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setFdroidCategory(nextCat);
                      setFdroidQuery('');
                      void loadFDroidResults('', nextCat);
                    }}
                    className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700"
                  >
                    <option value="">All Latest Apps (300+)</option>
                    <option value="utilities">Utilities</option>
                    <option value="media">Media &amp; Audio</option>
                    <option value="security-privacy">Security &amp; Privacy</option>
                    <option value="productivity">Productivity</option>
                    <option value="developer-tools">Developer Tools</option>
                    <option value="open-source-games">Open Source Games</option>
                  </select>
                  <button
                    type="submit"
                    disabled={fdroidLoading}
                    className="h-10 px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                  >
                    {fdroidLoading ? 'Searching...' : 'Search'}
                  </button>
                </form>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                {fdroidLoading && fdroidResults.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">Loading F-Droid open-source apps...</div>
                ) : fdroidResults.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">No F-Droid packages matched your search.</div>
                ) : (
                  <>
                    {fdroidResults.slice(0, fdroidLimit).map((item) => {
                      const expectedId = sanitizeValidId(`fdroid_${item.packageName}`, 100);
                      const existing = apps.find((a) => a.id === expectedId);
                      const busy = importingPkg === item.packageName;
                      return (
                        <div key={item.packageName} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="flex items-start gap-3.5 min-w-0">
                            <AppIcon name={item.name} iconUrl={item.iconUrl} size="sm" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-sm text-slate-900">{item.name}</span>
                                {existing && (
                                  <Link
                                    to={`/apps/${existing.slug}`}
                                    className="text-[11px] font-medium text-emerald-700 hover:underline"
                                  >
                                    In Directory · View
                                  </Link>
                                )}
                              </div>
                              <div className="text-xs font-mono text-slate-500 truncate">{item.packageName}</div>
                              <p className="text-xs text-slate-600 mt-1 line-clamp-1">{item.summary}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Link
                              to={`/apps/fdroid/${encodeURIComponent(item.packageName)}`}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Preview
                            </Link>
                            <button
                              type="button"
                              disabled={busy || Boolean(packProgress)}
                              onClick={() => void handleImportFDroidPackage(item.packageName)}
                              className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                            >
                              {busy ? 'Importing...' : existing ? 'Re-sync' : 'Import to APKHub'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {fdroidLimit < fdroidResults.length && (
                      <div className="p-4 text-center">
                        <button
                          type="button"
                          onClick={() => setFdroidLimit((prev) => prev + 30)}
                          className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 hover:bg-slate-50"
                        >
                          Show More ({fdroidResults.length - fdroidLimit} remaining)
                        </button>
                      </div>
                    )}
                  </>
                )}
              </section>
            </div>
          )}

          {section === 'settings' && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-slate-200 bg-white p-6">
                <h1 className="font-display font-bold text-lg text-slate-900 mb-4">Platform Settings</h1>
                <form onSubmit={handleSaveSettings} className="space-y-4 max-w-lg">
                  <div>
                    <label htmlFor="plat-name" className="block text-xs font-medium text-slate-700 mb-1">
                      Platform Name
                    </label>
                    <input
                      id="plat-name"
                      type="text"
                      value={platformName}
                      onChange={(e) => setPlatformName(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={allowPublicDemoApps}
                      onChange={(e) => setAllowPublicDemoApps(e.target.checked)}
                    />
                    Show demo showcase applications in public catalog
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={requireAdminReviewBeforePublish}
                      onChange={(e) => setRequireAdminReviewBeforePublish(e.target.checked)}
                    />
                    Require manual administrator review before new listings become public
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={showFDroidCatalog}
                      onChange={(e) => setShowFDroidCatalog(e.target.checked)}
                    />
                    Show F-Droid open-source apps after APKHub developer apps
                  </label>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                  >
                    Save Settings
                  </button>
                </form>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 max-w-2xl">
                <h2 className="font-display font-bold text-base text-slate-900">
                  F-Droid Catalog 1-Click Control
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  APKHub developers&apos; own apps are always prioritized first on Home and Explore. Use this 1-click button whenever you want to completely remove all F-Droid apps (both live catalog &amp; imported Firestore entries) from your store. Imported F-Droid apps currently in Firestore:{' '}
                  <strong className="font-mono">{apps.filter((a) => a.sourceType === 'fdroid').length}</strong>.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {showFDroidCatalog || apps.some((a) => a.sourceType === 'fdroid') ? (
                    <button
                      type="button"
                      disabled={removingFDroid}
                      onClick={() => void handleRemoveAllFDroid()}
                      className="px-4 py-2.5 rounded-xl border border-red-300 bg-red-50 text-red-800 text-xs font-semibold hover:bg-red-100 inline-flex items-center gap-2 disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      {removingFDroid ? 'Removing all F-Droid apps...' : 'Remove All F-Droid Apps (1-Click)'}
                    </button>
                  ) : null}
                  {!showFDroidCatalog && (
                    <button
                      type="button"
                      disabled={removingFDroid}
                      onClick={() => void handleEnableFDroidCatalog()}
                      className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {removingFDroid ? 'Enabling...' : 'Enable F-Droid Catalog (1-Click)'}
                    </button>
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
