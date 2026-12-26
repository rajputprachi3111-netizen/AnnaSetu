import {
  ArrowLeftRight,
  Bookmark,
  CheckCircle2,
  Clock,
  Heart,
  Leaf,
  LogOut,
  Map as MapIcon,
  Menu,
  Navigation,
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
  user,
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
  const [tab, setTab] = useState<NgoTab>('map');
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedListingId, setSelectedListingId] = useState<string | null>(listings[0]?.id ?? null);
  const [selectedVolunteerId, setSelectedVolunteerId] = useState<string>(
    volunteers.find((v) => v.is_online)?.id ?? volunteers[0]?.id ?? ''
  );
  const [claiming, setClaiming] = useState(false);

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

  // Mobile Drawer
  const drawerRef = useRef<HTMLDialogElement>(null);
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
    if (tab === 'saved') void loadSaved();
  }, [tab]);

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

  async function handleClaimSelected() {
    if (!selectedListing) return;
    setClaiming(true);
    try {
      const res = await api.claimListing(selectedListing.id, selectedVolunteerId || null);
      onNotify(`Claimed #${res.pickup.order_code}! 4-digit OTP: ${res.pickup.handover_otp}`);
      await onRefresh();
      setTab('pickups');
    } catch (err) {
      onNotify((err as Error).message);
    } finally {
      setClaiming(false);
    }
  }

  async function handleToggleSave(target: { listing_id?: string; favorited_donor_org_id?: string }) {
    try {
      const res = await api.toggleSaved(target);
      onNotify(res.saved ? 'Added to Saved Listings.' : 'Removed from Saved Listings.');
      await onRefresh();
      if (tab === 'saved') await loadSaved();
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

  const navItems: { key: NgoTab; label: string; icon: typeof MapIcon; badge?: number }[] = [
    { key: 'feed', label: 'Surplus Feed', icon: Utensils, badge: listings.length },
    { key: 'map', label: 'Live Tracking Map', icon: MapIcon },
    { key: 'pickups', label: 'My Pickups', icon: Truck, badge: activePickups.length },
    { key: 'saved', label: 'Saved Listings', icon: Bookmark },
    { key: 'volunteers', label: 'Volunteer Team', icon: Users },
    { key: 'impact', label: 'Impact & Profile', icon: Leaf },
  ];

  const SidebarContent = (
    <div className="h-full flex flex-col justify-between p-4 bg-white">
      <div className="space-y-5">
        {/* Org Card */}
        <div className="rounded-2xl bg-[#FBF8F3] border border-[#EAE2D6] p-4">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-[#1F6E43] text-white flex items-center justify-center font-extrabold shrink-0">
              HH
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm truncate">{ngoOrg?.name ?? 'Helping Hands NGO'}</div>
              <div className="text-xs text-[#6B6259]">{ngoOrg?.reg_or_fssai_no ?? 'NGO-98421'}</div>
            </div>
          </div>
          {ngoOrg?.is_80g_verified && (
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E8F5EE] text-[#1F6E43] text-[11px] font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              80G Verified NGO
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav aria-label="NGO Navigation" className="space-y-1">
          {navItems.map(({ key, label, icon: Icon, badge }) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                drawerRef.current?.close();
              }}
              className={`w-full min-h-11 px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-between transition ${
                tab === key
                  ? 'bg-[#D95D39] text-white shadow-sm'
                  : 'text-[#1E1B18] hover:bg-[#FBF8F3]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Icon className="w-4 h-4" />
                {label}
              </span>
              {badge !== undefined && badge > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                    tab === key ? 'bg-white/25 text-white' : 'bg-[#FFF3EC] text-[#D95D39]'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Bottom Role Switcher & Logout */}
      <div className="space-y-2 pt-4 border-t border-[#EAE2D6]">
        <button
          type="button"
          onClick={onSwitchToDonor}
          className="w-full min-h-11 px-3.5 rounded-xl border border-[#EAE2D6] bg-[#FBF8F3] hover:bg-[#EFE7DA] text-xs font-semibold flex items-center justify-center gap-2"
        >
          <ArrowLeftRight className="w-4 h-4 text-[#D95D39]" />
          Switch to Donor Mode
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-10 px-3.5 rounded-xl text-xs font-semibold text-[#6B6259] hover:bg-[#FBF8F3] flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-[#FBF8F3] flex flex-col">
      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-white border-b border-[#EAE2D6] px-4 h-15 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => drawerRef.current?.showModal()}
          aria-label="Open navigation menu"
          className="min-h-11 min-w-11 flex items-center justify-center rounded-xl border border-[#EAE2D6]"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="font-bold text-sm truncate">{ngoOrg?.name ?? 'Helping Hands NGO'}</div>
        <button
          type="button"
          onClick={onSwitchToDonor}
          className="min-h-10 px-3 rounded-xl bg-[#FFF3EC] text-[#D95D39] text-xs font-bold"
        >
          Donor Mode
        </button>
      </header>

      {/* Mobile <dialog> Navigation Drawer */}
      <dialog
        ref={drawerRef}
        aria-label="NGO Navigation Drawer"
        onClick={(e) => {
          if (e.target === drawerRef.current) drawerRef.current.close();
        }}
        className="!m-0 !h-dvh !max-h-dvh !w-72 !max-w-[82dvw]"
      >
        <div className="h-full relative bg-white border-r border-[#EAE2D6]">
          <button
            type="button"
            onClick={() => drawerRef.current?.close()}
            aria-label="Close navigation menu"
            className="absolute top-3 right-3 min-h-10 min-w-10 flex items-center justify-center rounded-xl hover:bg-[#FBF8F3]"
          >
            <X className="w-5 h-5" />
          </button>
          {SidebarContent}
        </div>
      </dialog>

      {/* Desktop 3-Column / Main Shell */}
      <div className="flex-1 flex max-w-[1600px] w-full mx-auto">
        {/* Left Sidebar (Desktop) */}
        <aside className="hidden lg:block w-72 shrink-0 border-r border-[#EAE2D6] bg-white sticky top-0 h-dvh">
          {SidebarContent}
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-4 sm:p-6">
          {/* SURPLUS FEED */}
          {tab === 'feed' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-extrabold">Discover Surplus Food</h1>
                  <p className="text-sm text-[#6B6259]">
                    Live verified batches near {ngoOrg?.city ?? 'Kot Kapura'} • Instant atomic claim
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('map')}
                  className="min-h-11 px-4 rounded-xl bg-[#1E1B18] text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  <MapIcon className="w-4 h-4 text-[#D95D39]" />
                  Open Radar Map
                </button>
              </div>

              {/* Search & Filter Chips */}
              <search>
                <form
                  onSubmit={(e) => e.preventDefault()}
                  className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
                >
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#6B6259] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search Dal Makhani, Biryani, Boys Hostel..."
                      aria-label="Search surplus listings"
                      className="w-full min-h-12 pl-10 pr-4 rounded-xl bg-white border border-[#EAE2D6] text-sm"
                    />
                  </div>
                </form>
              </search>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['all', 'All Items'],
                    ['veg', 'Veg Only'],
                    ['expiring', 'Expiring < 1 hr'],
                    ['nearest', 'Nearest < 2 km'],
                    ['bulk', 'Bulk > 30 Meals'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`min-h-10 px-4 rounded-full text-xs font-semibold border transition ${
                      filter === key
                        ? 'bg-[#D95D39] text-white border-[#D95D39]'
                        : 'bg-white text-[#1E1B18] border-[#EAE2D6] hover:bg-[#FBF8F3]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Feed Cards */}
              {filteredListings.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EAE2D6] p-8 text-center text-sm text-[#6B6259]">
                  No surplus batches match your current filters.
                </div>
              ) : (
                <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredListings.map((item) => {
                    const timeLeft = formatTimeRemaining(item.expires_at);
                    return (
                      <article
                        key={item.id}
                        className="bg-white rounded-2xl border border-[#EAE2D6] p-5 shadow-sm flex flex-col justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                  item.food_category === 'veg'
                                    ? 'bg-[#E8F5EE] text-[#1F6E43] border-[#B7E1C8]'
                                    : 'bg-[#FDF2F2] text-[#D93025] border-[#F5C2C0]'
                                }`}
                              >
                                {item.food_category === 'veg' ? 'Veg' : 'Non-Veg'}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFF3EC] text-[#D95D39]">
                                {item.meals_count} Meals
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={item.is_bookmarked ? 'Remove bookmark' : 'Bookmark listing'}
                                onClick={() => handleToggleSave({ listing_id: item.id })}
                                className="min-h-9 min-w-9 flex items-center justify-center rounded-lg hover:bg-[#FBF8F3]"
                              >
                                <Heart
                                  className={`w-4 h-4 ${
                                    item.is_bookmarked ? 'fill-[#D95D39] text-[#D95D39]' : 'text-[#6B6259]'
                                  }`}
                                />
                              </button>
                              <button
                                type="button"
                                aria-label={item.is_favorite_donor ? 'Unfavorite donor' : 'Favorite donor'}
                                onClick={() => handleToggleSave({ favorited_donor_org_id: item.donor_org_id })}
                                className="min-h-9 min-w-9 flex items-center justify-center rounded-lg hover:bg-[#FBF8F3]"
                              >
                                <Star
                                  className={`w-4 h-4 ${
                                    item.is_favorite_donor ? 'fill-amber-400 text-amber-500' : 'text-[#6B6259]'
                                  }`}
                                />
                              </button>
                            </div>
                          </div>

                          <h2 className="font-bold text-base mb-1">{item.title}</h2>
                          <div className="text-xs font-semibold text-[#1F6E43] mb-2">
                            {item.donor_name} • ★ {item.donor_rating.toFixed(1)}
                          </div>
                          <p className="text-xs text-[#6B6259] line-clamp-2 mb-3">{item.packaging_notes}</p>
                        </div>

                        <div className="space-y-3 pt-3 border-t border-[#EAE2D6]">
                          <div className="flex items-center justify-between text-xs text-[#6B6259]">
                            <span>{formatDistance(item.distance_meters)} away</span>
                            <span className={timeLeft.urgent ? 'text-[#D95D39] font-bold' : ''}>
                              {timeLeft.label}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedListingId(item.id);
                              setTab('map');
                            }}
                            className="w-full min-h-11 rounded-xl bg-[#D95D39] hover:bg-[#C24D2B] text-white text-xs font-semibold"
                          >
                            Inspect & Claim on Radar →
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* LIVE TRACKING MAP (3-Column Desktop Layout) */}
          {tab === 'map' && (
            <div className="grid xl:grid-cols-[1fr_360px] gap-5 h-full min-h-[calc(100dvh-6rem)]">
              <div className="flex flex-col gap-3 min-h-[420px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h1 className="text-xl font-extrabold">Live Rescue Radar</h1>
                    <p className="text-xs text-[#6B6259]">
                      Click any meal pin to inspect details, assign a volunteer, and claim atomically.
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
                            : 'bg-white border-[#EAE2D6] text-[#1E1B18]'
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

              {/* Right Drawer: Selected Donation Details */}
              <aside className="bg-white rounded-3xl border border-[#EAE2D6] p-5 shadow-sm flex flex-col justify-between gap-5">
                {selectedListing ? (
                  <>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F5EE] text-[#1F6E43] text-xs font-bold">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Food Safety Verified
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleSave({ listing_id: selectedListing.id })}
                          aria-label="Bookmark listing"
                          className="min-h-10 min-w-10 flex items-center justify-center rounded-xl border border-[#EAE2D6]"
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              selectedListing.is_bookmarked ? 'fill-[#D95D39] text-[#D95D39]' : 'text-[#6B6259]'
                            }`}
                          />
                        </button>
                      </div>

                      <div>
                        <h2 className="text-lg font-extrabold leading-snug">{selectedListing.title}</h2>
                        <p className="text-sm font-semibold text-[#D95D39] mt-0.5">
                          {selectedListing.donor_name} • ★ {selectedListing.donor_rating.toFixed(1)}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="rounded-2xl bg-[#FBF8F3] border border-[#EAE2D6] p-3">
                          <div className="text-[#6B6259]">Quantity</div>
                          <div className="text-base font-extrabold mt-0.5">{selectedListing.meals_count} Meals</div>
                        </div>
                        <div className="rounded-2xl bg-[#FBF8F3] border border-[#EAE2D6] p-3">
                          <div className="text-[#6B6259]">Distance</div>
                          <div className="text-base font-extrabold mt-0.5">
                            {formatDistance(selectedListing.distance_meters)}
                          </div>
                        </div>
                      </div>

                      <div className="rounded-2xl bg-[#FBF8F3] border border-[#EAE2D6] p-3.5 text-xs space-y-1.5">
                        <div className="font-bold text-[#1E1B18]">Pickup Address & Notes</div>
                        <p className="text-[#6B6259]">{selectedListing.pickup_address}</p>
                        <p className="text-[#1E1B18] font-medium">{selectedListing.packaging_notes}</p>
                      </div>

                      <div>
                        <label htmlFor="assign-vol" className="block text-sm font-semibold mb-1.5">
                          Assign Volunteer
                        </label>
                        <select
                          id="assign-vol"
                          value={selectedVolunteerId}
                          onChange={(e) => setSelectedVolunteerId(e.target.value)}
                          className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6] bg-white text-sm"
                        >
                          <option value="">Unassigned (assign later)</option>
                          {volunteers.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.full_name} ({v.is_online ? 'Online' : 'Offline'} • {formatDistance(v.distance_meters)})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={claiming}
                      onClick={handleClaimSelected}
                      className="w-full min-h-12 px-5 py-3 rounded-2xl bg-[#D95D39] hover:bg-[#C24D2B] text-white font-bold text-sm shadow-sm disabled:opacity-60"
                    >
                      {claiming ? 'Locking Batch...' : 'Claim Food & Assign Volunteer →'}
                    </button>
                  </>
                ) : (
                  <div className="text-center py-12 text-sm text-[#6B6259]">
                    All nearby surplus batches are currently claimed! Check My Pickups for active dispatches.
                  </div>
                )}
              </aside>
            </div>
          )}

          {/* MY PICKUPS / CLAIM STATUS */}
          {tab === 'pickups' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-extrabold">My Pickups & Handover OTP</h1>
                  <p className="text-sm text-[#6B6259]">
                    Share the 4-digit OTP with the donor at handover or verify directly.
                  </p>
                </div>
              </div>

              {pickups.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EAE2D6] p-8 text-center text-sm text-[#6B6259]">
                  No claimed pickups yet.
                </div>
              ) : (
                <div className="grid lg:grid-cols-2 gap-4">
                  {pickups.map((p) => {
                    const isDone = p.listing_status === 'completed';
                    const countdown = formatOtpCountdown(p.otp_expires_at, nowMs);
                    const isOtpExpired = countdown === '00:00';

                    return (
                      <article
                        key={p.id}
                        className="bg-white rounded-3xl border border-[#EAE2D6] p-6 shadow-sm space-y-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wider text-[#D95D39]">
                              #{p.order_code} • {p.listing_status.replace('_', ' ')}
                            </span>
                            <h2 className="text-lg font-bold mt-0.5">
                              {p.listing_title} ({p.meals_count} meals)
                            </h2>
                            <p className="text-xs text-[#6B6259]">
                              {p.donor_name} • {p.pickup_address}
                            </p>
                          </div>
                          {isDone && (
                            <span className="px-3 py-1 rounded-full bg-[#E8F5EE] text-[#1F6E43] text-xs font-bold">
                              Completed ✓
                            </span>
                          )}
                        </div>

                        {!isDone && (
                          <>
                            {/* 4-Digit Secure Pickup OTP Box */}
                            <div className="rounded-2xl bg-[#FBF8F3] border border-[#EAE2D6] p-4 flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="text-xs font-semibold text-[#6B6259]">Secure Pickup OTP</div>
                                <div className="text-3xl font-mono font-extrabold tracking-[0.35em] text-[#1E1B18] mt-1">
                                  {p.handover_otp}
                                </div>
                              </div>
                              <div className="text-right">
                                <div
                                  className={`text-xs font-bold inline-flex items-center gap-1 ${
                                    isOtpExpired ? 'text-[#D93025]' : 'text-[#1F6E43]'
                                  }`}
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  {isOtpExpired ? 'OTP Expired' : `Valid ${countdown}`}
                                </div>
                                <div>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await api.resendOtp(p.id);
                                        await onRefresh();
                                        onNotify(`New 4-digit OTP generated for #${p.order_code}.`);
                                      } catch (err) {
                                        onNotify((err as Error).message);
                                      }
                                    }}
                                    className="mt-1.5 text-xs font-semibold text-[#D95D39] inline-flex items-center gap-1 hover:underline"
                                  >
                                    <RefreshCw className="w-3 h-3" />
                                    Refresh OTP
                                  </button>
                                </div>
                              </div>
                            </div>

                            {/* Dispatch Actions */}
                            <div className="flex flex-wrap gap-2">
                              {p.listing_status !== 'arrived' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await api.updatePickupStatus(p.id, 'arrived');
                                      await onRefresh();
                                      onNotify(`Marked arrived at ${p.donor_name}`);
                                    } catch (err) {
                                      onNotify((err as Error).message);
                                    }
                                  }}
                                  className="min-h-11 px-3.5 rounded-xl border border-[#EAE2D6] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#FBF8F3]"
                                >
                                  <Navigation className="w-3.5 h-3.5 text-[#D95D39]" />
                                  Mark Arrived
                                </button>
                              )}
                              {p.volunteer_id && (
                                <button
                                  type="button"
                                  onClick={() => onToggleSimulation(p.id)}
                                  className={`min-h-11 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                                    simulatingPickupId === p.id
                                      ? 'bg-[#1F6E43] text-white border-[#1F6E43]'
                                      : 'border-[#EAE2D6] hover:bg-[#FBF8F3]'
                                  }`}
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  {simulatingPickupId === p.id ? 'Simulating GPS...' : 'Simulate Move'}
                                </button>
                              )}
                              {p.donor_phone && (
                                <a
                                  href={`tel:${p.donor_phone}`}
                                  className="min-h-11 px-3.5 rounded-xl border border-[#EAE2D6] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#FBF8F3]"
                                >
                                  <Phone className="w-3.5 h-3.5 text-[#1F6E43]" />
                                  Call Donor
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => setOtpPickup(p)}
                                className="flex-1 min-h-11 px-4 rounded-xl bg-[#1F6E43] hover:bg-[#175533] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                Complete Handover ✓
                              </button>
                            </div>
                          </>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SAVED LISTINGS */}
          {tab === 'saved' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-extrabold">Saved Listings</h1>
                <div className="flex gap-2 p-1 bg-white rounded-xl border border-[#EAE2D6]">
                  <button
                    type="button"
                    onClick={() => setSavedSubTab('listings')}
                    className={`min-h-10 px-4 rounded-lg text-xs font-semibold ${
                      savedSubTab === 'listings' ? 'bg-[#D95D39] text-white' : 'text-[#6B6259]'
                    }`}
                  >
                    Bookmarked Food ({savedData.bookmarked_listings.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSavedSubTab('donors')}
                    className={`min-h-10 px-4 rounded-lg text-xs font-semibold ${
                      savedSubTab === 'donors' ? 'bg-[#D95D39] text-white' : 'text-[#6B6259]'
                    }`}
                  >
                    Favorite Donors ({savedData.favorite_donors.length})
                  </button>
                </div>
              </div>

              {savedSubTab === 'listings' ? (
                savedData.bookmarked_listings.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#EAE2D6] p-8 text-center text-sm text-[#6B6259]">
                    No bookmarked food batches yet. Tap the heart icon on any listing in Surplus Feed.
                  </div>
                ) : (
                  <div className="grid md:grid-cols-2 gap-4">
                    {savedData.bookmarked_listings.map((item) => (
                      <div key={item.id} className="bg-white rounded-2xl border border-[#EAE2D6] p-5 space-y-3">
                        <div className="flex items-start justify-between">
                          <div>
                            <h2 className="font-bold text-base">{item.title}</h2>
                            <p className="text-xs text-[#6B6259]">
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
                          className="min-h-10 px-4 rounded-xl bg-[#D95D39] text-white text-xs font-semibold"
                        >
                          View on Map
                        </button>
                      </div>
                    ))}
                  </div>
                )
              ) : savedData.favorite_donors.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EAE2D6] p-8 text-center text-sm text-[#6B6259]">
                  No favorite donors yet. Tap the star icon on any donor in Surplus Feed.
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {savedData.favorite_donors.map((d) => (
                    <div key={d.id} className="bg-white rounded-2xl border border-[#EAE2D6] p-5 flex items-center justify-between">
                      <div>
                        <h2 className="font-bold text-base">{d.name}</h2>
                        <p className="text-xs text-[#6B6259]">{d.address}</p>
                        <span className="inline-block mt-2 px-2.5 py-0.5 rounded-full bg-[#E8F5EE] text-[#1F6E43] text-xs font-bold">
                          {d.active_listings_count} active batches
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleSave({ favorited_donor_org_id: d.id })}
                        className="text-xs font-semibold text-[#D95D39]"
                      >
                        Unfavorite
                      </button>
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
                <div>
                  <h1 className="text-2xl font-extrabold">Volunteer Fleet</h1>
                  <p className="text-sm text-[#6B6259]">Manage active drivers & live availability.</p>
                </div>
                <button
                  type="button"
                  onClick={() => addVolDialogRef.current?.showModal()}
                  className="min-h-11 px-4 rounded-xl bg-[#D95D39] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Add Volunteer
                </button>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {volunteers.map((v) => (
                  <div
                    key={v.id}
                    className="bg-white rounded-2xl border border-[#EAE2D6] p-5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-base flex items-center gap-2">
                        <span>{v.full_name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            v.is_online ? 'bg-[#E8F5EE] text-[#1F6E43]' : 'bg-[#F3F4F6] text-[#6B6259]'
                          }`}
                        >
                          {v.is_online ? 'Online' : 'Offline'}
                        </span>
                      </div>
                      <div className="text-xs text-[#6B6259] mt-1">
                        {v.phone || 'No phone'} • ★ {v.rating.toFixed(1)} • {formatDistance(v.distance_meters)} from HQ
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.toggleVolunteerStatus(v.id, !v.is_online);
                          await onRefresh();
                        } catch (err) {
                          onNotify((err as Error).message);
                        }
                      }}
                      className={`min-h-10 px-3.5 rounded-xl text-xs font-semibold border ${
                        v.is_online
                          ? 'border-[#EAE2D6] text-[#6B6259] hover:bg-[#FBF8F3]'
                          : 'bg-[#1F6E43] text-white border-[#1F6E43]'
                      }`}
                    >
                      {v.is_online ? 'Set Offline' : 'Go Online'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* IMPACT & PROFILE */}
          {tab === 'impact' && (
            <div className="max-w-3xl space-y-5">
              <h1 className="text-2xl font-extrabold">NGO Impact & Verification</h1>
              <div className="grid sm:grid-cols-3 gap-4">
                <div className="bg-white rounded-2xl border border-[#EAE2D6] p-5">
                  <div className="text-xs text-[#6B6259] font-semibold">Meals Rescued</div>
                  <div className="text-3xl font-extrabold text-[#D95D39] mt-1">
                    {impact?.meals_rescued ?? 0}
                  </div>
                </div>
                <div className="bg-white rounded-2xl border border-[#EAE2D6] p-5">
                  <div className="text-xs text-[#6B6259] font-semibold">Pickups Completed</div>
                  <div className="text-3xl font-extrabold text-[#1E1B18] mt-1">
                    {impact?.pickups_completed ?? 0}
                  </div>
                </div>
                <div className="bg-white rounded-2xl border border-[#EAE2D6] p-5">
                  <div className="text-xs text-[#6B6259] font-semibold">CO₂ Emissions Saved</div>
                  <div className="text-3xl font-extrabold text-[#1F6E43] mt-1">
                    {impact?.co2_saved_kg ?? 0} kg
                  </div>
                  <div className="text-[11px] text-[#6B6259] mt-1">Calculated at ~2.5 kg CO₂ / meal</div>
                </div>
              </div>

              <div className="bg-white rounded-3xl border border-[#EAE2D6] p-6 space-y-3">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="w-7 h-7 text-[#1F6E43]" />
                  <div>
                    <div className="font-bold text-base">{ngoOrg?.name ?? 'Helping Hands NGO'}</div>
                    <div className="text-xs text-[#6B6259]">
                      Registration: {ngoOrg?.reg_or_fssai_no ?? 'NGO-98421'} • {ngoOrg?.address}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-[#6B6259]">
                  80G Tax Exemption Status:{' '}
                  <strong className="text-[#1F6E43]">{ngoOrg?.is_80g_verified ? 'Verified Active' : 'Pending'}</strong>
                </p>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Add Volunteer Modal (<dialog>) */}
      <dialog
        ref={addVolDialogRef}
        aria-labelledby={addVolTitleId}
        onClick={(e) => {
          if (e.target === addVolDialogRef.current) addVolDialogRef.current.close();
        }}
      >
        <div className="bg-white rounded-2xl border border-[#EAE2D6] p-6 shadow-2xl">
          <h1 id={addVolTitleId} className="text-lg font-bold mb-4">
            Add Volunteer to Fleet
          </h1>
          <form onSubmit={handleAddVolunteer} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold mb-1">Full Name</label>
              <input
                required
                autoFocus
                value={volName}
                onChange={(e) => setVolName(e.target.value)}
                placeholder="e.g. Simranjit Kaur"
                className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Phone Number</label>
              <input
                type="tel"
                required
                value={volPhone}
                onChange={(e) => setVolPhone(e.target.value)}
                placeholder="+91 98765 11223"
                className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => addVolDialogRef.current?.close()}
                className="min-h-11 px-4 rounded-xl border border-[#EAE2D6] text-sm font-semibold"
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
