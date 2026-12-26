import 'dotenv/config';
import assert from 'node:assert/strict';
import { createApp } from './src/app.js';
import { createStore } from './src/db/index.js';
import { SEED_IDS } from './src/db/seedData.js';

async function req<T = Record<string, unknown>>(
  baseUrl: string,
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

async function main() {
  const store = createStore();
  const { httpServer, shutdown } = await createApp(store, { enableCron: false });

  try {
    const baseUrl = await new Promise<string>((resolve) => {
      httpServer.listen(0, () => {
        const addr = httpServer.address();
        assert(addr && typeof addr === 'object');
        resolve(`http://localhost:${addr.port}/api`);
      });
    });

    const donor = await req<{ accessToken: string }>(baseUrl, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: 'donor@fdc.demo', password: 'demo1234' }),
    });
    const ngo = await req<{ accessToken: string }>(baseUrl, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: 'ngo@fdc.demo', password: 'demo1234' }),
    });
    assert.equal(donor.status, 200);
    assert.equal(ngo.status, 200);

    const created = await req<{ listing: { id: string } }>(baseUrl, '/listings', {
      method: 'POST',
      token: donor.data.accessToken,
      body: JSON.stringify({
        title: 'Claim Lock Stress Test Batch',
        meals_count: 40,
        food_category: 'veg',
        expires_in_hours: 3,
        packaging_notes: 'Steel containers at Gate 3',
      }),
    });
    assert.equal(created.status, 201);
    const listingId = created.data.listing.id;

    // Fire 5 concurrent claim attempts; exactly 1 must win
    const attempts = await Promise.all(
      [
        SEED_IDS.volunteers.raman,
        SEED_IDS.volunteers.preet,
        SEED_IDS.volunteers.harpreet,
        SEED_IDS.volunteers.raman,
        SEED_IDS.volunteers.preet,
      ].map((volunteer_id) =>
        req<{ pickup?: { id: string; order_code: string; handover_otp: string }; error?: string }>(
          baseUrl,
          `/listings/${listingId}/claim`,
          {
            method: 'POST',
            token: ngo.data.accessToken,
            body: JSON.stringify({ volunteer_id }),
          }
        )
      )
    );

    const winners = attempts.filter((a) => a.status === 201);
    const conflicts = attempts.filter((a) => a.status === 409);
    assert.equal(winners.length, 1, `Expected 1 winner, got ${winners.length}`);
    assert.equal(conflicts.length, 4, `Expected 4 conflicts, got ${conflicts.length}`);

    const pickup = winners[0].data.pickup!;
    assert.match(pickup.order_code, /^FDC-\d{4}$/);
    assert.match(pickup.handover_otp, /^\d{4}$/);

    const badOtp = await req(baseUrl, `/pickups/${pickup.id}/verify-otp`, {
      method: 'POST',
      token: donor.data.accessToken,
      body: JSON.stringify({ otp: pickup.handover_otp === '0000' ? '9999' : '0000' }),
    });
    assert.equal(badOtp.status, 400);

    const goodOtp = await req<{ pickup: { listing_status: string } }>(
      baseUrl,
      `/pickups/${pickup.id}/verify-otp`,
      {
        method: 'POST',
        token: donor.data.accessToken,
        body: JSON.stringify({ otp: pickup.handover_otp }),
      }
    );
    assert.equal(goodOtp.status, 200);
    assert.equal(goodOtp.data.pickup.listing_status, 'completed');

    console.log(`claim-test passed: 1/5 claim won (#${pickup.order_code}, OTP ${pickup.handover_otp}), 4 rejected (409), handover verified.`);
  } finally {
    await shutdown();
  }
}

await main();
