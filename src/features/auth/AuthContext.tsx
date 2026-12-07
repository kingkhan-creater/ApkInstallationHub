import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  GithubAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, githubAuthProvider, googleAuthProvider } from '../../lib/firebase.ts';
import { apiRequest, setGitHubSealedToken } from '../../lib/api.ts';
import {
  linkGitHubToDeveloperProfile,
  syncFirebaseUserToFirestore,
  unlinkGitHubFromDeveloperProfile,
  type GitHubSessionSummary,
} from '../../lib/firestoreStore.ts';
import type { AuthUser } from '../../types/apkhub.ts';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  authReady: boolean;
  githubOAuthConfigured: boolean;
  githubCallbackUrl: string;
  authError: string | null;
  refreshSession: () => Promise<void>;
  loginWithGoogle: () => Promise<AuthUser | null>;
  loginWithGitHubPopup: () => Promise<void>;
  connectGitHubPat: (token: string) => Promise<AuthUser>;
  disconnectGitHub: () => Promise<void>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const EMPTY_GITHUB: GitHubSessionSummary = {
  connected: false,
  login: null,
  avatarUrl: null,
  profileUrl: null,
  name: null,
  bio: null,
};

function buildGitHubOnlyUser(gh: GitHubSessionSummary): AuthUser {
  return {
    uid: `github:${gh.login || 'pending'}`,
    email: '',
    name: gh.name || gh.login || 'GitHub Developer',
    avatarUrl: gh.avatarUrl || '',
    role: 'developer',
    isSuspended: false,
    developerUsername: gh.login,
    githubConnected: true,
    githubLogin: gh.login,
    githubAvatarUrl: gh.avatarUrl,
    githubProfileUrl: gh.profileUrl,
    firebaseSignedIn: false,
  };
}

function formatAuthError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const raw = err.message.trim();
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error && /Missing or insufficient permissions/i.test(parsed.error)) {
        return 'Unable to verify Firestore profile permissions. Please click Continue with Google Account once more.';
      }
      if (parsed.error) return parsed.error;
    } catch {
      // Fall back below
    }
  }
  return raw || fallback;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [githubOAuthConfigured, setGithubOAuthConfigured] = useState(false);
  const [githubCallbackUrl, setGithubCallbackUrl] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const fetchStatelessGitHubStatus = useCallback(async (): Promise<GitHubSessionSummary> => {
    try {
      const data = await apiRequest<{
        github: GitHubSessionSummary;
        githubOAuthConfigured: boolean;
        githubCallbackUrl: string;
      }>('/api/auth/me');
      setGithubOAuthConfigured(Boolean(data.githubOAuthConfigured));
      setGithubCallbackUrl(data.githubCallbackUrl || '');
      return data.github || EMPTY_GITHUB;
    } catch {
      return EMPTY_GITHUB;
    }
  }, []);

  const hydrateSession = useCallback(
    async (fbUser: FirebaseUser | null) => {
      const gh = await fetchStatelessGitHubStatus();
      if (fbUser) {
        if (!fbUser.emailVerified) {
          if (gh.connected && gh.login) {
            setUser(buildGitHubOnlyUser(gh));
            setAuthError(null);
          } else {
            const screenName =
              (fbUser as { reloadUserInfo?: { screenName?: string } }).reloadUserInfo?.screenName || null;
            if (screenName) {
              setUser(
                buildGitHubOnlyUser({
                  connected: true,
                  login: screenName,
                  avatarUrl: fbUser.photoURL || null,
                  profileUrl: `https://github.com/${screenName}`,
                  name: fbUser.displayName || screenName,
                  bio: null,
                })
              );
            } else {
              setUser(null);
            }
          }
          setLoading(false);
          return;
        }
        try {
          const synced = await syncFirebaseUserToFirestore(fbUser, gh);
          setUser(synced);
          setAuthError(null);
        } catch (err) {
          console.error('Firestore profile sync failed:', err);
          setAuthError(formatAuthError(err, 'Unable to sync your profile with Firestore.'));
          setUser(gh.connected ? buildGitHubOnlyUser(gh) : null);
        }
      } else if (gh.connected && gh.login) {
        setUser(buildGitHubOnlyUser(gh));
      } else {
        setUser(null);
      }
      setLoading(false);
    },
    [fetchStatelessGitHubStatus]
  );

  const refreshSession = useCallback(async () => {
    await hydrateSession(auth.currentUser ?? firebaseUser);
  }, [firebaseUser, hydrateSession]);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      setFirebaseUser(fbUser);
      setAuthReady(true);
      await hydrateSession(fbUser);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [hydrateSession]);

  // Listen for OAuth popup completion via postMessage and BroadcastChannel
  useEffect(() => {
    const applyOAuthMessage = (
      data: { type?: string; sealedToken?: string | null; error?: string | null } | null
    ) => {
      if (!data) return;
      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        if (typeof data.sealedToken === 'string' && data.sealedToken) {
          setGitHubSealedToken(data.sealedToken);
        }
        setAuthError(null);
        void refreshSession();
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
      if (!isAllowed) return;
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
      setFirebaseUser(cred.user);
      const gh = await fetchStatelessGitHubStatus();
      const synced = await syncFirebaseUserToFirestore(cred.user, gh);
      setUser(synced);
      setAuthError(null);
      return synced;
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Add "${window.location.hostname}" to Firebase Console -> Authentication -> Settings -> Authorized domains to enable Google Sign-In.`
        );
        return null;
      }
      if (code === 'auth/popup-closed-by-user') {
        return null;
      }
      setAuthError(formatAuthError(err, 'Google Sign-In failed.'));
      return null;
    }
  }, [fetchStatelessGitHubStatus]);

  const sealGitHubAccessToken = useCallback(async (accessToken: string): Promise<GitHubSessionSummary | null> => {
    const res = await apiRequest<{ sealedToken: string; github: GitHubSessionSummary }>('/api/auth/github/pat', {
      method: 'POST',
      body: JSON.stringify({ token: accessToken }),
    });
    if (res.sealedToken) {
      setGitHubSealedToken(res.sealedToken);
    }
    return res.github || null;
  }, []);

  const fallbackServerGitHubOAuth = useCallback(async () => {
    const res = await apiRequest<{
      configured: boolean;
      url?: string;
      callbackUrl?: string;
      message?: string;
    }>('/api/auth/github/url');

    if (!res.configured || !res.url) {
      setAuthError(
        res.message ||
          'GitHub OAuth is not configured yet. You can connect with a GitHub Personal Access Token or Google Sign-In below.'
      );
      return;
    }

    const isEmbeddedIframe = window.self !== window.top;
    if (!isEmbeddedIframe) {
      window.location.assign(res.url);
      return;
    }

    const popup = window.open(res.url, 'apkhub_github_oauth', 'width=620,height=720');
    if (!popup) {
      setAuthError('Popup was blocked by your browser. Please allow popups and try again.');
    }
  }, []);

  const loginWithGitHubPopup = useCallback(async () => {
    setAuthError(null);
    const currentFb = auth.currentUser;
    const alreadyLinkedGitHub = Boolean(
      currentFb?.providerData?.some((p) => p.providerId === 'github.com')
    );

    try {
      const cred =
        currentFb && !alreadyLinkedGitHub
          ? await linkWithPopup(currentFb, githubAuthProvider)
          : await signInWithPopup(auth, githubAuthProvider);

      setFirebaseUser(cred.user);
      const oauthCred = GithubAuthProvider.credentialFromResult(cred);
      let gh: GitHubSessionSummary = EMPTY_GITHUB;
      if (oauthCred?.accessToken) {
        try {
          const sealed = await sealGitHubAccessToken(oauthCred.accessToken);
          if (sealed) gh = sealed;
        } catch (sealErr) {
          console.error('Failed to seal GitHub OAuth token:', sealErr);
        }
      }
      if (!gh.connected) {
        gh = await fetchStatelessGitHubStatus();
      }

      if (cred.user.emailVerified) {
        const synced = await syncFirebaseUserToFirestore(cred.user, gh);
        setUser(synced);
        setAuthError(null);
      } else if (gh.connected) {
        setUser(buildGitHubOnlyUser(gh));
        setAuthError(null);
      } else {
        await hydrateSession(cred.user);
      }
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }

      // If GitHub OAuth returned an access token even though Firebase email/credential already belongs to a Google user,
      // seal the GitHub token so repositories connect immediately without failing.
      const recoveredCred = GithubAuthProvider.credentialFromError(err as never);
      if (recoveredCred?.accessToken) {
        try {
          const gh = await sealGitHubAccessToken(recoveredCred.accessToken);
          if (gh?.connected) {
            if (auth.currentUser && auth.currentUser.emailVerified) {
              await linkGitHubToDeveloperProfile(auth.currentUser.uid, gh);
              const synced = await syncFirebaseUserToFirestore(auth.currentUser, gh);
              setUser(synced);
              setAuthError(null);
              return;
            }
            setUser(buildGitHubOnlyUser(gh));
            setAuthError(
              code === 'auth/account-exists-with-different-credential'
                ? 'Your GitHub repositories are now connected! Click Continue with Google Account to link Firestore under the same email.'
                : null
            );
            return;
          }
        } catch {
          // Continue to standard error/fallback handling below
        }
      }

      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Add "${window.location.hostname}" to Firebase Console -> Authentication -> Settings -> Authorized domains to enable GitHub Sign-In.`
        );
        return;
      }

      if (code === 'auth/operation-not-allowed' || code === 'auth/provider-already-linked') {
        await fallbackServerGitHubOAuth();
        return;
      }

      if (code === 'auth/account-exists-with-different-credential') {
        setAuthError(
          'This email is already registered with Google. Click Continue with Google Account first, then connect GitHub from your Console.'
        );
        return;
      }

      setAuthError(formatAuthError(err, "We couldn't connect your GitHub account. Please try again."));
    }
  }, [fallbackServerGitHubOAuth, fetchStatelessGitHubStatus, hydrateSession, sealGitHubAccessToken]);

  const connectGitHubPat = useCallback(async (token: string): Promise<AuthUser> => {
    setAuthError(null);
    const res = await apiRequest<{ sealedToken: string; github: GitHubSessionSummary }>('/api/auth/github/pat', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
    if (res.sealedToken) {
      setGitHubSealedToken(res.sealedToken);
    }

    const activeFbUser = auth.currentUser;
    if (activeFbUser && activeFbUser.emailVerified) {
      const synced = await syncFirebaseUserToFirestore(activeFbUser, res.github);
      setUser(synced);
      return synced;
    }

    const ghOnly = buildGitHubOnlyUser(res.github);
    setUser(ghOnly);
    return ghOnly;
  }, []);

  const disconnectGitHub = useCallback(async () => {
    setGitHubSealedToken(null);
    try {
      await apiRequest('/api/auth/github/disconnect', { method: 'POST' });
    } catch {
      // Ignore network errors
    }
    const activeFbUser = auth.currentUser;
    if (activeFbUser && activeFbUser.emailVerified) {
      try {
        await unlinkGitHubFromDeveloperProfile(activeFbUser.uid);
      } catch {
        // Developer profile doc may not exist yet; sync below handles creation
      }
      const synced = await syncFirebaseUserToFirestore(activeFbUser, EMPTY_GITHUB);
      setUser(synced);
    } else {
      setUser(null);
    }
  }, []);

  const logout = useCallback(async () => {
    setGitHubSealedToken(null);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors
    }
    try {
      await signOut(auth);
    } catch {
      // Ignore Firebase sign-out errors
    }
    setFirebaseUser(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authReady,
        githubOAuthConfigured,
        githubCallbackUrl,
        authError,
        refreshSession,
        loginWithGoogle,
        loginWithGitHubPopup,
        connectGitHubPat,
        disconnectGitHub,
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
