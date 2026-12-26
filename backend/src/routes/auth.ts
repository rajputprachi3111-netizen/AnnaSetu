import bcrypt from 'bcryptjs';
import { Router } from 'express';
import type { PgStore } from '../db/pgStore.js';
import type { Store } from '../db/store.js';
import { createAuthMiddleware, signTokens, verifyRefreshToken } from '../middleware/auth.js';
import type { UserRecord, UserRole } from '../types.js';
import { isPgErrorCode } from '../utils/validation.js';

function sanitizeUser(user: UserRecord) {
  const { password_hash: _, ...safe } = user;
  return safe;
}

export function createAuthRouter(store: Store) {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.post('/auth/register', async (req, res) => {
    try {
      const {
        full_name,
        email,
        phone,
        password,
        active_role,
        org_name,
        reg_or_fssai_no,
        is_80g_verified,
        address,
        city,
        lat,
        lng,
      } = req.body ?? {};

      if (!full_name || !password || (!email && !phone)) {
        res.status(400).json({ error: 'full_name, password, and email or phone are required' });
        return;
      }
      if (String(password).length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters' });
        return;
      }

      const contact = (email || phone).trim();
      const existing = await store.findUserByContact(contact);
      if (existing) {
        res.status(409).json({ error: 'Account already exists for this email or phone' });
        return;
      }

      const role: UserRole = active_role === 'ngo' || active_role === 'volunteer' ? active_role : 'donor';
      const password_hash = await bcrypt.hash(String(password), 10);

      const { user, organizations } = await store.createUser({
        full_name: String(full_name).trim(),
        email: email ? String(email).trim() : null,
        phone: phone ? String(phone).trim() : null,
        password_hash,
        active_role: role,
        org_name: org_name ? String(org_name).trim() : undefined,
        org_type: role === 'ngo' ? 'ngo' : 'donor',
        reg_or_fssai_no: reg_or_fssai_no ? String(reg_or_fssai_no).trim() : null,
        is_80g_verified: Boolean(is_80g_verified),
        address: address ? String(address).trim() : undefined,
        city: city ? String(city).trim() : undefined,
        lat: typeof lat === 'number' ? lat : undefined,
        lng: typeof lng === 'number' ? lng : undefined,
      });

      const tokens = signTokens(user);
      res.status(201).json({
        user: sanitizeUser(user),
        organizations,
        ...tokens,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/auth/login', async (req, res) => {
    try {
      const { contact, email, phone, password } = req.body ?? {};
      const identifier = (contact || email || phone || '').trim();
      if (!identifier || !password) {
        res.status(400).json({ error: 'Email/phone and password are required' });
        return;
      }
      const user = await store.findUserByContact(identifier);
      if (!user) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }
      const valid = await bcrypt.compare(String(password), user.password_hash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }
      const organizations = await store.getUserOrganizations(user.id);
      const tokens = signTokens(user);
      res.json({
        user: sanitizeUser(user),
        organizations,
        ...tokens,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/auth/refresh', async (req, res) => {
    try {
      const { refreshToken } = req.body ?? {};
      if (!refreshToken) {
        res.status(400).json({ error: 'refreshToken required' });
        return;
      }
      const payload = verifyRefreshToken(String(refreshToken));
      const user = await store.findUserById(payload.userId);
      if (!user) {
        res.status(401).json({ error: 'User not found' });
        return;
      }
      res.json(signTokens(user));
    } catch {
      res.status(401).json({ error: 'Invalid refresh token' });
    }
  });

  router.get('/auth/me', requireAuth, async (req, res) => {
    const organizations = await store.getUserOrganizations(req.user!.id);
    res.json({ user: sanitizeUser(req.user!), organizations });
  });

  router.post('/auth/logout', requireAuth, (_req, res) => {
    res.json({ success: true, message: 'Logged out successfully' });
  });

  router.patch('/auth/change-password', requireAuth, async (req, res) => {
    try {
      const { current_password, new_password } = req.body ?? {};
      if (!current_password || !new_password) {
        res.status(400).json({ error: 'current_password and new_password are required' });
        return;
      }
      if (String(new_password).length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters' });
        return;
      }
      const valid = await bcrypt.compare(String(current_password), req.user!.password_hash);
      if (!valid) {
        res.status(401).json({ error: 'Current password is incorrect' });
        return;
      }
      const pgStore = store as PgStore;
      const newHash = await bcrypt.hash(String(new_password), 10);
      await pgStore.updateUserPassword(req.user!.id, newHash);
      res.json({ success: true, message: 'Password updated successfully' });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/users/profile', requireAuth, async (req, res) => {
    const organizations = await store.getUserOrganizations(req.user!.id);
    res.json({ user: sanitizeUser(req.user!), organizations });
  });

  router.patch('/users/profile', requireAuth, async (req, res) => {
    try {
      const { full_name, phone, fcm_token } = req.body ?? {};
      if (full_name !== undefined && !String(full_name).trim()) {
        res.status(400).json({ error: 'full_name cannot be empty' });
        return;
      }
      const pgStore = store as PgStore;
      const updated = await pgStore.updateUserProfile(req.user!.id, {
        full_name: full_name !== undefined ? String(full_name).trim() : undefined,
        phone: phone !== undefined ? (phone ? String(phone).trim() : null) : undefined,
        fcm_token: fcm_token !== undefined ? (fcm_token ? String(fcm_token).trim() : null) : undefined,
      });
      res.json({ user: sanitizeUser(updated!) });
    } catch (err) {
      if (isPgErrorCode(err, '23505')) {
        res.status(409).json({ error: 'Phone number is already associated with another account' });
        return;
      }
      if (isPgErrorCode(err, '23514')) {
        res.status(400).json({ error: 'Account must keep either an email or phone number' });
        return;
      }
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.patch('/users/switch-role', requireAuth, async (req, res) => {
    try {
      const { active_role } = req.body ?? {};
      if (active_role !== 'donor' && active_role !== 'ngo' && active_role !== 'volunteer') {
        res.status(400).json({ error: 'active_role must be donor, ngo, or volunteer' });
        return;
      }
      const updated = await store.switchUserRole(req.user!.id, active_role);
      const organizations = await store.getUserOrganizations(req.user!.id);
      const tokens = signTokens(updated!);
      res.json({
        user: sanitizeUser(updated!),
        organizations,
        ...tokens,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.patch('/users/organization', requireAuth, async (req, res) => {
    try {
      const { org_type, name, reg_or_fssai_no, is_80g_verified, address, city, lat, lng } = req.body ?? {};
      if (!name || !address || (org_type !== 'donor' && org_type !== 'ngo')) {
        res.status(400).json({ error: 'org_type (donor|ngo), name, and address are required' });
        return;
      }
      const org = await store.upsertOrganization(req.user!.id, {
        org_type,
        name: String(name).trim(),
        reg_or_fssai_no: reg_or_fssai_no ? String(reg_or_fssai_no).trim() : null,
        is_80g_verified: Boolean(is_80g_verified),
        address: String(address).trim(),
        city: city ? String(city).trim() : undefined,
        lat: typeof lat === 'number' ? lat : undefined,
        lng: typeof lng === 'number' ? lng : undefined,
      });
      res.json({ organization: org });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return router;
}
