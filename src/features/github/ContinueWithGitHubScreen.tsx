import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Github, KeyRound } from 'lucide-react';
import { useAuth } from '../auth/AuthContext.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';

export function ContinueWithGitHubScreen() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    user,
    loading,
    githubOAuthConfigured,
    githubCallbackUrl,
    authError,
    loginWithGoogle,
    loginWithGitHubPopup,
    connectGitHubPat,
    clearAuthError,
  } = useAuth();

  const [patInput, setPatInput] = useState('');
  const [patOpen, setPatOpen] = useState(false);
  const [submittingPat, setSubmittingPat] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [ghSuccessBanner, setGhSuccessBanner] = useState(false);

  useEffect(() => {
    const queryErr = searchParams.get('authError');
    const ghConnected = searchParams.get('ghConnected');
    if (queryErr || ghConnected) {
      if (queryErr) setLocalError(queryErr);
      if (ghConnected) setGhSuccessBanner(true);
      const next = new URLSearchParams(searchParams);
      next.delete('authError');
      next.delete('ghConnected');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Once signed into both Google + GitHub after redirect, move smoothly to dashboard
  useEffect(() => {
    if (ghSuccessBanner && user?.firebaseSignedIn) {
      navigate('/dashboard');
    }
  }, [ghSuccessBanner, user?.firebaseSignedIn, navigate]);

  const handleGoogleLogin = async () => {
    clearAuthError();
    setLocalError(null);
    const loggedIn = await loginWithGoogle();
    if (loggedIn?.firebaseSignedIn) {
      navigate('/dashboard');
    }
  };

  const handlePatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmittingPat(true);
    try {
      const updated = await connectGitHubPat(patInput.trim());
      setPatInput('');
      if (updated.firebaseSignedIn) {
        navigate('/dashboard');
      } else {
        setGhSuccessBanner(true);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "We couldn't connect your GitHub account. Please try again.");
    } finally {
      setSubmittingPat(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-12">
      <SeoHead
        title="Continue with GitHub — APKHub Developer Sign In"
        description="Connect your GitHub account and Google Developer account to publish Android apps on APKHub."
        canonicalPath="/login"
      />

      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Developer Sign In
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            Sign in with Google for your APKHub Developer Console &amp; Firestore account, and connect GitHub to sync APK releases from your repositories.
          </p>
        </div>

        {user && user.firebaseSignedIn && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-center justify-between gap-4">
            <div className="text-sm">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                Signed in as {user.name}
              </div>
              <div className="text-xs text-slate-600 mt-0.5">
                {user.githubConnected
                  ? `GitHub connected (@${user.githubLogin})`
                  : 'GitHub not yet linked — connect below to browse your private/public repos'}
              </div>
            </div>
            <Link
              to="/dashboard"
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
            >
              Open Console
            </Link>
          </div>
        )}

        {user && !user.firebaseSignedIn && user.githubConnected && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
            <div className="font-semibold text-sm text-amber-950 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              GitHub connected as @{user.githubLogin}
            </div>
            <p className="text-xs text-amber-900 leading-relaxed">
              Click <strong>Continue with Google Account</strong> below to finish verifying your developer account in Firestore so you can save and publish apps.
            </p>
          </div>
        )}

        {(authError || localError) && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            {localError || authError}
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleLogin}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {user?.firebaseSignedIn ? 'Switch / Re-verify Google Account' : 'Continue with Google Account'}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={loginWithGitHubPopup}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2.5 disabled:opacity-60"
          >
            <Github className="w-5 h-5" />
            {user?.githubConnected ? `Reconnect GitHub (@${user.githubLogin})` : 'Continue with GitHub'}
          </button>
        </div>

        {/* Optional GitHub Token Connection */}
        <div className="pt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setPatOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {patOpen ? 'Hide Personal Access Token option' : 'Or connect with a GitHub Personal Access Token'}
          </button>

          {patOpen && (
            <form onSubmit={handlePatSubmit} className="mt-3 space-y-3">
              <p className="text-xs text-slate-500 leading-relaxed">
                Your token is verified directly against <code className="font-mono">api.github.com/user</code> and stored encrypted in an HttpOnly cookie—never exposed to browser JS or Firestore.
              </p>
              <input
                type="password"
                value={patInput}
                onChange={(e) => setPatInput(e.target.value)}
                placeholder="ghp_... or github_pat_..."
                aria-label="GitHub Personal Access Token"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-mono"
                required
              />
              <button
                type="submit"
                disabled={submittingPat}
                className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50"
              >
                {submittingPat ? 'Verifying with GitHub...' : 'Verify & Connect GitHub'}
              </button>
            </form>
          )}
        </div>

        {!githubOAuthConfigured && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5">
            <div className="font-semibold text-slate-900">GitHub OAuth App Configuration</div>
            <p>
              To enable the one-click GitHub OAuth flow, configure <code className="font-mono">GITHUB_CLIENT_ID</code> and <code className="font-mono">GITHUB_CLIENT_SECRET</code> with callback URL:
            </p>
            <code className="block font-mono text-[11px] bg-white border border-slate-200 rounded-lg p-2 break-all select-all">
              {githubCallbackUrl || `${window.location.origin}/auth/github/callback`}
            </code>
          </div>
        )}
      </div>
    </div>
  );
}
