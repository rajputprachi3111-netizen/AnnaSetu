import { Router } from 'express';
import type { Store } from '../db/store.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import type { RealtimeHub } from '../socket.js';
import { generateOtp4, haversineMeters } from '../utils/geo.js';

export function createPickupsRouter(store: Store, hub: RealtimeHub) {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/pickups/my-pickups', requireAuth, async (req, res) => {
    try {
      const pickups = await store.getMyPickups(req.user!.id, req.user!.active_role);
      res.json({ pickups });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/pickups/:id/verify-otp', requireAuth, async (req, res) => {
    try {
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
