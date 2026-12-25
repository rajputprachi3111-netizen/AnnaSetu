import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { haversineMeters } from '../utils/geo.js';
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
import { buildSeedPasswordHash, KOT_KAPURA_CENTER, SEED_IDS } from './seedData.js';
import type { ClaimResult, CreateListingInput, CreateUserInput, ListingFilter, Store } from './store.js';

export class SqliteStore implements Store {
  private db: DatabaseSync;

  constructor(filePath: string) {
    if (filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
    }
    this.db = new DatabaseSync(filePath);
  }

  async init(): Promise<void> {
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE,
        phone TEXT UNIQUE,
        password_hash TEXT NOT NULL,
        active_role TEXT NOT NULL DEFAULT 'donor',
        is_verified INTEGER NOT NULL DEFAULT 0,
        rating REAL NOT NULL DEFAULT 4.80,
        total_reviews INTEGER NOT NULL DEFAULT 0,
        fcm_token TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        org_type TEXT NOT NULL,
        name TEXT NOT NULL,
        reg_or_fssai_no TEXT,
        is_80g_verified INTEGER NOT NULL DEFAULT 0,
        address TEXT NOT NULL,
        city TEXT NOT NULL DEFAULT 'Kot Kapura',
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS volunteers (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ngo_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        is_online INTEGER NOT NULL DEFAULT 0,
        lat REAL,
        lng REAL,
        last_ping TEXT,
        UNIQUE(user_id, ngo_id)
      );

      CREATE TABLE IF NOT EXISTS food_listings (
        id TEXT PRIMARY KEY,
        donor_org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        meals_count INTEGER NOT NULL,
        food_category TEXT NOT NULL DEFAULT 'veg',
        packaging_notes TEXT DEFAULT '',
        image_url TEXT,
        pickup_address TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        prepared_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'available',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pickups (
        id TEXT PRIMARY KEY,
        order_code TEXT UNIQUE NOT NULL,
        listing_id TEXT UNIQUE NOT NULL REFERENCES food_listings(id) ON DELETE CASCADE,
        ngo_org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        volunteer_id TEXT REFERENCES volunteers(id) ON DELETE SET NULL,
        handover_otp TEXT NOT NULL,
        otp_expires_at TEXT NOT NULL,
        claimed_at TEXT NOT NULL,
        picked_up_at TEXT,
        completed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS saved_items (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        listing_id TEXT REFERENCES food_listings(id) ON DELETE CASCADE,
        favorited_donor_org_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL
      );
    `);
  }

  async seed(): Promise<void> {
    const existing = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
    if (existing.cnt > 0) return;

    const now = Date.now();
    const isoOffset = (mins: number) => new Date(now + mins * 60000).toISOString();
    const passHash = buildSeedPasswordHash();

    const insUser = this.db.prepare(
      `INSERT INTO users (id, full_name, email, phone, password_hash, active_role, is_verified, rating, total_reviews, fcm_token, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
    );
    const users: [string, string, string, string, UserRole, number, number, number][] = [
      [SEED_IDS.users.donorHostel, 'Boys Hostel #2 Warden', 'donor@fdc.demo', '+919876500001', 'donor', 1, 4.9, 42],
      [SEED_IDS.users.donorRoyal, 'Royal Banquet Manager', 'royal@fdc.demo', '+919876500002', 'donor', 1, 4.85, 31],
      [SEED_IDS.users.donorSpice, 'Spice Route Chef', 'spice@fdc.demo', '+919876500003', 'donor', 1, 4.8, 19],
      [SEED_IDS.users.donorSweets, 'Grand Sweet Shop', 'sweets@fdc.demo', '+919876500004', 'donor', 1, 4.95, 56],
      [SEED_IDS.users.ngoAdmin, 'Helping Hands Coordinator', 'ngo@fdc.demo', '+919876500005', 'ngo', 1, 4.95, 88],
      [SEED_IDS.users.volRaman, 'Raman Singh', 'raman@fdc.demo', '+919876500006', 'volunteer', 1, 4.92, 64],
      [SEED_IDS.users.volPreet, 'Preet Kaur', 'preet@fdc.demo', '+919876500007', 'volunteer', 1, 4.89, 41],
      [SEED_IDS.users.volHarpreet, 'Harpreet Singh', 'harpreet@fdc.demo', '+919876500008', 'volunteer', 1, 4.87, 29],
      [SEED_IDS.users.volAman, 'Aman Deep', 'aman@fdc.demo', '+919876500009', 'volunteer', 1, 4.8, 17],
    ];
    for (const [id, name, email, phone, role, verified, rating, reviews] of users) {
      insUser.run(id, name, email, phone, passHash, role, verified, rating, reviews, isoOffset(-1440));
    }

    const insOrg = this.db.prepare(
      `INSERT INTO organizations (id, owner_id, org_type, name, reg_or_fssai_no, is_80g_verified, address, city, lat, lng, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Kot Kapura', ?, ?, ?)`
    );
    const orgs: [string, string, OrgType, string, string, number, string, number, number][] = [
      [SEED_IDS.orgs.hostel, SEED_IDS.users.donorHostel, 'donor', 'Boys Hostel #2', 'FSSAI-12124001001', 0, 'Campus Gate 3, Faridkot Road, Kot Kapura', 30.5835, 74.8255],
      [SEED_IDS.orgs.royal, SEED_IDS.users.donorRoyal, 'donor', 'Royal Banquet Hall', 'FSSAI-12124001002', 0, 'Moga Road, Near Bypass, Kot Kapura', 30.5788, 74.819],
      [SEED_IDS.orgs.spice, SEED_IDS.users.donorSpice, 'donor', 'Spice Route Restaurant', 'FSSAI-12124001003', 0, 'Bathinda Road, Main Market, Kot Kapura', 30.5822, 74.8152],
      [SEED_IDS.orgs.sweets, SEED_IDS.users.donorSweets, 'donor', 'Grand Sweet Shop & Caterers', 'FSSAI-12124001004', 0, 'Jaitu Road, Fountain Chowk, Kot Kapura', 30.5765, 74.8268],
      [SEED_IDS.orgs.helpingHands, SEED_IDS.users.ngoAdmin, 'ngo', 'Helping Hands NGO', 'NGO-98421', 1, 'Seva Kendra Complex, Kot Kapura', 30.5804, 74.8212],
      [SEED_IDS.orgs.helpingHandsDonor, SEED_IDS.users.ngoAdmin, 'donor', 'Helping Hands Community Kitchen', 'FSSAI-12124001099', 0, 'Seva Kendra Complex, Kot Kapura', 30.5804, 74.8212],
      [SEED_IDS.orgs.campusCareNgo, SEED_IDS.users.donorHostel, 'ngo', 'Campus Care Volunteers', 'NGO-98499', 1, 'Campus Gate 3, Kot Kapura', 30.5835, 74.8255],
    ];
    for (const o of orgs) insOrg.run(...o, isoOffset(-1440));

    // Patch password hash into users (passHash computed once)
    this.db.prepare('UPDATE users SET password_hash = ?').run(passHash);

    const insVol = this.db.prepare(
      `INSERT INTO volunteers (id, user_id, ngo_id, is_online, lat, lng, last_ping)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    insVol.run(SEED_IDS.volunteers.raman, SEED_IDS.users.volRaman, SEED_IDS.orgs.helpingHands, 1, 30.5816, 74.8232, isoOffset(0));
    insVol.run(SEED_IDS.volunteers.preet, SEED_IDS.users.volPreet, SEED_IDS.orgs.helpingHands, 1, 30.5795, 74.8205, isoOffset(0));
    insVol.run(SEED_IDS.volunteers.harpreet, SEED_IDS.users.volHarpreet, SEED_IDS.orgs.helpingHands, 1, 30.5842, 74.818, isoOffset(0));
    insVol.run(SEED_IDS.volunteers.aman, SEED_IDS.users.volAman, SEED_IDS.orgs.helpingHands, 0, 30.577, 74.824, isoOffset(-45));

    const insListing = this.db.prepare(
      `INSERT INTO food_listings (id, donor_org_id, title, meals_count, food_category, packaging_notes, image_url, pickup_address, lat, lng, prepared_at, expires_at, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
    );
    insListing.run(
      SEED_IDS.listings.dalMakhani,
      SEED_IDS.orgs.hostel,
      'Dal Makhani, Roti & Rice',
      40,
      'veg',
      'Packed in fresh steel containers. Handover at Mess Gate.',
      'Campus Gate 3, Boys Hostel #2, Kot Kapura',
      30.5835,
      74.8255,
      isoOffset(-25),
      isoOffset(150),
      'available',
      isoOffset(-20)
    );
    insListing.run(
      SEED_IDS.listings.biryani,
      SEED_IDS.orgs.royal,
      'Vegetable Biryani & Raita',
      60,
      'veg',
      'Sealed catering chafing trays. Back service entrance.',
      'Moga Road, Royal Banquet Hall, Kot Kapura',
      30.5788,
      74.819,
      isoOffset(-15),
      isoOffset(180),
      'available',
      isoOffset(-15)
    );
    insListing.run(
      SEED_IDS.listings.mixVeg,
      SEED_IDS.orgs.spice,
      'Mix Veg & Chapati',
      25,
      'veg',
      'Packed in insulated foil boxes. Ask for Chef Raj.',
      'Bathinda Road, Spice Route Restaurant, Kot Kapura',
      30.5822,
      74.8152,
      isoOffset(-30),
      isoOffset(50),
      'available',
      isoOffset(-25)
    );
    insListing.run(
      SEED_IDS.listings.alooGobi,
      SEED_IDS.orgs.sweets,
      'Aloo Gobi & Poori',
      30,
      'veg',
      'Hygienic food-grade boxes ready at counter 2.',
      'Jaitu Road, Grand Sweet Shop, Kot Kapura',
      30.5765,
      74.8268,
      isoOffset(-20),
      isoOffset(120),
      'available',
      isoOffset(-18)
    );
    insListing.run(
      SEED_IDS.listings.rajmaEnRoute,
      SEED_IDS.orgs.hostel,
      'Rajma Chawal & Green Salad',
      35,
      'veg',
      'Packed in 2 large thermal cambros at Mess Gate.',
      'Campus Gate 3, Boys Hostel #2, Kot Kapura',
      30.5835,
      74.8255,
      isoOffset(-40),
      isoOffset(120),
      'en_route',
      isoOffset(-35)
    );
    insListing.run(
      SEED_IDS.listings.paneerDone,
      SEED_IDS.orgs.hostel,
      'Paneer Butter Masala & Naan',
      45,
      'veg',
      'Completed evening mess surplus batch.',
      'Campus Gate 3, Boys Hostel #2, Kot Kapura',
      30.5835,
      74.8255,
      isoOffset(-1440),
      isoOffset(-1260),
      'completed',
      isoOffset(-1440)
    );

    const insPickup = this.db.prepare(
      `INSERT INTO pickups (id, order_code, listing_id, ngo_org_id, volunteer_id, handover_otp, otp_expires_at, claimed_at, picked_up_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insPickup.run(
      SEED_IDS.pickups.active,
      'FDC-4821',
      SEED_IDS.listings.rajmaEnRoute,
      SEED_IDS.orgs.helpingHands,
      SEED_IDS.volunteers.raman,
      '4821',
      isoOffset(5),
      isoOffset(-8),
      null,
      null
    );
    insPickup.run(
      SEED_IDS.pickups.completed,
      'FDC-4710',
      SEED_IDS.listings.paneerDone,
      SEED_IDS.orgs.helpingHands,
      SEED_IDS.volunteers.preet,
      '7319',
      isoOffset(-1200),
      isoOffset(-1380),
      isoOffset(-1350),
      isoOffset(-1320)
    );

    const insSaved = this.db.prepare(
      `INSERT INTO saved_items (id, user_id, listing_id, favorited_donor_org_id, created_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    insSaved.run(randomUUID(), SEED_IDS.users.ngoAdmin, SEED_IDS.listings.biryani, null, isoOffset(-10));
    insSaved.run(randomUUID(), SEED_IDS.users.ngoAdmin, null, SEED_IDS.orgs.hostel, isoOffset(-10));
  }

  async close(): Promise<void> {
    this.db.close();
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
      created_at: String(row.created_at),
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
      created_at: String(row.created_at),
    };
  }

  async findUserByContact(contact: string): Promise<UserRecord | null> {
    const normalized = contact.trim();
    const row = this.db
      .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR phone = ? LIMIT 1')
      .get(normalized, normalized);
    return this.mapUser(row);
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(id);
    return this.mapUser(row);
  }

  async createUser(input: CreateUserInput): Promise<{ user: UserRecord; organizations: OrganizationRecord[] }> {
    const userId = randomUUID();
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO users (id, full_name, email, phone, password_hash, active_role, is_verified, rating, total_reviews, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, 5.0, 1, ?)`
        )
        .run(userId, input.full_name, input.email, input.phone, input.password_hash, input.active_role, now);

      const primaryType: OrgType = input.org_type ?? (input.active_role === 'ngo' ? 'ngo' : 'donor');
      const lat = input.lat ?? KOT_KAPURA_CENTER.lat;
      const lng = input.lng ?? KOT_KAPURA_CENTER.lng;
      const address = input.address || 'Main Road, Kot Kapura';
      const city = input.city || 'Kot Kapura';
      const baseName = input.org_name || input.full_name;

      const orgId = randomUUID();
      this.db
        .prepare(
          `INSERT INTO organizations (id, owner_id, org_type, name, reg_or_fssai_no, is_80g_verified, address, city, lat, lng, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          orgId,
          userId,
          primaryType,
          baseName,
          input.reg_or_fssai_no ?? null,
          primaryType === 'ngo' && input.is_80g_verified ? 1 : 0,
          address,
          city,
          lat,
          lng,
          now
        );
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const user = (await this.findUserById(userId))!;
    const organizations = await this.getUserOrganizations(userId);
    return { user, organizations };
  }

  async switchUserRole(userId: string, role: UserRole): Promise<UserRecord | null> {
    this.db.prepare('UPDATE users SET active_role = ? WHERE id = ?').run(role, userId);
    if (role === 'donor' || role === 'ngo') {
      const existing = await this.getPrimaryOrganization(userId, role);
      if (!existing) {
        const user = await this.findUserById(userId);
        const orgs = await this.getUserOrganizations(userId);
        const seedOrg = orgs[0];
        this.db
          .prepare(
            `INSERT INTO organizations (id, owner_id, org_type, name, reg_or_fssai_no, is_80g_verified, address, city, lat, lng, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            randomUUID(),
            userId,
            role,
            seedOrg ? `${seedOrg.name} (${role.toUpperCase()})` : `${user?.full_name ?? 'Community'} ${role.toUpperCase()}`,
            role === 'ngo' ? 'NGO-PENDING' : 'FSSAI-PENDING',
            role === 'ngo' ? 1 : 0,
            seedOrg?.address ?? 'Kot Kapura, Punjab',
            seedOrg?.city ?? 'Kot Kapura',
            seedOrg?.lat ?? KOT_KAPURA_CENTER.lat,
            seedOrg?.lng ?? KOT_KAPURA_CENTER.lng,
            new Date().toISOString()
          );
      }
    }
    return this.findUserById(userId);
  }

  async getUserOrganizations(userId: string): Promise<OrganizationRecord[]> {
    const rows = this.db.prepare('SELECT * FROM organizations WHERE owner_id = ? ORDER BY created_at ASC').all(userId);
    return rows.map((r) => this.mapOrg(r));
  }

  async getPrimaryOrganization(userId: string, orgType: OrgType): Promise<OrganizationRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM organizations WHERE owner_id = ? AND org_type = ? LIMIT 1')
      .get(userId, orgType);
    return row ? this.mapOrg(row) : null;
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
    if (existing) {
      this.db
        .prepare(
          `UPDATE organizations SET name = ?, reg_or_fssai_no = ?, is_80g_verified = ?, address = ?, city = ?, lat = ?, lng = ?
           WHERE id = ?`
        )
        .run(
          input.name,
          input.reg_or_fssai_no ?? existing.reg_or_fssai_no,
          input.is_80g_verified === undefined ? (existing.is_80g_verified ? 1 : 0) : input.is_80g_verified ? 1 : 0,
          input.address,
          input.city ?? existing.city,
          input.lat ?? existing.lat,
          input.lng ?? existing.lng,
          existing.id
        );
      return (await this.getPrimaryOrganization(userId, input.org_type))!;
    }
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO organizations (id, owner_id, org_type, name, reg_or_fssai_no, is_80g_verified, address, city, lat, lng, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        userId,
        input.org_type,
        input.name,
        input.reg_or_fssai_no ?? null,
        input.is_80g_verified ? 1 : 0,
        input.address,
        input.city ?? 'Kot Kapura',
        input.lat ?? KOT_KAPURA_CENTER.lat,
        input.lng ?? KOT_KAPURA_CENTER.lng,
        new Date().toISOString()
      );
    return (await this.getPrimaryOrganization(userId, input.org_type))!;
  }

  private mapListingRow(
    row: Record<string, unknown>,
    refLat?: number,
    refLng?: number,
    bookmarkedIds?: Set<string>,
    favDonorIds?: Set<string>
  ): FoodListingView {
    const lat = Number(row.lat);
    const lng = Number(row.lng);
    const distance =
      refLat !== undefined && refLng !== undefined ? Math.round(haversineMeters(refLat, refLng, lat, lng)) : null;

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
      lat,
      lng,
      prepared_at: String(row.prepared_at),
      expires_at: String(row.expires_at),
      status: row.status as FoodListingView['status'],
      created_at: String(row.created_at),
      distance_meters: distance,
      is_bookmarked: bookmarkedIds ? bookmarkedIds.has(String(row.id)) : false,
      is_favorite_donor: favDonorIds ? favDonorIds.has(String(row.donor_org_id)) : false,
    };
  }

  private getSavedSets(userId?: string): { bookmarked: Set<string>; favDonors: Set<string> } {
    const bookmarked = new Set<string>();
    const favDonors = new Set<string>();
    if (!userId) return { bookmarked, favDonors };
    const rows = this.db.prepare('SELECT listing_id, favorited_donor_org_id FROM saved_items WHERE user_id = ?').all(userId);
    for (const r of rows) {
      if (r.listing_id) bookmarked.add(String(r.listing_id));
      if (r.favorited_donor_org_id) favDonors.add(String(r.favorited_donor_org_id));
    }
    return { bookmarked, favDonors };
  }

  async listListings(filter: ListingFilter): Promise<FoodListingView[]> {
    const where: string[] = [];
    const params: (string | number | null)[] = [];

    if (filter.donor_org_id) {
      where.push('l.donor_org_id = ?');
      params.push(filter.donor_org_id);
    }
    if (filter.status && filter.status !== 'all') {
      where.push('l.status = ?');
      params.push(filter.status);
    } else if (!filter.status && !filter.donor_org_id) {
      where.push("l.status = 'available'");
      where.push('l.expires_at > ?');
      params.push(new Date().toISOString());
    }
    if (filter.veg_only) {
      where.push("l.food_category = 'veg'");
    }
    if (filter.min_meals && filter.min_meals > 0) {
      where.push('l.meals_count >= ?');
      params.push(filter.min_meals);
    }
    if (filter.expiring_within_mins && filter.expiring_within_mins > 0) {
      const cutoff = new Date(Date.now() + filter.expiring_within_mins * 60000).toISOString();
      where.push('l.expires_at <= ?');
      params.push(cutoff);
    }
    if (filter.search) {
      const q = `%${filter.search.trim().toLowerCase()}%`;
      where.push('(LOWER(l.title) LIKE ? OR LOWER(o.name) LIKE ? OR LOWER(l.pickup_address) LIKE ?)');
      params.push(q, q, q);
    }

    const sql = `
      SELECT l.*, o.name AS donor_name, o.reg_or_fssai_no AS donor_fssai,
             u.rating AS donor_rating, u.is_verified AS donor_verified, u.phone AS donor_phone
      FROM food_listings l
      JOIN organizations o ON o.id = l.donor_org_id
      JOIN users u ON u.id = o.owner_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY l.created_at DESC
    `;

    const rows = this.db.prepare(sql).all(...params);
    const { bookmarked, favDonors } = this.getSavedSets(filter.user_id);

    let mapped = rows.map((r) => this.mapListingRow(r, filter.lat, filter.lng, bookmarked, favDonors));
    if (filter.lat !== undefined && filter.lng !== undefined && filter.radius_meters) {
      mapped = mapped.filter((item) => (item.distance_meters ?? 0) <= filter.radius_meters!);
    }
    if (filter.lat !== undefined && filter.lng !== undefined) {
      mapped.sort((a, b) => (a.distance_meters ?? 0) - (b.distance_meters ?? 0));
    }
    return mapped;
  }

  async getListingById(id: string, userId?: string): Promise<FoodListingView | null> {
    const row = this.db
      .prepare(
        `SELECT l.*, o.name AS donor_name, o.reg_or_fssai_no AS donor_fssai,
                u.rating AS donor_rating, u.is_verified AS donor_verified, u.phone AS donor_phone
         FROM food_listings l
         JOIN organizations o ON o.id = l.donor_org_id
         JOIN users u ON u.id = o.owner_id
         WHERE l.id = ? LIMIT 1`
      )
      .get(id);
    if (!row) return null;
    const { bookmarked, favDonors } = this.getSavedSets(userId);
    return this.mapListingRow(row, undefined, undefined, bookmarked, favDonors);
  }

  async createListing(input: CreateListingInput): Promise<FoodListingView> {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO food_listings (id, donor_org_id, title, meals_count, food_category, packaging_notes, image_url, pickup_address, lat, lng, prepared_at, expires_at, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', ?)`
      )
      .run(
        id,
        input.donor_org_id,
        input.title,
        input.meals_count,
        input.food_category,
        input.packaging_notes,
        input.image_url ?? null,
        input.pickup_address,
        input.lat,
        input.lng,
        now,
        input.expires_at,
        now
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
    const pickupId = randomUUID();
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const listingRow = this.db.prepare('SELECT * FROM food_listings WHERE id = ?').get(listingId);
      if (!listingRow) {
        throw Object.assign(new Error('Listing not found'), { status: 404 });
      }
      if (listingRow.status !== 'available') {
        throw Object.assign(new Error('Listing already claimed or unavailable'), { status: 409 });
      }
      if (String(listingRow.expires_at) <= now) {
        this.db.prepare("UPDATE food_listings SET status = 'expired' WHERE id = ?").run(listingId);
        throw Object.assign(new Error('Listing has expired'), { status: 409 });
      }

      const nextStatus = volunteerId ? 'en_route' : 'claimed';
      this.db.prepare('UPDATE food_listings SET status = ? WHERE id = ?').run(nextStatus, listingId);

      this.db
        .prepare(
          `INSERT INTO pickups (id, order_code, listing_id, ngo_org_id, volunteer_id, handover_otp, otp_expires_at, claimed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(pickupId, orderCode, listingId, ngoOrgId, volunteerId, otp, otpExpiresAt, now);

      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // already rolled back
      }
      throw err;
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
      otp_expires_at: String(row.otp_expires_at),
      claimed_at: String(row.claimed_at),
      picked_up_at: row.picked_up_at ? String(row.picked_up_at) : null,
      completed_at: row.completed_at ? String(row.completed_at) : null,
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
             v.lat AS volunteer_lat, v.lng AS volunteer_lng,
             vu.full_name AS volunteer_name, vu.phone AS volunteer_phone,
             l.title AS listing_title, l.meals_count, l.food_category, l.packaging_notes,
             l.pickup_address, l.lat AS listing_lat, l.lng AS listing_lng, l.status AS listing_status,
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

    const whereClause =
      orgType === 'donor' ? 'WHERE l.donor_org_id = ?' : 'WHERE p.ngo_org_id = ?';

    const rows = this.db
      .prepare(`${this.basePickupSelect()} ${whereClause} ORDER BY p.claimed_at DESC`)
      .all(org.id);
    return rows.map((r) => this.mapPickupRow(r));
  }

  async getPickupById(pickupId: string): Promise<PickupView | null> {
    const row = this.db.prepare(`${this.basePickupSelect()} WHERE p.id = ? LIMIT 1`).get(pickupId);
    return row ? this.mapPickupRow(row) : null;
  }

  async verifyPickupOtp(pickupId: string, otp: string): Promise<PickupView> {
    const pickup = await this.getPickupById(pickupId);
    if (!pickup) {
      throw Object.assign(new Error('Pickup not found'), { status: 404 });
    }
    if (pickup.listing_status === 'completed') {
      throw Object.assign(new Error('Pickup already completed'), { status: 409 });
    }
    if (pickup.handover_otp !== otp.trim()) {
      throw Object.assign(new Error('Invalid 4-digit OTP'), { status: 400 });
    }
    if (new Date(pickup.otp_expires_at).getTime() < Date.now()) {
      throw Object.assign(new Error('OTP expired. Request a new OTP from NGO.'), { status: 410 });
    }
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare('UPDATE pickups SET picked_up_at = COALESCE(picked_up_at, ?), completed_at = ? WHERE id = ?')
        .run(now, now, pickupId);
      this.db.prepare("UPDATE food_listings SET status = 'completed' WHERE id = ?").run(pickup.listing_id);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return (await this.getPickupById(pickupId))!;
  }

  async resendPickupOtp(pickupId: string, otp: string, otpExpiresAt: string): Promise<PickupView> {
    const pickup = await this.getPickupById(pickupId);
    if (!pickup) {
      throw Object.assign(new Error('Pickup not found'), { status: 404 });
    }
    this.db
      .prepare('UPDATE pickups SET handover_otp = ?, otp_expires_at = ? WHERE id = ?')
      .run(otp, otpExpiresAt, pickupId);
    return (await this.getPickupById(pickupId))!;
  }

  async updatePickupStatus(pickupId: string, status: 'en_route' | 'arrived'): Promise<PickupView> {
    const pickup = await this.getPickupById(pickupId);
    if (!pickup) {
      throw Object.assign(new Error('Pickup not found'), { status: 404 });
    }
    this.db.prepare('UPDATE food_listings SET status = ? WHERE id = ?').run(status, pickup.listing_id);
    if (status === 'arrived') {
      this.db
        .prepare('UPDATE pickups SET picked_up_at = COALESCE(picked_up_at, ?) WHERE id = ?')
        .run(new Date().toISOString(), pickupId);
    }
    return (await this.getPickupById(pickupId))!;
  }

  async listVolunteers(ngoOrgId: string): Promise<VolunteerView[]> {
    const ngo = this.db.prepare('SELECT lat, lng FROM organizations WHERE id = ?').get(ngoOrgId) as
      | { lat: number; lng: number }
      | undefined;

    const rows = this.db
      .prepare(
        `SELECT v.*, u.full_name, u.phone, u.email, u.rating
         FROM volunteers v
         JOIN users u ON u.id = v.user_id
         WHERE v.ngo_id = ?
         ORDER BY v.is_online DESC, u.full_name ASC`
      )
      .all(ngoOrgId);

    return rows.map((r) => {
      const lat = r.lat !== null && r.lat !== undefined ? Number(r.lat) : null;
      const lng = r.lng !== null && r.lng !== undefined ? Number(r.lng) : null;
      return {
        id: String(r.id),
        user_id: String(r.user_id),
        ngo_id: String(r.ngo_id),
        full_name: String(r.full_name),
        phone: r.phone ? String(r.phone) : null,
        email: r.email ? String(r.email) : null,
        rating: Number(r.rating),
        is_online: Boolean(r.is_online),
        lat,
        lng,
        last_ping: r.last_ping ? String(r.last_ping) : null,
        distance_meters:
          ngo && lat !== null && lng !== null ? Math.round(haversineMeters(ngo.lat, ngo.lng, lat, lng)) : null,
      };
    });
  }

  async createVolunteer(
    ngoOrgId: string,
    input: { full_name: string; phone?: string | null; email?: string | null; lat?: number; lng?: number }
  ): Promise<VolunteerView> {
    const userId = randomUUID();
    const volId = randomUUID();
    const now = new Date().toISOString();
    const passHash = buildSeedPasswordHash();
    const lat = input.lat ?? KOT_KAPURA_CENTER.lat + (Math.random() - 0.5) * 0.01;
    const lng = input.lng ?? KOT_KAPURA_CENTER.lng + (Math.random() - 0.5) * 0.01;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO users (id, full_name, email, phone, password_hash, active_role, is_verified, rating, total_reviews, created_at)
           VALUES (?, ?, ?, ?, ?, 'volunteer', 1, 5.0, 1, ?)`
        )
        .run(userId, input.full_name, input.email ?? null, input.phone ?? null, passHash, now);

      this.db
        .prepare(
          `INSERT INTO volunteers (id, user_id, ngo_id, is_online, lat, lng, last_ping)
           VALUES (?, ?, ?, 1, ?, ?, ?)`
        )
        .run(volId, userId, ngoOrgId, lat, lng, now);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const list = await this.listVolunteers(ngoOrgId);
    return list.find((v) => v.id === volId)!;
  }

  async toggleVolunteerOnline(volunteerId: string, isOnline: boolean): Promise<VolunteerView | null> {
    const row = this.db.prepare('SELECT ngo_id FROM volunteers WHERE id = ?').get(volunteerId) as
      | { ngo_id: string }
      | undefined;
    if (!row) return null;
    this.db
      .prepare('UPDATE volunteers SET is_online = ?, last_ping = ? WHERE id = ?')
      .run(isOnline ? 1 : 0, new Date().toISOString(), volunteerId);
    const list = await this.listVolunteers(row.ngo_id);
    return list.find((v) => v.id === volunteerId) ?? null;
  }

  async updateVolunteerLocation(volunteerId: string, lat: number, lng: number): Promise<VolunteerView | null> {
    const row = this.db.prepare('SELECT ngo_id FROM volunteers WHERE id = ?').get(volunteerId) as
      | { ngo_id: string }
      | undefined;
    if (!row) return null;
    this.db
      .prepare('UPDATE volunteers SET lat = ?, lng = ?, last_ping = ? WHERE id = ?')
      .run(lat, lng, new Date().toISOString(), volunteerId);
    const list = await this.listVolunteers(row.ngo_id);
    return list.find((v) => v.id === volunteerId) ?? null;
  }

  async getSavedItems(userId: string): Promise<{
    bookmarked_listings: FoodListingView[];
    favorite_donors: (OrganizationRecord & { active_listings_count: number })[];
  }> {
    const listingRows = this.db
      .prepare(
        `SELECT l.*, o.name AS donor_name, o.reg_or_fssai_no AS donor_fssai,
                u.rating AS donor_rating, u.is_verified AS donor_verified, u.phone AS donor_phone
         FROM saved_items s
         JOIN food_listings l ON l.id = s.listing_id
         JOIN organizations o ON o.id = l.donor_org_id
         JOIN users u ON u.id = o.owner_id
         WHERE s.user_id = ? AND s.listing_id IS NOT NULL
         ORDER BY s.created_at DESC`
      )
      .all(userId);

    const { bookmarked, favDonors } = this.getSavedSets(userId);
    const bookmarked_listings = listingRows.map((r) =>
      this.mapListingRow(r, undefined, undefined, bookmarked, favDonors)
    );

    const donorRows = this.db
      .prepare(
        `SELECT o.*,
                (SELECT COUNT(*) FROM food_listings fl WHERE fl.donor_org_id = o.id AND fl.status = 'available') AS active_listings_count
         FROM saved_items s
         JOIN organizations o ON o.id = s.favorited_donor_org_id
         WHERE s.user_id = ? AND s.favorited_donor_org_id IS NOT NULL
         ORDER BY s.created_at DESC`
      )
      .all(userId);

    const favorite_donors = donorRows.map((r) => ({
      ...this.mapOrg(r),
      active_listings_count: Number(r.active_listings_count ?? 0),
    }));

    return { bookmarked_listings, favorite_donors };
  }

  async toggleSavedItem(
    userId: string,
    target: { listing_id?: string; favorited_donor_org_id?: string }
  ): Promise<{ saved: boolean }> {
    if (target.listing_id) {
      const existing = this.db
        .prepare('SELECT id FROM saved_items WHERE user_id = ? AND listing_id = ?')
        .get(userId, target.listing_id) as { id: string } | undefined;
      if (existing) {
        this.db.prepare('DELETE FROM saved_items WHERE id = ?').run(existing.id);
        return { saved: false };
      }
      this.db
        .prepare('INSERT INTO saved_items (id, user_id, listing_id, favorited_donor_org_id, created_at) VALUES (?, ?, ?, NULL, ?)')
        .run(randomUUID(), userId, target.listing_id, new Date().toISOString());
      return { saved: true };
    }
    if (target.favorited_donor_org_id) {
      const existing = this.db
        .prepare('SELECT id FROM saved_items WHERE user_id = ? AND favorited_donor_org_id = ?')
        .get(userId, target.favorited_donor_org_id) as { id: string } | undefined;
      if (existing) {
        this.db.prepare('DELETE FROM saved_items WHERE id = ?').run(existing.id);
        return { saved: false };
      }
      this.db
        .prepare('INSERT INTO saved_items (id, user_id, listing_id, favorited_donor_org_id, created_at) VALUES (?, ?, NULL, ?, ?)')
        .run(randomUUID(), userId, target.favorited_donor_org_id, new Date().toISOString());
      return { saved: true };
    }
    throw Object.assign(new Error('listing_id or favorited_donor_org_id required'), { status: 400 });
  }

  async getImpactSummary(userId: string, role: UserRole): Promise<ImpactSummary> {
    const user = await this.findUserById(userId);
    const orgType: OrgType = role === 'donor' ? 'donor' : 'ngo';
    const org = await this.getPrimaryOrganization(userId, orgType);

    if (orgType === 'donor' && org) {
      const row = this.db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN status = 'completed' THEN meals_count ELSE 0 END), 0) AS completed_meals,
             COALESCE(SUM(CASE WHEN status != 'expired' AND status != 'cancelled' THEN meals_count ELSE 0 END), 0) AS total_donated,
             COUNT(CASE WHEN status IN ('available', 'claimed', 'en_route', 'arrived') THEN 1 END) AS active_count,
             COUNT(CASE WHEN status = 'completed' THEN 1 END) AS pickups_done
           FROM food_listings
           WHERE donor_org_id = ?`
        )
        .get(org.id) as Record<string, number>;
      const mealsRescued = Number(row.completed_meals ?? 0);
      return {
        meals_rescued: mealsRescued,
        pickups_completed: Number(row.pickups_done ?? 0),
        co2_saved_kg: Number((mealsRescued * 2.5).toFixed(1)),
        active_listings: Number(row.active_count ?? 0),
        total_meals_donated: Number(row.total_donated ?? 0),
        rating: user?.rating ?? 4.9,
      };
    }

    if (org) {
      const row = this.db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN l.status = 'completed' THEN l.meals_count ELSE 0 END), 0) AS rescued_meals,
             COUNT(CASE WHEN l.status = 'completed' THEN 1 END) AS pickups_done
           FROM pickups p
           JOIN food_listings l ON l.id = p.listing_id
           WHERE p.ngo_org_id = ?`
        )
        .get(org.id) as Record<string, number>;
      const activeRow = this.db
        .prepare("SELECT COUNT(*) AS cnt FROM food_listings WHERE status = 'available'")
        .get() as { cnt: number };
      const mealsRescued = Number(row.rescued_meals ?? 0);
      return {
        meals_rescued: mealsRescued,
        pickups_completed: Number(row.pickups_done ?? 0),
        co2_saved_kg: Number((mealsRescued * 2.5).toFixed(1)),
        active_listings: Number(activeRow.cnt ?? 0),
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
    const now = new Date().toISOString();
    const rows = this.db
      .prepare("SELECT id FROM food_listings WHERE status = 'available' AND expires_at <= ?")
      .all(now) as { id: string }[];
    if (rows.length === 0) return [];
    this.db
      .prepare("UPDATE food_listings SET status = 'expired' WHERE status = 'available' AND expires_at <= ?")
      .run(now);
    return rows.map((r) => String(r.id));
  }
}
