import { io, type Socket } from 'socket.io-client';
import type {
  FoodCategory,
  FoodListing,
  ImpactSummary,
  ListingStatus,
  Organization,
  OrgType,
  Pickup,
  User,
  UserRole,
  Volunteer,
} from './types';

const TOKEN_KEY = 'fdc_access_token';
const REFRESH_KEY = 'fdc_refresh_token';
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;

let onUnauthorized: (() => void) | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY);
}

export function setStoredTokens(accessToken: string, refreshToken?: string): void {
  localStorage.setItem(TOKEN_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearStoredTokens(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

async function tryRefreshAccessToken(): Promise<string | null> {
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;

  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) return null;
        const body = (await res.json()) as { accessToken?: string; refreshToken?: string };
        if (!body.accessToken) return null;
        setStoredTokens(body.accessToken, body.refreshToken);
        return body.accessToken;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function request<T>(path: string, options: RequestInit = {}, canRetry = true): Promise<T> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  if (
    res.status === 401 &&
    canRetry &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/register') &&
    !path.startsWith('/auth/refresh')
  ) {
    const newAccessToken = await tryRefreshAccessToken();
    if (newAccessToken) {
      return request<T>(path, options, false);
    }
    clearStoredTokens();
    onUnauthorized?.();
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return body as T;
}

export const api = {
  login(contact: string, password: string) {
    return request<{
      user: User;
      organizations: Organization[];
      accessToken: string;
      refreshToken: string;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ contact, password }),
    });
  },

  register(payload: {
    full_name: string;
    email?: string;
    phone?: string;
    password: string;
    active_role: UserRole;
    org_name: string;
    reg_or_fssai_no?: string;
    is_80g_verified?: boolean;
    address?: string;
  }) {
    return request<{
      user: User;
      organizations: Organization[];
      accessToken: string;
      refreshToken: string;
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  me() {
    return request<{ user: User; organizations: Organization[] }>('/auth/me');
  },

  switchRole(active_role: UserRole) {
    return request<{
      user: User;
      organizations: Organization[];
      accessToken: string;
      refreshToken: string;
    }>('/users/switch-role', {
      method: 'PATCH',
      body: JSON.stringify({ active_role }),
    });
  },

  updateOrganization(payload: {
    org_type: OrgType;
    name: string;
    reg_or_fssai_no?: string;
    is_80g_verified?: boolean;
    address: string;
    city?: string;
  }) {
    return request<{ organization: Organization }>('/users/organization', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getListings(params: {
    lat?: number;
    lng?: number;
    radius_meters?: number;
    veg_only?: boolean;
    expiring_within_mins?: number;
    min_meals?: number;
    search?: string;
    mine?: boolean;
    status?: ListingStatus | 'all';
  } = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== false) {
        qs.set(k, String(v));
      }
    }
    const q = qs.toString();
    return request<{ listings: FoodListing[] }>(`/listings${q ? `?${q}` : ''}`);
  },

  createListing(payload: {
    title: string;
    meals_count: number;
    food_category: FoodCategory;
    packaging_notes: string;
    pickup_address: string;
    expires_in_hours: number;
    lat?: number;
    lng?: number;
  }) {
    return request<{ listing: FoodListing }>('/listings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  claimListing(listingId: string, volunteer_id?: string | null) {
    return request<{ pickup: Pickup; listing: FoodListing }>(`/listings/${listingId}/claim`, {
      method: 'POST',
      body: JSON.stringify({ volunteer_id: volunteer_id || null }),
    });
  },

  getMyPickups() {
    return request<{ pickups: Pickup[] }>('/pickups/my-pickups');
  },

  verifyOtp(pickupId: string, otp: string) {
    return request<{ pickup: Pickup }>(`/pickups/${pickupId}/verify-otp`, {
      method: 'POST',
      body: JSON.stringify({ otp }),
    });
  },

  resendOtp(pickupId: string) {
    return request<{ pickup: Pickup }>(`/pickups/${pickupId}/resend-otp`, {
      method: 'POST',
    });
  },

  updatePickupStatus(pickupId: string, status: 'en_route' | 'arrived') {
    return request<{ pickup: Pickup }>(`/pickups/${pickupId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
  },

  simulateMove(pickupId: string) {
    return request<{ lat: number; lng: number; eta_mins: number; distance_meters: number }>(
      `/pickups/${pickupId}/simulate-move`,
      { method: 'POST' }
    );
  },

  getVolunteers() {
    return request<{ volunteers: Volunteer[] }>('/volunteers');
  },

  createVolunteer(payload: { full_name: string; phone?: string; email?: string }) {
    return request<{ volunteer: Volunteer }>('/volunteers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  toggleVolunteerStatus(volunteerId: string, is_online: boolean) {
    return request<{ volunteer: Volunteer }>(`/volunteers/${volunteerId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_online }),
    });
  },

  getSaved() {
    return request<{
      bookmarked_listings: FoodListing[];
      favorite_donors: (Organization & { active_listings_count: number })[];
    }>('/saved');
  },

  toggleSaved(target: { listing_id?: string; favorited_donor_org_id?: string }) {
    return request<{ saved: boolean }>('/saved/toggle', {
      method: 'POST',
      body: JSON.stringify(target),
    });
  },

  getImpactSummary() {
    return request<{ summary: ImpactSummary }>('/impact/summary');
  },
};

export function createRealtimeSocket(): Socket {
  return io(SOCKET_URL, {
    transports: ['websocket', 'polling'],
  });
}

export function formatDistance(meters?: number | null): string {
  if (meters === null || meters === undefined) return 'Nearby';
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatTimeRemaining(expiresAt: string): { label: string; urgent: boolean } {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return { label: 'Expired', urgent: true };
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return { label: `${mins}m left`, urgent: true };
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return { label: `${hrs}h ${remMins}m left`, urgent: hrs < 1 };
}
