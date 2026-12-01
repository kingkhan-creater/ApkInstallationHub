import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Download, ExternalLink, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatBytes, formatDate, type AppDetailData } from '../../types/apkhub.ts';
import { AppIcon } from '../../components/AppVisuals.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { ErrorState, LoadingState, NotFoundState } from '../../components/StateViews.tsx';

export function DownloadScreen() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const [app, setApp] = useState<AppDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [downloading, setDownloading] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const releaseIdParam = Number(searchParams.get('release') || 0);
  const assetIdParam = Number(searchParams.get('asset') || 0);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    apiRequest<{ app: AppDetailData }>(`/api/apps/${encodeURIComponent(slug)}`)
      .then((res) => setApp(res.app))
      .catch((err) => {
        if (err instanceof Error && 'status' in err && (err as { status: number }).status === 404) {
          setNotFound(true);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load download information.');
        }
      })
      .finally(() => setLoading(false));
  }, [slug]);

  const selectedRelease = useMemo(() => {
    if (!app || app.releases.length === 0) return null;
    if (releaseIdParam) {
      const match = app.releases.find((r) => r.id === releaseIdParam);
      if (match) return match;
    }
    return app.releases.find((r) => r.isLatest) || app.releases[0];
  }, [app, releaseIdParam]);

  const selectedAsset = useMemo(() => {
    if (!selectedRelease || selectedRelease.assets.length === 0) return null;
    if (assetIdParam) {
      const match = selectedRelease.assets.find((a) => a.id === assetIdParam);
      if (match) return match;
    }
    return selectedRelease.assets[0];
  }, [selectedRelease, assetIdParam]);

  const handleDownload = async () => {
    if (!selectedAsset) return;
    setDownloading(true);
    setDownloadError(null);
    setDownloadMessage(null);

    try {
      const res = await apiRequest<{
        downloadUrl: string;
        fileName: string;
        isDemo: boolean;
      }>('/api/downloads/track', {
        method: 'POST',
        body: JSON.stringify({ assetId: selectedAsset.id }),
      });

      if (res.isDemo) {
        setDownloadMessage(
          `Demo build verification complete. On a live developer listing, your browser downloads ${res.fileName} directly from GitHub Releases.`
        );
      } else {
        setDownloadMessage(`Starting download of ${res.fileName} from GitHub Release...`);
        const anchor = document.createElement('a');
        anchor.href = res.downloadUrl;
        anchor.rel = 'noopener noreferrer';
        anchor.download = res.fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Failed to initiate download.');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) return <LoadingState message="Preparing download details..." />;
  if (notFound) return <NotFoundState title="Application not found" />;
  if (error) return <ErrorState message={error} />;
  if (!app) return null;

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <SeoHead
        title={`Download ${app.name} APK — APKHub`}
        description={`Verify SHA-256 checksum and download ${app.name} directly from GitHub Releases.`}
        canonicalPath={`/apps/${app.slug}/download`}
      />

      <Link
        to={`/apps/${app.slug}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to {app.name}
      </Link>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-4">
          <AppIcon name={app.name} iconUrl={app.iconUrl} size="md" />
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Download {app.name}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Source: GitHub Release · Original developer-signed APK
            </p>
          </div>
        </div>

        {!selectedRelease || !selectedAsset || selectedRelease.isDeletedUpstream ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            {selectedRelease?.isDeletedUpstream
              ? 'This release is unavailable because it was deleted from the upstream GitHub repository.'
              : 'This release does not contain a supported APK asset.'}
          </div>
        ) : (
          <>
            <dl className="divide-y divide-slate-100 text-sm border-y border-slate-100">
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Version</dt>
                <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                  {selectedAsset.versionName || selectedRelease.tagName}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Release Date</dt>
                <dd className="text-slate-900">{formatDate(selectedRelease.publishedAt)}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">File</dt>
                <dd className="font-mono text-slate-900 truncate max-w-[240px] sm:max-w-xs">
                  {selectedAsset.fileName}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Size</dt>
                <dd className="font-mono text-slate-900 tabular-nums">{formatBytes(selectedAsset.sizeBytes)}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Architecture</dt>
                <dd className="font-mono text-slate-900">{selectedAsset.architecture}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Source</dt>
                <dd className="text-slate-900 font-medium">GitHub Release</dd>
              </div>
            </dl>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-500">SHA-256</span>
                {selectedAsset.apkFileSha256 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(selectedAsset.apkFileSha256);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy checksum'}
                  </button>
                )}
              </div>
              <div className="font-mono text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-xl p-3 break-all select-all">
                {selectedAsset.apkFileSha256 || 'Checksum unavailable'}
              </div>
            </div>

            {downloadError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {downloadError}
              </div>
            )}
            {downloadMessage && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                {downloadMessage}
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownload}
                className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                {downloading ? 'Preparing APK...' : 'Download APK'}
              </button>

              {!app.isDemo && (
                <a
                  href={selectedAsset.downloadUrl}
                  rel="noopener noreferrer"
                  target="_blank"
                  className="w-full py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5"
                >
                  Open direct GitHub Release asset link
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5 leading-relaxed">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>Standard Android Installation</span>
              </div>
              <p>
                After downloading, open the APK file so Android&apos;s package installer can prompt for confirmation. Your browser or file manager may ask permission to install apps from that source. Keep Google Play Protect enabled.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
