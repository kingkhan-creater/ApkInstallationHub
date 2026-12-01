import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import type { AppCardItem, Category } from '../../types/apkhub.ts';
import { AppCard } from '../../components/AppCard.tsx';
import { Ads } from '../../components/Ads.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/StateViews.tsx';

export function ExploreAppsScreen() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [queryInput, setQueryInput] = useState(searchParams.get('q') || '');
  const [categories, setCategories] = useState<Category[]>([]);
  const [apps, setApps] = useState<AppCardItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const tag = searchParams.get('tag') || '';
  const sort = searchParams.get('sort') || 'newest';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  useEffect(() => {
    setQueryInput(q);
  }, [q]);

  useEffect(() => {
    apiRequest<{ categories: Category[] }>('/api/categories')
      .then((res) => setCategories(res.categories))
      .catch(() => {});
  }, []);

  const fetchApps = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (q) params.set('q', q);
        if (category) params.set('category', category);
        if (tag) params.set('tag', tag);
        params.set('sort', sort);
        params.set('page', String(pageNum));
        params.set('limit', '12');

        const res = await apiRequest<{
          apps: AppCardItem[];
          total: number;
          hasMore: boolean;
        }>(`/api/apps?${params.toString()}`);

        setApps((prev) => (append ? [...prev, ...res.apps] : res.apps));
        setTotal(res.total);
        setHasMore(res.hasMore);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to fetch applications.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [q, category, tag, sort]
  );

  useEffect(() => {
    fetchApps(1, false);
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
    fetchApps(nextPage, true);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <SeoHead
        title={q ? `Search "${q}" — APKHub` : 'Explore Android Apps — APKHub'}
        description="Search and filter independent Android APK releases by category, tag, popularity, and latest updates."
        canonicalPath="/explore"
      />

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Explore Android Apps
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {total.toLocaleString()} published {total === 1 ? 'application' : 'applications'} synced with GitHub Releases
          </p>
        </div>

        {/* Sort Segmented Control */}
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

      {/* Search & Category Controls */}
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

        {/* Category Filter Buttons */}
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

      {/* Results */}
      <div className="mt-6">
        {loading && <LoadingState message="Searching catalog..." />}

        {!loading && error && (
          <ErrorState message={error} onRetry={() => fetchApps(1, false)} />
        )}

        {!loading && !error && apps.length === 0 && (
          <EmptyState
            title={q ? `No apps matched "${q}"` : 'No matching apps found'}
            description="Try searching with a different keyword, package name, or reset the selected category filter."
            actionLabel="Reset Filters"
            onAction={() => {
              setQueryInput('');
              setSearchParams({});
            }}
          />
        )}

        {!loading && !error && apps.length > 0 && (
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
