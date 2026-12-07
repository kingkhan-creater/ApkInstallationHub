import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Github, Unplug } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { SeoHead } from '../../components/SeoHead.tsx';
import { UnauthorizedState } from '../../components/StateViews.tsx';

export function GitHubIntegrationScreen() {
  const { user, loading, authError, githubCallbackUrl, loginWithGitHubPopup, disconnectGitHub } = useAuth();
  const [repos, setRepos] = useState<Array<{ id: number; fullName: string; htmlUrl: string }>>([]);
  const [disconnecting, setDisconnecting] = useState(false);

  useEffect(() => {
    if (user?.githubConnected) {
      apiRequest<{ repos: Array<{ id: number; fullName: string; htmlUrl: string }> }>('/api/github/repos')
        .then((res) => setRepos(res.repos))
        .catch(() => {});
    }
  }, [user?.githubConnected]);

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await disconnectGitHub();
      setRepos([]);
    } finally {
      setDisconnecting(false);
    }
  };

  if (loading) return null;
  if (!user) return <UnauthorizedState />;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SeoHead
        title="GitHub Integration — APKHub Developer Console"
        description="Configure GitHub OAuth connection, inspect accessible repositories, and copy webhook endpoint settings."
      />

      <Link
        to="/dashboard"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Developer Console
      </Link>

      <h1 className="font-display text-2xl font-bold text-slate-900">GitHub Integration</h1>

      {authError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
          {authError}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <Github className="w-5 h-5" />
            </div>
            <div>
              <div className="font-semibold text-sm text-slate-900">
                {user.githubConnected ? `Connected as @${user.githubLogin}` : 'GitHub Not Connected'}
              </div>
              <div className="text-xs text-slate-500">
                OAuth tokens are encrypted with AES-256-GCM in HttpOnly cookies and never stored in Firestore.
              </div>
            </div>
          </div>

          {user.githubConnected ? (
            <button
              type="button"
              disabled={disconnecting}
              onClick={handleDisconnect}
              className="px-4 py-2 rounded-xl border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 inline-flex items-center gap-1.5"
            >
              <Unplug className="w-3.5 h-3.5" />
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              onClick={loginWithGitHubPopup}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              Connect GitHub
            </button>
          )}
        </div>

        {user.githubConnected && (
          <div className="pt-4 border-t border-slate-100">
            <div className="text-xs font-medium text-slate-700 mb-2 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              Accessible Repositories ({repos.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto">
              {repos.map((r) => (
                <div
                  key={r.id}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs flex items-center justify-between gap-2"
                >
                  <a
                    href={r.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-slate-800 hover:underline truncate"
                  >
                    {r.fullName}
                  </a>
                  <Link
                    to={`/dashboard/apps/new?repo=${encodeURIComponent(r.fullName)}`}
                    className="font-semibold text-emerald-700 hover:underline shrink-0"
                  >
                    Publish
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 text-xs text-slate-600">
        <h2 className="font-display font-bold text-base text-slate-900">Endpoints Reference</h2>
        <div>
          <span className="font-medium text-slate-700">OAuth Callback URL:</span>
          <code className="block font-mono bg-slate-50 border border-slate-200 rounded-lg p-2.5 mt-1 break-all">
            {githubCallbackUrl || `${window.location.origin}/auth/github/callback`}
          </code>
        </div>
        <div>
          <span className="font-medium text-slate-700">Release Webhook URL:</span>
          <code className="block font-mono bg-slate-50 border border-slate-200 rounded-lg p-2.5 mt-1 break-all">
            {window.location.origin}/api/webhooks/github
          </code>
        </div>
      </section>
    </div>
  );
}
