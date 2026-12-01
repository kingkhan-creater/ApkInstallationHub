import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Search, Trash2 } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatBytes, formatDate, type ApkAssetItem, type ReleaseItem } from '../../types/apkhub.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { ErrorState, ForbiddenState, LoadingState, UnauthorizedState } from '../../components/StateViews.tsx';

interface AdminAppItem {
  id: number;
  slug: string;
  name: string;
  packageName: string;
  status: string;
  isDemo: boolean;
  latestVersionName: string;
  downloadCount: number;
  developer: { displayName: string; username: string } | null;
  verification: { platformReviewed: boolean; repositoryVerified: boolean } | null;
  featured: { label: string } | null;
  repository: { fullName: string; htmlUrl: string } | null;
}

export function AppModerationScreen() {
  const { id } = useParams<{ id?: string }>();
  const { user, loading: authLoading } = useAuth();

  const [apps, setApps] = useState<AdminAppItem[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedDetail, setSelectedDetail] = useState<{
    app: AdminAppItem;
    releases: Array<ReleaseItem & { assets: ApkAssetItem[] }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadApps = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      if (id) {
        const res = await apiRequest<{
          app: AdminAppItem;
          releases: Array<ReleaseItem & { assets: ApkAssetItem[] }>;
        }>(`/api/admin/apps/${id}`);
        setSelectedDetail(res);
      } else {
        const params = new URLSearchParams();
        if (search.trim()) params.set('q', search.trim());
        if (statusFilter) params.set('status', statusFilter);
        const res = await apiRequest<{ apps: AdminAppItem[] }>(`/api/admin/apps?${params.toString()}`);
        setApps(res.apps);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load moderation data.');
    } finally {
      setLoading(false);
    }
  }, [id, user, search, statusFilter]);

  useEffect(() => {
    if (user?.role === 'admin') loadApps();
    else if (!authLoading) setLoading(false);
  }, [user, authLoading, loadApps]);

  const handleModerate = async (
    appId: number,
    payload: { status?: string; platformReviewed?: boolean; featured?: boolean }
  ) => {
    await apiRequest(`/api/admin/apps/${appId}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    await loadApps();
  };

  const handleDelete = async (appId: number) => {
    await apiRequest(`/api/admin/apps/${appId}`, { method: 'DELETE' });
    await loadApps();
  };

  if (authLoading || (user?.role === 'admin' && loading)) return <LoadingState />;
  if (!user) return <UnauthorizedState />;
  if (user.role !== 'admin') return <ForbiddenState />;
  if (error) return <ErrorState message={error} onRetry={loadApps} />;

  if (id && selectedDetail) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <SeoHead title={`Moderate ${selectedDetail.app.name} — APKHub Admin`} description="Inspect app release metadata and checksums." />
        <Link to="/admin/apps" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Apps Moderation
        </Link>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">{selectedDetail.app.name}</h1>
            <div className="text-xs font-mono text-slate-500 mt-1">
              {selectedDetail.app.packageName} · Status: {selectedDetail.app.status}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleModerate(selectedDetail.app.id, { status: 'published', platformReviewed: true })}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
            >
              Approve &amp; Mark Reviewed
            </button>
            <button
              type="button"
              onClick={() => handleModerate(selectedDetail.app.id, { status: 'hidden' })}
              className="px-4 py-2 rounded-xl border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-50"
            >
              Hide Listing
            </button>
          </div>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="font-display font-bold text-base text-slate-900">Release &amp; Checksum Inspection</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {selectedDetail.releases.map((rel) => (
              <div key={rel.id} className="p-5 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-mono font-bold text-slate-900">{rel.tagName}</span>
                  <span className="text-xs text-slate-500">{formatDate(rel.publishedAt)}</span>
                </div>
                {rel.assets.map((asset) => (
                  <div key={asset.id} className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                    <div className="font-mono font-semibold text-slate-900 flex justify-between">
                      <span>{asset.fileName}</span>
                      <span>{formatBytes(asset.sizeBytes)}</span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-600 break-all">
                      apk_file_sha256: {asset.apkFileSha256 || 'none'}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SeoHead title="App Moderation — APKHub Admin" description="Review, approve, hide, or remove listed Android applications." />

      <div className="flex items-center justify-between">
        <div>
          <Link to="/admin" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-1">
            <ArrowLeft className="w-3.5 h-3.5" />
            Admin Overview
          </Link>
          <h1 className="font-display text-2xl font-bold text-slate-900">App Moderation</h1>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by app name, package name, or slug..."
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
        >
          <option value="">All statuses</option>
          <option value="published">Published</option>
          <option value="pending_review">Pending Review</option>
          <option value="hidden">Hidden</option>
          <option value="unpublished">Unpublished</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
        {apps.map((app) => (
          <div key={app.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Link to={`/admin/apps/${app.id}`} className="font-display font-bold text-sm text-slate-900 hover:text-emerald-700">
                  {app.name}
                </Link>
                {app.isDemo && <span className="text-[11px] font-mono text-amber-700 font-semibold">DEMO</span>}
                <span className="text-xs text-slate-500">· {app.status}</span>
                {app.verification?.platformReviewed && (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Platform Reviewed
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 mt-0.5 font-mono">
                {app.packageName} · {app.developer?.displayName || 'Unknown'} · {app.downloadCount.toLocaleString()} downloads
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to={`/admin/apps/${app.id}`}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Inspect
              </Link>
              <button
                type="button"
                onClick={() =>
                  handleModerate(app.id, {
                    status: 'published',
                    platformReviewed: !app.verification?.platformReviewed,
                  })
                }
                className="px-3 py-1.5 rounded-lg border border-emerald-300 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                {app.verification?.platformReviewed ? 'Unmark Review' : 'Approve'}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleModerate(app.id, { status: app.status === 'hidden' ? 'published' : 'hidden' })
                }
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {app.status === 'hidden' ? 'Restore' : 'Hide'}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(app.id)}
                className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                aria-label={`Delete ${app.name}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
