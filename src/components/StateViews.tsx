import React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Lock, PackageOpen, RefreshCw, ShieldAlert } from 'lucide-react';

export function LoadingState({ message = 'Loading content...' }: { message?: string }) {
  return (
    <div className="py-12 px-4 max-w-7xl mx-auto">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-label={message}>
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 animate-pulse">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-slate-200 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-2/3 bg-slate-200 rounded" />
                <div className="h-3 w-1/3 bg-slate-100 rounded" />
                <div className="h-3 w-full bg-slate-100 rounded mt-2" />
              </div>
            </div>
            <div className="h-3 w-1/2 bg-slate-100 rounded pt-2" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  actionTo,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center max-w-lg mx-auto my-8">
      <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-4">
        <PackageOpen className="w-6 h-6" />
      </div>
      <h2 className="font-display text-lg font-semibold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-600 mt-2 leading-relaxed">{description}</p>
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="mt-5 inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-red-200 bg-white p-8 text-center max-w-lg mx-auto my-8">
      <div className="w-12 h-12 rounded-xl bg-red-50 text-red-700 flex items-center justify-center mx-auto mb-4">
        <AlertCircle className="w-6 h-6" />
      </div>
      <h2 className="font-display text-lg font-semibold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-600 mt-2 leading-relaxed">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          Try Again
        </button>
      )}
    </div>
  );
}

export function UnauthorizedState({
  title = 'Sign in required',
  description = 'Connect your developer account to access this workspace.',
  actionTo = '/login',
  actionLabel = 'Continue to Sign In',
}: {
  title?: string;
  description?: string;
  actionTo?: string;
  actionLabel?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center max-w-lg mx-auto my-12">
      <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto mb-4">
        <Lock className="w-6 h-6" />
      </div>
      <h1 className="font-display text-xl font-bold text-slate-900">{title}</h1>
      <p className="text-sm text-slate-600 mt-2 leading-relaxed">{description}</p>
      <Link
        to={actionTo}
        className="mt-6 inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-medium hover:bg-emerald-800 transition-colors"
      >
        {actionLabel}
      </Link>
    </div>
  );
}

export function ForbiddenState({
  message = 'You do not have permission to view this page.',
}: {
  message?: string;
}) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-white p-10 text-center max-w-lg mx-auto my-12">
      <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto mb-4">
        <ShieldAlert className="w-6 h-6" />
      </div>
      <h1 className="font-display text-xl font-bold text-slate-900">Access Denied</h1>
      <p className="text-sm text-slate-600 mt-2 leading-relaxed">{message}</p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
      >
        Return Home
      </Link>
    </div>
  );
}

export function NotFoundState({
  title = 'Page not found',
  description = 'The requested application, release, or developer page could not be found.',
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center max-w-lg mx-auto my-12">
      <h1 className="font-display text-2xl font-bold text-slate-900">{title}</h1>
      <p className="text-sm text-slate-600 mt-2 leading-relaxed">{description}</p>
      <Link
        to="/explore"
        className="mt-6 inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
      >
        Explore Apps
      </Link>
    </div>
  );
}
