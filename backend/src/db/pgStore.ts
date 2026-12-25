import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import type {
  FoodListingView,
  ImpactSummary,
  OrganizationRecord,
  OrgType,
  PickupView,
  UserRecord,
  UserRole,
  VolunteerView,
} from '../types.js';
import { KOT_KAPURA_CENTER } from './seedData.js';
import type { ClaimResult, CreateListingInput, CreateUserInput, ListingFilter, Store } from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class PgStore implements Store {
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
  }

  async init(): Promise<void> {
    const schemaPath = path.resolve(__dirname, '../../sql/001_schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf8');
    await this.pool.query(sql);
  }

  async seed(): Promise<void> {
    const { rows } = await this.pool.query('SELECT COUNT(*)::int AS cnt FROM users');
    if (rows[0].cnt > 0) return;
    const seedPath = path.resolve(__dirname, '../../sql/002_seed.sql');
    const sql = fs.readFileSync(seedPath, 'utf8');
    await this.pool.query(sql);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private mapUser(row: Record<string, unknown> | undefined): UserRecord | null {
    if (!row) return null;
    return {
      id: String(row.id),
      full_name: String(row.full_name),
      email: row.email ? String(row.email) : null,
      phone: row.phone ? String(row.phone) : null,
      password_hash: String(row.password_hash),
      active_role: row.active_role as UserRole,
      is_verified: Boolean(row.is_verified),
      rating: Number(row.rating),
      total_reviews: Number(row.total_reviews),
      fcm_token: row.fcm_token ? String(row.fcm_token) : null,
      created_at: new Date(String(row.created_at)).toISOString(),
    };
  }

  private mapOrg(row: Record<string, unknown>): OrganizationRecord {
    return {
      id: String(row.id),
      owner_id: String(row.owner_id),
      org_type: row.org_type as OrgType,
      name: String(row.name),
      reg_or_fssai_no: row.reg_or_fssai_no ? String(row.reg_or_fssai_no) : null,
      is_80g_verified: Boolean(row.is_80g_verified),
      address: String(row.address),
      city: String(row.city),
      lat: Number(row.lat),
      lng: Number(row.lng),
      created_at: new Date(String(row.created_at)).toISOString(),
    };
  }

  async findUserByContact(contact: string): Promise<UserRecord | null> {
    const { rows } = await this.pool.query(
      'SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR phone = $1 LIMIT 1',
      [contact.trim()]
    );
    return this.mapUser(rows[0]);
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const { rows } = await this.pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    return this.mapUser(rows[0]);
  }

  async createUser(input: CreateUserInput): Promise<{ user: UserRecord; organizations: OrganizationRecord[] }> {
    const client = await this.pool.connect();
    const userId = randomUUID();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO users (id, full_name, email, phone, password_hash, active_role, is_verified, rating, total_reviews)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, 5.00, 1)`,
        [userId, input.full_name, input.email, input.phone, input.password_hash, input.active_role]
      );
      const primaryType: OrgType = input.org_type ?? (input.active_role === 'ngo' ? 'ngo' : 'donor');
      const lat = input.lat ?? KOT_KAPURA_CENTER.lat;
      const lng = input.lng ?? KOT_KAPURA_CENTER.lng;
      await client.query(
        `INSERT INTO organizations (id, owner_id, org_type, name, reg_or_fssai_no, is_80g_verified, address, city, location)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ST_SetSRID(ST_MakePoint($9, $10), 4326)::geography)`,
        [
          randomUUID(),
          userId,
          primaryType,
          input.org_name || input.full_name,
          input.reg_or_fssai_no ?? null,
          primaryType === 'ngo' && Boolean(input.is_80g_verified),
          input.address || 'Main Road, Kot Kapura',
          input.city || 'Kot Kapura',
          lng,
          lat,
        ]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    const user = (await this.findUserById(userId))!;
    const organizations = await this.getUserOrganizations(userId);
    return { user, organizations };
  }

  async switchUserRole(userId: string, role: UserRole): Promise<UserRecord | null> {
    await this.pool.query('UPDATE users SET active_role = $1 WHERE id = $2', [role, userId]);
    if (role === 'donor' || role === 'ngo') {
      const existing = await this.getPrimaryOrganization(userId, role);
      if (!existing) {
        const user = await this.findUserById(userId);
        const orgs = await this.getUserOrganizations(userId);
        const seedOrg = orgs[0];
        await this.pool.query(
          `INSERT INTO organizations (id, owner_id, org_type, name, reg_or_fssai_no, is_80g_verified, address, city, location)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ST_SetSRID(ST_MakePoint($9, $10), 4326)::geography)`,
          [
            randomUUID(),
            userId,
            role,
            seedOrg ? `${seedOrg.name} (${role.toUpperCase()})` : `${user?.full_name ?? 'Community'} ${role.toUpperCase()}`,
            role === 'ngo' ? 'NGO-PENDING' : 'FSSAI-PENDING',
            role === 'ngo',
            seedOrg?.address ?? 'Kot Kapura, Punjab',
            seedOrg?.city ?? 'Kot Kapura',
            seedOrg?.lng ?? KOT_KAPURA_CENTER.lng,
            seedOrg?.lat ?? KOT_KAPURA_CENTER.lat,
          ]
        );
      }
    }
    return this.findUserById(userId);
  }

  async getUserOrganizations(userId: string): Promise<OrganizationRecord[]> {
    const { rows } = await this.pool.query(
      `SELECT *, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
       FROM organizations WHERE owner_id = $1 ORDER BY created_at ASC`,
      [userId]
    );
    return rows.map((r) => this.mapOrg(r));
  }

  async getPrimaryOrganization(userId: string, orgType: OrgType): Promise<OrganizationRecord | null> {
    const { rows } = await this.pool.query(
      `SELECT *, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
       FROM organizations WHERE owner_id = $1 AND org_type = $2 LIMIT 1`,
      [userId, orgType]
    );
    return rows[0] ? this.mapOrg(rows[0]) : null;
  }

  async upsertOrganization(
    userId: string,
    input: {
      org_type: OrgType;
      name: string;
      reg_or_fssai_no?: string | null;
      is_80g_verified?: boolean;
      address: string;
      city?: string;
      lat?: number;
      lng?: number;
    }
  ): Promise<OrganizationRecord> {
    const existing = await this.getPrimaryOrganization(userId, input.org_type);
    const lat = input.lat ?? existing?.lat ?? KOT_KAPURA_CENTER.lat;
    const lng = input.lng ?? existing?.lng ?? KOT_KAPURA_CENTER.lng;
    if (existing) {
      await this.pool.query(
        `UPDATE organizations
         SET name = $1, reg_or_fssai_no = $2, is_80g_verified = $3, address = $4, city = $5,
             location = ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography
         WHERE id = $8`,
        [
          input.name,
          input.reg_or_fssai_no ?? existing.reg_or_fssai_no,
          input.is_80g_verified ?? existing.is_80g_verified,
          input.address,
          input.city ?? existing.city,
          lng,
          lat,
          existing.id,
        ]
      );
      return (await this.getPrimaryOrganization(userId, input.org_type))!;
    }
    await this.pool.query(
      `INSERT INTO organizations (id, owner_id, org_type, name, reg_or_fssai_no, is_80g_verified, address, city, location)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ST_SetSRID(ST_MakePoint($9, $10), 4326)::geography)`,
      [
        randomUUID(),
        userId,
        input.org_type,
        input.name,
        input.reg_or_fssai_no ?? null,
        Boolean(input.is_80g_verified),
        input.address,
        input.city ?? 'Kot Kapura',
        lng,
        lat,
      ]
    );
    return (await this.getPrimaryOrganization(userId, input.org_type))!;
  }

  private mapListingRow(row: Record<string, unknown>): FoodListingView {
    return {
      id: String(row.id),
      donor_org_id: String(row.donor_org_id),
      donor_name: String(row.donor_name),
      donor_fssai: row.donor_fssai ? String(row.donor_fssai) : null,
      donor_rating: Number(row.donor_rating),
      donor_verified: Boolean(row.donor_verified),
      donor_phone: row.donor_phone ? String(row.donor_phone) : null,
      title: String(row.title),
      meals_count: Number(row.meals_count),
      food_category: row.food_category as 'veg' | 'non_veg',
      packaging_notes: String(row.packaging_notes ?? ''),
      image_url: row.image_url ? String(row.image_url) : null,
      pickup_address: String(row.pickup_address),
      lat: Number(row.lat),
      lng: Number(row.lng),
      prepared_at: new Date(String(row.prepared_at)).toISOString(),
      expires_at: new Date(String(row.expires_at)).toISOString(),
      status: row.status as FoodListingView['status'],
      created_at: new Date(String(row.created_at)).toISOString(),
      distance_meters: row.distance_meters !== null && row.distance_meters !== undefined ? Math.round(Number(row.distance_meters)) : null,
      is_bookmarked: Boolean(row.is_bookmarked),
      is_favorite_donor: Boolean(row.is_favorite_donor),
    };
  }

  async listListings(filter: ListingFilter): Promise<FoodListingView[]> {
    const params: unknown[] = [];
    const where: string[] = [];
    const hasCoords = filter.lat !== undefined && filter.lng !== undefined;

    let distExpr = 'NULL::double precision AS distance_meters';
    if (hasCoords) {
      params.push(filter.lng, filter.lat);
      distExpr = `ST_Distance(l.location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS distance_meters`;
      if (filter.radius_meters) {
        params.push(filter.radius_meters);
        where.push(`ST_DWithin(l.location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $${params.length})`);
      }
    }

    if (filter.donor_org_id) {
      params.push(filter.donor_org_id);
      where.push(`l.donor_org_id = $${params.length}`);
    }
    if (filter.status && filter.status !== 'all') {
      params.push(filter.status);
      where.push(`l.status = $${params.length}`);
    } else if (!filter.status && !filter.donor_org_id) {
      where.push(`l.status = 'available' AND l.expires_at > NOW()`);
    }
    if (filter.veg_only) {
      where.push(`l.food_category = 'veg'`);
    }
    if (filter.min_meals && filter.min_meals > 0) {
      params.push(filter.min_meals);
      where.push(`l.meals_count >= $${params.length}`);
    }
    if (filter.expiring_within_mins && filter.expiring_within_mins > 0) {
      params.push(filter.expiring_within_mins);
      where.push(`l.expires_at <= NOW() + ($${params.length} * INTERVAL '1 minute')`);
    }
    if (filter.search) {
      params.push(`%${filter.search.trim()}%`);
      const idx = params.length;
      where.push(`(l.title ILIKE $${idx} OR o.name ILIKE $${idx} OR l.pickup_address ILIKE $${idx})`);
    }

    let savedSelect = 'FALSE AS is_bookmarked, FALSE AS is_favorite_donor';
    if (filter.user_id) {
      params.push(filter.user_id);
      const uIdx = params.length;
      savedSelect = `
        EXISTS(SELECT 1 FROM saved_items s WHERE s.user_id = $${uIdx} AND s.listing_id = l.id) AS is_bookmarked,
        EXISTS(SELECT 1 FROM saved_items s WHERE s.user_id = $${uIdx} AND s.favorited_donor_org_id = l.donor_org_id) AS is_favorite_donor
      `;
    }

    const sql = `
      SELECT l.*, ST_Y(l.location::geometry) AS lat, ST_X(l.location::geometry) AS lng,
             o.name AS donor_name, o.reg_or_fssai_no AS donor_fssai,
             u.rating AS donor_rating, u.is_verified AS donor_verified, u.phone AS donor_phone,
             ${distExpr}, ${savedSelect}
      FROM food_listings l
      JOIN organizations o ON o.id = l.donor_org_id
      JOIN users u ON u.id = o.owner_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY ${hasCoords ? 'distance_meters ASC,' : ''} l.created_at DESC
    `;

    const { rows } = await this.pool.query(sql, params);
    return rows.map((r) => this.mapListingRow(r));
  }

  async getListingById(id: string, userId?: string): Promise<FoodListingView | null> {
    const params: unknown[] = [id];
    let savedSelect = 'FALSE AS is_bookmarked, FALSE AS is_favorite_donor';
    if (userId) {
      params.push(userId);
      savedSelect = `
        EXISTS(SELECT 1 FROM saved_items s WHERE s.user_id = $2 AND s.listing_id = l.id) AS is_bookmarked,
        EXISTS(SELECT 1 FROM saved_items s WHERE s.user_id = $2 AND s.favorited_donor_org_id = l.donor_org_id) AS is_favorite_donor
      `;
    }
    const { rows } = await this.pool.query(
      `SELECT l.*, ST_Y(l.location::geometry) AS lat, ST_X(l.location::geometry) AS lng,
              o.name AS donor_name, o.reg_or_fssai_no AS donor_fssai,
              u.rating AS donor_rating, u.is_verified AS donor_verified, u.phone AS donor_phone,
              NULL::double precision AS distance_meters, ${savedSelect}
       FROM food_listings l
       JOIN organizations o ON o.id = l.donor_org_id
       JOIN users u ON u.id = o.owner_id
       WHERE l.id = $1 LIMIT 1`,
      params
    );
    return rows[0] ? this.mapListingRow(rows[0]) : null;
  }

  async createListing(input: CreateListingInput): Promise<FoodListingView> {
    const id = randomUUID();
    await this.pool.query(
      `INSERT INTO food_listings (id, donor_org_id, title, meals_count, food_category, packaging_notes, image_url, pickup_address, location, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ST_SetSRID(ST_MakePoint($9, $10), 4326)::geography, $11)`,
      [
        id,
        input.donor_org_id,
        input.title,
        input.meals_count,
        input.food_category,
        input.packaging_notes,
        input.image_url ?? null,
        input.pickup_address,
        input.lng,
        input.lat,
        input.expires_at,
      ]
    );
    return (await this.getListingById(id))!;
  }

  async claimListing(
    listingId: string,
    ngoOrgId: string,
    volunteerId: string | null,
    orderCode: string,
    otp: string,
    otpExpiresAt: string
  ): Promise<ClaimResult> {
    const client = await this.pool.connect();
    const pickupId = randomUUID();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        'SELECT status, expires_at FROM food_listings WHERE id = $1 FOR UPDATE',
        [listingId]
      );
      if (!rows[0]) throw Object.assign(new Error('Listing not found'), { status: 404 });
      if (rows[0].status !== 'available') {
        throw Object.assign(new Error('Listing already claimed or unavailable'), { status: 409 });
      }
      if (new Date(rows[0].expires_at).getTime() <= Date.now()) {
        await client.query("UPDATE food_listings SET status = 'expired' WHERE id = $1", [listingId]);
        await client.query('COMMIT');
        throw Object.assign(new Error('Listing has expired'), { status: 409 });
      }

      const nextStatus = volunteerId ? 'en_route' : 'claimed';
      await client.query('UPDATE food_listings SET status = $1 WHERE id = $2', [nextStatus, listingId]);
      await client.query(
        `INSERT INTO pickups (id, order_code, listing_id, ngo_org_id, volunteer_id, handover_otp, otp_expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [pickupId, orderCode, listingId, ngoOrgId, volunteerId, otp, otpExpiresAt]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const pickup = (await this.getPickupById(pickupId))!;
    const listing = (await this.getListingById(listingId))!;
    return { pickup, listing };
  }

  private mapPickupRow(row: Record<string, unknown>): PickupView {
    return {
      id: String(row.id),
      order_code: String(row.order_code),
      listing_id: String(row.listing_id),
      ngo_org_id: String(row.ngo_org_id),
      ngo_name: String(row.ngo_name),
      ngo_80g_verified: Boolean(row.ngo_80g_verified),
      volunteer_id: row.volunteer_id ? String(row.volunteer_id) : null,
      volunteer_name: row.volunteer_name ? String(row.volunteer_name) : null,
      volunteer_phone: row.volunteer_phone ? String(row.volunteer_phone) : null,
      volunteer_lat: row.volunteer_lat !== null && row.volunteer_lat !== undefined ? Number(row.volunteer_lat) : null,
      volunteer_lng: row.volunteer_lng !== null && row.volunteer_lng !== undefined ? Number(row.volunteer_lng) : null,
      handover_otp: String(row.handover_otp),
      otp_expires_at: new Date(String(row.otp_expires_at)).toISOString(),
      claimed_at: new Date(String(row.claimed_at)).toISOString(),
      picked_up_at: row.picked_up_at ? new Date(String(row.picked_up_at)).toISOString() : null,
      completed_at: row.completed_at ? new Date(String(row.completed_at)).toISOString() : null,
      listing_title: String(row.listing_title),
      meals_count: Number(row.meals_count),
      food_category: row.food_category as 'veg' | 'non_veg',
      packaging_notes: String(row.packaging_notes ?? ''),
      pickup_address: String(row.pickup_address),
      listing_lat: Number(row.listing_lat),
      listing_lng: Number(row.listing_lng),
      listing_status: row.listing_status as PickupView['listing_status'],
      donor_org_id: String(row.donor_org_id),
      donor_name: String(row.donor_name),
      donor_phone: row.donor_phone ? String(row.donor_phone) : null,
    };
  }

  private basePickupSelect(): string {
    return `
      SELECT p.*,
             ngo.name AS ngo_name, ngo.is_80g_verified AS ngo_80g_verified,
             ST_Y(v.current_location::geometry) AS volunteer_lat,
             ST_X(v.current_location::geometry) AS volunteer_lng,
             vu.full_name AS volunteer_name, vu.phone AS volunteer_phone,
             l.title AS listing_title, l.meals_count, l.food_category, l.packaging_notes,
             l.pickup_address,
             ST_Y(l.location::geometry) AS listing_lat,
             ST_X(l.location::geometry) AS listing_lng,
             l.status AS listing_status,
             l.donor_org_id, dorg.name AS donor_name, du.phone AS donor_phone
      FROM pickups p
      JOIN organizations ngo ON ngo.id = p.ngo_org_id
      JOIN food_listings l ON l.id = p.listing_id
      JOIN organizations dorg ON dorg.id = l.donor_org_id
      JOIN users du ON du.id = dorg.owner_id
      LEFT JOIN volunteers v ON v.id = p.volunteer_id
      LEFT JOIN users vu ON vu.id = v.user_id
    `;
  }

  async getMyPickups(userId: string, role: UserRole): Promise<PickupView[]> {
    const orgType: OrgType = role === 'donor' ? 'donor' : 'ngo';
    const org = await this.getPrimaryOrganization(userId, orgType);
    if (!org) return [];
    const whereClause = orgType === 'donor' ? 'WHERE l.donor_org_id = $1' : 'WHERE p.ngo_org_id = $1';
    const { rows } = await this.pool.query(
      `${this.basePickupSelect()} ${whereClause} ORDER BY p.claimed_at DESC`,
      [org.id]
    );
    return rows.map((r) => this.mapPickupRow(r));
  }

  async getPickupById(pickupId: string): Promise<PickupView | null> {
    const { rows } = await this.pool.query(`${this.basePickupSelect()} WHERE p.id = $1 LIMIT 1`, [pickupId]);
    return rows[0] ? this.mapPickupRow(rows[0]) : null;
  }

  async verifyPickupOtp(pickupId: string, otp: string): Promise<PickupView> {
    const pickup = await this.getPickupById(pickupId);
    if (!pickup) throw Object.assign(new Error('Pickup not found'), { status: 404 });
    if (pickup.listing_status === 'completed') throw Object.assign(new Error('Pickup already completed'), { status: 409 });
    if (pickup.handover_otp !== otp.trim()) throw Object.assign(new Error('Invalid 4-digit OTP'), { status: 400 });
    if (new Date(pickup.otp_expires_at).getTime() < Date.now()) {
      throw Object.assign(new Error('OTP expired. Request a new OTP from NGO.'), { status: 410 });
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'UPDATE pickups SET picked_up_at = COALESCE(picked_up_at, NOW()), completed_at = NOW() WHERE id = $1',
        [pickupId]
      );
      await client.query("UPDATE food_listings SET status = 'completed' WHERE id = $1", [pickup.listing_id]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return (await this.getPickupById(pickupId))!;
  }

  async resendPickupOtp(pickupId: string, otp: string, otpExpiresAt: string): Promise<PickupView> {
    const pickup = await this.getPickupById(pickupId);
    if (!pickup) throw Object.assign(new Error('Pickup not found'), { status: 404 });
    await this.pool.query('UPDATE pickups SET handover_otp = $1, otp_expires_at = $2 WHERE id = $3', [
      otp,
      otpExpiresAt,
      pickupId,
    ]);
    return (await this.getPickupById(pickupId))!;
  }

  async updatePickupStatus(pickupId: string, status: 'en_route' | 'arrived'): Promise<PickupView> {
    const pickup = await this.getPickupById(pickupId);
    if (!pickup) throw Object.assign(new Error('Pickup not found'), { status: 404 });
    await this.pool.query('UPDATE food_listings SET status = $1 WHERE id = $2', [status, pickup.listing_id]);
    if (status === 'arrived') {
      await this.pool.query('UPDATE pickups SET picked_up_at = COALESCE(picked_up_at, NOW()) WHERE id = $1', [
        pickupId,
      ]);
    }
    return (await this.getPickupById(pickupId))!;
  }

  async listVolunteers(ngoOrgId: string): Promise<VolunteerView[]> {
    const { rows } = await this.pool.query(
      `SELECT v.id, v.user_id, v.ngo_id, v.is_online, v.last_ping,
              ST_Y(v.current_location::geometry) AS lat,
              ST_X(v.current_location::geometry) AS lng,
              ST_Distance(v.current_location, ngo.location) AS distance_meters,
              u.full_name, u.phone, u.email, u.rating
       FROM volunteers v
       JOIN users u ON u.id = v.user_id
       JOIN organizations ngo ON ngo.id = v.ngo_id
       WHERE v.ngo_id = $1
       ORDER BY v.is_online DESC, u.full_name ASC`,
      [ngoOrgId]
    );
    return rows.map((r) => ({
      id: String(r.id),
      user_id: String(r.user_id),
      ngo_id: String(r.ngo_id),
      full_name: String(r.full_name),
      phone: r.phone ? String(r.phone) : null,
      email: r.email ? String(r.email) : null,
      rating: Number(r.rating),
      is_online: Boolean(r.is_online),
      lat: r.lat !== null && r.lat !== undefined ? Number(r.lat) : null,
      lng: r.lng !== null && r.lng !== undefined ? Number(r.lng) : null,
      last_ping: r.last_ping ? new Date(String(r.last_ping)).toISOString() : null,
      distance_meters: r.distance_meters !== null && r.distance_meters !== undefined ? Math.round(Number(r.distance_meters)) : null,
    }));
  }

  async createVolunteer(
    ngoOrgId: string,
    input: { full_name: string; phone?: string | null; email?: string | null; lat?: number; lng?: number }
  ): Promise<VolunteerView> {
    const client = await this.pool.connect();
    const userId = randomUUID();
    const volId = randomUUID();
    const lat = input.lat ?? KOT_KAPURA_CENTER.lat + (Math.random() - 0.5) * 0.01;
    const lng = input.lng ?? KOT_KAPURA_CENTER.lng + (Math.random() - 0.5) * 0.01;
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO users (id, full_name, email, phone, password_hash, active_role, is_verified, rating, total_reviews)
         VALUES ($1, $2, $3, $4, 'volunteer-placeholder', 'volunteer', TRUE, 5.00, 1)`,
        [userId, input.full_name, input.email ?? null, input.phone ?? null]
      );
      await client.query(
        `INSERT INTO volunteers (id, user_id, ngo_id, is_online, current_location, last_ping)
         VALUES ($1, $2, $3, TRUE, ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography, NOW())`,
        [volId, userId, ngoOrgId, lng, lat]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    const list = await this.listVolunteers(ngoOrgId);
    return list.find((v) => v.id === volId)!;
  }

  async toggleVolunteerOnline(volunteerId: string, isOnline: boolean): Promise<VolunteerView | null> {
    const { rows } = await this.pool.query(
      'UPDATE volunteers SET is_online = $1, last_ping = NOW() WHERE id = $2 RETURNING ngo_id',
      [isOnline, volunteerId]
    );
    if (!rows[0]) return null;
    const list = await this.listVolunteers(String(rows[0].ngo_id));
    return list.find((v) => v.id === volunteerId) ?? null;
  }

  async updateVolunteerLocation(volunteerId: string, lat: number, lng: number): Promise<VolunteerView | null> {
    const { rows } = await this.pool.query(
      'UPDATE volunteers SET current_location = ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, last_ping = NOW() WHERE id = $3 RETURNING ngo_id',
      [lng, lat, volunteerId]
    );
    if (!rows[0]) return null;
    const list = await this.listVolunteers(String(rows[0].ngo_id));
    return list.find((v) => v.id === volunteerId) ?? null;
  }

  async getSavedItems(userId: string): Promise<{
    bookmarked_listings: FoodListingView[];
    favorite_donors: (OrganizationRecord & { active_listings_count: number })[];
  }> {
    const { rows: listingRows } = await this.pool.query(
      `SELECT l.*, ST_Y(l.location::geometry) AS lat, ST_X(l.location::geometry) AS lng,
              o.name AS donor_name, o.reg_or_fssai_no AS donor_fssai,
              u.rating AS donor_rating, u.is_verified AS donor_verified, u.phone AS donor_phone,
              NULL::double precision AS distance_meters, TRUE AS is_bookmarked,
              EXISTS(SELECT 1 FROM saved_items s2 WHERE s2.user_id = $1 AND s2.favorited_donor_org_id = l.donor_org_id) AS is_favorite_donor
       FROM saved_items s
       JOIN food_listings l ON l.id = s.listing_id
       JOIN organizations o ON o.id = l.donor_org_id
       JOIN users u ON u.id = o.owner_id
       WHERE s.user_id = $1 AND s.listing_id IS NOT NULL
       ORDER BY s.created_at DESC`,
      [userId]
    );

    const { rows: donorRows } = await this.pool.query(
      `SELECT o.*, ST_Y(o.location::geometry) AS lat, ST_X(o.location::geometry) AS lng,
              (SELECT COUNT(*)::int FROM food_listings fl WHERE fl.donor_org_id = o.id AND fl.status = 'available') AS active_listings_count
       FROM saved_items s
       JOIN organizations o ON o.id = s.favorited_donor_org_id
       WHERE s.user_id = $1 AND s.favorited_donor_org_id IS NOT NULL
       ORDER BY s.created_at DESC`,
      [userId]
    );

    return {
      bookmarked_listings: listingRows.map((r) => this.mapListingRow(r)),
      favorite_donors: donorRows.map((r) => ({
        ...this.mapOrg(r),
        active_listings_count: Number(r.active_listings_count ?? 0),
      })),
    };
  }

  async toggleSavedItem(
    userId: string,
    target: { listing_id?: string; favorited_donor_org_id?: string }
  ): Promise<{ saved: boolean }> {
    if (target.listing_id) {
      const { rows } = await this.pool.query(
        'SELECT id FROM saved_items WHERE user_id = $1 AND listing_id = $2',
        [userId, target.listing_id]
      );
      if (rows[0]) {
        await this.pool.query('DELETE FROM saved_items WHERE id = $1', [rows[0].id]);
        return { saved: false };
      }
      await this.pool.query(
        'INSERT INTO saved_items (id, user_id, listing_id, favorited_donor_org_id) VALUES ($1, $2, $3, NULL)',
        [randomUUID(), userId, target.listing_id]
      );
      return { saved: true };
    }
    if (target.favorited_donor_org_id) {
      const { rows } = await this.pool.query(
        'SELECT id FROM saved_items WHERE user_id = $1 AND favorited_donor_org_id = $2',
        [userId, target.favorited_donor_org_id]
      );
      if (rows[0]) {
        await this.pool.query('DELETE FROM saved_items WHERE id = $1', [rows[0].id]);
        return { saved: false };
      }
      await this.pool.query(
        'INSERT INTO saved_items (id, user_id, listing_id, favorited_donor_org_id) VALUES ($1, $2, NULL, $3)',
        [randomUUID(), userId, target.favorited_donor_org_id]
      );
      return { saved: true };
    }
    throw Object.assign(new Error('listing_id or favorited_donor_org_id required'), { status: 400 });
  }

  async getImpactSummary(userId: string, role: UserRole): Promise<ImpactSummary> {
    const user = await this.findUserById(userId);
    const orgType: OrgType = role === 'donor' ? 'donor' : 'ngo';
    const org = await this.getPrimaryOrganization(userId, orgType);

    if (orgType === 'donor' && org) {
      const { rows } = await this.pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'completed' THEN meals_count ELSE 0 END), 0)::int AS completed_meals,
           COALESCE(SUM(CASE WHEN status NOT IN ('expired', 'cancelled') THEN meals_count ELSE 0 END), 0)::int AS total_donated,
           COUNT(CASE WHEN status IN ('available', 'claimed', 'en_route', 'arrived') THEN 1 END)::int AS active_count,
           COUNT(CASE WHEN status = 'completed' THEN 1 END)::int AS pickups_done
         FROM food_listings WHERE donor_org_id = $1`,
        [org.id]
      );
      const mealsRescued = Number(rows[0].completed_meals ?? 0);
      return {
        meals_rescued: mealsRescued,
        pickups_completed: Number(rows[0].pickups_done ?? 0),
        co2_saved_kg: Number((mealsRescued * 2.5).toFixed(1)),
        active_listings: Number(rows[0].active_count ?? 0),
        total_meals_donated: Number(rows[0].total_donated ?? 0),
        rating: user?.rating ?? 4.9,
      };
    }

    if (org) {
      const { rows } = await this.pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN l.status = 'completed' THEN l.meals_count ELSE 0 END), 0)::int AS rescued_meals,
           COUNT(CASE WHEN l.status = 'completed' THEN 1 END)::int AS pickups_done
         FROM pickups p JOIN food_listings l ON l.id = p.listing_id
         WHERE p.ngo_org_id = $1`,
        [org.id]
      );
      const { rows: activeRows } = await this.pool.query(
        "SELECT COUNT(*)::int AS cnt FROM food_listings WHERE status = 'available'"
      );
      const mealsRescued = Number(rows[0].rescued_meals ?? 0);
      return {
        meals_rescued: mealsRescued,
        pickups_completed: Number(rows[0].pickups_done ?? 0),
        co2_saved_kg: Number((mealsRescued * 2.5).toFixed(1)),
        active_listings: Number(activeRows[0].cnt ?? 0),
        total_meals_donated: mealsRescued,
        rating: user?.rating ?? 4.95,
      };
    }

    return {
      meals_rescued: 0,
      pickups_completed: 0,
      co2_saved_kg: 0,
      active_listings: 0,
      total_meals_donated: 0,
      rating: user?.rating ?? 4.8,
    };
  }

  async expireOverdueListings(): Promise<string[]> {
    const { rows } = await this.pool.query(
      "UPDATE food_listings SET status = 'expired' WHERE status = 'available' AND expires_at <= NOW() RETURNING id"
    );
    return rows.map((r) => String(r.id));
  }
}
