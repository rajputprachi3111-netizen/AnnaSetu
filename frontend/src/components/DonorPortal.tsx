import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
  History,
  Home,
  LogOut,
  MapPin,
  Navigation,
  Package,
  Phone,
  Plus,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Star,
  User as UserIcon,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { api, formatTimeRemaining } from '../api';
import type { FoodCategory, FoodListing, ImpactSummary, Organization, Pickup, User } from '../types';
import { BrandMark } from './BrandMark';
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
  available: { label: 'Available', cls: 'bg-[#FDF1EC] text-[#D95D39] border-[#F6CFC1]' },
  claimed: { label: 'Claimed', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  en_route: { label: 'En Route', cls: 'bg-[#EAF4EE] text-[#2D6A4F] border-[#B7E1C8]' },
  arrived: { label: 'Arrived', cls: 'bg-[#FEF9C3] text-[#9C6A1A] border-[#FDE047]' },
  completed: { label: 'Completed', cls: 'bg-[#EAF4EE] text-[#2D6A4F] border-[#B7E1C8]' },
  expired: { label: 'Expired', cls: 'bg-[#F3F4F6] text-[#5C6460] border-[#E5E7EB]' },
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
  const [pickupAddress, setPickupAddress] = useState(donorOrg?.address || 'Campus Gate 3, Kot Kapura, Punjab');
  const [packagingNotes, setPackagingNotes] = useState(
    'Packed in fresh steel containers. Handover at Mess Gate.'
  );
  const [posting, setPosting] = useState(false);

  // Profile org edit
  const [editingOrg, setEditingOrg] = useState(false);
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
  const primaryActivePickup = activePickups[0] ?? null;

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
      onNotify('Listing published and broadcast to nearby NGOs!');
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
      setEditingOrg(false);
      onNotify('Organization & FSSAI details updated.');
    } catch (err) {
      onNotify((err as Error).message);
    } finally {
      setSavingOrg(false);
    }
  }

  const todayLabel = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const totalDonated = impact?.total_meals_donated ?? 0;
  const drivesCount = impact?.pickups_completed ?? 0;

  const navItems: { key: DonorTab; label: string; icon: typeof Home; badge?: number }[] = [
    { key: 'home', label: 'Donor Home', icon: Home },
    { key: 'post', label: 'Post Surplus Food', icon: PlusCircle },
    { key: 'tracker', label: 'Live Tracker', icon: Navigation, badge: activePickups.length },
    { key: 'history', label: 'Donation History', icon: History },
    { key: 'profile', label: 'My Profile', icon: UserIcon },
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
              Donor Portal
            </span>
          </div>

          <div className="rounded-2xl bg-[#FBF7F0] border border-[#EAE4DC] p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-sm text-[#1F2421]">
              <span className="truncate">{donorOrg?.name ?? user.full_name}</span>
              <CheckCircle2 className="w-4 h-4 text-[#2D6A4F] shrink-0" />
            </div>
            <p className="text-xs text-[#5C6460] truncate">
              {donorOrg?.city ?? 'Kot Kapura'}, Punjab
            </p>
            <span className="inline-block text-[11px] font-semibold text-[#2D6A4F]">
              {donorOrg?.reg_or_fssai_no ? `${donorOrg.reg_or_fssai_no} • FSSAI Verified` : 'FSSAI Verified'}
            </span>
          </div>

          <nav aria-label="Donor navigation" className="space-y-1">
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
            onClick={onSwitchToNgo}
            className="w-full min-h-11 px-3.5 rounded-xl border border-[#EAE4DC] bg-white hover:bg-[#F7F4EF] text-xs font-semibold text-[#1F2421] flex items-center justify-center gap-2"
          >
            <ArrowLeftRight className="w-4 h-4 text-[#2D6A4F]" />
            Switch to NGO Mode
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

      {/* MAIN CONTENT SHELL */}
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
              onClick={onSwitchToNgo}
              className="min-h-9 px-3.5 rounded-full border border-[#EAE4DC] bg-[#FBF7F0] text-xs font-bold text-[#1F2421]"
            >
              Donor
            </button>
            <button
              type="button"
              onClick={() => setTab('tracker')}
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
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1F2421]">
            <MapPin className="w-4 h-4 text-[#D95D39]" />
            <span>{donorOrg?.city ?? 'Kot Kapura'}, Punjab</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTab('tracker')}
              className="px-3.5 py-1.5 rounded-full bg-[#FDF1EC] text-[#D95D39] text-xs font-bold"
            >
              {activePickups.length} Active Pickups
            </button>
            <span className="text-xs font-medium text-[#5C6460]">Today, {todayLabel}</span>
            <button
              type="button"
              onClick={() => setTab('tracker')}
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

        <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 space-y-6">
          {/* DONOR HOME */}
          {tab === 'home' && (
            <>
              {/* Forest-Green Impact Hero Card */}
              <section className="rounded-3xl bg-gradient-to-br from-[#2D6A4F] to-[#1F4E39] text-white p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                <div className="space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/80">
                    YOUR IMPACT • {(donorOrg?.name ?? user.full_name).toUpperCase()}
                  </span>
                  <div className="flex flex-wrap items-baseline gap-4">
                    <h1 className="text-2xl sm:text-3xl font-extrabold tabular-nums">
                      {totalDonated.toLocaleString()} Meals Donated
                    </h1>
                    <span className="px-3 py-1 rounded-full bg-white/15 text-xs font-bold">
                      {activeListings.length} Active Listings
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-white/90 flex items-center gap-2">
                    <span>Impact Milestone: Helping local NGOs</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 font-bold text-amber-300">
                      {(impact?.rating ?? user.rating).toFixed(1)} <Star className="w-3.5 h-3.5 fill-amber-300" />
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setTab('post')}
                  className="min-h-12 px-5 py-3 rounded-2xl bg-[#D95D39] hover:bg-[#C94D2B] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Post Surplus Food
                </button>
              </section>

              {/* Active Claim Banner */}
              {primaryActivePickup && (
                <section className="bg-white rounded-2xl border-2 border-[#D95D39]/30 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-2 text-xs font-bold text-[#D95D39]">
                      <span className="w-2 h-2 rounded-full bg-[#2D6A4F] animate-pulse" />
                      <span>
                        Claimed by {primaryActivePickup.ngo_name} • ETA:{' '}
                        {liveEtaByPickup[primaryActivePickup.id] ?? 6} mins
                      </span>
                    </div>
                    <h2 className="text-base font-extrabold text-[#1F2421]">
                      {primaryActivePickup.listing_title} ({primaryActivePickup.meals_count} Meals)
                    </h2>
                    <p className="text-xs text-[#5C6460]">
                      Volunteer: <strong className="text-[#1F2421]">{primaryActivePickup.volunteer_name ?? 'Assigned'}</strong>{' '}
                      • Handover OTP:{' '}
                      <strong className="font-mono text-[#1F2421] tracking-wider">
                        {primaryActivePickup.handover_otp}
                      </strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {primaryActivePickup.volunteer_phone && (
                      <a
                        href={`tel:${primaryActivePickup.volunteer_phone}`}
                        className="min-h-11 px-4 rounded-xl border border-[#EAE4DC] text-xs font-semibold text-[#1F2421] inline-flex items-center gap-1.5 hover:bg-[#F7F4EF]"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Call
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setTab('tracker')}
                      className="min-h-11 px-4 rounded-xl bg-[#2D6A4F] hover:bg-[#23543E] text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      Live Tracker
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </section>
              )}

              {/* Active Donations Grid */}
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-[#1F2421]">
                    Active Donations ({activeListings.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('history')}
                    className="text-xs font-bold text-[#D95D39] hover:underline"
                  >
                    See all
                  </button>
                </div>

                {activeListings.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#EAE4DC] p-8 text-center">
                    <Package className="w-10 h-10 text-[#D95D39] mx-auto mb-3" />
                    <h3 className="font-bold text-base mb-1">No active donations right now</h3>
                    <p className="text-sm text-[#5C6460] mb-4">
                      Post freshly prepared surplus food to alert verified NGOs nearby.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('post')}
                      className="min-h-11 px-5 rounded-full bg-[#D95D39] text-white text-sm font-semibold"
                    >
                      + Post Surplus Food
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
                          className="bg-white rounded-2xl border border-[#EAE4DC] p-5 shadow-sm flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 ${badge.cls}`}
                              >
                                <Sparkles className="w-3 h-3" />
                                {badge.label}
                              </span>
                              <span className="text-xs font-semibold text-[#B7791F] inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" />
                                {timeLeft.label}
                              </span>
                            </div>

                            <div>
                              <h3 className="font-bold text-base text-[#1F2421]">{item.title}</h3>
                              <p className="text-xs text-[#5C6460] mt-0.5">
                                {item.meals_count} Meals • {item.donor_name}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                              <span
                                className={`px-2.5 py-0.5 rounded-full ${
                                  item.food_category === 'veg'
                                    ? 'bg-[#EAF4EE] text-[#2D6A4F]'
                                    : 'bg-[#FDF1EC] text-[#D95D39]'
                                }`}
                              >
                                ● {item.food_category === 'veg' ? 'Veg' : 'Non-Veg'}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-[#FBF7F0] text-[#5C6460]">
                                Posted {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                          </div>

                          {linkedPickup ? (
                            <div className="pt-3 border-t border-[#EAE4DC] flex items-center justify-between gap-2">
                              <div className="text-xs">
                                <div className="font-bold text-[#2D6A4F]">{linkedPickup.ngo_name}</div>
                                <div className="text-[#5C6460]">#{linkedPickup.order_code}</div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setTab('tracker')}
                                className="min-h-10 px-3.5 rounded-xl bg-[#2D6A4F] text-white text-xs font-semibold"
                              >
                                Track &amp; OTP
                              </button>
                            </div>
                          ) : (
                            <div className="pt-3 border-t border-[#EAE4DC] text-xs text-[#5C6460] flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-[#D95D39] shrink-0" />
                              <span className="truncate">{item.pickup_address}</span>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {/* POST SURPLUS FOOD */}
          {tab === 'post' && (
            <section className="max-w-2xl mx-auto bg-white rounded-3xl border border-[#EAE4DC] p-6 sm:p-8 shadow-sm">
              <h1 className="text-2xl font-extrabold text-[#1F2421]">Create Food Listing</h1>
              <p className="text-sm text-[#5C6460] mt-1 mb-6">
                Provide food details to notify nearby NGOs instantly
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
                    className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor={mealsId} className="block text-sm font-semibold mb-1.5">
                      Quantity / Meals <span aria-hidden="true" className="text-[#D95D39]">*</span>
                    </label>
                    <input
                      id={mealsId}
                      type="number"
                      min={1}
                      max={2000}
                      required
                      value={mealsCount}
                      onChange={(e) => setMealsCount(e.target.value)}
                      className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
                    />
                    <span className="block text-[11px] text-[#5C6460] mt-1">
                      Example: 40 for 40–50 people
                    </span>
                  </div>

                  <fieldset>
                    <legend className="text-sm font-semibold mb-1.5">Food Category</legend>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label
                        className={`min-h-12 px-3 rounded-xl border flex items-center justify-center gap-2 text-sm font-bold cursor-pointer ${
                          foodCategory === 'veg'
                            ? 'bg-[#2D6A4F] border-[#2D6A4F] text-white'
                            : 'border-[#EAE4DC] bg-white text-[#1F2421]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="food_category"
                          value="veg"
                          checked={foodCategory === 'veg'}
                          onChange={() => setFoodCategory('veg')}
                          className="visually-hidden"
                        />
                        Veg
                      </label>
                      <label
                        className={`min-h-12 px-3 rounded-xl border flex items-center justify-center gap-2 text-sm font-bold cursor-pointer ${
                          foodCategory === 'non_veg'
                            ? 'bg-[#D95D39] border-[#D95D39] text-white'
                            : 'border-[#EAE4DC] bg-white text-[#1F2421]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="food_category"
                          value="non_veg"
                          checked={foodCategory === 'non_veg'}
                          onChange={() => setFoodCategory('non_veg')}
                          className="visually-hidden"
                        />
                        Non-Veg
                      </label>
                    </div>
                  </fieldset>
                </div>

                <div>
                  <span className="block text-sm font-semibold mb-2">Best Before / Expiry Time</span>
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
                        className={`min-h-11 px-4 rounded-full text-xs font-bold border transition ${
                          expiryChip === val
                            ? 'bg-[#D95D39] text-white border-[#D95D39]'
                            : 'bg-[#FBF7F0] text-[#1F2421] border-[#EAE4DC]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {expiryChip === 'custom' && (
                    <div className="mt-3">
                      <label className="block text-xs font-semibold text-[#5C6460] mb-1">Custom Hours</label>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        value={customHours}
                        onChange={(e) => setCustomHours(e.target.value)}
                        className="w-36 min-h-11 px-3 rounded-xl border border-[#EAE4DC]"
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
                    className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
                  />
                </div>

                <div>
                  <label htmlFor={notesId} className="block text-sm font-semibold mb-1.5">
                    Special Instructions / Packaging
                  </label>
                  <textarea
                    id={notesId}
                    rows={3}
                    value={packagingNotes}
                    onChange={(e) => setPackagingNotes(e.target.value)}
                    className="w-full p-3.5 rounded-xl border border-[#EAE4DC]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={posting}
                  className="w-full min-h-12 rounded-full bg-[#D95D39] hover:bg-[#C94D2B] text-white font-bold text-sm disabled:opacity-60"
                >
                  {posting ? 'Publishing...' : 'Publish Listing • Notify Nearby NGOs'}
                </button>
              </form>
            </section>
          )}

          {/* LIVE PICKUP TRACKER */}
          {tab === 'tracker' && (
            <div className="space-y-4">
              <h1 className="text-2xl font-extrabold text-[#1F2421]">Live Pickup Tracker</h1>
              {activePickups.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EAE4DC] p-8 text-center text-sm text-[#5C6460]">
                  No pickups in progress right now. Claimed batches appear here with live volunteer ETA and OTP confirmation.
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
                    <article key={p.id} className="bg-white rounded-3xl border border-[#EAE4DC] p-6 shadow-sm space-y-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wider text-[#D95D39]">
                            Order #{p.order_code}
                          </span>
                          <h2 className="text-lg font-extrabold">
                            {p.listing_title} ({p.meals_count} meals)
                          </h2>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5C6460]">
                            <span className="inline-flex items-center gap-1 font-semibold text-[#2D6A4F]">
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
                          className="min-h-12 px-5 py-2.5 rounded-xl bg-[#2D6A4F] hover:bg-[#23543E] text-white text-sm font-semibold inline-flex items-center gap-2"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Confirm Handover (OTP)
                        </button>
                      </div>

                      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {steps.map((s, idx) => (
                          <li
                            key={s.key}
                            className={`rounded-2xl p-3 border text-xs font-semibold flex items-center gap-2 ${
                              s.done
                                ? 'bg-[#EAF4EE] border-[#B7E1C8] text-[#2D6A4F]'
                                : 'bg-[#FBF7F0] border-[#EAE4DC] text-[#5C6460]'
                            }`}
                          >
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                s.done ? 'bg-[#2D6A4F] text-white' : 'bg-[#EAE4DC] text-[#5C6460]'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <span>{s.label}</span>
                          </li>
                        ))}
                      </ol>

                      <div className="rounded-2xl bg-[#FBF7F0] border border-[#EAE4DC] p-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-xs text-[#5C6460]">Assigned Volunteer</div>
                          <div className="font-bold text-sm">{p.volunteer_name ?? 'Awaiting assignment'}</div>
                          {p.volunteer_phone && <div className="text-xs text-[#5C6460]">{p.volunteer_phone}</div>}
                        </div>
                        {p.volunteer_phone && (
                          <a
                            href={`tel:${p.volunteer_phone}`}
                            className="min-h-11 px-4 rounded-xl bg-white border border-[#EAE4DC] text-xs font-semibold inline-flex items-center gap-1.5"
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
                <h1 className="text-2xl font-extrabold text-[#1F2421]">Donation History</h1>
                <div className="flex gap-2">
                  {(['all', 'completed', 'expired'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setHistoryFilter(f)}
                      className={`min-h-10 px-4 rounded-full text-xs font-bold capitalize border ${
                        historyFilter === f
                          ? 'bg-[#D95D39] text-white border-[#D95D39]'
                          : 'bg-white border-[#EAE4DC] text-[#5C6460]'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {historyListings.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EAE4DC] p-8 text-center text-sm text-[#5C6460]">
                  No completed or expired records in this filter yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {historyListings.map((item) => {
                    const p = pickupByListingId.get(item.id);
                    return (
                      <div
                        key={item.id}
                        className="bg-white rounded-2xl border border-[#EAE4DC] p-4 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-bold text-sm text-[#1F2421]">
                            {item.title} • {item.meals_count} meals ({item.food_category === 'veg' ? 'Veg' : 'Non-Veg'})
                          </div>
                          <div className="text-xs text-[#5C6460] mt-0.5">
                            {p
                              ? `Picked up by ${p.ngo_name} • ${new Date(p.completed_at || p.claimed_at).toLocaleString()}`
                              : `No claim before expiry • ${new Date(item.expires_at).toLocaleString()}`}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {p && (
                            <span className="px-3 py-1 rounded-lg bg-[#FBF7F0] border border-[#EAE4DC] text-xs font-mono font-bold">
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

          {/* DONOR PROFILE */}
          {tab === 'profile' && (
            <div className="max-w-2xl mx-auto space-y-5">
              {/* Terracotta Header Card with White 3-Stat Bar */}
              <section className="rounded-3xl bg-gradient-to-br from-[#DF6B45] to-[#C94D2B] text-white p-6 shadow-md space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h1 className="text-xl font-extrabold">My Profile</h1>
                      <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-bold">Donor</span>
                    </div>
                    <div className="text-lg font-bold mt-2">{donorOrg?.name ?? user.full_name}</div>
                    <div className="text-xs text-white/90">{donorOrg?.address ?? 'Kot Kapura, Punjab'}</div>
                  </div>
                </div>

                <div className="bg-white text-[#1F2421] rounded-2xl p-4 grid grid-cols-3 gap-2 text-center shadow-sm">
                  <div>
                    <div className="text-xl font-extrabold tabular-nums">{totalDonated}</div>
                    <div className="text-[11px] text-[#5C6460] font-semibold">Meals Donated</div>
                  </div>
                  <div className="border-x border-[#EAE4DC]">
                    <div className="text-xl font-extrabold tabular-nums">{drivesCount}</div>
                    <div className="text-[11px] text-[#5C6460] font-semibold">Drives</div>
                  </div>
                  <div>
                    <div className="text-xl font-extrabold tabular-nums">
                      {(impact?.rating ?? user.rating).toFixed(1)} ★
                    </div>
                    <div className="text-[11px] text-[#5C6460] font-semibold">
                      Rating ({user.total_reviews})
                    </div>
                  </div>
                </div>
              </section>

              {editingOrg && (
                <section className="bg-white rounded-3xl border border-[#EAE4DC] p-6 shadow-sm">
                  <h2 className="text-base font-bold mb-4">Organization &amp; FSSAI Details</h2>
                  <form onSubmit={handleSaveOrg} className="space-y-4">
                    <div>
                      <label className="block text-sm font-semibold mb-1">Organization Name</label>
                      <input
                        required
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                        className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold mb-1">FSSAI License No.</label>
                      <input
                        value={orgFssai}
                        onChange={(e) => setOrgFssai(e.target.value)}
                        className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold mb-1">Default Pickup Address</label>
                      <input
                        required
                        value={orgAddress}
                        onChange={(e) => setOrgAddress(e.target.value)}
                        className="w-full min-h-12 px-3.5 rounded-xl border border-[#EAE4DC]"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingOrg(false)}
                        className="min-h-11 px-4 rounded-xl border border-[#EAE4DC] text-sm font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingOrg}
                        className="min-h-11 px-5 rounded-xl bg-[#D95D39] text-white text-sm font-semibold"
                      >
                        {savingOrg ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {/* Grouped Settings List */}
              <div className="bg-white rounded-3xl border border-[#EAE4DC] divide-y divide-[#EAE4DC] overflow-hidden shadow-sm">
                <button
                  type="button"
                  onClick={() => setEditingOrg((v) => !v)}
                  className="w-full min-h-14 px-5 flex items-center justify-between text-sm font-semibold hover:bg-[#FBF7F0]"
                >
                  <span className="inline-flex items-center gap-3">
                    <Building2 className="w-4 h-4 text-[#D95D39]" />
                    Organization &amp; FSSAI Details
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#5C6460]" />
                </button>
                <button
                  type="button"
                  onClick={onSwitchToNgo}
                  className="w-full min-h-14 px-5 flex items-center justify-between text-sm font-semibold hover:bg-[#FBF7F0]"
                >
                  <span className="inline-flex items-center gap-3">
                    <ArrowLeftRight className="w-4 h-4 text-[#2D6A4F]" />
                    Switch to NGO Mode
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
            ['home', 'Home', Home],
            ['post', 'New Post', PlusCircle],
            ['history', 'History', History],
            ['profile', 'Profile', UserIcon],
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
