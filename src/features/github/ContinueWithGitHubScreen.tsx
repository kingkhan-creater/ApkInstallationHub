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
  const [redirectAfterAuth, setRedirectAfterAuth] = useState(false);

  useEffect(() => {
    const queryErr = searchParams.get('authError');
    const ghConnected = searchParams.get('ghConnected');
    if (queryErr || ghConnected) {
      if (queryErr) setLocalError(queryErr);
      if (ghConnected) setRedirectAfterAuth(true);
      const next = new URLSearchParams(searchParams);
      next.delete('authError');
      next.delete('ghConnected');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Move smoothly to Developer Console once either GitHub or Google login completes
  useEffect(() => {
    if (redirectAfterAuth && user && (user.firebaseSignedIn || user.githubConnected)) {
      navigate('/dashboard', { replace: true });
    }
  }, [redirectAfterAuth, user, navigate]);

  const handleGoogleLogin = async () => {
    clearAuthError();
    setLocalError(null);
    setRedirectAfterAuth(true);
    const loggedIn = await loginWithGoogle();
    if (loggedIn?.firebaseSignedIn) {
      navigate('/dashboard', { replace: true });
    }
  };

  const handleGitHubOAuth = async () => {
    clearAuthError();
    setLocalError(null);
    setRedirectAfterAuth(true);
    await loginWithGitHubPopup();
  };

  const handlePatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmittingPat(true);
    try {
      const updated = await connectGitHubPat(patInput.trim());
      setPatInput('');
      if (updated.githubConnected || updated.firebaseSignedIn) {
        navigate('/dashboard', { replace: true });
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
        description="Connect your GitHub account or Google Developer account to publish Android apps on APKHub."
        canonicalPath="/login"
      />

      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Developer Sign In
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            Sign in with Google or GitHub to open the APKHub Developer Console and manage APK releases from your repositories.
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
                  : 'GitHub not yet linked — connect below or anytime from Console'}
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
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-center justify-between gap-4">
            <div className="text-sm">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                Signed in with GitHub (@{user.githubLogin})
              </div>
              <div className="text-xs text-slate-600 mt-0.5">
                Your Developer Console is ready. Google verification is only needed later if saving to Firestore.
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
            onClick={handleGitHubOAuth}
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
      </div>
    </div>
  );
}
