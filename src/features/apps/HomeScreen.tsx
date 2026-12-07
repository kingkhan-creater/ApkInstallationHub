import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Github, Search, ShieldCheck } from 'lucide-react';
import { fetchHomeCatalog } from '../../lib/firestoreStore.ts';
import {
  fdroidItemToAppCard,
  type AppCardItem,
  type Category,
  type FDroidSearchItem,
} from '../../types/apkhub.ts';
import { AppCard } from '../../components/AppCard.tsx';
import { DeveloperAvatar } from '../../components/AppVisuals.tsx';
import { Ads } from '../../components/Ads.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/StateViews.tsx';

interface HomeResponse {
  categories: Category[];
  featured: AppCardItem[];
  newReleases: AppCardItem[];
  recentlyUpdated: AppCardItem[];
  popularApps: AppCardItem[];
  featuredDevelopers: Array<{
    id: string;
    username: string;
    displayName: string;
    bio: string;
    avatarUrl: string;
    isVerified: boolean;
  }>;
}

export function HomeScreen() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<HomeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHome = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchHomeCatalog();

      let fdroidCards: AppCardItem[] = [];
      if (res.showFDroidCatalog !== false) {
        const fdroidRes = await fetch('/api/fdroid/browse')
          .then(async (r) => {
            const ct = r.headers.get('content-type') || '';
            if (!r.ok || !ct.includes('application/json')) return { apps: [] as FDroidSearchItem[] };
            return (await r.json()) as { apps?: FDroidSearchItem[] };
          })
          .catch(() => ({ apps: [] as FDroidSearchItem[] }));
        fdroidCards = (fdroidRes.apps || []).map(fdroidItemToAppCard);
      }

      const mergeWithLive = (primary: AppCardItem[], startIdx: number, count: number): AppCardItem[] => {
        const out = [...primary];
        if (res.showFDroidCatalog === false || fdroidCards.length === 0) {
          return out.slice(0, count);
        }
        const seen = new Set(out.map((a) => a.packageName.toLowerCase()).filter(Boolean));
        for (let i = startIdx; i < fdroidCards.length && out.length < count; i += 1) {
          const candidate = fdroidCards[i];
          if (seen.has(candidate.packageName.toLowerCase())) continue;
          seen.add(candidate.packageName.toLowerCase());
          out.push(candidate);
        }
        return out.slice(0, count);
      };

      setData({
        ...res,
        newReleases: mergeWithLive(res.newReleases, 0, 6),
        recentlyUpdated: mergeWithLive(res.recentlyUpdated, 7, 6),
        popularApps: mergeWithLive(res.popularApps, 0, 6),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load APKHub catalog.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHome();
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    navigate(trimmed ? `/explore?q=${encodeURIComponent(trimmed)}` : '/explore');
  };

  return (
    <div>
      <SeoHead
        title="APKHub — Discover Android Apps from Independent Developers"
        description="Browse, verify SHA-256 checksums, and download original Android APKs directly from independent developers' GitHub Releases."
        canonicalPath="/"
      />

      {/* Hero Section */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs font-medium text-emerald-700 tracking-tight mb-3">
                Direct GitHub Release Distribution · SHA-256 Verified
              </p>
              <h1
                className="font-display font-bold text-slate-900 tracking-tight leading-[1.1] max-w-2xl"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Discover Android apps from independent developers.
              </h1>
              <p className="text-base sm:text-lg text-slate-600 mt-4 max-w-xl leading-relaxed">
                Install original APK builds hosted directly on developers&apos; GitHub Releases—with transparent release history, architecture variants, and file SHA-256 checksums.
              </p>

              <form onSubmit={handleSearchSubmit} className="mt-7 flex flex-col sm:flex-row gap-3 max-w-xl">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search apps, package names, or developers..."
                    aria-label="Search Android apps"
                    className="w-full h-12 pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
                <button
                  type="submit"
                  className="h-12 px-6 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Search
                </button>
              </form>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  to="/explore"
                  className="px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                >
                  Explore Apps
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/dashboard/apps/new"
                  className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Publish Your App
                </Link>
              </div>
            </div>

            {/* Technical Trust Summary Card */}
            <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-900 text-slate-100 p-6 sm:p-8">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400 mb-6">
                  <span className="font-mono">Release Pipeline</span>
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                </div>
                <ol className="space-y-4 text-sm">
                  <li className="flex items-start gap-3">
                    <span className="font-mono text-emerald-400 text-xs pt-0.5">01</span>
                    <div>
                      <div className="font-semibold text-white">GitHub Release Origin</div>
                      <p className="text-slate-300 text-xs mt-0.5 leading-relaxed">
                        Developers connect repositories; APK binaries download straight from GitHub Releases without re-signing.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono text-emerald-400 text-xs pt-0.5">02</span>
                    <div>
                      <div className="font-semibold text-white">Per-Release SHA-256 Fingerprints</div>
                      <p className="text-slate-300 text-xs mt-0.5 leading-relaxed">
                        Every indexed APK stores its own historical <code className="text-emerald-300">apkFileSha256</code> checksum.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono text-emerald-400 text-xs pt-0.5">03</span>
                    <div>
                      <div className="font-semibold text-white">Standard Android Installer</div>
                      <p className="text-slate-300 text-xs mt-0.5 leading-relaxed">
                        Installs through Android&apos;s native package installer while Google Play Protect remains active.
                      </p>
                    </div>
                  </li>
                </ol>
              </div>
              <div className="pt-6 mt-6 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                <span>No account required to download</span>
                <Link to="/install-guide" className="text-emerald-400 hover:text-emerald-300 font-medium">
                  Read install guide
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-8">
        <section className="rounded-2xl border border-slate-200 bg-gradient-to-r from-white via-emerald-50/40 to-slate-50 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 mb-2">
              <Github className="w-4 h-4 shrink-0" />
              <span>For Independent Android Developers</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Publish straight from your GitHub Releases
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Keep full ownership of your signing keys and APK binaries. Connect your repository, verify your releases, and share a fast install page with users.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/login"
              className="px-5 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Github className="w-4 h-4 shrink-0" />
              Continue with GitHub
            </Link>
            <Link
              to="/dashboard/apps/new"
              className="px-5 py-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Add an App
            </Link>
          </div>
        </section>
      </div>

      {loading && <LoadingState message="Loading curated apps..." />}
      {!loading && error && <ErrorState message={error} onRetry={loadHome} />}

      {!loading && !error && data && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-12">
          <section aria-labelledby="categories-heading">
            <div className="flex items-center justify-between mb-4">
              <h2 id="categories-heading" className="font-display text-xl font-bold text-slate-900">
                Categories
              </h2>
              <Link to="/explore" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
                View all
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {data.categories.map((cat) => (
                <Link
                  key={cat.id}
                  to={`/explore?category=${encodeURIComponent(cat.slug)}`}
                  className="rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
                >
                  <div className="font-display font-semibold text-sm text-slate-900 truncate">
                    {cat.name}
                  </div>
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2">{cat.description}</p>
                </Link>
              ))}
            </div>
          </section>

          <section aria-labelledby="new-releases-heading">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 id="new-releases-heading" className="font-display text-xl font-bold text-slate-900">
                  New Releases
                </h2>
                <p className="text-sm text-slate-500">Freshly indexed Android builds from independent studios</p>
              </div>
              <Link to="/explore?sort=newest" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
                Browse newest
              </Link>
            </div>

            {data.newReleases.length === 0 ? (
              <EmptyState
                title="No published apps yet"
                description="Connect a GitHub repository to publish the first Android release on APKHub."
                actionLabel="Publish Your App"
                actionTo="/dashboard/apps/new"
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.newReleases.map((app) => (
                  <AppCard key={app.id} app={app} />
                ))}
              </div>
            )}
          </section>

          <Ads slotId="home-banner" />

          {data.recentlyUpdated.length > 0 && (
            <section aria-labelledby="recently-updated-heading">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 id="recently-updated-heading" className="font-display text-xl font-bold text-slate-900">
                    Recently Updated
                  </h2>
                  <p className="text-sm text-slate-500">Synchronized directly from GitHub Releases</p>
                </div>
                <Link to="/explore?sort=updated" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
                  All updates
                </Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.recentlyUpdated.map((app) => (
                  <AppCard key={app.id} app={app} />
                ))}
              </div>
            </section>
          )}

          {data.popularApps.length > 0 && (
            <section aria-labelledby="popular-apps-heading">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 id="popular-apps-heading" className="font-display text-xl font-bold text-slate-900">
                    Popular Apps
                  </h2>
                  <p className="text-sm text-slate-500">Most downloaded Android releases across the catalog</p>
                </div>
                <Link to="/explore?sort=popular" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
                  Top charts
                </Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.popularApps.map((app) => (
                  <AppCard key={app.id} app={app} />
                ))}
              </div>
            </section>
          )}

          {data.featuredDevelopers.length > 0 && (
            <section aria-labelledby="featured-devs-heading">
              <h2 id="featured-devs-heading" className="font-display text-xl font-bold text-slate-900 mb-4">
                Featured Developers
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {data.featuredDevelopers.map((dev) => (
                  <Link
                    key={dev.id}
                    to={`/developers/${dev.username}`}
                    className="rounded-2xl border border-slate-200 bg-white p-5 hover:border-slate-300 transition-colors flex items-start gap-3.5"
                  >
                    <DeveloperAvatar name={dev.displayName} avatarUrl={dev.avatarUrl} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display font-semibold text-sm text-slate-900 truncate">
                          {dev.displayName}
                        </span>
                        {dev.isVerified && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />}
                      </div>
                      <div className="text-xs font-mono text-slate-500">@{dev.username}</div>
                      <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">{dev.bio || 'Independent Android publisher'}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

        </div>
      )}
    </div>
  );
}
