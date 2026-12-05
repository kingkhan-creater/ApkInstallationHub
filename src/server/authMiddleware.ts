import type { Request, Response, NextFunction } from 'express';
import { verifyFirebaseIdToken } from '../lib/firebase-admin.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  avatarUrl: string;
  role: string;
  isSuspended: boolean;
  developerId: number | null;
  developerUsername: string | null;
  githubConnected: boolean;
  githubLogin: string | null;
}

export interface AuthRequest extends Request {
  currentUser?: AuthenticatedUser;
}

const DEFAULT_ADMIN_EMAILS = ['king.khan648k@gmail.com'];

export function isAdminEmail(email: string): boolean {
  const configured = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const all = new Set([...DEFAULT_ADMIN_EMAILS, ...configured]);
  return all.has(email.trim().toLowerCase());
}

export async function optionalFirebaseAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
    if (bearerToken) {
      const decoded = await verifyFirebaseIdToken(bearerToken);
      const email = decoded.email || `${decoded.uid}@firebase.local`;
      req.currentUser = {
        id: 0,
        uid: decoded.uid,
        email,
        name: decoded.name || email.split('@')[0] || 'Developer',
        avatarUrl: decoded.picture || '',
        role: isAdminEmail(email) ? 'admin' : 'developer',
        isSuspended: false,
        developerId: null,
        developerUsername: null,
        githubConnected: false,
        githubLogin: null,
      };
    }
  } catch {
    // Ignore optional auth failures
  }
  next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.currentUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.currentUser.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  return next();
}
