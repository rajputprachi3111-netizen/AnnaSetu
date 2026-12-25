export type UserRole = 'donor' | 'ngo' | 'volunteer' | 'admin';
export type OrgType = 'donor' | 'ngo';
export type FoodCategory = 'veg' | 'non_veg';
export type ListingStatus =
  | 'available'
  | 'claimed'
  | 'en_route'
  | 'arrived'
  | 'completed'
  | 'expired'
  | 'cancelled';

export interface UserRecord {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  password_hash: string;
  active_role: UserRole;
  is_verified: boolean;
  rating: number;
  total_reviews: number;
  fcm_token: string | null;
  created_at: string;
}

export interface OrganizationRecord {
  id: string;
  owner_id: string;
  org_type: OrgType;
  name: string;
  reg_or_fssai_no: string | null;
  is_80g_verified: boolean;
  address: string;
  city: string;
  lat: number;
  lng: number;
  created_at: string;
}

export interface VolunteerView {
  id: string;
  user_id: string;
  ngo_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  rating: number;
  is_online: boolean;
  lat: number | null;
  lng: number | null;
  last_ping: string | null;
  distance_meters?: number | null;
}

export interface FoodListingView {
  id: string;
  donor_org_id: string;
  donor_name: string;
  donor_fssai: string | null;
  donor_rating: number;
  donor_verified: boolean;
  donor_phone: string | null;
  title: string;
  meals_count: number;
  food_category: FoodCategory;
  packaging_notes: string;
  image_url: string | null;
  pickup_address: string;
  lat: number;
  lng: number;
  prepared_at: string;
  expires_at: string;
  status: ListingStatus;
  created_at: string;
  distance_meters?: number | null;
  is_bookmarked?: boolean;
  is_favorite_donor?: boolean;
}

export interface PickupView {
  id: string;
  order_code: string;
  listing_id: string;
  ngo_org_id: string;
  ngo_name: string;
  ngo_80g_verified: boolean;
  volunteer_id: string | null;
  volunteer_name: string | null;
  volunteer_phone: string | null;
  volunteer_lat: number | null;
  volunteer_lng: number | null;
  handover_otp: string;
  otp_expires_at: string;
  claimed_at: string;
  picked_up_at: string | null;
  completed_at: string | null;
  listing_title: string;
  meals_count: number;
  food_category: FoodCategory;
  packaging_notes: string;
  pickup_address: string;
  listing_lat: number;
  listing_lng: number;
  listing_status: ListingStatus;
  donor_org_id: string;
  donor_name: string;
  donor_phone: string | null;
}

export interface ImpactSummary {
  meals_rescued: number;
  pickups_completed: number;
  co2_saved_kg: number;
  active_listings: number;
  total_meals_donated: number;
  rating: number;
}
