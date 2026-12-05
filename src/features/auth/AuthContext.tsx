import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../../lib/firebase.ts';
import { apiRequest, setApiToken } from '../../lib/api.ts';
import type { AuthUser } from '../../types/apkhub.ts';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  githubOAuthConfigured: boolean;
  githubCallbackUrl: string;
  authError: string | null;
  refreshSession: () => Promise<void>;
  loginWithGoogle: () => Promise<AuthUser | null>;
  loginWithGitHubPopup: () => Promise<void>;
  connectGitHubPat: (token: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [githubOAuthConfigured, setGithubOAuthConfigured] = useState(false);
  const [githubCallbackUrl, setGithubCallbackUrl] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<{
        user: AuthUser | null;
        githubOAuthConfigured: boolean;
        githubCallbackUrl: string;
      }>('/api/auth/me');
      setUser(data.user);
      setGithubOAuthConfigured(data.githubOAuthConfigured);
      setGithubCallbackUrl(data.githubCallbackUrl);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/firebase', {
            method: 'POST',
            body: JSON.stringify({ idToken }),
          });
          setApiToken(res.token);
          if (active) setUser(res.user);
        } catch {
          // Fall back to existing cookie session check
          await refreshSession();
        } finally {
          if (active) setLoading(false);
        }
      } else {
        await refreshSession();
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [refreshSession]);

  // Listen for OAuth popup completion via postMessage and BroadcastChannel
  useEffect(() => {
    const applyOAuthMessage = (data: { type?: string; token?: string | null; error?: string | null } | null) => {
      if (!data) return;
      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        if (typeof data.token === 'string' && data.token) {
          setApiToken(data.token);
        }
        setAuthError(null);
        refreshSession();
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        setAuthError(data.error || "We couldn't connect your GitHub account. Please try again.");
      }
    };

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      const isAllowed =
        origin === window.location.origin ||
        origin.endsWith('.run.app') ||
        origin.endsWith('.vercel.app') ||
        origin.includes('localhost');
      if (!isAllowed) {
        return;
      }
      applyOAuthMessage(event.data);
    };

    window.addEventListener('message', handleMessage);
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('apkhub_oauth');
      channel.onmessage = (event) => applyOAuthMessage(event.data);
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      if (channel) channel.close();
    };
  }, [refreshSession]);

  const loginWithGoogle = useCallback(async (): Promise<AuthUser | null> => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      setApiToken(res.token);
      setUser(res.user);
      return res.user;
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Add "${window.location.hostname}" to Firebase Console -> Authentication -> Settings -> Authorized domains to enable Google Sign-In.`
        );
        return null;
      }
      const message = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(message);
      return null;
    }
  }, []);

  const loginWithGitHubPopup = useCallback(async () => {
    setAuthError(null);
    try {
      const res = await apiRequest<{
        configured: boolean;
        url?: string;
        callbackUrl?: string;
        message?: string;
      }>('/api/auth/github/url');

      if (!res.configured || !res.url) {
        setAuthError(
          res.message ||
            'GitHub OAuth Client ID and Secret are not configured yet. Connect with a GitHub Personal Access Token or Google Sign-In below.'
        );
        return;
      }

      const isEmbeddedIframe = window.self !== window.top;
      if (!isEmbeddedIframe) {
        // Full-tab OAuth redirect avoids cross-origin popup COOP issues and extra browser windows
        window.location.assign(res.url);
        return;
      }

      const popup = window.open(res.url, 'apkhub_github_oauth', 'width=620,height=720');
      if (!popup) {
        setAuthError('Popup was blocked by your browser. Please allow popups and try again.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "We couldn't connect your GitHub account. Please try again.");
    }
  }, []);

  const connectGitHubPat = useCallback(async (token: string): Promise<AuthUser> => {
    setAuthError(null);
    const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/github/pat', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
    setApiToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    setApiToken(null);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network logout error
    }
    try {
      await signOut(auth);
    } catch {
      // Ignore firebase signout if not signed into firebase
    }
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        githubOAuthConfigured,
        githubCallbackUrl,
        authError,
        refreshSession,
        loginWithGoogle,
        loginWithGitHubPopup,
        connectGitHubPat,
        logout,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
