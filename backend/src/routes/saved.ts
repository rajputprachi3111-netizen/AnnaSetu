import { Router } from 'express';
import type { Store } from '../db/store.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createSavedRouter(store: Store) {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/saved', requireAuth, async (req, res) => {
    try {
      const data = await store.getSavedItems(req.user!.id);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/saved/toggle', requireAuth, async (req, res) => {
    try {
      const { listing_id, favorited_donor_org_id } = req.body ?? {};
      const result = await store.toggleSavedItem(req.user!.id, {
        listing_id: listing_id ? String(listing_id) : undefined,
        favorited_donor_org_id: favorited_donor_org_id ? String(favorited_donor_org_id) : undefined,
      });
      res.json(result);
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  return router;
}
