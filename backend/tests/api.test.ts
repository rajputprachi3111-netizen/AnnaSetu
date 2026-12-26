import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { Pool } from 'pg';
import { createApp } from '../src/app.js';
import { buildPgPoolConfig } from '../src/db/config.js';
import { createStore } from '../src/db/index.js';

let baseUrl = '';
let shutdown: () => Promise<void>;
let cleanupPool: Pool;

const runTag = randomUUID().slice(0, 8);
const donorEmail = `test-donor-${runTag}@annasetu.test`;
const ngoEmail = `test-ngo-${runTag}@annasetu.test`;
const otherNgoEmail = `test-other-${runTag}@annasetu.test`;
const volPhone = `+91999${String(Math.floor(1000000 + Math.random() * 8999999))}`;
const createdUserIds: string[] = [];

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

describe('AnnaSetu API Integration (PostgreSQL)', () => {
  before(async () => {
    cleanupPool = new Pool(buildPgPoolConfig());
    const store = createStore();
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
    // Delete only records created by this test run; cascading FKs clean up orgs, listings, volunteers, pickups, and saved_items.
    if (createdUserIds.length > 0) {
      await cleanupPool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUserIds]);
    }
    await cleanupPool.query('DELETE FROM users WHERE phone = $1', [volPhone]);
    await cleanupPool.end();
    await shutdown();
  });

  it('serves health check and rejects unauthenticated requests', async () => {
    const health = await api<{ status: string }>('/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    const unauth = await api('/listings');
    assert.equal(unauth.status, 401);

    const notFound = await api('/does-not-exist');
    assert.equal(notFound.status, 404);
  });

  it('registers, authenticates, refreshes tokens, manages profiles, and enforces validation', async () => {
    const weakPw = await api('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: 'Bad Pw',
        email: `weak-${runTag}@annasetu.test`,
        password: '123',
        active_role: 'donor',
      }),
    });
    assert.equal(weakPw.status, 400);

    const donorReg = await api<{
      user: { id: string; active_role: string; password_hash?: string };
      accessToken: string;
      refreshToken: string;
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: 'Integration Test Donor',
        email: donorEmail,
        password: 'TestPassword123!',
        active_role: 'donor',
        org_name: 'Test Kitchen',
        reg_or_fssai_no: 'FSSAI-TEST-01',
        address: 'Main Road, Kot Kapura',
        lat: 30.5835,
        lng: 74.8255,
      }),
    });
    assert.equal(donorReg.status, 201);
    assert.equal(donorReg.data.user.active_role, 'donor');
    assert.equal(donorReg.data.user.password_hash, undefined);
    createdUserIds.push(donorReg.data.user.id);

    const dup = await api('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: 'Dup Donor',
        email: donorEmail,
        password: 'TestPassword123!',
        active_role: 'donor',
      }),
    });
    assert.equal(dup.status, 409);

    const badLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: donorEmail, password: 'wrong-password' }),
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await api<{ accessToken: string; refreshToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: donorEmail, password: 'TestPassword123!' }),
    });
    assert.equal(goodLogin.status, 200);

    const refreshed = await api<{ accessToken: string; refreshToken: string }>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: goodLogin.data.refreshToken }),
    });
    assert.equal(refreshed.status, 200);
    assert.ok(refreshed.data.accessToken);

    const me = await api<{ user: { id: string } }>('/auth/me', {
      token: refreshed.data.accessToken,
    });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.id, donorReg.data.user.id);

    const orgUpdate = await api<{ organization: { name: string } }>('/users/organization', {
      method: 'PATCH',
      token: refreshed.data.accessToken,
      body: JSON.stringify({
        org_type: 'donor',
        name: 'Test Kitchen Updated',
        reg_or_fssai_no: 'FSSAI-TEST-02',
        address: 'Gate 2, Kot Kapura',
      }),
    });
    assert.equal(orgUpdate.status, 200);
    assert.equal(orgUpdate.data.organization.name, 'Test Kitchen Updated');
  });

  it('runs complete donation, discovery, saved items, volunteer, atomic claim, OTP, and impact workflows', async () => {
    const donorLogin = await api<{ accessToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: donorEmail, password: 'TestPassword123!' }),
    });
    const donorToken = donorLogin.data.accessToken;

    const ngoReg = await api<{ user: { id: string }; accessToken: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: 'Integration Test NGO',
        email: ngoEmail,
        password: 'TestPassword123!',
        active_role: 'ngo',
        org_name: 'Test Seva Trust',
        reg_or_fssai_no: 'NGO-TEST-01',
        is_80g_verified: true,
        address: 'Seva Complex, Kot Kapura',
        lat: 30.5804,
        lng: 74.8212,
      }),
    });
    assert.equal(ngoReg.status, 201);
    createdUserIds.push(ngoReg.data.user.id);
    const ngoToken = ngoReg.data.accessToken;

    const otherNgoReg = await api<{ user: { id: string }; accessToken: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: 'Other Test NGO',
        email: otherNgoEmail,
        password: 'TestPassword123!',
        active_role: 'ngo',
        org_name: 'Other Trust',
        address: 'Bypass Road, Kot Kapura',
      }),
    });
    assert.equal(otherNgoReg.status, 201);
    createdUserIds.push(otherNgoReg.data.user.id);
    const otherNgoToken = otherNgoReg.data.accessToken;

    // Volunteer validation & creation
    const badVol = await api('/volunteers', {
      method: 'POST',
      token: ngoToken,
      body: JSON.stringify({ full_name: 'Missing Contact' }),
    });
    assert.equal(badVol.status, 400);

    const volRes = await api<{ volunteer: { id: string; is_online: boolean } }>('/volunteers', {
      method: 'POST',
      token: ngoToken,
      body: JSON.stringify({ full_name: 'Test Volunteer', phone: volPhone }),
    });
    assert.equal(volRes.status, 201);
    const volunteerId = volRes.data.volunteer.id;

    // Cross-NGO volunteer status toggle must fail
    const badToggle = await api(`/volunteers/${volunteerId}/status`, {
      method: 'PATCH',
      token: otherNgoToken,
      body: JSON.stringify({ is_online: false }),
    });
    assert.equal(badToggle.status, 404);

    // Donor posts a surplus listing
    const created = await api<{ listing: { id: string; donor_org_id: string } }>('/listings', {
      method: 'POST',
      token: donorToken,
      body: JSON.stringify({
        title: 'Integration Dal & Rice',
        meals_count: 40,
        food_category: 'veg',
        expires_in_hours: 3,
        packaging_notes: 'Steel containers ready.',
        lat: 30.5835,
        lng: 74.8255,
      }),
    });
    assert.equal(created.status, 201);
    const listingId = created.data.listing.id;
    const donorOrgId = created.data.listing.donor_org_id;

    // Location-based discovery uses PostgreSQL haversine_meters()
    const feed = await api<{ listings: { id: string; distance_meters: number }[] }>(
      '/listings?lat=30.5804&lng=74.8212&radius_meters=5000&veg_only=true&min_meals=30',
      { token: ngoToken }
    );
    assert.equal(feed.status, 200);
    const found = feed.data.listings.find((l) => l.id === listingId);
    assert.ok(found);
    assert.ok(found.distance_meters > 400 && found.distance_meters < 700);

    // Save listing & favorite donor
    const saveListing = await api<{ saved: boolean }>('/saved/toggle', {
      method: 'POST',
      token: ngoToken,
      body: JSON.stringify({ listing_id: listingId }),
    });
    assert.equal(saveListing.data.saved, true);

    const saveDonor = await api<{ saved: boolean }>('/saved/toggle', {
      method: 'POST',
      token: ngoToken,
      body: JSON.stringify({ favorited_donor_org_id: donorOrgId }),
    });
    assert.equal(saveDonor.data.saved, true);

    const saved = await api<{
      bookmarked_listings: { id: string }[];
      favorite_donors: { id: string }[];
    }>('/saved', { token: ngoToken });
    assert.equal(saved.status, 200);
    assert.ok(saved.data.bookmarked_listings.some((l) => l.id === listingId));
    assert.ok(saved.data.favorite_donors.some((d) => d.id === donorOrgId));

    // Concurrent atomic claim lock: exactly one succeeds (201) and one gets 409
    const [c1, c2] = await Promise.all([
      api<{ pickup: { id: string; order_code: string; handover_otp: string } }>(`/listings/${listingId}/claim`, {
        method: 'POST',
        token: ngoToken,
        body: JSON.stringify({ volunteer_id: volunteerId }),
      }),
      api(`/listings/${listingId}/claim`, {
        method: 'POST',
        token: otherNgoToken,
        body: JSON.stringify({}),
      }),
    ]);
    assert.deepEqual([c1.status, c2.status].sort((a, b) => a - b), [201, 409]);

    const winner = c1.status === 201 ? c1 : (c2 as { status: number; data: { pickup: { id: string; order_code: string; handover_otp: string } } });
    const winnerToken = c1.status === 201 ? ngoToken : otherNgoToken;
    const outsiderToken = c1.status === 201 ? otherNgoToken : ngoToken;
    const pickup = winner.data.pickup;

    // Cross-organization OTP verification is forbidden (403)
    const forbidden = await api(`/pickups/${pickup.id}/verify-otp`, {
      method: 'POST',
      token: outsiderToken,
      body: JSON.stringify({ otp: pickup.handover_otp }),
    });
    assert.equal(forbidden.status, 403);

    // Wrong OTP fails (400)
    const wrongOtp = await api(`/pickups/${pickup.id}/verify-otp`, {
      method: 'POST',
      token: donorToken,
      body: JSON.stringify({ otp: pickup.handover_otp === '0000' ? '9999' : '0000' }),
    });
    assert.equal(wrongOtp.status, 400);

    // Resend OTP works and donor verifies new OTP
    const resent = await api<{ pickup: { handover_otp: string } }>(`/pickups/${pickup.id}/resend-otp`, {
      method: 'POST',
      token: winnerToken,
    });
    assert.equal(resent.status, 200);

    const verified = await api<{ pickup: { listing_status: string; completed_at: string } }>(
      `/pickups/${pickup.id}/verify-otp`,
      {
        method: 'POST',
        token: donorToken,
        body: JSON.stringify({ otp: resent.data.pickup.handover_otp }),
      }
    );
    assert.equal(verified.status, 200);
    assert.equal(verified.data.pickup.listing_status, 'completed');
    assert.ok(verified.data.pickup.completed_at);

    // Impact summary reflects real rescued meals from PostgreSQL
    const impact = await api<{ summary: { meals_rescued: number; co2_saved_kg: number } }>('/impact/summary', {
      token: winnerToken,
    });
    assert.equal(impact.status, 200);
    assert.equal(impact.data.summary.meals_rescued, 40);
    assert.equal(impact.data.summary.co2_saved_kg, 100);

    // Dashboard stats return live PostgreSQL aggregates
    const dash = await api<{ stats: { completed_pickups: number; total_meals_rescued: number } }>(
      '/impact/dashboard',
      { token: winnerToken }
    );
    assert.equal(dash.status, 200);
    assert.ok(dash.data.stats.completed_pickups >= 1);
    assert.ok(dash.data.stats.total_meals_rescued >= 40);
  });

  it('supports extended profile, password, organization, listing CRUD, volunteer location, and pickup assignment APIs', async () => {
    const donorLogin = await api<{ accessToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: donorEmail, password: 'TestPassword123!' }),
    });
    const donorToken = donorLogin.data.accessToken;

    const ngoLogin = await api<{ accessToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact: ngoEmail, password: 'TestPassword123!' }),
    });
    const ngoToken = ngoLogin.data.accessToken;

    // Profile update & retrieval
    const profPatch = await api<{ user: { full_name: string } }>('/users/profile', {
      method: 'PATCH',
      token: donorToken,
      body: JSON.stringify({ full_name: 'Updated Donor Name' }),
    });
    assert.equal(profPatch.status, 200);
    assert.equal(profPatch.data.user.full_name, 'Updated Donor Name');

    // Change password & revert back
    const pwChange = await api('/auth/change-password', {
      method: 'PATCH',
      token: donorToken,
      body: JSON.stringify({ current_password: 'TestPassword123!', new_password: 'NewPassword456!' }),
    });
    assert.equal(pwChange.status, 200);
    const pwBad = await api('/auth/change-password', {
      method: 'PATCH',
      token: donorToken,
      body: JSON.stringify({ current_password: 'wrong', new_password: 'AnotherPassword!' }),
    });
    assert.equal(pwBad.status, 401);

    // Logout confirmation
    const logout = await api('/auth/logout', { method: 'POST', token: donorToken });
    assert.equal(logout.status, 200);

    // Organization discovery & detail
    const orgs = await api<{ organizations: { id: string; distance_meters: number }[] }>(
      '/organizations?org_type=ngo&lat=30.5835&lng=74.8255&radius_meters=10000',
      { token: donorToken }
    );
    assert.equal(orgs.status, 200);
    assert.ok(orgs.data.organizations.length >= 1);

    const orgDetail = await api<{ organization: { id: string } }>(
      `/organizations/${orgs.data.organizations[0].id}`,
      { token: donorToken }
    );
    assert.equal(orgDetail.status, 200);

    const badUuid = await api('/organizations/not-a-uuid', { token: donorToken });
    assert.equal(badUuid.status, 400);

    // Listing PATCH & DELETE
    const temp = await api<{ listing: { id: string } }>('/listings', {
      method: 'POST',
      token: donorToken,
      body: JSON.stringify({ title: 'Temp Batch', meals_count: 10, food_category: 'veg' }),
    });
    assert.equal(temp.status, 201);
    const tempId = temp.data.listing.id;

    const patched = await api<{ listing: { title: string; status: string } }>(`/listings/${tempId}`, {
      method: 'PATCH',
      token: donorToken,
      body: JSON.stringify({ title: 'Temp Batch Renamed', status: 'cancelled' }),
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.data.listing.title, 'Temp Batch Renamed');
    assert.equal(patched.data.listing.status, 'cancelled');

    const deleted = await api(`/listings/${tempId}`, { method: 'DELETE', token: donorToken });
    assert.equal(deleted.status, 200);

    // Volunteer location & pickups
    const vols = await api<{ volunteers: { id: string }[] }>('/volunteers', { token: ngoToken });
    assert.ok(vols.data.volunteers.length >= 1);
    const volId = vols.data.volunteers[0].id;

    const locUpdate = await api<{ volunteer: { lat: number; lng: number } }>(
      `/volunteers/${volId}/location`,
      {
        method: 'PATCH',
        token: ngoToken,
        body: JSON.stringify({ lat: 30.582, lng: 74.823 }),
      }
    );
    assert.equal(locUpdate.status, 200);
    assert.equal(locUpdate.data.volunteer.lat, 30.582);

    const volPickups = await api<{ pickups: unknown[] }>(`/volunteers/${volId}/pickups`, {
      token: ngoToken,
    });
    assert.equal(volPickups.status, 200);
  });
});
