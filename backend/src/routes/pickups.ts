import { Router } from 'express';
import type { PgStore } from '../db/pgStore.js';
import type { Store } from '../db/store.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import type { RealtimeHub } from '../socket.js';
import { generateOtp4, haversineMeters } from '../utils/geo.js';
import { isValidUuid } from '../utils/validation.js';

export function createPickupsRouter(store: Store, hub: RealtimeHub) {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  async function assertPickupAccess(pickupId: string, userId: string): Promise<'ok' | 'not_found' | 'forbidden'> {
    const pickup = await store.getPickupById(pickupId);
    if (!pickup) return 'not_found';
    const orgs = await store.getUserOrganizations(userId);
    const orgIds = new Set(orgs.map((o) => o.id));
    if (orgIds.has(pickup.donor_org_id) || orgIds.has(pickup.ngo_org_id)) return 'ok';
    return 'forbidden';
  }

  router.get('/pickups/my-pickups', requireAuth, async (req, res) => {
    try {
      const pickups = await store.getMyPickups(req.user!.id, req.user!.active_role);
      res.json({ pickups });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/pickups/:id', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid pickup ID format' });
        return;
      }
      const access = await assertPickupAccess(id, req.user!.id);
      if (access === 'not_found') {
        res.status(404).json({ error: 'Pickup not found' });
        return;
      }
      if (access === 'forbidden') {
        res.status(403).json({ error: 'Not authorized to view this pickup' });
        return;
      }
      const pickup = await store.getPickupById(id);
      res.json({ pickup });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.patch('/pickups/:id/assign-volunteer', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid pickup ID format' });
        return;
      }
      const ngoOrg = await store.getPrimaryOrganization(req.user!.id, 'ngo');
      if (!ngoOrg) {
        res.status(403).json({ error: 'NGO organization required to assign volunteers' });
        return;
      }
      const { volunteer_id } = req.body ?? {};
      if (volunteer_id && !isValidUuid(String(volunteer_id))) {
        res.status(400).json({ error: 'Invalid volunteer_id format' });
        return;
      }
      const pgStore = store as PgStore;
      const pickup = await pgStore.assignVolunteerToPickup(
        id,
        ngoOrg.id,
        volunteer_id ? String(volunteer_id) : null
      );
      hub.emitPickupStatusChanged({
        pickup_id: pickup.id,
        listing_id: pickup.listing_id,
        status: pickup.listing_status,
        pickup,
      });
      res.json({ pickup });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  router.post('/pickups/:id/verify-otp', requireAuth, async (req, res) => {
    try {
      const access = await assertPickupAccess(String(req.params.id), req.user!.id);
      if (access === 'not_found') {
        res.status(404).json({ error: 'Pickup not found' });
        return;
      }
      if (access === 'forbidden') {
        res.status(403).json({ error: 'Not authorized to verify this pickup' });
        return;
      }
      const { otp } = req.body ?? {};
      if (!otp || !/^\d{4}$/.test(String(otp).trim())) {
        res.status(400).json({ error: 'Please enter a valid 4-digit OTP' });
        return;
      }
      const pickup = await store.verifyPickupOtp(String(req.params.id), String(otp));
      hub.emitPickupStatusChanged({
        pickup_id: pickup.id,
        listing_id: pickup.listing_id,
        status: 'completed',
        pickup,
      });
      res.json({ pickup });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  router.post('/pickups/:id/resend-otp', requireAuth, async (req, res) => {
    try {
      const access = await assertPickupAccess(String(req.params.id), req.user!.id);
      if (access === 'not_found') {
        res.status(404).json({ error: 'Pickup not found' });
        return;
      }
      if (access === 'forbidden') {
        res.status(403).json({ error: 'Not authorized to update this pickup OTP' });
        return;
      }
      const otp = generateOtp4();
      const otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      const pickup = await store.resendPickupOtp(String(req.params.id), otp, otpExpiresAt);
      hub.emitPickupStatusChanged({
        pickup_id: pickup.id,
        listing_id: pickup.listing_id,
        status: pickup.listing_status,
        pickup,
      });
      res.json({ pickup });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  router.post('/pickups/:id/status', requireAuth, async (req, res) => {
    try {
      const access = await assertPickupAccess(String(req.params.id), req.user!.id);
      if (access === 'not_found') {
        res.status(404).json({ error: 'Pickup not found' });
        return;
      }
      if (access === 'forbidden') {
        res.status(403).json({ error: 'Not authorized to update this pickup status' });
        return;
      }
      const { status } = req.body ?? {};
      if (status !== 'en_route' && status !== 'arrived') {
        res.status(400).json({ error: 'status must be en_route or arrived' });
        return;
      }
      const pickup = await store.updatePickupStatus(String(req.params.id), status);
      hub.emitPickupStatusChanged({
        pickup_id: pickup.id,
        listing_id: pickup.listing_id,
        status,
        pickup,
      });
      res.json({ pickup });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  router.post('/pickups/:id/simulate-move', requireAuth, async (req, res) => {
    try {
      const access = await assertPickupAccess(String(req.params.id), req.user!.id);
      if (access === 'not_found') {
        res.status(404).json({ error: 'Pickup not found' });
        return;
      }
      if (access === 'forbidden') {
        res.status(403).json({ error: 'Not authorized for this pickup' });
        return;
      }
      const pickup = await store.getPickupById(String(req.params.id));
      if (!pickup || !pickup.volunteer_id) {
        res.status(404).json({ error: 'Pickup with assigned volunteer not found' });
        return;
      }
      const curLat = pickup.volunteer_lat ?? 30.5804;
      const curLng = pickup.volunteer_lng ?? 74.8212;
      const stepLat = curLat + (pickup.listing_lat - curLat) * 0.35;
      const stepLng = curLng + (pickup.listing_lng - curLng) * 0.35;
      await store.updateVolunteerLocation(pickup.volunteer_id, stepLat, stepLng);

      const dist = haversineMeters(stepLat, stepLng, pickup.listing_lat, pickup.listing_lng);
      const etaMins = dist < 50 ? 0 : Math.max(1, Math.round(dist / 250));

      hub.emitVolunteerLocation({
        pickup_id: pickup.id,
        lat: stepLat,
        lng: stepLng,
        eta_mins: etaMins,
      });
      if (dist < 50 && pickup.listing_status !== 'arrived' && pickup.listing_status !== 'completed') {
        const updated = await store.updatePickupStatus(pickup.id, 'arrived');
        hub.emitPickupStatusChanged({
          pickup_id: pickup.id,
          listing_id: pickup.listing_id,
          status: 'arrived',
          pickup: updated,
        });
      }

      res.json({ lat: stepLat, lng: stepLng, eta_mins: etaMins, distance_meters: Math.round(dist) });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return router;
}
