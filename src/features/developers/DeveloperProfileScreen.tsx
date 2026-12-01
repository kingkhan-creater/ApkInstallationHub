import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, ExternalLink, Github } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatDate, type DeveloperProfileData } from '../../types/apkhub.ts';
import { AppCard } from '../../components/AppCard.tsx';
import { DeveloperAvatar } from '../../components/AppVisuals.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { EmptyState, ErrorState, LoadingState, NotFoundState } from '../../components/StateViews.tsx';

export function DeveloperProfileScreen() {
  const { username } = useParams<{ username: string }>();
  const [data, setData] = useState<DeveloperProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!username) return;
    setLoading(true);
    apiRequest<DeveloperProfileData>(`/api/developers/${encodeURIComponent(username)}`)
      .then((res) => setData(res))
      .catch((err) => {
        if (err instanceof Error && 'status' in err && (err as { status: number }).status === 404) {
          setNotFound(true);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load developer profile.');
        }
      })
      .finally(() => setLoading(false));
  }, [username]);

  if (loading) return <LoadingState message="Loading developer profile..." />;
  if (notFound) return <NotFoundState title="Developer not found" />;
  if (error) return <ErrorState message={error} />;
  if (!data) return null;

  const { developer, apps } = data;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <SeoHead
        title={`${developer.displayName} (@${developer.username}) — APKHub`}
        description={developer.bio || `Published Android apps by ${developer.displayName} on APKHub.`}
        canonicalPath={`/developers/${developer.username}`}
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <DeveloperAvatar name={developer.displayName} avatarUrl={developer.avatarUrl} size="lg" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold text-slate-900">{developer.displayName}</h1>
              {(developer.isVerified || developer.verification.identityVerified) && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  Verified Developer
                </span>
              )}
            </div>
            <div className="text-xs font-mono text-slate-500 mt-0.5">
              @{developer.username} · Joined {formatDate(developer.createdAt)}
            </div>
            {developer.bio && (
              <p className="text-sm text-slate-600 mt-3 max-w-2xl leading-relaxed">{developer.bio}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {developer.verification.githubConnected && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Github className="w-4 h-4" />
              GitHub Connected
            </span>
          )}
          {developer.websiteUrl && (
            <a
              href={developer.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              Website
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </section>

      <section>
        <h2 className="font-display text-xl font-bold text-slate-900 mb-4">
          Published Apps ({apps.length})
        </h2>
        {apps.length === 0 ? (
          <EmptyState
            title="No published apps yet"
            description="This developer has not published any Android releases yet."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {apps.map((app) => (
              <AppCard key={app.id} app={app} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
