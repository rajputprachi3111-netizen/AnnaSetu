import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Bookmark,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  Heart,
  Leaf,
  LogOut,
  Map as MapIcon,
  MapPin,
  Navigation,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { api, formatDistance, formatTimeRemaining } from '../api';
import type { FoodListing, ImpactSummary, Organization, Pickup, User, Volunteer } from '../types';
import { BrandMark } from './BrandMark';
import { OtpDialog } from './OtpDialog';
import { RadarMap } from './RadarMap';

type NgoTab = 'feed' | 'map' | 'pickups' | 'saved' | 'volunteers' | 'impact';
type FeedFilter = 'all' | 'veg' | 'expiring' | 'nearest' | 'bulk';

interface NgoPortalProps {
  user: User;
  ngoOrg: Organization | null;
  listings: FoodListing[];
  pickups: Pickup[];
  volunteers: Volunteer[];
  impact: ImpactSummary | null;
  liveVolunteerPos: { pickup_id: string; lat: number; lng: number; eta_mins: number } | null;
  simulatingPickupId: string | null;
  onToggleSimulation: (pickupId: string) => void;
  onRefresh: () => Promise<void>;
  onSwitchToDonor: () => Promise<void>;
  onLogout: () => void;
  onNotify: (msg: string) => void;
}

function formatOtpCountdown(expiresAt: string, nowMs: number): string {
  const diff = Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
  const mins = String(Math.floor(diff / 60)).padStart(2, '0');
  const secs = String(diff % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function NgoPortal({
  ngoOrg,
  listings,
  pickups,
  volunteers,
  impact,
  liveVolunteerPos,
  simulatingPickupId,
  onToggleSimulation,
  onRefresh,
  onSwitchToDonor,
  onLogout,
  onNotify,
}: NgoPortalProps) {
  const [tab, setTab] = useState<NgoTab>('feed');
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedListingId, setSelectedListingId] = useState<string | null>(listings[0]?.id ?? null);
  const [selectedVolunteerId, setSelectedVolunteerId] = useState<string>(
    volunteers.find((v) => v.is_online)?.id ?? volunteers[0]?.id ?? ''
  );
  const [claiming, setClaiming] = useState(false);

  // Right rail quick OTP input
  const [quickOtp, setQuickOtp] = useState('');
  const [verifyingQuickOtp, setVerifyingQuickOtp] = useState(false);

  const [savedData, setSavedData] = useState<{
    bookmarked_listings: FoodListing[];
    favorite_donors: (Organization & { active_listings_count: number })[];
  }>({ bookmarked_listings: [], favorite_donors: [] });
  const [savedSubTab, setSavedSubTab] = useState<'listings' | 'donors'>('listings');

  const [otpPickup, setOtpPickup] = useState<Pickup | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  // Add Volunteer Modal
  const addVolDialogRef = useRef<HTMLDialogElement>(null);
  const [volName, setVolName] = useState('');
  const [volPhone, setVolPhone] = useState('');
  const [addingVol, setAddingVol] = useState(false);
  const addVolTitleId = useId();

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!selectedListingId && listings.length > 0) {
      setSelectedListingId(listings[0].id);
    } else if (selectedListingId && !listings.some((l) => l.id === selectedListingId)) {
      setSelectedListingId(listings[0]?.id ?? null);
    }
  }, [listings, selectedListingId]);

  useEffect(() => {
    if (!selectedVolunteerId && volunteers.length > 0) {
      setSelectedVolunteerId(volunteers.find((v) => v.is_online)?.id ?? volunteers[0].id);
    }
  }, [volunteers, selectedVolunteerId]);

  async function loadSaved() {
    try {
      const data = await api.getSaved();
      setSavedData(data);
    } catch (err) {
      onNotify((err as Error).message || 'Failed to load saved items.');
    }
  }

  useEffect(() => {
    if (tab === 'saved' || tab === 'pickups') void loadSaved();
  }, [tab]);

  const vegCount = listings.filter((l) => l.food_category === 'veg').length;
  const expiringCount = listings.filter(
    (l) => (new Date(l.expires_at).getTime() - nowMs) / 60000 <= 60
  ).length;

  const filteredListings = listings.filter((item) => {
    if (filter === 'veg' && item.food_category !== 'veg') return false;
    if (filter === 'bulk' && item.meals_count <= 30) return false;
    if (filter === 'nearest' && (item.distance_meters ?? 99999) > 2000) return false;
    if (filter === 'expiring') {
      const minsLeft = (new Date(item.expires_at).getTime() - nowMs) / 60000;
      if (minsLeft > 60) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.donor_name.toLowerCase().includes(q) ||
        item.pickup_address.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const selectedListing =
    filteredListings.find((l) => l.id === selectedListingId) ??
    listings.find((l) => l.id === selectedListingId) ??
    filteredListings[0] ??
    null;

  const activePickups = pickups.filter((p) => p.listing_status !== 'completed');
  const activePickupForMap = activePickups[0] ?? null;
  const onlineVolunteersCount = volunteers.filter((v) => v.is_online).length;

  async function handleClaimListing(listingId: string) {
    setClaiming(true);
    try {
      const volId = selectedVolunteerId || volunteers.find((v) => v.is_online)?.id || null;
      const res = await api.claimListing(listingId, volId);
      onNotify(`Claimed #${res.pickup.order_code}! Handover OTP: ${res.pickup.handover_otp}`);
      await onRefresh();
      setTab('pickups');
    } catch (err) {
      onNotify((err as Error).message);
    } finally {
      setClaiming(false);
    }
  }

  async function handleQuickOtpConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!activePickupForMap) return;
    if (!/^\d{4}$/.test(quickOtp.trim())) {
      onNotify('Enter the 4-digit handover OTP.');
      return;
    }
    setVerifyingQuickOtp(true);
    try {
      await api.verifyOtp(activePickupForMap.id, quickOtp.trim());
      setQuickOtp('');
      onNotify(`Handover verified for #${activePickupForMap.order_code}!`);
      await onRefresh();
    } catch (err) {
      onNotify((err as Error).message);
    } finally {
      setVerifyingQuickOtp(false);
    }
  }

  async function handleToggleSave(target: { listing_id?: string; favorited_donor_org_id?: string }) {
    try {
      const res = await api.toggleSaved(target);
      onNotify(res.saved ? 'Saved to your list.' : 'Removed from Saved Listings.');
      await onRefresh();
      if (tab === 'saved' || tab === 'pickups') await loadSaved();
    } catch (err) {
      onNotify((err as Error).message);
    }
  }

  async function handleAddVolunteer(e: React.FormEvent) {
    e.preventDefault();
    if (!volName.trim()) return;
    setAddingVol(true);
    try {
      await api.createVolunteer({ full_name: volName.trim(), phone: volPhone.trim() || undefined });
      setVolName('');
      setVolPhone('');
      addVolDialogRef.current?.close();
      await onRefresh();
      onNotify('Volunteer added to team roster.');
    } catch (err) {
      onNotify((err as Error).message);
    } finally {
      setAddingVol(false);
    }
  }

  const todayLabel = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const navItems: { key: NgoTab; label: string; icon: typeof MapIcon; badge?: number }[] = [
    { key: 'feed', label: 'Surplus Feed', icon: Compass },
    { key: 'map', label: 'Live Tracking Map', icon: MapIcon },
    { key: 'pickups', label: 'My Pickups', icon: Truck, badge: activePickups.length },
    { key: 'saved', label: 'Saved Listings', icon: Bookmark, badge: savedData.bookmarked_listings.length || undefined },
    { key: 'impact', label: 'Impact & Profile', icon: Leaf },
    { key: 'volunteers', label: 'Volunteer Team', icon: Users, badge: volunteers.length },
  ];

  return (
    <div className="min-h-dvh bg-[#F7F4EF] flex pb-20 lg:pb-0">
      {/* DESKTOP LEFT SIDEBAR */}
      <aside className="hidden lg:flex lg:flex-col lg:justify-between w-64 shrink-0 bg-white border-r border-[#EAE4DC] sticky top-0 h-dvh p-4">
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2.5">
              <BrandMark size="md" />
              <span className="font-extrabold text-base tracking-tight text-[#1F2421]">Anna Setu</span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#FDF1EC] text-[#D95D39] text-[11px] font-bold">
              NGO Portal
            </span>
          </div>

          <div className="rounded-2xl bg-[#FBF7F0] border border-[#EAE4DC] p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-sm text-[#1F2421]">
              <span className="truncate">{ngoOrg?.name ?? 'Helping Hands NGO'}</span>
              <CheckCircle2 className="w-4 h-4 text-[#2D6A4F] shrink-0" />
            </div>
            <p className="text-xs text-[#5C6460] truncate">
              {ngoOrg?.city ?? 'Kot Kapura'}, Punjab • {ngoOrg?.reg_or_fssai_no ?? 'NGO-98421'}
            </p>
            {ngoOrg?.is_80g_verified && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2D6A4F]">
                <ShieldCheck className="w-3.5 h-3.5" />
                80G Verified Tax Exempt
              </span>
            )}
          </div>

          <nav aria-label="NGO Navigation" className="space-y-1">
            {navItems.map(({ key, label, icon: Icon, badge }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`w-full min-h-11 px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-between transition ${
                  tab === key
                    ? 'bg-[#D95D39] text-white shadow-sm'
                    : 'text-[#1F2421] hover:bg-[#F7F4EF]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  {label}
                </span>
                {badge !== undefined && badge > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                      tab === key ? 'bg-white/25 text-white' : 'bg-[#FDF1EC] text-[#D95D39]'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-[#EAE4DC]">
          <button
            type="button"
            onClick={onSwitchToDonor}
            className="w-full min-h-11 px-3.5 rounded-xl border border-[#EAE4DC] bg-white hover:bg-[#F7F4EF] text-xs font-semibold text-[#1F2421] flex items-center justify-center gap-2"
          >
            <ArrowLeftRight className="w-4 h-4 text-[#D95D39]" />
            Switch to Donor Mode
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-10 px-3.5 rounded-xl text-xs font-semibold text-[#5C6460] hover:bg-[#F7F4EF] flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Log Out
          </button>
        </div>
      </aside>

      {/* MAIN SHELL */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Sticky Header */}
        <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#EAE4DC] px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" />
            <span className="font-extrabold text-base text-[#1F2421]">Anna Setu</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSwitchToDonor}
              className="min-h-9 px-3.5 rounded-full border border-[#EAE4DC] bg-[#FBF7F0] text-xs font-bold text-[#1F2421]"
            >
              NGO
            </button>
            <button
              type="button"
              onClick={() => setTab('pickups')}
              aria-label="Active pickups notifications"
              className="relative min-h-9 min-w-9 flex items-center justify-center rounded-full hover:bg-[#F7F4EF]"
            >
              <Bell className="w-5 h-5 text-[#1F2421]" />
              {activePickups.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D95D39]" />
              )}
            </button>
          </div>
        </header>

        {/* Desktop Top Header Bar */}
        <header className="hidden lg:flex sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-[#EAE4DC] px-6 h-16 items-center justify-between gap-4">
          {tab === 'feed' ? (
            <search className="flex-1 max-w-md">
              <form onSubmit={(e) => e.preventDefault()} className="relative">
                <Search className="w-4 h-4 text-[#5C6460] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search surplus food, donors, or locations..."
                  aria-label="Search surplus food, donors, or locations"
                  className="w-full min-h-10 pl-10 pr-4 rounded-full bg-[#F7F4EF] border border-[#EAE4DC] text-sm"
                />
              </form>
            </search>
          ) : (
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1F2421]">
              <MapPin className="w-4 h-4 text-[#D95D39]" />
              <span>{ngoOrg?.city ?? 'Kot Kapura'}, Punjab</span>
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTab('pickups')}
              className="px-3.5 py-1.5 rounded-full bg-[#FDF1EC] text-[#D95D39] text-xs font-bold"
            >
              {activePickups.length} Active Pickups
            </button>
            <span className="text-xs font-medium text-[#5C6460]">Today, {todayLabel}</span>
            <button
              type="button"
              onClick={() => setTab('pickups')}
              aria-label="Notifications"
              className="relative min-h-10 min-w-10 flex items-center justify-center rounded-full hover:bg-[#F7F4EF]"
            >
              <Bell className="w-5 h-5 text-[#1F2421]" />
              {activePickups.length > 0 && (
                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#D95D39]" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {/* SURPLUS FEED (3-Column Desktop Layout) */}
          {tab === 'feed' && (
            <div className="grid xl:grid-cols-[1fr_320px] gap-6 items-start">
              <div className="space-y-5 min-w-0">
                {/* Mobile Search */}
                <search className="lg:hidden">
                  <form onSubmit={(e) => e.preventDefault()} className="relative">
                    <Search className="w-4 h-4 text-[#5C6460] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search surplus food, donors, or locations..."
                      aria-label="Search surplus food, donors, or locations"
                      className="w-full min-h-11 pl-10 pr-4 rounded-full bg-white border border-[#EAE4DC] text-sm"
                    />
                  </form>
                </search>

                {/* Terracotta Gradient Hero Banner */}
                <section className="rounded-3xl bg-gradient-to-br from-[#DF6B45] to-[#C94D2B] text-white p-6 shadow-md space-y-4">
                  <div className="space-y-1">
                    <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight">
                      {listings.length} Surplus Batches Nearby in {ngoOrg?.city ?? 'Kot Kapura'}
                    </h1>
                    <p className="text-xs sm:text-sm text-white/90">
                      Fresh meals waiting to be rescued from local hostels &amp; caterers today
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="px-3.5 py-2 rounded-full bg-white/15 backdrop-blur text-xs font-semibold">
                      {listings.length} batches active right now
                    </span>
                    <button
                      type="button"
                      onClick={() => setTab('map')}
                      className="min-h-10 px-4 py-2 rounded-full bg-white text-[#C94D2B] hover:bg-[#FBF7F0] text-xs font-extrabold shadow-sm"
                    >
                      View Near Me
                    </button>
                  </div>
                </section>

                {/* Horizontal Scrollable Filter Pills */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {(
                    [
                      ['all', `All Items (${listings.length})`],
                      ['veg', `Veg Only (${vegCount})`],
                      ['expiring', `Expiring < 1 hr (${expiringCount})`],
                      ['nearest', 'Nearest < 2 km'],
                      ['bulk', 'Bulk (> 30 Meals)'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      className={`min-h-10 px-4 rounded-full text-xs font-bold whitespace-nowrap border transition ${
                        filter === key
                          ? 'bg-[#D95D39] text-white border-[#D95D39]'
                          : 'bg-white text-[#1F2421] border-[#EAE4DC] hover:bg-[#FBF7F0]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* 2-Column Listing Grid */}
                {filteredListings.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#EAE4DC] p-8 text-center text-sm text-[#5C6460]">
                    No surplus batches match your current filters.
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-4">
                    {filteredListings.map((item) => {
                      const timeLeft = formatTimeRemaining(item.expires_at);
                      return (
                        <article
                          key={item.id}
                          className="bg-white rounded-2xl border border-[#EAE4DC] p-5 shadow-sm flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 rounded-xl bg-[#FDF1EC] text-[#D95D39] flex items-center justify-center shrink-0">
                                  <Utensils className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1 font-bold text-sm text-[#1F2421]">
                                    <span className="truncate">{item.donor_name}</span>
                                    <CheckCircle2 className="w-4 h-4 text-[#2D6A4F] shrink-0" />
                                  </div>
                                  <div className="text-xs text-[#5C6460] flex items-center gap-1">
                                    <MapPin className="w-3 h-3 text-[#5C6460]" />
                                    <span>{formatDistance(item.distance_meters)} away</span>
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                aria-label={item.is_bookmarked ? 'Remove bookmark' : 'Bookmark listing'}
                                onClick={() => handleToggleSave({ listing_id: item.id })}
                                className="min-h-9 min-w-9 flex items-center justify-center rounded-full hover:bg-[#FBF7F0]"
                              >
                                <Heart
                                  className={`w-4 h-4 ${
                                    item.is_bookmarked ? 'fill-[#D95D39] text-[#D95D39]' : 'text-[#5C6460]'
                                  }`}
                                />
                              </button>
                            </div>

                            <h2 className="font-extrabold text-base text-[#1F2421] leading-snug">{item.title}</h2>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                              <span className="px-2.5 py-1 rounded-full bg-[#FDF1EC] text-[#D95D39]">
                                {item.meals_count} Meals Left
                              </span>
                              <span
                                className={`px-2.5 py-1 rounded-full ${
                                  item.food_category === 'veg'
                                    ? 'bg-[#EAF4EE] text-[#2D6A4F]'
                                    : 'bg-[#FDF1EC] text-[#D95D39]'
                                }`}
                              >
                                ● {item.food_category === 'veg' ? 'Veg' : 'Non-Veg'}
                              </span>
                              <span className="px-2.5 py-1 rounded-full bg-[#F5F0E8] text-[#5C6460]">
                                Ready for Pickup
                              </span>
                            </div>

                            <div className="text-xs font-semibold text-[#B7791F] flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Expires in {timeLeft.label.replace(' left', '')}</span>
                            </div>
                          </div>

                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={claiming}
                              onClick={() => handleClaimListing(item.id)}
                              className="flex-1 min-h-11 px-4 rounded-xl bg-[#D95D39] hover:bg-[#C94D2B] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                            >
                              Claim Food
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedListingId(item.id);
                                setTab('map');
                              }}
                              aria-label="View on radar map"
                              className="min-h-11 min-w-11 px-3 rounded-xl border border-[#EAE4DC] hover:bg-[#F7F4EF] flex items-center justify-center"
                            >
                              <MapIcon className="w-4 h-4 text-[#1F2421]" />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* RIGHT RAIL (Desktop) */}
              <aside className="hidden xl:flex flex-col gap-4 sticky top-22">
                {/* Live Route Card */}
                <div className="bg-white rounded-2xl border border-[#EAE4DC] p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#1F2421]">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#2D6A4F] animate-pulse" />
                      <span>
                        {activePickupForMap
                          ? `Volunteer En Route • ${liveVolunteerPos?.eta_mins ?? 6} mins`
                          : 'Radar Ready • Standby'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('map')}
                      className="text-xs font-bold text-[#D95D39] hover:underline"
                    >
                      Live Map
                    </button>
                  </div>
                  <div className="rounded-xl bg-[#FBF7F0] border border-[#EAE4DC] p-3.5 space-y-1">
                    <div className="text-xs font-bold text-[#1F2421]">Interactive Live Pickup Route Map</div>
                    <div className="text-xs text-[#5C6460]">
                      {activePickupForMap
                        ? `${activePickupForMap.donor_name} • ${activePickupForMap.volunteer_name ?? 'Assigned'}`
                        : `${onlineVolunteersCount} volunteers online in Kot Kapura`}
                    </div>
                  </div>
                </div>

                {/* Secure Handover OTP Card */}
                {activePickupForMap && (
                  <div className="bg-white rounded-2xl border border-[#EAE4DC] p-4 shadow-sm space-y-3">
                    <div>
                      <h2 className="text-sm font-extrabold text-[#1F2421]">Secure Handover OTP</h2>
                      <p className="text-xs text-[#5C6460] mt-0.5">
                        Ask donor for the 4-digit code (Demo OTP:{' '}
                        <strong className="font-mono text-[#1F2421]">{activePickupForMap.handover_otp}</strong>)
                      </p>
                    </div>

                    <form onSubmit={handleQuickOtpConfirm} className="space-y-3">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="\d{4}"
                        maxLength={4}
                        value={quickOtp}
                        onChange={(e) => setQuickOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="4-digit OTP"
                        aria-label="Enter 4-digit handover OTP"
                        className="w-full min-h-11 px-3 text-center text-lg font-mono font-bold tracking-[0.4em] rounded-xl border border-[#EAE4DC]"
                      />
                      <div className="text-[11px] font-semibold text-[#5C6460]">
                        #{activePickupForMap.order_code} • {activePickupForMap.listing_title} (
                        {activePickupForMap.meals_count} Meals)
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {activePickupForMap.donor_phone ? (
                          <a
                            href={`tel:${activePickupForMap.donor_phone}`}
                            className="min-h-10 px-3 rounded-xl border border-[#EAE4DC] text-xs font-semibold flex items-center justify-center gap-1 hover:bg-[#F7F4EF]"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            Call Donor
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setTab('pickups')}
                            className="min-h-10 px-3 rounded-xl border border-[#EAE4DC] text-xs font-semibold"
                          >
                            Details
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={verifyingQuickOtp}
                          className="min-h-10 px-3 rounded-xl bg-[#D95D39] hover:bg-[#C94D2B] text-white text-xs font-bold"
                        >
                          {verifyingQuickOtp ? 'Checking...' : 'Confirm Handover'}
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </aside>
            </div>
          )}

          {/* LIVE TRACKING MAP */}
          {tab === 'map' && (
            <div className="grid xl:grid-cols-[1fr_360px] gap-5 min-h-[calc(100dvh-7rem)]">
              <div className="flex flex-col gap-3 min-h-[420px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h1 className="text-xl font-extrabold text-[#1F2421]">Live Tracking Map</h1>
                    <p className="text-xs text-[#5C6460]">
                      Select any batch pin to inspect donor details and assign a volunteer.
                    </p>
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto">
                    {listings.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setSelectedListingId(l.id)}
                        className={`min-h-9 px-3 rounded-full text-xs font-semibold whitespace-nowrap border ${
                          selectedListing?.id === l.id
                            ? 'bg-[#D95D39] text-white border-[#D95D39]'
                            : 'bg-white border-[#EAE4DC] text-[#1F2421]'
                        }`}
                      >
                        {l.donor_name.split(' ')[0]} ({l.meals_count})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 min-h-[420px]">
                  <RadarMap
                    center={{ lat: ngoOrg?.lat ?? 30.5811, lng: ngoOrg?.lng ?? 74.822 }}
                    ngoOrg={ngoOrg}
                    listings={listings}
                    selectedListingId={selectedListing?.id ?? null}
                    onSelectListing={(id) => setSelectedListingId(id)}
                    activePickup={activePickupForMap}
                    volunteers={volunteers}
                    liveVolunteerPos={
                      liveVolunteerPos && activePickupForMap && liveVolunteerPos.pickup_id === activePickupForMap.id
                        ? liveVolunteerPos
                        : null
                    }
                    simulating={Boolean(activePickupForMap && simulatingPickupId === activePickupForMap.id)}
                    onToggleSimulation={() => {
                      if (activePickupForMap) onToggleSimulation(activePickupForMap.id);
                    }}
                  />
                </div>
              </div>

              {/* Right Drawer: Donation Details */}
              <aside className="bg-white rounded-3xl border border-[#EAE4DC] p-5 shadow-sm flex flex-col justify-between gap-5">
                {selectedListing ? (
                  <>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EAF4EE] text-[#2D6A4F] text-xs font-bold">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Food Safety Verified
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleSave({ listing_id: selectedListing.id })}
                          aria-label="Bookmark listing"
                          className="min-h-10 min-w-10 flex items-center justify-center rounded-xl border border-[#EAE4DC]"
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              selectedListing.is_bookmarked ? 'fill-[#D95D39] text-[#D95D39]' : 'text-[#5C6460]'
                            }`}
                          />
                        </button>
                      </div>

                      <div>
                        <div className="text-xs font-bold text-[#2D6A4F] inline-flex items-center gap-1">
                          <span>Donation Details • {selectedListing.donor_name}</span>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </div>
                        <h2 className="text-lg font-extrabold text-[#1F2421] mt-1">{selectedListing.title}</h2>
                        <p className="text-xs font-semibold text-[#5C6460] mt-1">
                          {selectedListing.meals_count} Meals Available •{' '}
                          {selectedListing.food_category === 'veg' ? 'Veg' : 'Non-Veg'} •{' '}
                          {formatDistance(selectedListing.distance_meters)} away
                        </p>
                      </div>

                      <div className="rounded-2xl bg-[#FBF7F0] border border-[#EAE4DC] p-3.5 text-xs space-y-2">
                        <div className="flex items-start gap-2 text-[#1F2421]">
                          <MapPin className="w-4 h-4 text-[#D95D39] shrink-0 mt-0.5" />
                          <span>{selectedListing.pickup_address}</span>
                        </div>
                        {selectedListing.donor_phone && (
                          <div className="flex items-center gap-2 text-[#5C6460]">
                            <Phone className="w-3.5 h-3.5" />
                            <span>{selectedListing.donor_phone}</span>
                          </div>
                        )}
                        <p className="text-[#5C6460]">{selectedListing.packaging_notes}</p>
                      </div>

                      <div>
                        <label htmlFor="assign-vol" className="block text-sm font-semibold mb-1.5">
                          Assign Volunteer
                        </label>
                        <select
                          id="assign-vol"
                          value={selectedVolunteerId}
                          onChange={(e) => setSelectedVolunteerId(e.target.value)}
                          className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC] bg-white text-sm"
                        >
                          {volunteers.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.full_name} ({v.is_online ? 'Online' : 'Offline'}, {formatDistance(v.distance_meters)})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <button
                        type="button"
                        disabled={claiming}
                        onClick={() => handleClaimListing(selectedListing.id)}
                        className="w-full min-h-12 px-5 py-3 rounded-xl bg-[#D95D39] hover:bg-[#C94D2B] text-white font-bold text-sm shadow-sm disabled:opacity-60"
                      >
                        {claiming ? 'Locking Batch...' : 'Claim Food & Assign Volunteer →'}
                      </button>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${selectedListing.lat},${selectedListing.lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full min-h-11 px-4 rounded-xl border border-[#EAE4DC] text-xs font-semibold text-[#1F2421] flex items-center justify-center gap-1.5 hover:bg-[#F7F4EF]"
                      >
                        <Navigation className="w-3.5 h-3.5 text-[#D95D39]" />
                        Navigate on Map
                      </a>
                    </div>
                  </>
                ) : (
                  <div className="text-center py-12 text-sm text-[#5C6460]">
                    All nearby surplus batches are currently claimed. Check My Pickups for active dispatches.
                  </div>
                )}
              </aside>
            </div>
          )}

          {/* MY PICKUPS */}
          {tab === 'pickups' && (
            <div className="grid xl:grid-cols-[1fr_320px] gap-6 items-start">
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <h1 className="text-2xl font-extrabold text-[#1F2421]">My Pickups</h1>
                  <button
                    type="button"
                    onClick={() => setTab('map')}
                    className="min-h-10 px-4 rounded-full bg-white border border-[#EAE4DC] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <MapIcon className="w-3.5 h-3.5 text-[#D95D39]" />
                    Live Radar
                  </button>
                </div>

                {pickups.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#EAE4DC] p-8 text-center text-sm text-[#5C6460]">
                    No claimed pickups yet.
                  </div>
                ) : (
                  pickups.map((p) => {
                    const isDone = p.listing_status === 'completed';
                    const countdown = formatOtpCountdown(p.otp_expires_at, nowMs);
                    const isOtpExpired = countdown === '00:00';
                    const isEnRoute = ['en_route', 'arrived', 'completed'].includes(p.listing_status);
                    const isArrived = ['arrived', 'completed'].includes(p.listing_status);

                    return (
                      <article
                        key={p.id}
                        className="bg-white rounded-3xl border border-[#EAE4DC] overflow-hidden shadow-sm"
                      >
                        {/* Forest-Green Header */}
                        <div className="bg-[#2D6A4F] text-white p-5 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-semibold text-white/80">
                              {isDone ? 'Completed Handover' : 'Active Pickup & Handover Verification'}
                            </div>
                            <h2 className="text-lg font-extrabold mt-0.5">
                              {p.donor_name} • {p.listing_title}
                            </h2>
                            <p className="text-xs text-white/85">{p.pickup_address}</p>
                          </div>
                          <span className="px-3 py-1 rounded-full bg-white/15 text-xs font-bold capitalize">
                            {isDone ? 'Completed ✓' : p.listing_status.replace('_', ' ')}
                          </span>
                        </div>

                        <div className="p-5 grid md:grid-cols-2 gap-5 items-start">
                          {/* Left 3-Step Vertical Timeline */}
                          <ol className="space-y-4">
                            <li className="flex items-start gap-3">
                              <span className="w-6 h-6 rounded-full bg-[#2D6A4F] text-white flex items-center justify-center text-xs font-bold shrink-0">
                                ✓
                              </span>
                              <div>
                                <div className="text-sm font-bold text-[#1F2421]">
                                  Claimed ({new Date(p.claimed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
                                </div>
                                <div className="text-xs text-[#5C6460]">
                                  Order #{p.order_code} • {p.volunteer_name ?? 'Volunteer Assigned'}
                                </div>
                              </div>
                            </li>
                            <li className="flex items-start gap-3">
                              <span
                                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                  isEnRoute ? 'bg-[#2D6A4F] text-white' : 'bg-[#EAE4DC] text-[#5C6460]'
                                }`}
                              >
                                {isEnRoute ? '✓' : '2'}
                              </span>
                              <div>
                                <div className="text-sm font-bold text-[#1F2421]">Volunteer En Route</div>
                                <div className="text-xs text-[#5C6460]">Heading to {p.donor_name}</div>
                              </div>
                            </li>
                            <li className="flex items-start gap-3">
                              <span
                                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                  isDone
                                    ? 'bg-[#2D6A4F] text-white'
                                    : isArrived
                                      ? 'ring-2 ring-[#D95D39] bg-[#FDF1EC] text-[#D95D39]'
                                      : 'bg-[#EAE4DC] text-[#5C6460]'
                                }`}
                              >
                                {isDone ? '✓' : '3'}
                              </span>
                              <div>
                                <div className="text-sm font-bold text-[#1F2421]">
                                  {isDone ? 'Handover Completed' : 'Waiting for Handover'}
                                </div>
                                <div className="text-xs text-[#5C6460]">{p.meals_count} Meals</div>
                              </div>
                            </li>
                          </ol>

                          {/* Right Cream OTP Verification Box */}
                          {!isDone ? (
                            <div className="rounded-2xl bg-[#FBF7F0] border border-[#EAE4DC] p-4 space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#1F2421]">
                                  4-Digit Handover OTP
                                </span>
                                <span
                                  className={`text-xs font-bold inline-flex items-center gap-1 ${
                                    isOtpExpired ? 'text-[#D93025]' : 'text-[#2D6A4F]'
                                  }`}
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  {isOtpExpired ? 'Expired' : countdown}
                                </span>
                              </div>

                              <div className="flex items-center justify-between bg-white rounded-xl border border-[#EAE4DC] px-4 py-2.5">
                                <span className="text-2xl font-mono font-extrabold tracking-[0.35em]">
                                  {p.handover_otp}
                                </span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.resendOtp(p.id);
                                    await onRefresh();
                                    onNotify(`New OTP generated for #${p.order_code}.`);
                                  }}
                                  className="text-xs font-bold text-[#D95D39] inline-flex items-center gap-1 hover:underline"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  Refresh
                                </button>
                              </div>

                              <div className="text-xs text-[#5C6460]">
                                Order #{p.order_code} • {p.meals_count} Meals • {p.listing_title}
                              </div>

                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => setOtpPickup(p)}
                                  className="flex-1 min-h-11 px-4 rounded-xl bg-[#2D6A4F] hover:bg-[#23543E] text-white text-xs font-bold"
                                >
                                  Complete Handover ✓
                                </button>
                                {p.listing_status !== 'arrived' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await api.updatePickupStatus(p.id, 'arrived');
                                      await onRefresh();
                                    }}
                                    className="min-h-11 px-3 rounded-xl border border-[#EAE4DC] bg-white text-xs font-semibold"
                                  >
                                    Mark Arrived
                                  </button>
                                )}
                                {p.volunteer_id && (
                                  <button
                                    type="button"
                                    onClick={() => onToggleSimulation(p.id)}
                                    className={`min-h-11 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 ${
                                      simulatingPickupId === p.id
                                        ? 'bg-[#D95D39] text-white border-[#D95D39]'
                                        : 'bg-white border-[#EAE4DC]'
                                    }`}
                                  >
                                    <Sparkles className="w-3.5 h-3.5" />
                                    {simulatingPickupId === p.id ? 'Simulating' : 'Sim GPS'}
                                  </button>
                                )}
                                {p.donor_phone && (
                                  <a
                                    href={`tel:${p.donor_phone}`}
                                    className="min-h-11 px-3 rounded-xl border border-[#EAE4DC] bg-white text-xs font-semibold inline-flex items-center gap-1"
                                  >
                                    <Phone className="w-3.5 h-3.5 text-[#2D6A4F]" />
                                    Call Donor
                                  </a>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-2xl bg-[#EAF4EE] border border-[#B7E1C8] p-4 text-xs text-[#2D6A4F] font-semibold">
                              Verified with OTP {p.handover_otp} • Completed{' '}
                              {p.completed_at ? new Date(p.completed_at).toLocaleString() : ''}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}

                {/* Saved Preview */}
                {savedData.bookmarked_listings.length > 0 && (
                  <section className="space-y-3 pt-2">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-extrabold">
                        Saved Listings ({savedData.bookmarked_listings.length} Bookmarked)
                      </h2>
                      <button
                        type="button"
                        onClick={() => setTab('saved')}
                        className="text-xs font-bold text-[#D95D39] hover:underline"
                      >
                        See all
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      {savedData.bookmarked_listings.slice(0, 2).map((item) => (
                        <div key={item.id} className="bg-white rounded-2xl border border-[#EAE4DC] p-4">
                          <div className="font-bold text-sm">{item.title}</div>
                          <div className="text-xs text-[#5C6460] mt-0.5">
                            {item.donor_name} • {item.meals_count} Meals
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>

              {/* Right Summary Rail */}
              <aside className="hidden xl:flex flex-col gap-4 sticky top-22">
                <div className="bg-white rounded-2xl border border-[#EAE4DC] p-5 shadow-sm space-y-3">
                  <h2 className="text-sm font-extrabold">NGO Impact &amp; Profile Summary</h2>
                  <div className="grid grid-cols-2 gap-2.5 text-center">
                    <div className="rounded-xl bg-[#FBF7F0] p-3">
                      <div className="text-lg font-extrabold text-[#D95D39]">{impact?.meals_rescued ?? 0}</div>
                      <div className="text-[11px] text-[#5C6460] font-semibold">Meals Rescued</div>
                    </div>
                    <div className="rounded-xl bg-[#EAF4EE] p-3">
                      <div className="text-lg font-extrabold text-[#2D6A4F]">{impact?.co2_saved_kg ?? 0} kg</div>
                      <div className="text-[11px] text-[#5C6460] font-semibold">CO₂ Saved</div>
                    </div>
                  </div>
                  <div className="text-xs text-[#2D6A4F] font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    80G Verification Docs • Verified Tax Exempt
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#EAE4DC] p-5 shadow-sm space-y-3">
                  <h2 className="text-sm font-extrabold">Active Volunteer Team ({onlineVolunteersCount} Online)</h2>
                  <div className="space-y-2">
                    {volunteers.slice(0, 4).map((v) => (
                      <div key={v.id} className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#1F2421]">{v.full_name}</span>
                        <span className={v.is_online ? 'text-[#2D6A4F] font-bold' : 'text-[#5C6460]'}>
                          {v.is_online ? 'Online' : 'Offline'}
                        </span>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('volunteers')}
                    className="w-full min-h-10 rounded-xl border border-[#EAE4DC] text-xs font-bold hover:bg-[#F7F4EF]"
                  >
                    Manage Team &amp; Rosters
                  </button>
                </div>
              </aside>
            </div>
          )}

          {/* SAVED LISTINGS */}
          {tab === 'saved' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-extrabold text-[#1F2421]">Saved Listings</h1>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSavedSubTab('listings')}
                    className={`min-h-10 px-4 rounded-full text-xs font-bold border ${
                      savedSubTab === 'listings'
                        ? 'bg-[#D95D39] text-white border-[#D95D39]'
                        : 'bg-white border-[#EAE4DC] text-[#5C6460]'
                    }`}
                  >
                    Bookmarked Food ({savedData.bookmarked_listings.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSavedSubTab('donors')}
                    className={`min-h-10 px-4 rounded-full text-xs font-bold border ${
                      savedSubTab === 'donors'
                        ? 'bg-[#D95D39] text-white border-[#D95D39]'
                        : 'bg-white border-[#EAE4DC] text-[#5C6460]'
                    }`}
                  >
                    Favorite Donors ({savedData.favorite_donors.length})
                  </button>
                </div>
              </div>

              {savedSubTab === 'listings' ? (
                savedData.bookmarked_listings.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#EAE4DC] p-8 text-center text-sm text-[#5C6460]">
                    No bookmarked food batches yet. Tap the heart icon on any listing in Surplus Feed.
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-4">
                    {savedData.bookmarked_listings.map((item) => (
                      <div key={item.id} className="bg-white rounded-2xl border border-[#EAE4DC] p-5 space-y-3">
                        <div className="flex items-start justify-between">
                          <div>
                            <h2 className="font-bold text-base">{item.title}</h2>
                            <p className="text-xs text-[#5C6460]">
                              {item.donor_name} • {item.meals_count} meals
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleSave({ listing_id: item.id })}
                            className="text-xs font-semibold text-[#D95D39]"
                          >
                            Remove
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedListingId(item.id);
                            setTab('map');
                          }}
                          className="min-h-10 px-4 rounded-xl bg-[#D95D39] text-white text-xs font-bold"
                        >
                          View Details
                        </button>
                      </div>
                    ))}
                  </div>
                )
              ) : savedData.favorite_donors.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EAE4DC] p-8 text-center text-sm text-[#5C6460]">
                  No favorite donors yet.
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {savedData.favorite_donors.map((d) => (
                    <div key={d.id} className="bg-white rounded-2xl border border-[#EAE4DC] p-5 space-y-2">
                      <div className="flex items-center justify-between">
                        <h2 className="font-bold text-base">{d.name}</h2>
                        <span className="text-xs font-bold text-[#D95D39] inline-flex items-center gap-0.5">
                          <Star className="w-3.5 h-3.5 fill-[#D95D39]" /> 4.9
                        </span>
                      </div>
                      <p className="text-xs text-[#5C6460]">{d.address}</p>
                      <div className="flex items-center justify-between pt-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#EAF4EE] text-[#2D6A4F] text-xs font-bold">
                          {d.active_listings_count} active batches
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleSave({ favorited_donor_org_id: d.id })}
                          className="text-xs font-semibold text-[#D95D39]"
                        >
                          Unfavorite
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* VOLUNTEER TEAM */}
          {tab === 'volunteers' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl font-extrabold text-[#1F2421]">Volunteer Team ({volunteers.length})</h1>
                  <span className="px-3 py-1 rounded-full bg-[#EAF4EE] text-[#2D6A4F] text-xs font-bold">
                    {onlineVolunteersCount} Online
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => addVolDialogRef.current?.showModal()}
                  className="min-h-11 px-4 rounded-xl bg-[#D95D39] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Add Volunteer
                </button>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {volunteers.map((v) => (
                  <div
                    key={v.id}
                    className="bg-white rounded-2xl border border-[#EAE4DC] p-5 flex items-center justify-between gap-3 shadow-sm"
                  >
                    <div>
                      <div className="font-bold text-base flex items-center gap-2">
                        <span>{v.full_name}</span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            v.is_online ? 'bg-[#EAF4EE] text-[#2D6A4F]' : 'bg-[#F3F4F6] text-[#5C6460]'
                          }`}
                        >
                          {v.is_online ? 'Online' : 'Offline'}
                        </span>
                      </div>
                      <div className="text-xs text-[#5C6460] mt-1">
                        ★ {v.rating.toFixed(1)} • {formatDistance(v.distance_meters)} away
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {v.phone && (
                        <a
                          href={`tel:${v.phone}`}
                          className="min-h-10 px-3 rounded-xl border border-[#EAE4DC] text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#2D6A4F]" />
                          Call
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await api.toggleVolunteerStatus(v.id, !v.is_online);
                          await onRefresh();
                        }}
                        className={`min-h-10 px-3.5 rounded-xl text-xs font-bold border ${
                          v.is_online
                            ? 'border-[#EAE4DC] text-[#5C6460] hover:bg-[#F7F4EF]'
                            : 'bg-[#2D6A4F] text-white border-[#2D6A4F]'
                        }`}
                      >
                        {v.is_online ? 'Set Offline' : 'Go Online'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* IMPACT & PROFILE */}
          {tab === 'impact' && (
            <div className="max-w-2xl mx-auto space-y-5">
              {/* Terracotta Header with 3-Stat Bar */}
              <section className="rounded-3xl bg-gradient-to-br from-[#DF6B45] to-[#C94D2B] text-white p-6 shadow-md space-y-5">
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-xl font-extrabold">My Profile</h1>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-bold">NGO</span>
                  </div>
                  <div className="text-lg font-bold mt-2">{ngoOrg?.name ?? 'Helping Hands NGO'}</div>
                  <div className="text-xs text-white/90">
                    {ngoOrg?.city ?? 'Kot Kapura'}, Punjab • Reg No: {ngoOrg?.reg_or_fssai_no ?? 'NGO-98421'}
                  </div>
                </div>

                <div className="bg-white text-[#1F2421] rounded-2xl p-4 grid grid-cols-3 gap-2 text-center shadow-sm">
                  <div>
                    <div className="text-xl font-extrabold tabular-nums">{impact?.meals_rescued ?? 0}</div>
                    <div className="text-[11px] text-[#5C6460] font-semibold">Meals Rescued</div>
                  </div>
                  <div className="border-x border-[#EAE4DC]">
                    <div className="text-xl font-extrabold tabular-nums">{impact?.pickups_completed ?? 0}</div>
                    <div className="text-[11px] text-[#5C6460] font-semibold">Pickups Done</div>
                  </div>
                  <div>
                    <div className="text-xl font-extrabold tabular-nums text-[#2D6A4F]">
                      {impact?.co2_saved_kg ?? 0} kg
                    </div>
                    <div className="text-[11px] text-[#5C6460] font-semibold">CO₂ Saved</div>
                  </div>
                </div>
              </section>

              <div className="bg-white rounded-3xl border border-[#EAE4DC] divide-y divide-[#EAE4DC] overflow-hidden shadow-sm">
                <div className="px-5 py-4 flex items-center justify-between text-sm font-semibold">
                  <span className="inline-flex items-center gap-3">
                    <Building2 className="w-4 h-4 text-[#2D6A4F]" />
                    <span>80G Tax Exemption Status</span>
                  </span>
                  <span className="text-xs font-bold text-[#2D6A4F]">
                    {ngoOrg?.is_80g_verified ? 'Verified Active' : 'Pending'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('volunteers')}
                  className="w-full min-h-14 px-5 flex items-center justify-between text-sm font-semibold hover:bg-[#FBF7F0]"
                >
                  <span className="inline-flex items-center gap-3">
                    <Users className="w-4 h-4 text-[#D95D39]" />
                    Volunteer Fleet ({volunteers.length})
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#5C6460]" />
                </button>
                <button
                  type="button"
                  onClick={onSwitchToDonor}
                  className="w-full min-h-14 px-5 flex items-center justify-between text-sm font-semibold hover:bg-[#FBF7F0]"
                >
                  <span className="inline-flex items-center gap-3">
                    <ArrowLeftRight className="w-4 h-4 text-[#D95D39]" />
                    Switch to Donor Mode
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#5C6460]" />
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full min-h-14 px-5 flex items-center justify-between text-sm font-semibold text-[#D93025] hover:bg-[#FDF2F2]"
                >
                  <span className="inline-flex items-center gap-3">
                    <LogOut className="w-4 h-4" />
                    Log Out
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MOBILE 4-TAB BOTTOM NAVIGATION */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#EAE4DC] grid grid-cols-4"
      >
        {(
          [
            ['feed', 'Discover', Compass],
            ['pickups', 'My Pickups', Package],
            ['saved', 'Saved', Heart],
            ['impact', 'Profile', Users],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`min-h-14 py-2 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              tab === key ? 'text-[#D95D39]' : 'text-[#5C6460]'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Add Volunteer Modal (<dialog>) */}
      <dialog
        ref={addVolDialogRef}
        aria-labelledby={addVolTitleId}
        onClick={(e) => {
          if (e.target === addVolDialogRef.current) addVolDialogRef.current.close();
        }}
      >
        <div className="bg-white rounded-2xl border border-[#EAE4DC] p-6 shadow-2xl">
          <div className="flex items-center justify-between mb-4">
            <h1 id={addVolTitleId} className="text-lg font-bold">
              Add Volunteer to Fleet
            </h1>
            <button
              type="button"
              onClick={() => addVolDialogRef.current?.close()}
              aria-label="Close modal"
              className="min-h-10 min-w-10 flex items-center justify-center rounded-xl hover:bg-[#F7F4EF]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleAddVolunteer} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold mb-1">Full Name</label>
              <input
                required
                autoFocus
                value={volName}
                onChange={(e) => setVolName(e.target.value)}
                placeholder="e.g. Simranjit Kaur"
                className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Phone Number</label>
              <input
                type="tel"
                value={volPhone}
                onChange={(e) => setVolPhone(e.target.value)}
                placeholder="+91 98765 11223"
                className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => addVolDialogRef.current?.close()}
                className="min-h-11 px-4 rounded-xl border border-[#EAE4DC] text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addingVol}
                className="min-h-11 px-5 rounded-xl bg-[#D95D39] text-white text-sm font-semibold"
              >
                {addingVol ? 'Adding...' : 'Add Volunteer'}
              </button>
            </div>
          </form>
        </div>
      </dialog>

      {/* Handover OTP Modal */}
      <OtpDialog
        open={Boolean(otpPickup)}
        onClose={() => setOtpPickup(null)}
        orderCode={otpPickup?.order_code ?? ''}
        title="Complete Food Handover"
        subtitle={`Enter the 4-digit OTP to confirm pickup from ${otpPickup?.donor_name ?? 'Donor'}.`}
        expectedHint={otpPickup?.handover_otp}
        onVerify={async (otp) => {
          if (!otpPickup) return;
          await api.verifyOtp(otpPickup.id, otp);
          onNotify(`Pickup #${otpPickup.order_code} completed!`);
          await onRefresh();
        }}
      />
    </div>
  );
}
