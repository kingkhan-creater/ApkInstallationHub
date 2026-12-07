import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  Webhook,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import {
  deleteDeveloperAppDoc,
  fetchManagedAppDetail,
  saveSyncedReleasesForExistingApp,
  setDefaultReleaseForApp,
  setReleaseVisibility,
  updateAppListingSettings,
  type RepoPreviewInput,
  type SyncedReleaseInput,
} from '../../lib/firestoreStore.ts';
import { compressImageFileToDataUrl, isAllowedImageSrc } from '../../lib/imageUpload.ts';
import { formatBytes, formatDate, type ApkAssetItem, type ReleaseItem } from '../../types/apkhub.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { AppIcon } from '../../components/AppVisuals.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { ErrorState, LoadingState, UnauthorizedState } from '../../components/StateViews.tsx';

interface ManagedAppDetail {
  app: {
    id: string;
    ownerUid: string;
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
    showRepoPublicly: boolean;
    isDemo: boolean;
    latestVersionName: string;
  };
  repository: {
    owner: string;
    name: string;
    fullName: string;
    htmlUrl: string;
    lastSyncedAt: string | null;
    syncStatus: string;
    syncError: string;
  } | null;
  screenshots: Array<{ id: string; imageUrl: string; caption: string; sortOrder: number }>;
  releases: Array<ReleaseItem & { assets: ApkAssetItem[] }>;
}

export function ReleaseManagementScreen() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  const [detail, setDetail] = useState<ManagedAppDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [updatingReleaseId, setUpdatingReleaseId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [packageName, setPackageName] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [screenshots, setScreenshots] = useState<Array<{ imageUrl: string; caption: string }>>([]);
  const [status, setStatus] = useState<'published' | 'draft'>('published');
  const [showRepoPublicly, setShowRepoPublicly] = useState(true);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isSettingsTab = location.pathname.endsWith('/settings');

  const loadDetail = useCallback(async () => {
    if (!id || !user?.firebaseSignedIn) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchManagedAppDetail(id);
      if (!res) {
        setError('App listing not found.');
        return;
      }
      setDetail(res);
      setName(res.app.name);
      setPackageName(res.app.packageName || '');
      setShortDescription(res.app.shortDescription);
      setFullDescription(res.app.fullDescription);
      setIconUrl(res.app.iconUrl || '');
      setScreenshots(
        res.screenshots.map((s) => ({
          imageUrl: s.imageUrl,
          caption: s.caption || '',
        }))
      );
      setStatus(res.app.status === 'published' ? 'published' : 'draft');
      setShowRepoPublicly(res.app.showRepoPublicly !== false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load app management data.');
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    if (user?.firebaseSignedIn) void loadDetail();
    else if (!authLoading) setLoading(false);
  }, [user, authLoading, loadDetail]);

  const handleManualSync = async () => {
    if (!id || !detail || !user?.firebaseSignedIn) return;
    if (detail.app.isDemo) {
      setSyncNotice('Demo showcase listing uses sample release metadata.');
      return;
    }
    if (!detail.repository?.fullName) {
      setSyncNotice('No GitHub repository linked to this listing.');
      return;
    }

    setSyncing(true);
    setSyncNotice(null);
    try {
      const preview = await apiRequest<{
        repository: RepoPreviewInput;
        releases: SyncedReleaseInput[];
        warnings: string[];
      }>('/api/github/sync-preview', {
        method: 'POST',
        body: JSON.stringify({ fullName: detail.repository.fullName }),
      });

      const saved = await saveSyncedReleasesForExistingApp({
        appId: id,
        ownerUid: user.uid,
        packageName: detail.app.packageName,
        repository: preview.repository,
        releases: preview.releases,
      });

      const warnText = preview.warnings.length > 0 ? ` (${preview.warnings[0]})` : '';
      setSyncNotice(
        `Synced ${saved.syncedReleases} release(s), indexed ${saved.apkAssetsIndexed} APK asset(s).${warnText}`
      );
      await loadDetail();
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'GitHub release sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleVisibility = async (releaseId: string, currentlyEnabled: boolean) => {
    if (!id) return;
    setUpdatingReleaseId(releaseId);
    setSyncNotice(null);
    try {
      await setReleaseVisibility(id, releaseId, !currentlyEnabled);
      setSyncNotice(
        !currentlyEnabled
          ? 'Release is now visible for users to download.'
          : 'Release hidden from public downloads.'
      );
      await loadDetail();
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Failed to update release visibility.');
    } finally {
      setUpdatingReleaseId(null);
    }
  };

  const handleSetDefaultRelease = async (releaseId: string, tagName: string) => {
    if (!id) return;
    setUpdatingReleaseId(releaseId);
    setSyncNotice(null);
    try {
      await setDefaultReleaseForApp(id, releaseId);
      setSyncNotice(`Set ${tagName} as the primary default download for users.`);
      await loadDetail();
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Failed to update default release.');
    } finally {
      setUpdatingReleaseId(null);
    }
  };

  const handleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMediaUploading(true);
    setSaveMessage(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, {
        maxWidth: 192,
        maxHeight: 192,
        maxChars: 22000,
      });
      setIconUrl(dataUrl);
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Unable to process icon image.');
    } finally {
      setMediaUploading(false);
    }
  };

  const handleScreenshotsUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const existingValid = screenshots.filter((s) => s.imageUrl.trim());
    const remaining = Math.max(0, 6 - existingValid.length);
    if (remaining === 0) {
      setSaveMessage('Maximum 6 screenshots allowed.');
      return;
    }

    setMediaUploading(true);
    setSaveMessage(null);
    try {
      const added: Array<{ imageUrl: string; caption: string }> = [];
      for (const file of files.slice(0, remaining)) {
        const dataUrl = await compressImageFileToDataUrl(file, {
          maxWidth: 540,
          maxHeight: 960,
          maxChars: 110000,
        });
        const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 60);
        added.push({ imageUrl: dataUrl, caption: cleanName || 'App screen' });
      }
      setScreenshots([...existingValid, ...added]);
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Unable to process screenshot image.');
    } finally {
      setMediaUploading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !user?.uid) return;
    setSavingSettings(true);
    setSaveMessage(null);
    try {
      await updateAppListingSettings(id, {
        ownerUid: detail?.app.ownerUid || user.uid,
        name,
        packageName,
        shortDescription,
        fullDescription,
        iconUrl,
        screenshots: screenshots.filter((s) => isAllowedImageSrc(s.imageUrl)),
        showRepoPublicly,
        status,
      });
      setSaveMessage('Application settings & media saved.');
      await loadDetail();
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDeleteApp = async () => {
    if (!id) return;
    try {
      await deleteDeveloperAppDoc(id);
      navigate('/dashboard');
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Failed to delete listing.');
    }
  };

  if (authLoading || (user?.firebaseSignedIn && loading)) return <LoadingState message="Loading releases..." />;
  if (!user || !user.firebaseSignedIn) return <UnauthorizedState />;
  if (error) return <ErrorState message={error} onRetry={loadDetail} />;
  if (!detail) return null;

  const webhookUrl = `${window.location.origin}/api/webhooks/github`;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SeoHead
        title={`Manage ${detail.app.name} — APKHub`}
        description="Choose visible GitHub releases, set default downloads, and update app media."
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Developer Console
          </Link>
          <h1 className="font-display text-2xl font-bold text-slate-900">{detail.app.name}</h1>
          <div className="text-xs font-mono text-slate-500 mt-0.5">
            {detail.app.packageName ? `${detail.app.packageName} · ` : ''}
            {detail.repository?.fullName}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={handleManualSync}
            className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Sync GitHub Releases
          </button>
          {detail.app.status === 'published' && (
            <Link
              to={`/apps/${detail.app.slug}`}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              Public Page
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        <Link
          to={`/dashboard/apps/${detail.app.id}/releases`}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
            !isSettingsTab ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Releases &amp; Webhooks
        </Link>
        <Link
          to={`/dashboard/apps/${detail.app.id}/settings`}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
            isSettingsTab ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Listing Settings &amp; Media
        </Link>
      </div>

      {syncNotice && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
          {syncNotice}
        </div>
      )}

      {!isSettingsTab ? (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Webhook className="w-4 h-4 text-slate-700" />
              <h2 className="font-display font-bold text-base text-slate-900">
                GitHub Release Webhook Endpoint
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Add a webhook in your GitHub repository settings subscribed to <strong>Releases</strong> events (<code className="font-mono">application/json</code>) signed with your configured <code className="font-mono">GITHUB_WEBHOOK_SECRET</code>. Use &ldquo;Sync GitHub Releases&rdquo; above anytime to refresh Firestore immediately.
            </p>
            <div>
              <div className="text-xs text-slate-500 mb-1">Payload URL</div>
              <code className="block font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5 select-all break-all">
                {webhookUrl}
              </code>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">
                  Indexed Releases ({detail.releases.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose which releases users can download and set which release is the primary default.
                </p>
              </div>
              <span className="text-xs text-slate-500">
                Last synced: {formatDate(detail.repository?.lastSyncedAt)}
              </span>
            </div>

            {detail.releases.length === 0 ? (
              <div className="p-8 text-sm text-slate-500 text-center">
                No releases indexed yet. Click &ldquo;Sync GitHub Releases&rdquo; above after publishing a release on GitHub.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {detail.releases.map((rel) => {
                  const isEnabled = rel.isEnabled !== false;
                  const busy = updatingReleaseId === rel.id;
                  return (
                    <div
                      key={rel.id}
                      className={`p-5 space-y-3 ${!isEnabled ? 'bg-slate-50/80 opacity-80' : ''}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-mono font-bold text-slate-900">{rel.tagName}</span>
                          <span className="text-slate-600">{rel.releaseName}</span>
                          {rel.isLatest && isEnabled && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Default Download
                            </span>
                          )}
                          {!isEnabled && (
                            <span className="text-xs font-semibold text-slate-500">· Hidden from users</span>
                          )}
                          {rel.isDeletedUpstream && (
                            <span className="text-xs font-semibold text-red-700">· Deleted on GitHub</span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {!rel.isDeletedUpstream && rel.assets.length > 0 && !rel.isLatest && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSetDefaultRelease(rel.id, rel.tagName)}
                              className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <Star className="w-3.5 h-3.5" />
                              Set as Default
                            </button>
                          )}
                          {!rel.isDeletedUpstream && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleVisibility(rel.id, isEnabled)}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
                            >
                              {isEnabled ? (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  Hide from Users
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  Show to Users
                                </>
                              )}
                            </button>
                          )}
                          <span className="text-xs text-slate-500 ml-1">{formatDate(rel.publishedAt)}</span>
                        </div>
                      </div>

                      {rel.assets.length === 0 ? (
                        <p className="text-xs text-amber-700">
                          This release does not contain a supported APK asset.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {rel.assets.map((asset) => (
                            <div
                              key={asset.id}
                              className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono font-semibold text-slate-900">
                                  {asset.fileName}
                                </span>
                                <span className="font-mono text-slate-600 tabular-nums">
                                  {asset.architecture} · {formatBytes(asset.sizeBytes)}
                                </span>
                              </div>
                              <div className="font-mono text-[11px] text-slate-600 break-all">
                                apk_file_sha256: {asset.apkFileSha256 || 'pending'}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6">
          <h2 className="font-display font-bold text-lg text-slate-900">Listing Settings &amp; Media</h2>
          <form onSubmit={handleSaveSettings} className="space-y-5 max-w-2xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="edit-name" className="block text-xs font-medium text-slate-700 mb-1">
                  App Name
                </label>
                <input
                  id="edit-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                  required
                />
              </div>
              <div>
                <label htmlFor="edit-pkg" className="block text-xs font-medium text-slate-700 mb-1">
                  Package Name (optional)
                </label>
                <input
                  id="edit-pkg"
                  type="text"
                  value={packageName}
                  onChange={(e) => setPackageName(e.target.value)}
                  placeholder="com.example.myapp"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label htmlFor="edit-short" className="block text-xs font-medium text-slate-700 mb-1">
                Short Description
              </label>
              <input
                id="edit-short"
                type="text"
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>

            <div>
              <label htmlFor="edit-full" className="block text-xs font-medium text-slate-700 mb-1">
                Full Description
              </label>
              <textarea
                id="edit-full"
                rows={4}
                value={fullDescription}
                onChange={(e) => setFullDescription(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AppIcon name={name || 'App'} iconUrl={iconUrl} size="md" />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">App Icon</div>
                    <div className="text-[11px] text-slate-500">Upload from device or paste URL</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="cursor-pointer px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Icon
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleIconUpload}
                      className="sr-only"
                    />
                  </label>
                  {iconUrl && (
                    <button
                      type="button"
                      onClick={() => setIconUrl('')}
                      className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              {!iconUrl.startsWith('data:') && (
                <input
                  type="url"
                  value={iconUrl}
                  onChange={(e) => setIconUrl(e.target.value)}
                  placeholder="https://raw.githubusercontent.com/..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs"
                />
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Screenshots (up to 6)</span>
                <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-1.5">
                  <ImagePlus className="w-3.5 h-3.5" />
                  Upload Screenshots
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    onChange={handleScreenshotsUpload}
                    className="sr-only"
                  />
                </label>
              </div>
              {screenshots.map((shot, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 p-3 flex items-center gap-3 bg-white"
                >
                  {isAllowedImageSrc(shot.imageUrl) && (
                    <img
                      src={shot.imageUrl}
                      alt={shot.caption || `Screenshot ${idx + 1}`}
                      className="w-10 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  )}
                  <input
                    type="text"
                    value={shot.caption}
                    onChange={(e) =>
                      setScreenshots((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, caption: e.target.value } : s))
                      )
                    }
                    placeholder="Screen caption"
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-300 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setScreenshots((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Remove screenshot"
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div>
              <label htmlFor="edit-status" className="block text-xs font-medium text-slate-700 mb-1">
                Visibility
              </label>
              <select
                id="edit-status"
                value={status}
                onChange={(e) => setStatus(e.target.value === 'published' ? 'published' : 'draft')}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="published">Published (Visible publicly)</option>
                <option value="draft">Draft (Private)</option>
              </select>
            </div>
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showRepoPublicly}
                onChange={(e) => setShowRepoPublicly(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-700"
              />
              <span className="text-xs leading-relaxed">
                <span className="block font-semibold text-slate-900">
                  Show GitHub repository link publicly on app page
                </span>
                <span className="text-slate-500">
                  Uncheck this to hide your repository link and name from visitors while still offering direct APK downloads.
                </span>
              </span>
            </label>
            {saveMessage && <p className="text-xs font-medium text-emerald-700">{saveMessage}</p>}
            <button
              type="submit"
              disabled={savingSettings || mediaUploading}
              className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              {savingSettings ? 'Saving...' : 'Save Changes'}
            </button>
          </form>

          <div className="pt-6 border-t border-slate-200 max-w-2xl">
            <h3 className="text-sm font-semibold text-red-700">Danger Zone</h3>
            <p className="text-xs text-slate-500 mt-1">
              Remove this app listing from APKHub. Your GitHub repository and releases are never touched.
            </p>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="mt-3 px-4 py-2 rounded-xl border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Listing
              </button>
            ) : (
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDeleteApp}
                  className="px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800"
                >
                  Confirm Delete Listing
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
