import { Router } from 'express';
import type { PgStore } from '../db/pgStore.js';
import type { Store } from '../db/store.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import type { RealtimeHub } from '../socket.js';
import type { ListingStatus } from '../types.js';
import { generateOrderCode, generateOtp4 } from '../utils/geo.js';
import { isValidUuid } from '../utils/validation.js';

export function createListingsRouter(store: Store, hub: RealtimeHub) {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/listings', requireAuth, async (req, res) => {
    try {
      const {
        lat,
        lng,
        radius_meters,
        veg_only,
        expiring_within_mins,
        min_meals,
        search,
        mine,
        status,
      } = req.query;

      let donorOrgId: string | undefined;
      if (mine === 'true') {
        const donorOrg = await store.getPrimaryOrganization(req.user!.id, 'donor');
        if (!donorOrg) {
          res.json({ listings: [] });
          return;
        }
        donorOrgId = donorOrg.id;
      }

      const parseOptNum = (v: unknown): number | undefined => {
        if (v === undefined || v === '') return undefined;
        const n = Number(v);
        return Number.isFinite(n) ? n : undefined;
      };

      const listings = await store.listListings({
        lat: parseOptNum(lat),
        lng: parseOptNum(lng),
        radius_meters: parseOptNum(radius_meters),
        veg_only: veg_only === 'true',
        expiring_within_mins: parseOptNum(expiring_within_mins),
        min_meals: parseOptNum(min_meals),
        search: typeof search === 'string' ? search : undefined,
        donor_org_id: donorOrgId,
        status: typeof status === 'string' ? (status as ListingStatus | 'all') : undefined,
        user_id: req.user!.id,
      });
      res.json({ listings });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/listings', requireAuth, async (req, res) => {
    try {
      const {
        title,
        meals_count,
        food_category,
        packaging_notes,
        image_url,
        pickup_address,
        lat,
        lng,
        expires_in_hours,
        expires_at,
      } = req.body ?? {};

      if (!title || !meals_count || Number(meals_count) <= 0) {
        res.status(400).json({ error: 'title and positive meals_count are required' });
        return;
      }

      let donorOrg = await store.getPrimaryOrganization(req.user!.id, 'donor');
      if (!donorOrg) {
        donorOrg = await store.upsertOrganization(req.user!.id, {
          org_type: 'donor',
          name: req.user!.full_name,
          address: pickup_address || 'Kot Kapura, Punjab',
        });
      }

      const hours = Number(expires_in_hours) > 0 ? Number(expires_in_hours) : 3;
      const resolvedExpiresAt = expires_at
        ? new Date(String(expires_at)).toISOString()
        : new Date(Date.now() + hours * 3600 * 1000).toISOString();

      const listing = await store.createListing({
        donor_org_id: donorOrg.id,
        title: String(title).trim(),
        meals_count: Number(meals_count),
        food_category: food_category === 'non_veg' ? 'non_veg' : 'veg',
        packaging_notes: packaging_notes ? String(packaging_notes).trim() : '',
        image_url: image_url ? String(image_url) : null,
        pickup_address: pickup_address ? String(pickup_address).trim() : donorOrg.address,
        lat: typeof lat === 'number' ? lat : donorOrg.lat,
        lng: typeof lng === 'number' ? lng : donorOrg.lng,
        expires_at: resolvedExpiresAt,
      });

      hub.emitListingNew(listing);
      res.status(201).json({ listing });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/listings/:id', requireAuth, async (req, res) => {
    const id = String(req.params.id);
    if (!isValidUuid(id)) {
      res.status(400).json({ error: 'Invalid listing ID format' });
      return;
    }
    const listing = await store.getListingById(id, req.user!.id);
    if (!listing) {
      res.status(404).json({ error: 'Listing not found' });
      return;
    }
    res.json({ listing });
  });

  router.patch('/listings/:id', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid listing ID format' });
        return;
      }
      const donorOrg = await store.getPrimaryOrganization(req.user!.id, 'donor');
      if (!donorOrg) {
        res.status(403).json({ error: 'Donor organization required to update listings' });
        return;
      }
      const { title, meals_count, food_category, packaging_notes, pickup_address, expires_at, status } =
        req.body ?? {};
      if (meals_count !== undefined && (!Number.isFinite(Number(meals_count)) || Number(meals_count) <= 0)) {
        res.status(400).json({ error: 'meals_count must be a positive number' });
        return;
      }
      if (status !== undefined && status !== 'available' && status !== 'cancelled') {
        res.status(400).json({ error: 'status must be available or cancelled' });
        return;
      }
      const pgStore = store as PgStore;
      const updated = await pgStore.updateListing(id, donorOrg.id, {
        title: title !== undefined ? String(title).trim() : undefined,
        meals_count: meals_count !== undefined ? Number(meals_count) : undefined,
        food_category:
          food_category === 'veg' || food_category === 'non_veg' ? food_category : undefined,
        packaging_notes: packaging_notes !== undefined ? String(packaging_notes).trim() : undefined,
        pickup_address: pickup_address !== undefined ? String(pickup_address).trim() : undefined,
        expires_at: expires_at !== undefined ? new Date(String(expires_at)).toISOString() : undefined,
        status,
      });
      if (!updated) {
        res.status(404).json({ error: 'Listing not found, not owned by you, or already claimed' });
        return;
      }
      res.json({ listing: updated });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.delete('/listings/:id', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid listing ID format' });
        return;
      }
      const donorOrg = await store.getPrimaryOrganization(req.user!.id, 'donor');
      if (!donorOrg) {
        res.status(403).json({ error: 'Donor organization required to delete listings' });
        return;
      }
      const pgStore = store as PgStore;
      const result = await pgStore.deleteListing(id, donorOrg.id);
      if (result === 'not_found') {
        res.status(404).json({ error: 'Listing not found or not owned by you' });
        return;
      }
      if (result === 'conflict') {
        res.status(409).json({ error: 'Cannot delete a listing that is currently claimed or completed' });
        return;
      }
      res.json({ success: true, message: 'Listing deleted' });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/listings/:id/claim', requireAuth, async (req, res) => {
    try {
      const { volunteer_id } = req.body ?? {};
      let ngoOrg = await store.getPrimaryOrganization(req.user!.id, 'ngo');
      if (!ngoOrg) {
        ngoOrg = await store.upsertOrganization(req.user!.id, {
          org_type: 'ngo',
          name: `${req.user!.full_name} NGO`,
          is_80g_verified: true,
          address: 'Kot Kapura, Punjab',
        });
      }

      const orderCode = generateOrderCode();
      const otp = generateOtp4();
      const otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

      const result = await store.claimListing(
        String(req.params.id),
        ngoOrg.id,
        volunteer_id ? String(volunteer_id) : null,
        orderCode,
        otp,
        otpExpiresAt
      );

      hub.emitListingClaimed({
        listing_id: result.listing.id,
        pickup_id: result.pickup.id,
        order_code: result.pickup.order_code,
      });
      hub.emitPickupStatusChanged({
        pickup_id: result.pickup.id,
        listing_id: result.listing.id,
        status: result.listing.status,
        pickup: result.pickup,
      });

      res.status(201).json(result);
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  return router;
}
