import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Compass, Home, LayoutDashboard, PlusSquare, ShieldCheck } from 'lucide-react';
import { useAuth } from '../features/auth/AuthContext.tsx';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();

  const isActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Zone 1 Brand Wordmark — Zone 2 4-5 Concise Nav Links — Zone 3 1 Primary CTA */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <img src="/favicon.svg" alt="" className="w-6 h-6 rounded-md shrink-0" />
            <span>APKHub</span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <Link
              to="/explore"
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                isActive('/explore') ? 'text-slate-900 underline underline-offset-4' : ''
              }`}
            >
              Explore Apps
            </Link>
            <Link
              to="/explore?sort=updated"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Recent Updates
            </Link>
            <Link
              to="/install-guide"
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                isActive('/install-guide') ? 'text-slate-900 underline underline-offset-4' : ''
              }`}
            >
              Install Guide
            </Link>
            <Link
              to="/dashboard/apps/new"
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                isActive('/dashboard/apps/new') ? 'text-slate-900 underline underline-offset-4' : ''
              }`}
            >
              Publish App
            </Link>
            {user?.role === 'admin' && (
              <Link
                to="/admin"
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                  isActive('/admin') ? 'text-slate-900 underline underline-offset-4' : ''
                }`}
              >
                Admin
              </Link>
            )}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <Link
                to="/dashboard"
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[36px] inline-flex items-center"
              >
                Dashboard
              </Link>
            ) : (
              <Link
                to="/login"
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 min-h-[36px] inline-flex items-center"
              >
                Developer Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 pb-20 md:pb-12">{children}</main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white py-10 px-4 sm:px-6 mb-14 md:mb-0">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="font-display font-bold text-slate-900 text-base">APKHub</div>
            <p className="text-xs text-slate-500 mt-1 max-w-md leading-relaxed">
              Independent Android APKs distributed directly from developer GitHub Releases with SHA-256 checksums. Keep Google Play Protect enabled on your device.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-600">
            <Link to="/explore" className="hover:text-slate-900 whitespace-nowrap">
              Explore Apps
            </Link>
            <Link to="/install-guide" className="hover:text-slate-900 whitespace-nowrap">
              Android Install Guide
            </Link>
            <Link to="/login" className="hover:text-slate-900 whitespace-nowrap">
              Connect GitHub
            </Link>
            <Link to="/dashboard" className="hover:text-slate-900 whitespace-nowrap">
              Developer Console
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (Thumb Zone Ergonomics, <= 15% mobile height) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center"
      >
        <Link
          to="/"
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            location.pathname === '/' ? 'text-emerald-700' : 'text-slate-500'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-0.5">Home</span>
        </Link>
        <Link
          to="/explore"
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            isActive('/explore') ? 'text-emerald-700' : 'text-slate-500'
          }`}
        >
          <Compass className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-0.5">Explore</span>
        </Link>
        <Link
          to="/dashboard/apps/new"
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            isActive('/dashboard/apps/new') ? 'text-emerald-700' : 'text-slate-500'
          }`}
        >
          <PlusSquare className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-0.5">Publish</span>
        </Link>
        <Link
          to={user?.role === 'admin' ? '/admin' : user ? '/dashboard' : '/login'}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            isActive('/dashboard') || isActive('/admin') || isActive('/login')
              ? 'text-emerald-700'
              : 'text-slate-500'
          }`}
        >
          {user?.role === 'admin' ? <ShieldCheck className="w-5 h-5" /> : <LayoutDashboard className="w-5 h-5" />}
          <span className="text-[10px] font-medium mt-0.5">
            {user?.role === 'admin' ? 'Admin' : user ? 'Console' : 'Sign In'}
          </span>
        </Link>
      </nav>
    </div>
  );
}
