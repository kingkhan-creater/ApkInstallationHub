import { Link } from 'react-router-dom';
import { CheckCircle2, Download } from 'lucide-react';
import type { AppCardItem } from '../types/apkhub.ts';
import { AppIcon } from './AppVisuals.tsx';

export function AppCard({ app }: { app: AppCardItem }) {
  const isLiveFDroid = app.id.startsWith('fdroid_live:');
  const targetPath = app.detailPath || `/apps/${app.slug}`;

  const verificationLabel =
    app.sourceType === 'fdroid'
      ? 'F-Droid Open Source'
      : app.verification.platformReviewed
        ? 'Platform Reviewed'
        : app.showRepoPublicly === false
          ? 'Publisher Verified'
          : app.verification.repositoryVerified
            ? 'Repository Verified'
            : app.verification.githubConnected
              ? 'GitHub Connected'
              : 'Unverified';

  return (
    <article className="group rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 flex flex-col justify-between gap-4">
      <div>
        <div className="flex items-start gap-4">
          <Link to={targetPath} className="shrink-0">
            <AppIcon name={app.name} iconUrl={app.iconUrl} size="md" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <Link
                to={targetPath}
                className="font-display font-semibold text-base text-slate-900 hover:text-emerald-700 transition-colors truncate"
              >
                {app.name}
              </Link>
              {app.isDemo && (
                <span className="text-[11px] font-mono font-semibold text-amber-700 shrink-0">
                  DEMO
                </span>
              )}
            </div>
            {app.developer ? (
              <Link
                to={`/developers/${app.developer.username}`}
                className="text-xs text-slate-500 hover:text-slate-900 transition-colors truncate block mt-0.5"
              >
                {app.developer.displayName}
              </Link>
            ) : (
              <div className="text-xs font-mono text-slate-500 truncate mt-0.5">
                {app.packageName}
              </div>
            )}
            <p className="text-sm text-slate-600 mt-2 line-clamp-2 leading-relaxed">
              {app.shortDescription}
            </p>
          </div>
        </div>
      </div>

      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3 text-xs text-slate-500">
        <div className="flex items-center gap-2 min-w-0 truncate">
          <span className="font-mono text-slate-700 font-medium tabular-nums">
            {app.latestVersionName
              ? `v${app.latestVersionName}`
              : isLiveFDroid
                ? 'APK Ready'
                : 'No APK'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{app.category?.name || 'Android'}</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{verificationLabel}</span>
          </span>
          {!isLiveFDroid && (
            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-600">
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {app.downloadCount.toLocaleString()}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
