import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Flag,
  Github,
  ShieldCheck,
} from 'lucide-react';
import { fetchPublicAppBySlug, submitAppReport } from '../../lib/firestoreStore.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import {
  formatBytes,
  formatDate,
  type ApkAssetItem,
  type AppDetailData,
  type ReleaseItem,
} from '../../types/apkhub.ts';
import { AppIcon, DeveloperAvatar, ScreenshotPreview } from '../../components/AppVisuals.tsx';
import { Ads } from '../../components/Ads.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { ErrorState, LoadingState, NotFoundState } from '../../components/StateViews.tsx';

const ARCHITECTURE_LABELS: Record<string, string> = {
  universal: 'Universal APK',
  'arm64-v8a': 'ARM64 APK (arm64-v8a)',
  'armeabi-v7a': 'ARMv7 APK (armeabi-v7a)',
  x86_64: 'x86_64 APK',
  x86: 'x86 APK',
};

const REPORT_REASONS = [
  { value: 'malware', label: 'Malware / suspicious APK' },
  { value: 'fake_app', label: 'Fake or impersonating application' },
  { value: 'copyright', label: 'Copyright violation' },
  { value: 'scam', label: 'Scam or deceptive behavior' },
  { value: 'broken_apk', label: 'Broken or corrupted APK' },
  { value: 'misleading', label: 'Misleading information' },
  { value: 'other', label: 'Other' },
];

export function AppDetailScreen() {
  const { slug, version } = useParams<{ slug: string; version?: string }>();
  const navigate = useNavigate();
  const { user, loginWithGoogle } = useAuth();

  const [app, setApp] = useState<AppDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('broken_apk');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportSuccess, setReportSuccess] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  const loadApp = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setNotFound(false);
    setError(null);
    try {
      const res = await fetchPublicAppBySlug(slug);
      if (!res) {
        setNotFound(true);
      } else {
        setApp(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load application.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadApp();
  }, [loadApp]);

  const activeRelease: ReleaseItem | null = useMemo(() => {
    if (!app || app.releases.length === 0) return null;
    if (version) {
      const cleaned = version.replace(/^v/i, '');
      const matched = app.releases.find(
        (r) =>
          r.tagName.replace(/^v/i, '') === cleaned ||
          r.assets.some((a) => a.versionName === cleaned)
      );
      if (matched) return matched;
    }
    return app.releases.find((r) => r.isLatest) || app.releases[0];
  }, [app, version]);

  useEffect(() => {
    if (activeRelease && activeRelease.assets.length > 0) {
      const universal = activeRelease.assets.find((a) => a.architecture === 'universal');
      setSelectedAssetId((universal || activeRelease.assets[0]).id);
    } else {
      setSelectedAssetId(null);
    }
  }, [activeRelease]);

  const activeAsset: ApkAssetItem | null = useMemo(() => {
    if (!activeRelease || activeRelease.assets.length === 0) return null;
    return (
      activeRelease.assets.find((a) => a.id === selectedAssetId) || activeRelease.assets[0]
    );
  }, [activeRelease, selectedAssetId]);

  const handleCopySha = async (sha: string) => {
    if (!sha) return;
    try {
      await navigator.clipboard.writeText(sha);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!app) return;
    setReportSubmitting(true);
    setReportError(null);
    try {
      const msg = await submitAppReport({
        appId: app.id,
        appName: app.name,
        appSlug: app.slug,
        reason: reportReason,
        details: reportDetails,
      });
      setReportSuccess(msg);
      setReportDetails('');
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setReportSubmitting(false);
    }
  };

  if (loading) return <LoadingState message="Loading app details..." />;
  if (notFound) return <NotFoundState title="Application not found" />;
  if (error) return <ErrorState message={error} onRetry={loadApp} />;
  if (!app) return null;

  const displayVersion = activeAsset?.versionName || activeRelease?.tagName.replace(/^v/i, '') || app.latestVersionName;
  const canonicalPath = version
    ? `/apps/${app.slug}/releases/${encodeURIComponent(version)}`
    : `/apps/${app.slug}`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <SeoHead
        title={`${app.name}${displayVersion ? ` v${displayVersion}` : ''} APK — APKHub`}
        description={app.shortDescription}
        canonicalPath={canonicalPath}
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: app.name,
          operatingSystem: 'Android',
          softwareVersion: displayVersion || undefined,
          applicationCategory: app.category?.name || 'AndroidApplication',
          description: app.shortDescription,
          author: app.developer
            ? { '@type': 'Person', name: app.developer.displayName }
            : undefined,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        }}
      />

      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 flex items-center gap-2 mb-6">
        <Link to="/" className="hover:text-slate-900">Home</Link>
        <span aria-hidden="true">/</span>
        <Link to="/explore" className="hover:text-slate-900">Apps</Link>
        {app.category && (
          <>
            <span aria-hidden="true">/</span>
            <Link to={`/explore?category=${encodeURIComponent(app.category.slug)}`} className="hover:text-slate-900">
              {app.category.name}
            </Link>
          </>
        )}
        <span aria-hidden="true">/</span>
        <span className="text-slate-900 font-medium truncate">{app.name}</span>
      </nav>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start gap-5">
            <AppIcon name={app.name} iconUrl={app.iconUrl} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  {app.name}
                </h1>
                {app.isDemo && (
                  <span className="text-xs font-mono font-semibold text-amber-700">
                    DEMO
                  </span>
                )}
              </div>
              <p className="text-sm sm:text-base text-slate-600 mt-1.5 max-w-2xl">
                {app.shortDescription}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {app.developer && (
                  <>
                    <span>
                      By{' '}
                      <Link
                        to={`/developers/${app.developer.username}`}
                        className="text-slate-900 font-medium hover:text-emerald-700"
                      >
                        {app.developer.displayName}
                      </Link>
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                {app.packageName && (
                  <>
                    <span className="font-mono text-slate-700">{app.packageName}</span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span className="tabular-nums">{app.downloadCount.toLocaleString()} downloads</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            {activeRelease && activeAsset && !activeRelease.isDeletedUpstream ? (
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/apps/${app.slug}/download?release=${encodeURIComponent(activeRelease.id)}&asset=${encodeURIComponent(activeAsset.id)}`
                  )
                }
                className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Download {activeRelease.isLatest ? 'Latest ' : ''}APK
              </button>
            ) : (
              <div className="px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-medium">
                {activeRelease?.isDeletedUpstream
                  ? 'This release was deleted on GitHub'
                  : 'This release does not contain a supported APK asset.'}
              </div>
            )}
            <span className="text-xs text-slate-500 text-center lg:text-right">
              {app.sourceType === 'fdroid'
                ? 'Official F-Droid signed build · Play Protect stays enabled'
                : app.showRepoPublicly === false
                  ? 'Developer-signed APK · Play Protect stays enabled'
                  : 'Direct from GitHub Release · Play Protect stays enabled'}
            </span>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">Selected Version</div>
            <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
              {displayVersion ? `v${displayVersion}` : '—'}
              {activeRelease?.isLatest ? ' (Latest)' : ''}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Released</div>
            <div className="font-medium text-slate-900 mt-0.5">
              {formatDate(activeRelease?.publishedAt || app.publishedAt)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">APK Size</div>
            <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
              {activeAsset ? formatBytes(activeAsset.sizeBytes) : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Verification</div>
            <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs font-medium text-emerald-700">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                {app.sourceType === 'fdroid'
                  ? 'F-Droid Open Source'
                  : app.verification.platformReviewed
                    ? 'Platform Reviewed'
                    : app.showRepoPublicly === false
                      ? 'Publisher Verified'
                      : app.verification.repositoryVerified
                        ? 'Repository Verified'
                        : 'GitHub Connected'}
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-8">
          {activeRelease && activeRelease.assets.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-lg font-bold text-slate-900">
                APK Variants ({activeRelease.tagName})
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Select the build matching your device ABI. Universal APKs work across supported architectures.
              </p>
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeRelease.assets.map((asset) => {
                  const selected = activeAsset?.id === asset.id;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => setSelectedAssetId(asset.id)}
                      className={`text-left rounded-xl border p-4 transition-colors ${
                        selected
                          ? 'border-emerald-600 bg-emerald-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900">
                          {ARCHITECTURE_LABELS[asset.architecture] || asset.architecture}
                        </span>
                        <span className="font-mono text-xs text-slate-600 tabular-nums">
                          {formatBytes(asset.sizeBytes)}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-500 mt-1 truncate">
                        {asset.fileName}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {app.screenshots.length > 0 && (
            <section>
              <h2 className="font-display text-lg font-bold text-slate-900 mb-3">Screenshots</h2>
              <div className="flex gap-4 overflow-x-auto pb-2">
                {app.screenshots.map((shot, idx) => (
                  <ScreenshotPreview
                    key={shot.id}
                    appName={app.name}
                    imageUrl={shot.imageUrl}
                    caption={shot.caption}
                    index={idx}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-lg font-bold text-slate-900">About this app</h2>
            <div className="mt-3 text-sm text-slate-700 leading-relaxed whitespace-pre-line max-w-[70ch]">
              {app.fullDescription}
            </div>
            {app.tags.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="text-slate-500">Tags:</span>
                {app.tags.map((tag, i) => (
                  <React.Fragment key={tag.slug}>
                    <Link
                      to={`/explore?tag=${encodeURIComponent(tag.slug)}`}
                      className="hover:text-emerald-700 font-medium"
                    >
                      {tag.name}
                    </Link>
                    {i < app.tags.length - 1 && <span aria-hidden="true">·</span>}
                  </React.Fragment>
                ))}
              </div>
            )}
          </section>

          {activeRelease && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  What&apos;s New in {activeRelease.tagName}
                </h2>
                <span className="text-xs text-slate-500">{formatDate(activeRelease.publishedAt)}</span>
              </div>
              <div className="mt-3 text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {activeRelease.releaseNotes || 'No release notes provided for this version.'}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-lg font-bold text-slate-900">APK Information</h2>
            {activeAsset?.signingIdentityChanged && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  Signing certificate fingerprint changed compared to a previous release. Verify this update with the developer before installing over an existing build.
                </span>
              </div>
            )}
            <dl className="mt-4 divide-y divide-slate-100 text-sm">
              {(activeAsset?.packageName || app.packageName) && (
                <div className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                  <dt className="text-slate-500">Package Name</dt>
                  <dd className="font-mono text-slate-900">{activeAsset?.packageName || app.packageName}</dd>
                </div>
              )}
              <div className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-slate-500">Version</dt>
                <dd className="font-mono text-slate-900 tabular-nums">{displayVersion || '—'}</dd>
              </div>
              <div className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-slate-500">Version Code</dt>
                <dd className="font-mono text-slate-900 tabular-nums">{activeAsset?.versionCode || app.latestVersionCode || '—'}</dd>
              </div>
              <div className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-slate-500">Architecture</dt>
                <dd className="font-mono text-slate-900">{activeAsset?.architecture || 'universal'}</dd>
              </div>
              <div className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-slate-500">Minimum Android</dt>
                <dd className="font-mono text-slate-900">API {activeAsset?.minSdk ?? 24} (Android 7.0+)</dd>
              </div>
              <div className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-slate-500">Target Android</dt>
                <dd className="font-mono text-slate-900">API {activeAsset?.targetSdk ?? 35}</dd>
              </div>
              <div className="py-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">APK File SHA-256</dt>
                  {activeAsset?.apkFileSha256 && (
                    <button
                      type="button"
                      onClick={() => handleCopySha(activeAsset.apkFileSha256)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"
                    >
                      {copiedHash ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedHash ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>
                <dd className="font-mono text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3 break-all select-all">
                  {activeAsset?.apkFileSha256 || 'Checksum pending calculation during release sync'}
                </dd>
              </div>
              {activeAsset?.signingCertificateSha256 && (
                <div className="py-3 space-y-1.5">
                  <dt className="text-slate-500">Signing Certificate SHA-256</dt>
                  <dd className="font-mono text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3 break-all select-all">
                    {activeAsset.signingCertificateSha256}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-lg font-bold text-slate-900">Release History</h2>
            <p className="text-xs text-slate-500 mt-1">
              Historical versions and their individual APK SHA-256 checksums are preserved permanently.
            </p>
            <div className="mt-4 divide-y divide-slate-100">
              {app.releases.map((rel) => {
                const verLabel = rel.tagName.replace(/^v/i, '');
                const primaryAsset = rel.assets[0];
                return (
                  <div
                    key={rel.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm">
                        <Link
                          to={`/apps/${app.slug}/releases/${encodeURIComponent(verLabel)}`}
                          className="font-mono font-semibold text-slate-900 hover:text-emerald-700"
                        >
                          {rel.tagName}
                        </Link>
                        {rel.isLatest && (
                          <span className="text-xs font-medium text-emerald-700">· Latest</span>
                        )}
                        {rel.isPrerelease && (
                          <span className="text-xs font-medium text-amber-700">· Pre-release</span>
                        )}
                        {rel.isDeletedUpstream && (
                          <span className="text-xs font-medium text-red-700">· Unavailable on GitHub</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                        <span>{formatDate(rel.publishedAt)}</span>
                        {primaryAsset && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{formatBytes(primaryAsset.sizeBytes)}</span>
                          </>
                        )}
                        {primaryAsset?.apkFileSha256 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">SHA-256: {primaryAsset.apkFileSha256.slice(0, 12)}…</span>
                          </>
                        )}
                      </div>
                    </div>
                    {!rel.isDeletedUpstream && primaryAsset && (
                      <Link
                        to={`/apps/${app.slug}/download?release=${encodeURIComponent(rel.id)}&asset=${encodeURIComponent(primaryAsset.id)}`}
                        className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 hover:bg-slate-50 whitespace-nowrap self-start sm:self-auto"
                      >
                        Download {rel.tagName}
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <aside className="lg:col-span-4 space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900">Verification Status</h2>
            <ul className="space-y-2.5 text-xs">
              <li className="flex items-center justify-between">
                <span className="text-slate-600">
                  {app.sourceType === 'fdroid'
                    ? 'F-Droid Open Source'
                    : app.showRepoPublicly === false
                      ? 'Publisher Ownership'
                      : 'GitHub Connected'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    app.sourceType === 'fdroid' || app.verification.githubConnected
                      ? 'text-emerald-700'
                      : 'text-slate-400'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {app.sourceType === 'fdroid' || app.verification.githubConnected ? 'Verified' : 'Pending'}
                </span>
              </li>
              {app.showRepoPublicly !== false && (
                <li className="flex items-center justify-between">
                  <span className="text-slate-600">
                    {app.sourceType === 'fdroid' ? 'Upstream Source' : 'Repository Verified'}
                  </span>
                  <span className={`inline-flex items-center gap-1 font-medium ${app.verification.repositoryVerified ? 'text-emerald-700' : 'text-slate-400'}`}>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {app.verification.repositoryVerified ? 'Verified' : 'Unverified'}
                  </span>
                </li>
              )}
              <li className="flex items-center justify-between">
                <span className="text-slate-600">Platform Reviewed</span>
                <span className={`inline-flex items-center gap-1 font-medium ${app.verification.platformReviewed ? 'text-emerald-700' : 'text-slate-500'}`}>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {app.verification.platformReviewed ? 'Reviewed' : 'Not yet reviewed'}
                </span>
              </li>
            </ul>
            <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 leading-relaxed">
              {app.sourceType === 'fdroid'
                ? 'Reproducible open-source build signed by F-Droid. APKHub does not re-sign binaries or replace Google Play Protect.'
                : app.showRepoPublicly === false
                  ? 'Original developer-signed APK. APKHub does not re-sign binaries or replace Google Play Protect.'
                  : "APKs come straight from the developer's GitHub Release. APKHub does not re-sign binaries or replace Google Play Protect."}
            </p>
          </div>

          {app.developer && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold text-slate-900 mb-3">Developer</h2>
              <Link to={`/developers/${app.developer.username}`} className="flex items-center gap-3 group">
                <DeveloperAvatar name={app.developer.displayName} avatarUrl={app.developer.avatarUrl} size="md" />
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-slate-900 group-hover:text-emerald-700 truncate">
                    {app.developer.displayName}
                  </div>
                  <div className="text-xs font-mono text-slate-500">@{app.developer.username}</div>
                </div>
              </Link>
              {app.developer.bio && (
                <p className="text-xs text-slate-600 mt-3 leading-relaxed">{app.developer.bio}</p>
              )}
              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col gap-2 text-xs">
                {app.websiteUrl && (
                  <a
                    href={app.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-between text-slate-700 hover:text-emerald-700"
                  >
                    <span>App Website</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                {app.privacyPolicyUrl && (
                  <a
                    href={app.privacyPolicyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-between text-slate-700 hover:text-emerald-700"
                  >
                    <span>Privacy Policy</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          )}

          {app.repository && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold text-slate-900 mb-3">
                {app.sourceType === 'fdroid' ? 'Source Code Repository' : 'GitHub Repository'}
              </h2>
              <a
                href={app.repository.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 hover:border-slate-300 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Github className="w-4 h-4 text-slate-800 shrink-0" />
                  <span className="font-mono text-xs text-slate-900 truncate">{app.repository.fullName}</span>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </a>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                <span>Stars: {app.repository.stargazersCount.toLocaleString()}</span>
                <span>Synced {formatDate(app.repository.lastSyncedAt)}</span>
              </div>
            </div>
          )}

          <Ads slotId="app-detail-sidebar" />

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <button
              type="button"
              onClick={() => {
                setReportOpen((v) => !v);
                setReportSuccess(null);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Flag className="w-3.5 h-3.5" />
              Report this app
            </button>

            {reportOpen && (
              <div className="mt-4 pt-4 border-t border-slate-100">
                {!user?.firebaseSignedIn ? (
                  <div className="space-y-3 text-xs text-slate-600">
                    <p>Sign in with a verified Google account to submit a safety report.</p>
                    <button
                      type="button"
                      onClick={() => void loginWithGoogle()}
                      className="w-full py-2.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
                    >
                      Sign in with Google
                    </button>
                  </div>
                ) : reportSuccess ? (
                  <p className="text-xs font-medium text-emerald-700">{reportSuccess}</p>
                ) : (
                  <form onSubmit={handleReportSubmit} className="space-y-3">
                    <div>
                      <label htmlFor="report-reason" className="block text-xs font-medium text-slate-700 mb-1">
                        Reason
                      </label>
                      <select
                        id="report-reason"
                        value={reportReason}
                        onChange={(e) => setReportReason(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        {REPORT_REASONS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="report-details" className="block text-xs font-medium text-slate-700 mb-1">
                        Details (optional)
                      </label>
                      <textarea
                        id="report-details"
                        rows={3}
                        value={reportDetails}
                        onChange={(e) => setReportDetails(e.target.value)}
                        placeholder="Describe what you observed..."
                        className="w-full p-2.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    {reportError && <p className="text-xs text-red-700">{reportError}</p>}
                    <button
                      type="submit"
                      disabled={reportSubmitting}
                      className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                    >
                      {reportSubmitting ? 'Submitting...' : 'Submit Report'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
