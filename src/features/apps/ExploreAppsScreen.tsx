import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Globe, Search, SlidersHorizontal, X } from 'lucide-react';
import { fetchCategories, searchPublishedApps } from '../../lib/firestoreStore.ts';
import type { AppCardItem, Category, FDroidSearchItem } from '../../types/apkhub.ts';
import { AppCard } from '../../components/AppCard.tsx';
import { AppIcon } from '../../components/AppVisuals.tsx';
import { Ads } from '../../components/Ads.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/StateViews.tsx';

export function ExploreAppsScreen() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [queryInput, setQueryInput] = useState(searchParams.get('q') || '');
  const [categories, setCategories] = useState<Category[]>([]);
  const [apps, setApps] = useState<AppCardItem[]>([]);
  const [fdroidApps, setFdroidApps] = useState<FDroidSearchItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const tag = searchParams.get('tag') || '';
  const sort = searchParams.get('sort') || 'newest';
  const source = searchParams.get('source') === 'fdroid' ? 'fdroid' : 'directory';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  useEffect(() => {
    setQueryInput(q);
  }, [q]);

  useEffect(() => {
    fetchCategories()
      .then((cats) => setCategories(cats))
      .catch(() => {});
  }, []);

  const fetchApps = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        if (source === 'fdroid') {
          const endpoint = q.trim()
            ? `/api/fdroid/search?q=${encodeURIComponent(q.trim())}`
            : '/api/fdroid/featured';
          const res = await fetch(endpoint);
          const json = (await res.json()) as { apps?: FDroidSearchItem[]; error?: string };
          if (!res.ok) {
            throw new Error(json.error || 'Unable to load F-Droid open-source catalog.');
          }
          setFdroidApps(json.apps || []);
          setTotal((json.apps || []).length);
          setHasMore(false);
        } else {
          const res = await searchPublishedApps({
            q,
            category,
            tag,
            sort,
            page: pageNum,
            limitCount: 12,
          });
          setApps((prev) => (append ? [...prev, ...res.apps] : res.apps));
          setTotal(res.total);
          setHasMore(res.hasMore);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to fetch applications.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [q, category, tag, sort, source]
  );

  useEffect(() => {
    void fetchApps(1, false);
  }, [fetchApps]);

  const updateFilter = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, val] of Object.entries(updates)) {
      if (!val) next.delete(key);
      else next.set(key, val);
    }
    next.delete('page');
    setSearchParams(next);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateFilter({ q: queryInput.trim() || null });
  };

  const handleLoadMore = () => {
    const nextPage = page + 1;
    const next = new URLSearchParams(searchParams);
    next.set('page', String(nextPage));
    setSearchParams(next, { replace: true });
    void fetchApps(nextPage, true);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <SeoHead
        title={
          source === 'fdroid'
            ? q
              ? `Open Source "${q}" — F-Droid on APKHub`
              : 'Open Source Android Apps (F-Droid) — APKHub'
            : q
              ? `Search "${q}" — APKHub`
              : 'Explore Android Apps — APKHub'
        }
        description="Search and filter independent Android APK releases and verified open-source F-Droid packages."
        canonicalPath="/explore"
      />

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            {source === 'fdroid' ? 'Open Source Apps (F-Droid)' : 'Explore Android Apps'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {source === 'fdroid'
              ? `${total.toLocaleString()} open-source Android ${total === 1 ? 'package' : 'packages'} live from F-Droid`
              : `${total.toLocaleString()} published ${total === 1 ? 'application' : 'applications'} on APKHub`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl" role="group" aria-label="Catalog source">
            <button
              type="button"
              onClick={() => updateFilter({ source: null })}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                source === 'directory'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              APKHub Directory
            </button>
            <button
              type="button"
              onClick={() => updateFilter({ source: 'fdroid', category: null, tag: null })}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                source === 'fdroid'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              F-Droid Open Source
            </button>
          </div>

          {source === 'directory' && (
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl" role="group" aria-label="Sort apps">
              {[
                { id: 'newest', label: 'Newest' },
                { id: 'updated', label: 'Recently Updated' },
                { id: 'popular', label: 'Popular' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateFilter({ sort: opt.id })}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    sort === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder={
                source === 'fdroid'
                  ? 'Search thousands of F-Droid open-source apps (e.g. music, weather, browser, notes)...'
                  : 'Search app name, description, developer, tag, or package ID...'
              }
              aria-label="Search apps"
              className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
            {queryInput && (
              <button
                type="button"
                onClick={() => {
                  setQueryInput('');
                  updateFilter({ q: null });
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="h-11 px-5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Search
          </button>
        </form>

        {source === 'directory' && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 shrink-0 mr-1">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Category:
            </span>
            <button
              type="button"
              onClick={() => updateFilter({ category: null })}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                !category
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => updateFilter({ category: cat.slug })}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  category === cat.slug
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}

        {(q || category || tag) && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span>Active filters:</span>
            {q && <span>Query &ldquo;{q}&rdquo;</span>}
            {category && <span>Category: {category}</span>}
            {tag && <span>Tag: {tag}</span>}
            <button
              type="button"
              onClick={() => {
                setQueryInput('');
                setSearchParams(source === 'fdroid' ? { source: 'fdroid' } : {});
              }}
              className="text-emerald-700 hover:underline font-medium"
            >
              Reset all
            </button>
          </div>
        )}
      </div>

      <div className="mt-6">
        {loading && (
          <LoadingState
            message={source === 'fdroid' ? 'Searching F-Droid open-source catalog...' : 'Searching catalog...'}
          />
        )}

        {!loading && error && (
          <ErrorState message={error} onRetry={() => fetchApps(1, false)} />
        )}

        {!loading && !error && source === 'fdroid' && (
          fdroidApps.length === 0 ? (
            <EmptyState
              title={`No F-Droid packages matched "${q}"`}
              description="Try another open-source keyword such as browser, podcast, notes, calculator, or file manager."
              actionLabel="Show Featured Open-Source Apps"
              onAction={() => {
                setQueryInput('');
                updateFilter({ q: null });
              }}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {fdroidApps.map((item) => (
                <article
                  key={item.packageName}
                  className="rounded-2xl border border-slate-200 bg-white p-5 hover:border-slate-300 transition-colors flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-4">
                    <Link to={`/apps/fdroid/${encodeURIComponent(item.packageName)}`} className="shrink-0">
                      <AppIcon name={item.name} iconUrl={item.iconUrl} size="md" />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/apps/fdroid/${encodeURIComponent(item.packageName)}`}
                        className="font-display font-semibold text-base text-slate-900 hover:text-emerald-700 transition-colors truncate block"
                      >
                        {item.name}
                      </Link>
                      <div className="text-xs font-mono text-slate-500 truncate mt-0.5">
                        {item.packageName}
                      </div>
                      <p className="text-sm text-slate-600 mt-2 line-clamp-2 leading-relaxed">
                        {item.summary}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      F-Droid Open Source
                    </span>
                    <Link
                      to={`/apps/fdroid/${encodeURIComponent(item.packageName)}`}
                      className="font-semibold text-slate-900 hover:text-emerald-700"
                    >
                      View &amp; Download →
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )
        )}

        {!loading && !error && source === 'directory' && apps.length === 0 && (
          <div className="space-y-4">
            <EmptyState
              title={q ? `No apps matched "${q}"` : 'No published apps yet'}
              description={
                q
                  ? 'Try searching our live F-Droid Open Source directory or reset your filters.'
                  : 'Browse thousands of verified open-source Android apps from F-Droid, or publish your own APK from GitHub.'
              }
              actionLabel={q ? `Search F-Droid for "${q}"` : 'Browse Open Source Apps (F-Droid)'}
              onAction={() => updateFilter({ source: 'fdroid' })}
            />
          </div>
        )}

        {!loading && !error && source === 'directory' && apps.length > 0 && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {apps.map((app) => (
                <AppCard key={app.id} app={app} />
              ))}
            </div>

            <Ads slotId="explore-inline" className="mt-8" />

            {hasMore && (
              <div className="mt-8 text-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={handleLoadMore}
                  className="px-6 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
                >
                  {loadingMore ? 'Loading more...' : 'Load More Apps'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
