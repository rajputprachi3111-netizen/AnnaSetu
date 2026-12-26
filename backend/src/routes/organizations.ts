import { Router } from 'express';
import type { PgStore } from '../db/pgStore.js';
import type { Store } from '../db/store.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import type { OrgType } from '../types.js';
import { isValidUuid } from '../utils/validation.js';

export function createOrganizationsRouter(store: Store) {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);
  const pgStore = store as PgStore;

  const parseOptNum = (v: unknown): number | undefined => {
    if (v === undefined || v === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };

  router.get('/organizations', requireAuth, async (req, res) => {
    try {
      const { org_type, city, search, lat, lng, radius_meters } = req.query;
      const validType: OrgType | undefined =
        org_type === 'donor' || org_type === 'ngo' ? org_type : undefined;

      const organizations = await pgStore.listOrganizations({
        org_type: validType,
        city: typeof city === 'string' ? city : undefined,
        search: typeof search === 'string' ? search : undefined,
        lat: parseOptNum(lat),
        lng: parseOptNum(lng),
        radius_meters: parseOptNum(radius_meters),
      });
      res.json({ organizations });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/organizations/:id', requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid organization ID format' });
        return;
      }
      const organization = await pgStore.getOrganizationById(id);
      if (!organization) {
        res.status(404).json({ error: 'Organization not found' });
        return;
      }
      res.json({ organization });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return router;
}
