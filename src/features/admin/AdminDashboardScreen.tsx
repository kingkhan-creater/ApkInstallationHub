import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  Flag,
  FolderKanban,
  LayoutDashboard,
  Package,
  Settings,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatDate, type Category } from '../../types/apkhub.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { ErrorState, ForbiddenState, LoadingState, UnauthorizedState } from '../../components/StateViews.tsx';

interface AdminOverview {
  metrics: {
    totalApps: number;
    activeDevelopers: number;
    totalDownloads: number;
    pendingReviews: number;
    openReports: number;
  };
  recentReleases: Array<{
    id: number;
    tagName: string;
    releaseName: string;
    publishedAt: string | null;
    appId: number;
    appName: string;
    appSlug: string;
  }>;
}

interface AdminDeveloperRow {
  id: number;
  username: string;
  displayName: string;
  userEmail: string;
  isVerified: boolean;
  isFeatured: boolean;
  isSuspended: boolean;
  createdAt: string;
}

interface AuditLogRow {
  id: number;
  actorUserId: number | null;
  action: string;
  targetType: string;
  targetId: string;
  metadataJson: Record<string, unknown>;
  createdAt: string;
}

export function AdminDashboardScreen() {
  const { user, loading: authLoading } = useAuth();
  const location = useLocation();

  const section = location.pathname.includes('/developers')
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

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [developers, setDevelopers] = useState<AdminDeveloperRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [featuredApps, setFeaturedApps] = useState<Array<{ id: number; name: string; slug: string; featured: { label: string } | null }>>([]);

  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const [ov, devs, cats, audit, sett, allApps] = await Promise.all([
        apiRequest<AdminOverview>('/api/admin/overview'),
        apiRequest<{ developers: AdminDeveloperRow[] }>('/api/admin/developers'),
        apiRequest<{ categories: Category[] }>('/api/categories'),
        apiRequest<{ logs: AuditLogRow[] }>('/api/admin/audit-logs'),
        apiRequest<{ settings: Record<string, unknown> }>('/api/admin/settings'),
        apiRequest<{ apps: Array<{ id: number; name: string; slug: string; featured: { label: string } | null }> }>('/api/admin/apps'),
      ]);
      setOverview(ov);
      setDevelopers(devs.developers);
      setCategories(cats.categories);
      setLogs(audit.logs);
      setSettings(sett.settings);
      setFeaturedApps(allApps.apps);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user?.role === 'admin') loadData();
    else if (!authLoading) setLoading(false);
  }, [user, authLoading, loadData]);

  const toggleDevFlag = async (devId: number, field: 'isVerified' | 'isFeatured' | 'isSuspended', value: boolean) => {
    try {
      await apiRequest(`/api/admin/developers/${devId}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: value }),
      });
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to update developer.');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await apiRequest('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim(), description: newCatDesc.trim() }),
      });
      setNewCatName('');
      setNewCatDesc('');
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to create category.');
    }
  };

  const handleDeleteCategory = async (id: number) => {
    try {
      await apiRequest(`/api/admin/categories/${id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to delete category.');
    }
  };

  const handleToggleFeatured = async (appId: number, featured: boolean) => {
    try {
      await apiRequest(`/api/admin/apps/${appId}/moderate`, {
        method: 'PATCH',
        body: JSON.stringify({ featured, featureLabel: 'Featured' }),
      });
      await loadData();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to update featured state.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ settings }),
      });
      setStatusMessage('Platform settings saved.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  if (authLoading || (user?.role === 'admin' && loading)) {
    return <LoadingState message="Loading admin console..." />;
  }
  if (!user) return <UnauthorizedState />;
  if (user.role !== 'admin') {
    return <ForbiddenState message="Administrator role is required to access moderation and platform settings." />;
  }
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  const adminNav = [
    { to: '/admin', label: 'Overview', id: 'overview', icon: LayoutDashboard },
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

          {section === 'overview' && overview && (
            <>
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">Admin Overview</h1>
                <p className="text-sm text-slate-500 mt-0.5">Moderation queue, release telemetry, and directory health</p>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                {[
                  { label: 'Total Apps', val: overview.metrics.totalApps },
                  { label: 'Active Developers', val: overview.metrics.activeDevelopers },
                  { label: 'Downloads', val: overview.metrics.totalDownloads },
                  { label: 'Pending Reviews', val: overview.metrics.pendingReviews },
                  { label: 'Open Reports', val: overview.metrics.openReports },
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
                  <h2 className="font-display font-bold text-base text-slate-900">Recent Releases</h2>
                  <Link to="/admin/apps" className="text-xs font-semibold text-emerald-700">
                    Moderate Apps
                  </Link>
                </div>
                <div className="divide-y divide-slate-100 text-sm">
                  {overview.recentReleases.map((r) => (
                    <div key={r.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                      <div>
                        <Link to={`/admin/apps/${r.appId}`} className="font-semibold text-slate-900 hover:text-emerald-700">
                          {r.appName}
                        </Link>
                        <span className="font-mono text-xs text-slate-500 ml-2">{r.tagName}</span>
                      </div>
                      <span className="text-xs text-slate-500">{formatDate(r.publishedAt)}</span>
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
                        {dev.userEmail} · Joined {formatDate(dev.createdAt)}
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
                {featuredApps.map((app) => (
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

          {section === 'settings' && (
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
                    value={String(settings.platformName || 'APKHub')}
                    onChange={(e) => setSettings({ ...settings, platformName: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.requireAdminReviewBeforePublish)}
                    onChange={(e) =>
                      setSettings({ ...settings, requireAdminReviewBeforePublish: e.target.checked })
                    }
                  />
                  Require manual administrator review before new listings become public
                </label>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                >
                  Save Settings
                </button>
              </form>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
