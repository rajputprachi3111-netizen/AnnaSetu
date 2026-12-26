-- Food Donation Connect (AnnaSetu): PostgreSQL Schema (no PostGIS required)
-- Uses built-in gen_random_uuid() (PostgreSQL 13+) and a pure SQL haversine_meters() function.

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

CREATE OR REPLACE FUNCTION haversine_meters(
  lat1 DOUBLE PRECISION,
  lng1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lng2 DOUBLE PRECISION
) RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
STRICT
PARALLEL SAFE
AS $$
  SELECT 6371000.0 * 2.0 * ATAN2(
    SQRT(
      LEAST(1.0,
        POWER(SIN(RADIANS(lat2 - lat1) / 2.0), 2) +
        COS(RADIANS(lat1)) * COS(RADIANS(lat2)) * POWER(SIN(RADIANS(lng2 - lng1) / 2.0), 2)
      )
    ),
    SQRT(
      GREATEST(0.0,
        1.0 - LEAST(1.0,
          POWER(SIN(RADIANS(lat2 - lat1) / 2.0), 2) +
          COS(RADIANS(lat1)) * COS(RADIANS(lat2)) * POWER(SIN(RADIANS(lng2 - lng1) / 2.0), 2)
        )
      )
    )
  );
$$;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  active_role user_role NOT NULL DEFAULT 'donor',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  rating NUMERIC(3,2) NOT NULL DEFAULT 4.80 CHECK (rating >= 0 AND rating <= 5),
  total_reviews INTEGER NOT NULL DEFAULT 0 CHECK (total_reviews >= 0),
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
  lat DOUBLE PRECISION NOT NULL CHECK (lat >= -90 AND lat <= 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng >= -180 AND lng <= 180),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_organizations_owner ON organizations (owner_id);
CREATE INDEX IF NOT EXISTS idx_organizations_type ON organizations (org_type);
CREATE INDEX IF NOT EXISTS idx_organizations_lat_lng ON organizations (lat, lng);

CREATE TABLE IF NOT EXISTS volunteers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ngo_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  current_lat DOUBLE PRECISION CHECK (current_lat IS NULL OR (current_lat >= -90 AND current_lat <= 90)),
  current_lng DOUBLE PRECISION CHECK (current_lng IS NULL OR (current_lng >= -180 AND current_lng <= 180)),
  last_ping TIMESTAMPTZ,
  UNIQUE (user_id, ngo_id)
);

CREATE INDEX IF NOT EXISTS idx_volunteers_ngo_online ON volunteers (ngo_id, is_online);
CREATE INDEX IF NOT EXISTS idx_volunteers_lat_lng ON volunteers (current_lat, current_lng);

CREATE TABLE IF NOT EXISTS food_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donor_org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  meals_count INTEGER NOT NULL CHECK (meals_count > 0),
  food_category food_category NOT NULL DEFAULT 'veg',
  packaging_notes TEXT DEFAULT '',
  image_url TEXT,
  pickup_address TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL CHECK (lat >= -90 AND lat <= 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng >= -180 AND lng <= 180),
  prepared_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  status listing_status NOT NULL DEFAULT 'available',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_food_listings_donor ON food_listings (donor_org_id);
CREATE INDEX IF NOT EXISTS idx_food_listings_status_expires ON food_listings (status, expires_at);
CREATE INDEX IF NOT EXISTS idx_food_listings_lat_lng ON food_listings (lat, lng);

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

CREATE INDEX IF NOT EXISTS idx_pickups_ngo ON pickups (ngo_org_id);
CREATE INDEX IF NOT EXISTS idx_pickups_volunteer ON pickups (volunteer_id);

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
