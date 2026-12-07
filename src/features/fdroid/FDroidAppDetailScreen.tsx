import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderPlus,
  Github,
  ShieldCheck,
} from 'lucide-react';
import { adminImportFDroidApp, fetchPublicPlatformSettings } from '../../lib/firestoreStore.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import {
  formatBytes,
  formatDate,
  type FDroidPackageDetail,
  type FDroidReleaseAsset,
} from '../../types/apkhub.ts';
import { AppIcon, ScreenshotPreview } from '../../components/AppVisuals.tsx';
import { Ads } from '../../components/Ads.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { ErrorState, LoadingState, NotFoundState } from '../../components/StateViews.tsx';

export function FDroidAppDetailScreen() {
  const { packageName } = useParams<{ packageName: string }>();
  const { user } = useAuth();

  const [pkg, setPkg] = useState<FDroidPackageDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedVersionCode, setSelectedVersionCode] = useState<number | null>(null);
  const [verifyingSha, setVerifyingSha] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  const [importing, setImporting] = useState(false);
  const [importedSlug, setImportedSlug] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [catalogDisabled, setCatalogDisabled] = useState(false);

  const loadPackage = useCallback(
    async (verifySha = false) => {
      if (!packageName) return;
      if (verifySha) setVerifyingSha(true);
      else setLoading(true);
      setNotFound(false);
      setCatalogDisabled(false);
      setError(null);
      try {
        const settings = await fetchPublicPlatformSettings();
        if (!settings.showFDroidCatalog) {
          setCatalogDisabled(true);
          return;
        }
        const res = await fetch(
          `/api/fdroid/package/${encodeURIComponent(packageName)}${verifySha ? '?verifySha=1' : ''}`
        );
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        const ct = res.headers.get('content-type') || '';
        const data = ct.includes('application/json')
          ? ((await res.json()) as { package?: FDroidPackageDetail; error?: string })
          : null;
        if (!res.ok || !data?.package) {
          throw new Error(data?.error || 'Unable to load F-Droid package details.');
        }
        setPkg(data.package);
        if (!verifySha && data.package.releases.length > 0) {
          const suggested =
            data.package.releases.find((r) => r.versionCode === data.package?.suggestedVersionCode) ||
            data.package.releases[0];
          setSelectedVersionCode(suggested.versionCode);
        }
      } catch (err) {
        if (!verifySha) {
          setError(err instanceof Error ? err.message : 'Unable to load open-source app details.');
        }
      } finally {
        setLoading(false);
        setVerifyingSha(false);
      }
    },
    [packageName]
  );

  useEffect(() => {
    void loadPackage(false);
  }, [loadPackage]);

  const activeRelease: FDroidReleaseAsset | null = useMemo(() => {
    if (!pkg || pkg.releases.length === 0) return null;
    return (
      pkg.releases.find((r) => r.versionCode === selectedVersionCode) ||
      pkg.releases.find((r) => r.versionCode === pkg.suggestedVersionCode) ||
      pkg.releases[0]
    );
  }, [pkg, selectedVersionCode]);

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

  const handleAdminImport = async () => {
    if (!pkg || user?.role !== 'admin') return;
    setImporting(true);
    setImportError(null);
    try {
      let detailToSave = pkg;
      if (!pkg.releases[0]?.apkFileSha256) {
        const res = await fetch(`/api/fdroid/package/${encodeURIComponent(pkg.packageName)}?verifySha=1`);
        if (res.ok) {
          const json = (await res.json()) as { package?: FDroidPackageDetail };
          if (json.package) detailToSave = json.package;
        }
      }
      const saved = await adminImportFDroidApp(detailToSave);
      setImportedSlug(saved.slug);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import app into APKHub.');
    } finally {
      setImporting(false);
    }
  };

  if (loading) return <LoadingState message="Loading F-Droid package details..." />;
  if (catalogDisabled) {
    return (
      <NotFoundState
        title="F-Droid catalog is turned off"
        description="The administrator has disabled F-Droid open-source listings on APKHub."
      />
    );
  }
  if (notFound) return <NotFoundState title="Open-source package not found on F-Droid" />;
  if (error) return <ErrorState message={error} onRetry={() => void loadPackage(false)} />;
  if (!pkg) return null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <SeoHead
        title={`${pkg.name}${activeRelease ? ` v${activeRelease.versionName}` : ''} APK — F-Droid on APKHub`}
        description={pkg.summary}
        canonicalPath={`/apps/fdroid/${encodeURIComponent(pkg.packageName)}`}
      />

      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 flex items-center gap-2 mb-6">
        <Link to="/" className="hover:text-slate-900">Home</Link>
        <span aria-hidden="true">/</span>
        <Link to="/explore" className="hover:text-slate-900">Explore Apps</Link>
        <span aria-hidden="true">/</span>
        <span className="text-slate-900 font-medium truncate">{pkg.name}</span>
      </nav>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start gap-5">
            <AppIcon name={pkg.name} iconUrl={pkg.iconUrl} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  {pkg.name}
                </h1>
                <span className="text-xs font-mono font-semibold text-emerald-700">
                  F-Droid Open Source
                </span>
              </div>
              <p className="text-sm sm:text-base text-slate-600 mt-1.5 max-w-2xl">{pkg.summary}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>By <strong className="font-medium text-slate-800">{pkg.authorName}</strong></span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-700">{pkg.packageName}</span>
                {pkg.licenseName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{pkg.licenseName}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            {activeRelease ? (
              <a
                href={activeRelease.downloadUrl}
                download={activeRelease.fileName}
                rel="noopener noreferrer"
                className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Download APK (v{activeRelease.versionName})
              </a>
            ) : (
              <div className="px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-medium">
                No APK builds currently listed for this package.
              </div>
            )}

            {user?.role === 'admin' && (
              <div className="flex flex-col items-stretch lg:items-end gap-1.5">
                {importedSlug ? (
                  <Link
                    to={`/apps/${importedSlug}`}
                    className="px-4 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Saved to APKHub · View Listing
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleAdminImport}
                    className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-emerald-700" />
                    {importing ? 'Importing to APKHub...' : 'Import to APKHub Directory'}
                  </button>
                )}
                {importError && <span className="text-[11px] text-red-700">{importError}</span>}
              </div>
            )}

            <span className="text-xs text-slate-500 text-center lg:text-right">
              Official F-Droid signed build · Play Protect stays enabled
            </span>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">Selected Version</div>
            <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
              {activeRelease ? `v${activeRelease.versionName}` : '—'}
              {activeRelease?.versionCode === pkg.suggestedVersionCode ? ' (Suggested)' : ''}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Added on F-Droid</div>
            <div className="font-medium text-slate-900 mt-0.5">
              {formatDate(activeRelease?.publishedAt)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">APK Size</div>
            <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
              {activeRelease && activeRelease.sizeBytes > 0 ? formatBytes(activeRelease.sizeBytes) : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Verification</div>
            <div className="flex items-center gap-1.5 mt-0.5 text-xs font-medium text-emerald-700">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Reproducible Open Source</span>
            </div>
          </div>
        </div>
      </section>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-8">
          {pkg.screenshots.length > 0 && (
            <section>
              <h2 className="font-display text-lg font-bold text-slate-900 mb-3">Screenshots</h2>
              <div className="flex gap-4 overflow-x-auto pb-2">
                {pkg.screenshots.map((url, idx) => (
                  <ScreenshotPreview
                    key={url}
                    appName={pkg.name}
                    imageUrl={url}
                    caption={`Screenshot ${idx + 1}`}
                    index={idx}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-lg font-bold text-slate-900">About this app</h2>
            <div className="mt-3 text-sm text-slate-700 leading-relaxed whitespace-pre-line max-w-[70ch]">
              {pkg.description || pkg.summary}
            </div>
          </section>

          {activeRelease?.whatsNew && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-lg font-bold text-slate-900">
                What&apos;s New (v{activeRelease.versionName})
              </h2>
              <div className="mt-3 text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {activeRelease.whatsNew}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-lg font-bold text-slate-900">APK Information</h2>
            <dl className="mt-4 divide-y divide-slate-100 text-sm">
              <div className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-slate-500">Package Name</dt>
                <dd className="font-mono text-slate-900">{pkg.packageName}</dd>
              </div>
              <div className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-slate-500">Version</dt>
                <dd className="font-mono text-slate-900 tabular-nums">
                  {activeRelease ? `${activeRelease.versionName} (${activeRelease.versionCode})` : '—'}
                </dd>
              </div>
              <div className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-slate-500">Supported ABIs</dt>
                <dd className="font-mono text-slate-900">
                  {activeRelease ? activeRelease.architectures.join(', ') : 'universal'}
                </dd>
              </div>
              <div className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-slate-500">Minimum Android</dt>
                <dd className="font-mono text-slate-900">API {activeRelease?.minSdk ?? 24}</dd>
              </div>
              <div className="py-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">APK File SHA-256</dt>
                  {activeRelease?.apkFileSha256 ? (
                    <button
                      type="button"
                      onClick={() => handleCopySha(activeRelease.apkFileSha256)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"
                    >
                      {copiedHash ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedHash ? 'Copied' : 'Copy'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={verifyingSha}
                      onClick={() => void loadPackage(true)}
                      className="text-xs font-medium text-emerald-700 hover:underline disabled:opacity-50"
                    >
                      {verifyingSha ? 'Verifying SHA-256...' : 'Verify SHA-256'}
                    </button>
                  )}
                </div>
                <dd className="font-mono text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3 break-all">
                  {activeRelease?.apkFileSha256 || 'Click "Verify SHA-256" to compute checksum from F-Droid binary'}
                </dd>
              </div>
            </dl>
          </section>

          {pkg.releases.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-lg font-bold text-slate-900">Available Versions</h2>
              <div className="mt-4 divide-y divide-slate-100">
                {pkg.releases.map((rel) => {
                  const selected = activeRelease?.versionCode === rel.versionCode;
                  return (
                    <div
                      key={rel.versionCode}
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm">
                          <button
                            type="button"
                            onClick={() => setSelectedVersionCode(rel.versionCode)}
                            className={`font-mono font-semibold hover:text-emerald-700 ${
                              selected ? 'text-emerald-700' : 'text-slate-900'
                            }`}
                          >
                            v{rel.versionName}
                          </button>
                          {rel.versionCode === pkg.suggestedVersionCode && (
                            <span className="text-xs font-medium text-emerald-700">· Suggested</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                          <span>{formatDate(rel.publishedAt)}</span>
                          {rel.sizeBytes > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{formatBytes(rel.sizeBytes)}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <a
                        href={rel.downloadUrl}
                        download={rel.fileName}
                        rel="noopener noreferrer"
                        className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 hover:bg-slate-50 whitespace-nowrap self-start sm:self-auto"
                      >
                        Download v{rel.versionName}
                      </a>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        <aside className="lg:col-span-4 space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900">Open-Source Provenance</h2>
            <ul className="space-y-2.5 text-xs">
              <li className="flex items-center justify-between">
                <span className="text-slate-600">F-Droid Repository</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Verified
                </span>
              </li>
              <li className="flex items-center justify-between">
                <span className="text-slate-600">License</span>
                <span className="font-medium text-slate-900 truncate max-w-[180px]">{pkg.licenseName}</span>
              </li>
            </ul>
            <div className="pt-3 border-t border-slate-100 flex flex-col gap-2 text-xs">
              <a
                href={pkg.fdroidUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-between text-slate-700 hover:text-emerald-700"
              >
                <span>F-Droid Package Page</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              {pkg.websiteUrl && (
                <a
                  href={pkg.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-between text-slate-700 hover:text-emerald-700"
                >
                  <span>Project Website</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {pkg.sourceCodeUrl && (
                <a
                  href={pkg.sourceCodeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-between text-slate-700 hover:text-emerald-700"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Github className="w-3.5 h-3.5" />
                    Source Code
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>

          <Ads slotId="app-detail-sidebar" />
        </aside>
      </div>
    </div>
  );
}
