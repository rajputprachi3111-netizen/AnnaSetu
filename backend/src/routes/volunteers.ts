import { Router } from 'express';
import type { PgStore } from '../db/pgStore.js';
import type { Store } from '../db/store.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { isValidUuid } from '../utils/validation.js';

export function createVolunteersRouter(store: Store) {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/volunteers', requireAuth, async (req, res) => {
    try {
      const ngoOrg = await store.getPrimaryOrganization(req.user!.id, 'ngo');
      if (!ngoOrg) {
        res.json({ volunteers: [] });
        return;
      }
      const volunteers = await store.listVolunteers(ngoOrg.id);
      res.json({ volunteers });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/volunteers', requireAuth, async (req, res) => {
    try {
      const { full_name, phone, email, lat, lng } = req.body ?? {};
      if (!full_name || (!phone && !email)) {
        res.status(400).json({ error: 'full_name and either phone or email are required' });
        return;
      }
      let ngoOrg = await store.getPrimaryOrganization(req.user!.id, 'ngo');
      if (!ngoOrg) {
        ngoOrg = await store.upsertOrganization(req.user!.id, {
          org_type: 'ngo',
          name: `${req.user!.full_name} NGO`,
          is_80g_verified: true,
          address: 'Kot Kapura, Punjab',
        });
      }
      const volunteer = await store.createVolunteer(ngoOrg.id, {
        full_name: String(full_name).trim(),
        phone: phone ? String(phone).trim() : null,
        email: email ? String(email).trim() : null,
        lat: typeof lat === 'number' ? lat : undefined,
        lng: typeof lng === 'number' ? lng : undefined,
      });
      res.status(201).json({ volunteer });
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === '23505') {
        res.status(409).json({ error: 'A volunteer with this phone or email already exists' });
        return;
      }
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.patch('/volunteers/:id/status', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid volunteer ID format' });
        return;
      }
      const ngoOrg = await store.getPrimaryOrganization(req.user!.id, 'ngo');
      if (!ngoOrg) {
        res.status(403).json({ error: 'NGO organization required to update volunteer status' });
        return;
      }
      const existingList = await store.listVolunteers(ngoOrg.id);
      if (!existingList.some((v) => v.id === id)) {
        res.status(404).json({ error: 'Volunteer not found in your organization' });
        return;
      }
      const { is_online } = req.body ?? {};
      const volunteer = await store.toggleVolunteerOnline(id, Boolean(is_online));
      if (!volunteer) {
        res.status(404).json({ error: 'Volunteer not found' });
        return;
      }
      res.json({ volunteer });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.patch('/volunteers/:id/location', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid volunteer ID format' });
        return;
      }
      const { lat, lng } = req.body ?? {};
      if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        res.status(400).json({ error: 'Numeric lat and lng are required' });
        return;
      }
      if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        res.status(400).json({ error: 'lat/lng out of valid geographic range' });
        return;
      }
      const ngoOrg = await store.getPrimaryOrganization(req.user!.id, 'ngo');
      if (!ngoOrg) {
        res.status(403).json({ error: 'NGO organization required to update volunteer location' });
        return;
      }
      const existingList = await store.listVolunteers(ngoOrg.id);
      if (!existingList.some((v) => v.id === id)) {
        res.status(404).json({ error: 'Volunteer not found in your organization' });
        return;
      }
      const volunteer = await store.updateVolunteerLocation(id, lat, lng);
      res.json({ volunteer });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/volunteers/:id/pickups', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid volunteer ID format' });
        return;
      }
      const ngoOrg = await store.getPrimaryOrganization(req.user!.id, 'ngo');
      if (!ngoOrg) {
        res.status(403).json({ error: 'NGO organization required' });
        return;
      }
      const pgStore = store as PgStore;
      const pickups = await pgStore.getVolunteerPickups(id, ngoOrg.id);
      res.json({ pickups });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return router;
}
