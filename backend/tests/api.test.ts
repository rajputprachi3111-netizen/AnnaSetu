import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { createStore } from '../src/db/index.js';
import { KOT_KAPURA_CENTER, SEED_IDS } from '../src/db/seedData.js';

let baseUrl = '';
let shutdown: () => Promise<void>;

async function api<T = Record<string, unknown>>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
  };
  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

describe('Food Donation Connect API', () => {
  before(async () => {
    const store = createStore({ sqlitePath: ':memory:' });
    const appInstance = await createApp(store, { enableCron: false });
    shutdown = appInstance.shutdown;
    await new Promise<void>((resolve) => {
      appInstance.httpServer.listen(0, () => {
        const addr = appInstance.httpServer.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://localhost:${addr.port}/api`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await shutdown();
  });

  it('logs in seeded donor & NGO, switches roles, and filters Kot Kapura listings', async () => {
    const ngoLogin = await api<{ accessToken: string; user: { active_role: string } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: 'ngo@fdc.demo', password: 'demo1234' }),
    });
    assert.equal(ngoLogin.status, 200);
    assert.equal(ngoLogin.data.user.active_role, 'ngo');
    const ngoToken = ngoLogin.data.accessToken;

    const listingsRes = await api<{ listings: { id: string; title: string; distance_meters: number }[] }>(
      `/listings?lat=${KOT_KAPURA_CENTER.lat}&lng=${KOT_KAPURA_CENTER.lng}&radius_meters=5000&veg_only=true`,
      { token: ngoToken }
    );
    assert.equal(listingsRes.status, 200);
    assert.ok(listingsRes.data.listings.length >= 4);
    assert.ok(listingsRes.data.listings.some((l) => l.title.includes('Dal Makhani')));

    const bulkRes = await api<{ listings: { meals_count: number }[] }>('/listings?min_meals=35', { token: ngoToken });
    assert.ok(bulkRes.data.listings.every((l) => l.meals_count >= 35));

    // Switch role to donor and back
    const sw1 = await api<{ user: { active_role: string } }>('/users/switch-role', {
      method: 'PATCH',
      token: ngoToken,
      body: JSON.stringify({ active_role: 'donor' }),
    });
    assert.equal(sw1.data.user.active_role, 'donor');

    await api('/users/switch-role', {
      method: 'PATCH',
      token: ngoToken,
      body: JSON.stringify({ active_role: 'ngo' }),
    });
  });

  it('enforces atomic claim lock and 4-digit OTP handover verification', async () => {
    const donorLogin = await api<{ accessToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: 'donor@fdc.demo', password: 'demo1234' }),
    });
    const ngoLogin = await api<{ accessToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: 'ngo@fdc.demo', password: 'demo1234' }),
    });
    const donorToken = donorLogin.data.accessToken;
    const ngoToken = ngoLogin.data.accessToken;

    // Donor posts a new batch
    const created = await api<{ listing: { id: string; title: string } }>('/listings', {
      method: 'POST',
      token: donorToken,
      body: JSON.stringify({
        title: 'Chole Bhature & Lassi',
        meals_count: 50,
        food_category: 'veg',
        expires_in_hours: 3,
        packaging_notes: 'Packed in insulated steel drums.',
      }),
    });
    assert.equal(created.status, 201);
    const listingId = created.data.listing.id;

    // Concurrent claims: only one succeeds, second returns 409
    const [c1, c2] = await Promise.all([
      api<{ pickup: { id: string; order_code: string; handover_otp: string } }>(`/listings/${listingId}/claim`, {
        method: 'POST',
        token: ngoToken,
        body: JSON.stringify({ volunteer_id: SEED_IDS.volunteers.preet }),
      }),
      api(`/listings/${listingId}/claim`, {
        method: 'POST',
        token: ngoToken,
        body: JSON.stringify({ volunteer_id: SEED_IDS.volunteers.harpreet }),
      }),
    ]);

    const statuses = [c1.status, c2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    const pickup = c1.status === 201 ? c1.data.pickup : (c2.data as { pickup: { id: string; order_code: string; handover_otp: string } }).pickup;
    assert.match(pickup.order_code, /^FDC-\d{4}$/);
    assert.match(pickup.handover_otp, /^\d{4}$/);

    // Wrong OTP fails with 400
    const badOtp = await api(`/pickups/${pickup.id}/verify-otp`, {
      method: 'POST',
      token: donorToken,
      body: JSON.stringify({ otp: '0000' === pickup.handover_otp ? '9999' : '0000' }),
    });
    assert.equal(badOtp.status, 400);

    // Correct OTP completes handover
    const goodOtp = await api<{ pickup: { listing_status: string; completed_at: string } }>(
      `/pickups/${pickup.id}/verify-otp`,
      {
        method: 'POST',
        token: donorToken,
        body: JSON.stringify({ otp: pickup.handover_otp }),
      }
    );
    assert.equal(goodOtp.status, 200);
    assert.equal(goodOtp.data.pickup.listing_status, 'completed');
    assert.ok(goodOtp.data.pickup.completed_at);

    // Impact reflects rescued meals
    const impact = await api<{ summary: { meals_rescued: number; co2_saved_kg: number } }>('/impact/summary', {
      token: ngoToken,
    });
    assert.equal(impact.status, 200);
    assert.ok(impact.data.summary.meals_rescued >= 95);
    assert.equal(impact.data.summary.co2_saved_kg, Number((impact.data.summary.meals_rescued * 2.5).toFixed(1)));
  });
});
