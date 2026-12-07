import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { fetchCategories, searchPublishedApps } from '../../lib/firestoreStore.ts';
import {
  fdroidItemToAppCard,
  type AppCardItem,
  type Category,
  type FDroidSearchItem,
} from '../../types/apkhub.ts';
import { AppCard } from '../../components/AppCard.tsx';
import { Ads } from '../../components/Ads.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/StateViews.tsx';

const PAGE_SIZE = 24;

export function ExploreAppsScreen() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [queryInput, setQueryInput] = useState(searchParams.get('q') || '');
  const [categories, setCategories] = useState<Category[]>([]);
  const [allApps, setAllApps] = useState<AppCardItem[]>([]);
  const [fdroidEnabled, setFdroidEnabled] = useState(true);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const tag = searchParams.get('tag') || '';
  const sort = searchParams.get('sort') || 'newest';

  useEffect(() => {
    setQueryInput(q);
  }, [q]);

  useEffect(() => {
    fetchCategories()
      .then((cats) => setCategories(cats))
      .catch(() => {});
  }, []);

  const fetchUnifiedApps = useCallback(async () => {
    setLoading(true);
    setError(null);
    setVisibleCount(PAGE_SIZE);
    try {
      const dirResult = await searchPublishedApps({
        q,
        category,
        tag,
        sort,
        page: 1,
        limitCount: 100,
      });

      const showFDroid = dirResult.showFDroidCatalog !== false;
      setFdroidEnabled(showFDroid);

      let fdroidResult: { apps?: FDroidSearchItem[] } = { apps: [] };
      if (showFDroid && !tag) {
        const fdroidEndpoint = q.trim()
          ? `/api/fdroid/search?q=${encodeURIComponent(q.trim())}`
          : `/api/fdroid/browse${category ? `?category=${encodeURIComponent(category)}` : ''}`;

        fdroidResult = await fetch(fdroidEndpoint)
          .then(async (res) => {
            const ct = res.headers.get('content-type') || '';
            if (!res.ok || !ct.includes('application/json')) return { apps: [] as FDroidSearchItem[] };
            return (await res.json()) as { apps?: FDroidSearchItem[] };
          })
          .catch(() => ({ apps: [] as FDroidSearchItem[] }));
      }

      // Developer apps always stay strictly ahead of F-Droid apps
      const merged: AppCardItem[] = [];
      const seenPackages = new Set<string>();

      for (const app of dirResult.apps) {
        if (app.packageName) seenPackages.add(app.packageName.toLowerCase());
        merged.push(app);
      }

      if (showFDroid) {
        for (const item of fdroidResult.apps || []) {
          const pkgKey = item.packageName.toLowerCase();
          if (seenPackages.has(pkgKey)) continue;
          seenPackages.add(pkgKey);
          merged.push(fdroidItemToAppCard(item));
        }
      }

      setAllApps(merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch applications.');
    } finally {
      setLoading(false);
    }
  }, [q, category, tag, sort]);

  useEffect(() => {
    void fetchUnifiedApps();
  }, [fetchUnifiedApps]);

  const displayedApps = useMemo(() => allApps.slice(0, visibleCount), [allApps, visibleCount]);
  const hasMore = visibleCount < allApps.length;

  const updateFilter = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, val] of Object.entries(updates)) {
      if (!val) next.delete(key);
      else next.set(key, val);
    }
    next.delete('source');
    next.delete('page');
    setSearchParams(next);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateFilter({ q: queryInput.trim() || null });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <SeoHead
        title={q ? `Search "${q}" — APKHub` : 'Explore Android Apps — APKHub'}
        description="Search and browse Android APK releases from independent GitHub developers and verified open-source F-Droid packages."
        canonicalPath="/explore"
      />

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Explore Android Apps
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {allApps.length.toLocaleString()} {allApps.length === 1 ? 'application' : 'applications'}{' '}
            {fdroidEnabled
              ? 'from independent developers & open-source catalogs'
              : 'from independent APKHub developers'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start md:self-auto" role="group" aria-label="Sort apps">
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
      </div>

      <div className="mt-6 space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search app name, description, developer, tag, or package ID..."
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
                setSearchParams({});
              }}
              className="text-emerald-700 hover:underline font-medium"
            >
              Reset all
            </button>
          </div>
        )}
      </div>

      <div className="mt-6">
        {loading && <LoadingState message="Loading unified app directory..." />}

        {!loading && error && (
          <ErrorState message={error} onRetry={fetchUnifiedApps} />
        )}

        {!loading && !error && displayedApps.length === 0 && (
          <EmptyState
            title={q ? `No apps matched "${q}"` : 'No apps found'}
            description={
              q
                ? 'Try searching with a different keyword, package name, or reset the selected category filter.'
                : 'Check back soon or publish your own Android APK release straight from GitHub.'
            }
            actionLabel={q || category || tag ? 'Reset Filters' : 'Publish Your App'}
            actionTo={q || category || tag ? undefined : '/dashboard/apps/new'}
            onAction={
              q || category || tag
                ? () => {
                    setQueryInput('');
                    setSearchParams({});
                  }
                : undefined
            }
          />
        )}

        {!loading && !error && displayedApps.length > 0 && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayedApps.map((app) => (
                <AppCard key={app.id} app={app} />
              ))}
            </div>

            <Ads slotId="explore-inline" className="mt-8" />

            {hasMore && (
              <div className="mt-8 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  className="px-6 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 hover:bg-slate-50"
                >
                  Load More Apps ({allApps.length - displayedApps.length} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
