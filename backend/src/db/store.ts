import type {
  FoodCategory,
  FoodListingView,
  ImpactSummary,
  ListingStatus,
  OrganizationRecord,
  OrgType,
  PickupView,
  UserRecord,
  UserRole,
  VolunteerView,
} from '../types.js';

export interface ListingFilter {
  lat?: number;
  lng?: number;
  radius_meters?: number;
  veg_only?: boolean;
  expiring_within_mins?: number;
  min_meals?: number;
  search?: string;
  donor_org_id?: string;
  status?: ListingStatus | 'all';
  user_id?: string;
}

export interface CreateUserInput {
  full_name: string;
  email: string | null;
  phone: string | null;
  password_hash: string;
  active_role: UserRole;
  org_name?: string;
  org_type?: OrgType;
  reg_or_fssai_no?: string | null;
  is_80g_verified?: boolean;
  address?: string;
  city?: string;
  lat?: number;
  lng?: number;
}

export interface CreateListingInput {
  donor_org_id: string;
  title: string;
  meals_count: number;
  food_category: FoodCategory;
  packaging_notes: string;
  image_url?: string | null;
  pickup_address: string;
  lat: number;
  lng: number;
  expires_at: string;
}

export interface ClaimResult {
  pickup: PickupView;
  listing: FoodListingView;
}

export interface Store {
  init(): Promise<void>;
  seed(): Promise<void>;
  close(): Promise<void>;

  findUserByContact(contact: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(input: CreateUserInput): Promise<{ user: UserRecord; organizations: OrganizationRecord[] }>;
  switchUserRole(userId: string, role: UserRole): Promise<UserRecord | null>;
  getUserOrganizations(userId: string): Promise<OrganizationRecord[]>;
  getPrimaryOrganization(userId: string, orgType: OrgType): Promise<OrganizationRecord | null>;
  upsertOrganization(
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
  ): Promise<OrganizationRecord>;

  listListings(filter: ListingFilter): Promise<FoodListingView[]>;
  getListingById(id: string, userId?: string): Promise<FoodListingView | null>;
  createListing(input: CreateListingInput): Promise<FoodListingView>;

  claimListing(
    listingId: string,
    ngoOrgId: string,
    volunteerId: string | null,
    orderCode: string,
    otp: string,
    otpExpiresAt: string
  ): Promise<ClaimResult>;

  getMyPickups(userId: string, role: UserRole): Promise<PickupView[]>;
  getPickupById(pickupId: string): Promise<PickupView | null>;
  verifyPickupOtp(pickupId: string, otp: string): Promise<PickupView>;
  resendPickupOtp(pickupId: string, otp: string, otpExpiresAt: string): Promise<PickupView>;
  updatePickupStatus(pickupId: string, status: 'en_route' | 'arrived'): Promise<PickupView>;

  listVolunteers(ngoOrgId: string): Promise<VolunteerView[]>;
  createVolunteer(
    ngoOrgId: string,
    input: { full_name: string; phone?: string | null; email?: string | null; lat?: number; lng?: number }
  ): Promise<VolunteerView>;
  toggleVolunteerOnline(volunteerId: string, isOnline: boolean): Promise<VolunteerView | null>;
  updateVolunteerLocation(volunteerId: string, lat: number, lng: number): Promise<VolunteerView | null>;

  getSavedItems(userId: string): Promise<{
    bookmarked_listings: FoodListingView[];
    favorite_donors: (OrganizationRecord & { active_listings_count: number })[];
  }>;
  toggleSavedItem(
    userId: string,
    target: { listing_id?: string; favorited_donor_org_id?: string }
  ): Promise<{ saved: boolean }>;

  getImpactSummary(userId: string, role: UserRole): Promise<ImpactSummary>;
  expireOverdueListings(): Promise<string[]>;
}
