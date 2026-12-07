import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/authCrypto.ts';
import { db } from '../db/index.ts';
import { notificationPreferences, profiles, userEntitlements } from '../db/schema.ts';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  displayName?: string | null;
  provider: 'firebase' | 'password';
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

export async function ensureUserBaselineRecords(
  uid: string,
  email: string,
  displayName?: string | null,
) {
  await db
    .insert(profiles)
    .values({
      uid,
      email,
      displayName: displayName ?? null,
    })
    .onConflictDoNothing({ target: profiles.uid });

  await db
    .insert(notificationPreferences)
    .values({
      userId: uid,
    })
    .onConflictDoNothing({ target: notificationPreferences.userId });

  await db
    .insert(userEntitlements)
    .values({
      userId: uid,
      plan: 'free',
      status: 'active',
      provider: 'none',
    })
    .onConflictDoNothing({ target: userEntitlements.userId });
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication token is missing.' });
  }

  try {
    if (token.startsWith('bb_')) {
      const payload = verifySessionToken(token);
      if (!payload) {
        return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      }
      await ensureUserBaselineRecords(payload.uid, payload.email);
      req.user = {
        uid: payload.uid,
        email: payload.email,
        provider: 'password',
      };
      return next();
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email ?? `${decoded.uid}@firebase.local`;
    await ensureUserBaselineRecords(decoded.uid, email, decoded.name ?? null);
    req.user = {
      uid: decoded.uid,
      email,
      displayName: decoded.name ?? null,
      provider: 'firebase',
    };
    return next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};
