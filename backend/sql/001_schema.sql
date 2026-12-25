-- Food Donation Connect: PostgreSQL + PostGIS Schema
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('donor', 'ngo', 'volunteer', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE org_type AS ENUM ('donor', 'ngo');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE food_category AS ENUM ('veg', 'non_veg');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE listing_status AS ENUM (
    'available', 'claimed', 'en_route', 'arrived', 'completed', 'expired', 'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  active_role user_role NOT NULL DEFAULT 'donor',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  rating NUMERIC(3,2) NOT NULL DEFAULT 4.80,
  total_reviews INTEGER NOT NULL DEFAULT 0,
  fcm_token TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_contact_check CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_type org_type NOT NULL,
  name TEXT NOT NULL,
  reg_or_fssai_no TEXT,
  is_80g_verified BOOLEAN NOT NULL DEFAULT FALSE,
  address TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Kot Kapura',
  location GEOGRAPHY(POINT, 4326) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_organizations_location ON organizations USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_organizations_owner ON organizations (owner_id);

CREATE TABLE IF NOT EXISTS volunteers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ngo_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  current_location GEOGRAPHY(POINT, 4326),
  last_ping TIMESTAMPTZ,
  UNIQUE (user_id, ngo_id)
);

CREATE INDEX IF NOT EXISTS idx_volunteers_location ON volunteers USING GIST (current_location);

CREATE TABLE IF NOT EXISTS food_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donor_org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  meals_count INTEGER NOT NULL CHECK (meals_count > 0),
  food_category food_category NOT NULL DEFAULT 'veg',
  packaging_notes TEXT DEFAULT '',
  image_url TEXT,
  pickup_address TEXT NOT NULL,
  location GEOGRAPHY(POINT, 4326) NOT NULL,
  prepared_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  status listing_status NOT NULL DEFAULT 'available',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_food_listings_location ON food_listings USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_food_listings_status_expires ON food_listings (status, expires_at);

CREATE TABLE IF NOT EXISTS pickups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code VARCHAR(16) UNIQUE NOT NULL,
  listing_id UUID UNIQUE NOT NULL REFERENCES food_listings(id) ON DELETE CASCADE,
  ngo_org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  volunteer_id UUID REFERENCES volunteers(id) ON DELETE SET NULL,
  handover_otp VARCHAR(6) NOT NULL,
  otp_expires_at TIMESTAMPTZ NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  picked_up_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS saved_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id UUID REFERENCES food_listings(id) ON DELETE CASCADE,
  favorited_donor_org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT saved_target_check CHECK (
    (listing_id IS NOT NULL AND favorited_donor_org_id IS NULL) OR
    (listing_id IS NULL AND favorited_donor_org_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_user_listing
  ON saved_items (user_id, listing_id) WHERE listing_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_user_donor
  ON saved_items (user_id, favorited_donor_org_id) WHERE favorited_donor_org_id IS NOT NULL;
