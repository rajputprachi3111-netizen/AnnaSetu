import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Store } from '../db/store.js';
import type { UserRecord, UserRole } from '../types.js';

const JWT_SECRET = process.env.JWT_SECRET || 'fdc-dev-secret-change-in-prod';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'fdc-dev-refresh-secret-change-in-prod';

export interface AuthPayload {
  userId: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: UserRecord;
    }
  }
}

export function signTokens(user: UserRecord): { accessToken: string; refreshToken: string } {
  const payload: AuthPayload = { userId: user.id, role: user.active_role };
  const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: '2h' });
  const refreshToken = jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: '7d' });
  return { accessToken, refreshToken };
}

export function verifyRefreshToken(token: string): AuthPayload {
  return jwt.verify(token, JWT_REFRESH_SECRET) as AuthPayload;
}

export function createAuthMiddleware(store: Store) {
  return async function requireAuth(req: Request, res: Response, next: NextFunction) {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const token = header.slice(7);
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as AuthPayload;
      const user = await store.findUserById(decoded.userId);
      if (!user) {
        res.status(401).json({ error: 'User not found' });
        return;
      }
      req.user = user;
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}
