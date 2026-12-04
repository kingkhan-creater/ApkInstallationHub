import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { verifyFirebaseIdToken } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { developers, githubAccounts, users } from '../db/schema.ts';
import { verifySessionToken } from './crypto.ts';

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

export async function syncFirebaseUserToDb(params: {
  uid: string;
  email: string;
  name?: string;
  avatarUrl?: string;
}) {
  const shouldBeAdmin = isAdminEmail(params.email);
  const existing = await db.select().from(users).where(eq(users.uid, params.uid));
  const targetRole = existing[0]?.role === 'admin' || shouldBeAdmin ? 'admin' : existing[0]?.role || 'developer';

  const [upserted] = await db
    .insert(users)
    .values({
      uid: params.uid,
      email: params.email,
      name: params.name || params.email.split('@')[0] || 'Developer',
      avatarUrl: params.avatarUrl || '',
      role: targetRole,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: params.email,
        name: params.name || existing[0]?.name || params.email.split('@')[0] || 'Developer',
        avatarUrl: params.avatarUrl || existing[0]?.avatarUrl || '',
        role: targetRole,
        updatedAt: new Date(),
      },
    })
    .returning();

  // Ensure developer profile exists for every signed-in user
  const existingDev = await db.select().from(developers).where(eq(developers.userId, upserted.id));
  if (!existingDev[0]) {
    const baseUsername = (params.email.split('@')[0] || `dev-${upserted.id}`)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '') || `dev-${upserted.id}`;
    let candidate = baseUsername;
    const collision = await db.select().from(developers).where(eq(developers.username, candidate));
    if (collision[0]) {
      candidate = `${baseUsername}-${upserted.id}`;
    }
    await db
      .insert(developers)
      .values({
        userId: upserted.id,
        username: candidate,
        displayName: upserted.name || candidate,
        avatarUrl: upserted.avatarUrl,
      })
      .onConflictDoNothing();
  }

  return upserted;
}

async function hydrateUser(userId: number): Promise<AuthenticatedUser | null> {
  const [userRow] = await db.select().from(users).where(eq(users.id, userId));
  if (!userRow) return null;

  const [devRow] = await db.select().from(developers).where(eq(developers.userId, userRow.id));
  const [ghRow] = await db.select().from(githubAccounts).where(eq(githubAccounts.userId, userRow.id));

  return {
    id: userRow.id,
    uid: userRow.uid,
    email: userRow.email,
    name: userRow.name,
    avatarUrl: userRow.avatarUrl,
    role: userRow.role,
    isSuspended: userRow.isSuspended,
    developerId: devRow?.id ?? null,
    developerUsername: devRow?.username ?? null,
    githubConnected: Boolean(ghRow),
    githubLogin: ghRow?.githubLogin ?? null,
  };
}

async function resolveUserFromRequest(req: Request): Promise<AuthenticatedUser | null> {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
  const cookieToken =
    typeof req.cookies?.apkhub_session === 'string' ? req.cookies.apkhub_session : '';

  // 1. Check APKHub signed session token (Bearer or HttpOnly cookie)
  const candidateSessionToken = bearerToken || cookieToken;
  if (candidateSessionToken) {
    const session = verifySessionToken(candidateSessionToken);
    if (session) {
      return hydrateUser(session.userId);
    }
  }

  // 2. Check Firebase ID token if Bearer token provided
  if (bearerToken) {
    try {
      const decoded = await verifyFirebaseIdToken(bearerToken);
      const userRow = await syncFirebaseUserToDb({
        uid: decoded.uid,
        email: decoded.email || `${decoded.uid}@firebase.local`,
        name: decoded.name || '',
        avatarUrl: decoded.picture || '',
      });
      return hydrateUser(userRow.id);
    } catch {
      return null;
    }
  }

  return null;
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  try {
    const user = await resolveUserFromRequest(req);
    if (user) req.currentUser = user;
  } catch {
    // Ignore optional auth failures
  }
  next();
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const user = await resolveUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    }
    if (user.isSuspended) {
      return res.status(403).json({ error: 'This account has been suspended by an administrator.' });
    }
    req.currentUser = user;
    return next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    return res.status(401).json({ error: 'Authentication verification failed.' });
  }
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
