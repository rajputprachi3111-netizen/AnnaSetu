import {
  ArrowLeftRight,
  Award,
  CheckCircle2,
  Clock,
  History,
  Home,
  LogOut,
  MapPin,
  Navigation,
  Package,
  Phone,
  PlusCircle,
  ShieldCheck,
  Star,
  User as UserIcon,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { api, formatTimeRemaining } from '../api';
import type { FoodCategory, FoodListing, ImpactSummary, Organization, Pickup, User } from '../types';
import { OtpDialog } from './OtpDialog';

type DonorTab = 'home' | 'post' | 'tracker' | 'history' | 'profile';

interface DonorPortalProps {
  user: User;
  donorOrg: Organization | null;
  listings: FoodListing[];
  pickups: Pickup[];
  impact: ImpactSummary | null;
  liveEtaByPickup: Record<string, number>;
  onRefresh: () => Promise<void>;
  onSwitchToNgo: () => Promise<void>;
  onLogout: () => void;
  onNotify: (msg: string) => void;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  available: { label: 'Available', cls: 'bg-[#FFF3EC] text-[#D95D39] border-[#F6CFC1]' },
  claimed: { label: 'Claimed', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  en_route: { label: 'En Route', cls: 'bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE]' },
  arrived: { label: 'Arrived', cls: 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE047]' },
  completed: { label: 'Picked Up', cls: 'bg-[#E8F5EE] text-[#1F6E43] border-[#B7E1C8]' },
  expired: { label: 'Expired', cls: 'bg-[#F3F4F6] text-[#6B7280] border-[#E5E7EB]' },
};

export function DonorPortal({
  user,
  donorOrg,
  listings,
  pickups,
  impact,
  liveEtaByPickup,
  onRefresh,
  onSwitchToNgo,
  onLogout,
  onNotify,
}: DonorPortalProps) {
  const [tab, setTab] = useState<DonorTab>('home');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'completed' | 'expired'>('all');
  const [otpPickup, setOtpPickup] = useState<Pickup | null>(null);

  // Post surplus form state
  const [title, setTitle] = useState('');
  const [mealsCount, setMealsCount] = useState('35');
  const [foodCategory, setFoodCategory] = useState<FoodCategory>('veg');
  const [expiryChip, setExpiryChip] = useState<'2' | '3' | '4' | 'custom'>('3');
  const [customHours, setCustomHours] = useState('5');
  const [pickupAddress, setPickupAddress] = useState(donorOrg?.address || 'Campus Gate 3, Kot Kapura');
  const [packagingNotes, setPackagingNotes] = useState(
    'Packed in fresh steel containers. Handover at Mess Gate.'
  );
  const [posting, setPosting] = useState(false);

  // Profile org edit
  const [orgName, setOrgName] = useState(donorOrg?.name || user.full_name);
  const [orgFssai, setOrgFssai] = useState(donorOrg?.reg_or_fssai_no || '');
  const [orgAddress, setOrgAddress] = useState(donorOrg?.address || '');
  const [savingOrg, setSavingOrg] = useState(false);

  useEffect(() => {
    setOrgName(donorOrg?.name || user.full_name);
    setOrgFssai(donorOrg?.reg_or_fssai_no || '');
    setOrgAddress(donorOrg?.address || '');
    if (donorOrg?.address) setPickupAddress(donorOrg.address);
  }, [donorOrg?.id, donorOrg?.name, donorOrg?.reg_or_fssai_no, donorOrg?.address, user.full_name]);

  const titleId = useId();
  const mealsId = useId();
  const addrId = useId();
  const notesId = useId();

  const activeListings = listings.filter((l) => ['available', 'claimed', 'en_route', 'arrived'].includes(l.status));
  const activePickups = pickups.filter((p) => p.listing_status !== 'completed');
  const historyListings = listings.filter((l) => {
    if (historyFilter === 'completed') return l.status === 'completed';
    if (historyFilter === 'expired') return l.status === 'expired';
    return l.status === 'completed' || l.status === 'expired';
  });

  const pickupByListingId = new Map(pickups.map((p) => [p.listing_id, p]));

  async function handlePostSurplus(e: React.FormEvent) {
    e.preventDefault();
    const count = Number(mealsCount);
    const hours = expiryChip === 'custom' ? Number(customHours) : Number(expiryChip);
    if (!title.trim() || !count || count <= 0 || !hours || hours <= 0) {
      onNotify('Enter food title, meal count, and valid expiry hours.');
      return;
    }
    setPosting(true);
    try {
      await api.createListing({
        title: title.trim(),
        meals_count: count,
        food_category: foodCategory,
        packaging_notes: packagingNotes.trim(),
        pickup_address: pickupAddress.trim(),
        expires_in_hours: hours,
        lat: donorOrg?.lat,
        lng: donorOrg?.lng,
      });
      setTitle('');
      onNotify('Surplus food posted & broadcast to nearby NGOs!');
      await onRefresh();
      setTab('home');
    } catch (err) {
      onNotify((err as Error).message);
    } finally {
      setPosting(false);
    }
  }

  async function handleSaveOrg(e: React.FormEvent) {
    e.preventDefault();
    setSavingOrg(true);
    try {
      await api.updateOrganization({
        org_type: 'donor',
        name: orgName.trim(),
        reg_or_fssai_no: orgFssai.trim(),
        address: orgAddress.trim(),
      });
      await onRefresh();
      onNotify('Donor organization profile updated.');
    } catch (err) {
      onNotify((err as Error).message);
    } finally {
      setSavingOrg(false);
    }
  }

  const totalDonated = impact?.total_meals_donated ?? 0;
  const nextMilestone = Math.ceil((totalDonated + 1) / 100) * 100;
  const milestonePct = Math.min(100, Math.round((totalDonated / nextMilestone) * 100));

  return (
    <div className="min-h-dvh bg-[#FBF8F3] pb-24 md:pb-8">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#EAE2D6]">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#D95D39] text-white flex items-center justify-center font-extrabold shrink-0">
              FD
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base truncate">{donorOrg?.name ?? user.full_name}</div>
              <div className="text-xs text-[#6B6259] flex items-center gap-1.5">
                <span className="inline-block w-2 h-2 rounded-full bg-[#1F6E43]" />
                <span>Donor Mode</span>
                {donorOrg?.reg_or_fssai_no && <span>• {donorOrg.reg_or_fssai_no}</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSwitchToNgo}
              className="min-h-11 px-3.5 py-2 rounded-xl border border-[#EAE2D6] bg-[#FBF8F3] hover:bg-[#EFE7DA] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <ArrowLeftRight className="w-4 h-4 text-[#1F6E43]" />
              <span className="hidden sm:inline">Switch to NGO Mode</span>
              <span className="sm:hidden">NGO Mode</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('post')}
              className="min-h-11 px-3.5 py-2 rounded-xl bg-[#D95D39] hover:bg-[#C24D2B] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <PlusCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Post Surplus</span>
            </button>
          </div>
        </div>

        {/* Desktop Sub-Nav */}
        <nav aria-label="Donor sections" className="hidden md:block border-t border-[#EAE2D6] bg-white">
          <div className="max-w-5xl mx-auto px-4 flex gap-1">
            {(
              [
                ['home', 'Donor Home', Home],
                ['post', 'Post Surplus Food', PlusCircle],
                ['tracker', `Live Pickup Tracker (${activePickups.length})`, Navigation],
                ['history', 'Donation History', History],
                ['profile', 'My Profile', UserIcon],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`min-h-11 px-4 py-2.5 text-sm font-semibold border-b-2 inline-flex items-center gap-2 transition ${
                  tab === key
                    ? 'border-[#D95D39] text-[#D95D39]'
                    : 'border-transparent text-[#6B6259] hover:text-[#1E1B18]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </div>
        </nav>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6">
        {/* HOME TAB */}
        {tab === 'home' && (
          <div className="space-y-6">
            {/* Impact Banner */}
            <section className="rounded-3xl bg-gradient-to-br from-[#D95D39] to-[#BA4625] text-white p-6 shadow-lg">
              <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-white/80">
                    Donor Impact Summary
                  </span>
                  <h1 className="text-2xl sm:text-3xl font-extrabold mt-1">
                    {totalDonated} Meals Shared
                  </h1>
                </div>
                <div className="flex items-center gap-1.5 bg-white/15 backdrop-blur px-3.5 py-2 rounded-full text-sm font-bold">
                  <Star className="w-4 h-4 fill-amber-300 text-amber-300" />
                  <span>{(impact?.rating ?? user.rating).toFixed(1)} Donor Rating</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 mb-5">
                <div className="bg-white/12 rounded-2xl p-3.5">
                  <div className="text-xs text-white/80">Active Listings</div>
                  <div className="text-xl font-extrabold mt-0.5">{activeListings.length}</div>
                </div>
                <div className="bg-white/12 rounded-2xl p-3.5">
                  <div className="text-xs text-white/80">Rescued Meals</div>
                  <div className="text-xl font-extrabold mt-0.5">{impact?.meals_rescued ?? 0}</div>
                </div>
                <div className="bg-white/12 rounded-2xl p-3.5">
                  <div className="text-xs text-white/80">CO₂ Prevented</div>
                  <div className="text-xl font-extrabold mt-0.5">{impact?.co2_saved_kg ?? 0} kg</div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Award className="w-4 h-4" /> Impact Milestone
                  </span>
                  <span>
                    {totalDonated} / {nextMilestone} meals
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-white/20 overflow-hidden">
                  <div className="h-full bg-white rounded-full transition-all" style={{ width: `${milestonePct}%` }} />
                </div>
              </div>
            </section>

            {/* Quick Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold">Active Donations ({activeListings.length})</h2>
              <button
                type="button"
                onClick={() => setTab('post')}
                className="min-h-12 px-5 py-2.5 rounded-2xl bg-[#D95D39] hover:bg-[#C24D2B] text-white font-semibold text-sm inline-flex items-center gap-2 shadow-sm"
              >
                <PlusCircle className="w-4 h-4" />
                Post Surplus Food
              </button>
            </div>

            {/* Active Donations Feed */}
            {activeListings.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#EAE2D6] p-8 text-center">
                <Package className="w-10 h-10 text-[#D95D39] mx-auto mb-3" />
                <h3 className="font-bold text-base mb-1">No active food batches</h3>
                <p className="text-sm text-[#6B6259] mb-4">
                  Have extra freshly prepared food? Post it in 30 seconds to alert verified NGOs nearby.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('post')}
                  className="min-h-11 px-5 rounded-xl bg-[#D95D39] text-white text-sm font-semibold"
                >
                  Post First Batch
                </button>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-4">
                {activeListings.map((item) => {
                  const badge = STATUS_BADGE[item.status] || STATUS_BADGE.available;
                  const timeLeft = formatTimeRemaining(item.expires_at);
                  const linkedPickup = pickupByListingId.get(item.id);
                  return (
                    <article
                      key={item.id}
                      className="bg-white rounded-2xl border border-[#EAE2D6] p-5 shadow-sm flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span
                            className={`text-xs font-semibold inline-flex items-center gap-1 ${
                              timeLeft.urgent ? 'text-[#D95D39]' : 'text-[#6B6259]'
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5" />
                            {timeLeft.label}
                          </span>
                        </div>

                        <h3 className="font-bold text-base mb-1">{item.title}</h3>
                        <p className="text-xs text-[#6B6259] mb-3">{item.packaging_notes}</p>

                        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                          <span className="px-2.5 py-1 rounded-lg bg-[#FBF8F3] border border-[#EAE2D6]">
                            {item.meals_count} Meals
                          </span>
                          <span
                            className={`px-2.5 py-1 rounded-lg border ${
                              item.food_category === 'veg'
                                ? 'bg-[#E8F5EE] text-[#1F6E43] border-[#B7E1C8]'
                                : 'bg-[#FDF2F2] text-[#D93025] border-[#F5C2C0]'
                            }`}
                          >
                            {item.food_category === 'veg' ? '● Pure Veg' : '● Non-Veg'}
                          </span>
                        </div>
                      </div>

                      {linkedPickup ? (
                        <div className="pt-3 border-t border-[#EAE2D6] flex items-center justify-between gap-2">
                          <div className="text-xs">
                            <div className="font-bold text-[#1F6E43]">{linkedPickup.ngo_name}</div>
                            <div className="text-[#6B6259]">
                              #{linkedPickup.order_code} • {linkedPickup.volunteer_name ?? 'Assigning volunteer'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setTab('tracker')}
                            className="min-h-11 px-3.5 rounded-xl bg-[#1F6E43] text-white text-xs font-semibold"
                          >
                            Track & OTP
                          </button>
                        </div>
                      ) : (
                        <div className="pt-3 border-t border-[#EAE2D6] text-xs text-[#6B6259] flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#D95D39] shrink-0" />
                          <span className="truncate">{item.pickup_address}</span>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* POST SURPLUS FORM */}
        {tab === 'post' && (
          <section className="max-w-2xl mx-auto bg-white rounded-3xl border border-[#EAE2D6] p-6 sm:p-8 shadow-sm">
            <h1 className="text-xl font-bold mb-1">Post Surplus Food</h1>
            <p className="text-sm text-[#6B6259] mb-6">
              Broadcast fresh surplus meals to verified NGOs within 5 km of your kitchen.
            </p>

            <form onSubmit={handlePostSurplus} className="space-y-5">
              <div>
                <label htmlFor={titleId} className="block text-sm font-semibold mb-1.5">
                  Food Title / Items <span aria-hidden="true" className="text-[#D95D39]">*</span>
                </label>
                <input
                  id={titleId}
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Dal Makhani, Roti & Rice"
                  className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={mealsId} className="block text-sm font-semibold mb-1.5">
                    Estimated Meals Count <span aria-hidden="true" className="text-[#D95D39]">*</span>
                  </label>
                  <input
                    id={mealsId}
                    type="number"
                    min={1}
                    max={2000}
                    required
                    value={mealsCount}
                    onChange={(e) => setMealsCount(e.target.value)}
                    className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                  />
                </div>

                <fieldset>
                  <legend className="text-sm font-semibold mb-1.5">Food Category</legend>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label
                      className={`min-h-12 px-3 rounded-xl border flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer ${
                        foodCategory === 'veg'
                          ? 'bg-[#E8F5EE] border-[#1F6E43] text-[#1F6E43]'
                          : 'border-[#EAE2D6]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="food_category"
                        value="veg"
                        checked={foodCategory === 'veg'}
                        onChange={() => setFoodCategory('veg')}
                        className="accent-[#1F6E43]"
                      />
                      Veg
                    </label>
                    <label
                      className={`min-h-12 px-3 rounded-xl border flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer ${
                        foodCategory === 'non_veg'
                          ? 'bg-[#FDF2F2] border-[#D93025] text-[#D93025]'
                          : 'border-[#EAE2D6]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="food_category"
                        value="non_veg"
                        checked={foodCategory === 'non_veg'}
                        onChange={() => setFoodCategory('non_veg')}
                        className="accent-[#D93025]"
                      />
                      Non-Veg
                    </label>
                  </div>
                </fieldset>
              </div>

              <div>
                <span className="block text-sm font-semibold mb-2">Best Before / Expiry Window</span>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['2', '2 Hours'],
                      ['3', '3 Hours'],
                      ['4', '4 Hours'],
                      ['custom', 'Custom'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setExpiryChip(val)}
                      className={`min-h-11 px-4 rounded-xl text-sm font-semibold border transition ${
                        expiryChip === val
                          ? 'bg-[#D95D39] text-white border-[#D95D39]'
                          : 'bg-[#FBF8F3] text-[#1E1B18] border-[#EAE2D6]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {expiryChip === 'custom' && (
                  <div className="mt-3">
                    <label className="block text-xs font-semibold text-[#6B6259] mb-1">Custom Hours</label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={customHours}
                      onChange={(e) => setCustomHours(e.target.value)}
                      className="w-36 min-h-11 px-3 rounded-xl border border-[#EAE2D6]"
                    />
                  </div>
                )}
              </div>

              <div>
                <label htmlFor={addrId} className="block text-sm font-semibold mb-1.5">
                  Pickup Address <span aria-hidden="true" className="text-[#D95D39]">*</span>
                </label>
                <input
                  id={addrId}
                  required
                  autoComplete="street-address"
                  value={pickupAddress}
                  onChange={(e) => setPickupAddress(e.target.value)}
                  className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                />
              </div>

              <div>
                <label htmlFor={notesId} className="block text-sm font-semibold mb-1.5">
                  Special Instructions / Packaging Notes
                </label>
                <textarea
                  id={notesId}
                  rows={3}
                  value={packagingNotes}
                  onChange={(e) => setPackagingNotes(e.target.value)}
                  className="w-full p-3.5 rounded-xl border border-[#EAE2D6]"
                />
              </div>

              <button
                type="submit"
                disabled={posting}
                className="w-full min-h-12 rounded-xl bg-[#D95D39] hover:bg-[#C24D2B] text-white font-semibold text-sm disabled:opacity-60"
              >
                {posting ? 'Broadcasting Listing...' : 'Publish Surplus Batch →'}
              </button>
            </form>
          </section>
        )}

        {/* LIVE PICKUP TRACKER */}
        {tab === 'tracker' && (
          <div className="space-y-4">
            <h1 className="text-xl font-bold">Live Pickup Tracker</h1>
            {activePickups.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#EAE2D6] p-8 text-center text-sm text-[#6B6259]">
                No pickups in progress right now. Claimed batches will appear here with live volunteer ETA and OTP confirmation.
              </div>
            ) : (
              activePickups.map((p) => {
                const steps = [
                  { key: 'posted', label: 'Posted', done: true },
                  { key: 'claimed', label: 'Claimed', done: true },
                  {
                    key: 'en_route',
                    label: 'Volunteer En Route',
                    done: ['en_route', 'arrived', 'completed'].includes(p.listing_status),
                  },
                  {
                    key: 'completed',
                    label: 'Handover & Completed',
                    done: p.listing_status === 'completed',
                  },
                ];
                const eta = liveEtaByPickup[p.id] ?? (p.listing_status === 'arrived' ? 0 : 6);

                return (
                  <article key={p.id} className="bg-white rounded-3xl border border-[#EAE2D6] p-6 shadow-sm space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wider text-[#D95D39]">
                          Order #{p.order_code}
                        </span>
                        <h2 className="text-lg font-bold">
                          {p.listing_title} ({p.meals_count} meals)
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6B6259]">
                          <span className="inline-flex items-center gap-1 font-semibold text-[#1F6E43]">
                            <ShieldCheck className="w-4 h-4" />
                            {p.ngo_name} {p.ngo_80g_verified ? '(80G Verified)' : ''}
                          </span>
                          <span>•</span>
                          <span>{p.listing_status === 'arrived' ? 'Volunteer at Gate' : `ETA ~${eta} mins`}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setOtpPickup(p)}
                        className="min-h-12 px-5 py-2.5 rounded-xl bg-[#1F6E43] hover:bg-[#175533] text-white text-sm font-semibold inline-flex items-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Confirm Handover (OTP)
                      </button>
                    </div>

                    {/* Stepper Timeline */}
                    <ol className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {steps.map((s, idx) => (
                        <li
                          key={s.key}
                          className={`rounded-2xl p-3 border text-xs font-semibold flex items-center gap-2 ${
                            s.done
                              ? 'bg-[#E8F5EE] border-[#B7E1C8] text-[#1F6E43]'
                              : 'bg-[#FBF8F3] border-[#EAE2D6] text-[#6B6259]'
                          }`}
                        >
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                              s.done ? 'bg-[#1F6E43] text-white' : 'bg-[#EAE2D6] text-[#6B6259]'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <span>{s.label}</span>
                        </li>
                      ))}
                    </ol>

                    {/* Volunteer Card */}
                    <div className="rounded-2xl bg-[#FBF8F3] border border-[#EAE2D6] p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs text-[#6B6259]">Assigned Volunteer</div>
                        <div className="font-bold text-sm">{p.volunteer_name ?? 'Awaiting assignment'}</div>
                        {p.volunteer_phone && <div className="text-xs text-[#6B6259]">{p.volunteer_phone}</div>}
                      </div>
                      {p.volunteer_phone && (
                        <a
                          href={`tel:${p.volunteer_phone}`}
                          className="min-h-11 px-4 rounded-xl bg-white border border-[#EAE2D6] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#D95D39]" />
                          Call Volunteer
                        </a>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {/* DONATION HISTORY */}
        {tab === 'history' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-xl font-bold">Donation History</h1>
              <div className="flex gap-2">
                {(['all', 'completed', 'expired'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setHistoryFilter(f)}
                    className={`min-h-10 px-4 rounded-xl text-xs font-semibold capitalize border ${
                      historyFilter === f
                        ? 'bg-[#D95D39] text-white border-[#D95D39]'
                        : 'bg-white border-[#EAE2D6] text-[#6B6259]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {historyListings.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#EAE2D6] p-8 text-center text-sm text-[#6B6259]">
                No completed or expired records in this filter yet.
              </div>
            ) : (
              <div className="space-y-3">
                {historyListings.map((item) => {
                  const p = pickupByListingId.get(item.id);
                  return (
                    <div
                      key={item.id}
                      className="bg-white rounded-2xl border border-[#EAE2D6] p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-bold text-sm">
                          {item.title} • {item.meals_count} meals
                        </div>
                        <div className="text-xs text-[#6B6259] mt-0.5">
                          {p
                            ? `Picked up by ${p.ngo_name} • ${new Date(p.completed_at || p.claimed_at).toLocaleString()}`
                            : `Expired ${new Date(item.expires_at).toLocaleString()}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {p && (
                          <span className="px-3 py-1 rounded-lg bg-[#FBF8F3] border border-[#EAE2D6] text-xs font-mono font-bold">
                            #{p.order_code} • OTP {p.handover_otp}
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                            STATUS_BADGE[item.status]?.cls ?? ''
                          }`}
                        >
                          {STATUS_BADGE[item.status]?.label ?? item.status}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* PROFILE TAB */}
        {tab === 'profile' && (
          <div className="max-w-xl mx-auto space-y-5">
            <section className="bg-white rounded-3xl border border-[#EAE2D6] p-6 shadow-sm">
              <h1 className="text-lg font-bold mb-4">Donor Organization Profile</h1>
              <form onSubmit={handleSaveOrg} className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold mb-1">Kitchen / Hostel / Restaurant Name</label>
                  <input
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">FSSAI License No.</label>
                  <input
                    value={orgFssai}
                    onChange={(e) => setOrgFssai(e.target.value)}
                    className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">Default Pickup Address</label>
                  <input
                    required
                    value={orgAddress}
                    onChange={(e) => setOrgAddress(e.target.value)}
                    className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE2D6]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingOrg}
                  className="min-h-12 px-5 rounded-xl bg-[#D95D39] text-white text-sm font-semibold"
                >
                  {savingOrg ? 'Saving...' : 'Save Organization Details'}
                </button>
              </form>
            </section>

            <section className="bg-white rounded-3xl border border-[#EAE2D6] p-6 shadow-sm flex flex-col gap-3">
              <button
                type="button"
                onClick={onSwitchToNgo}
                className="w-full min-h-12 px-4 rounded-xl bg-[#1F6E43] hover:bg-[#175533] text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <ArrowLeftRight className="w-4 h-4" />
                Switch to NGO / Volunteer Mode
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="w-full min-h-12 px-4 rounded-xl border border-[#EAE2D6] text-sm font-semibold text-[#6B6259] hover:bg-[#FBF8F3] inline-flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </section>
          </div>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Donor mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#EAE2D6] grid grid-cols-5"
      >
        {(
          [
            ['home', 'Home', Home],
            ['post', 'Post', PlusCircle],
            ['tracker', 'Tracker', Navigation],
            ['history', 'History', History],
            ['profile', 'Profile', UserIcon],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`min-h-14 py-2 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              tab === key ? 'text-[#D95D39]' : 'text-[#6B6259]'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Native <dialog> OTP Verification Modal */}
      <OtpDialog
        open={Boolean(otpPickup)}
        onClose={() => setOtpPickup(null)}
        orderCode={otpPickup?.order_code ?? ''}
        title="Verify Volunteer Handover OTP"
        subtitle={`Ask ${otpPickup?.volunteer_name ?? 'the NGO volunteer'} for the 4-digit pickup code.`}
        expectedHint={otpPickup?.handover_otp}
        onVerify={async (otp) => {
          if (!otpPickup) return;
          await api.verifyOtp(otpPickup.id, otp);
          onNotify(`Handover verified for #${otpPickup.order_code}!`);
          await onRefresh();
        }}
      />
    </div>
  );
}
