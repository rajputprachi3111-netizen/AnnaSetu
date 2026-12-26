import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  api,
  clearStoredTokens,
  createRealtimeSocket,
  getStoredToken,
  setStoredTokens,
  setUnauthorizedHandler,
} from './api';
import { AuthOnboarding } from './components/AuthOnboarding';
import { ConsentDialog } from './components/ConsentDialog';
import { DonorPortal } from './components/DonorPortal';
import { NgoPortal } from './components/NgoPortal';
import type { FoodListing, ImpactSummary, Organization, Pickup, User, UserRole, Volunteer } from './types';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [booting, setBooting] = useState(true);

  const [listings, setListings] = useState<FoodListing[]>([]);
  const [pickups, setPickups] = useState<Pickup[]>([]);
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [impact, setImpact] = useState<ImpactSummary | null>(null);

  const [liveVolunteerPos, setLiveVolunteerPos] = useState<{
    pickup_id: string;
    lat: number;
    lng: number;
    eta_mins: number;
  } | null>(null);
  const [simulatingPickupId, setSimulatingPickupId] = useState<string | null>(null);
  const [toast, setToast] = useState<string>('');

  const socketRef = useRef<Socket | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 4200);
  }, []);

  const loadWorkspaceData = useCallback(async (activeUser: User, orgs: Organization[]) => {
    const isDonor = activeUser.active_role === 'donor';
    const ngoOrg = orgs.find((o) => o.org_type === 'ngo');

    const [listingsRes, pickupsRes, impactRes, volRes] = await Promise.all([
      isDonor
        ? api.getListings({ mine: true, status: 'all' })
        : api.getListings({
            lat: ngoOrg?.lat ?? 30.5811,
            lng: ngoOrg?.lng ?? 74.822,
            radius_meters: 15000,
          }),
      api.getMyPickups(),
      api.getImpactSummary(),
      isDonor ? Promise.resolve({ volunteers: [] as Volunteer[] }) : api.getVolunteers(),
    ]);

    setListings(listingsRes.listings);
    setPickups(pickupsRes.pickups);
    setImpact(impactRes.summary);
    setVolunteers(volRes.volunteers);
  }, []);

  const handleLogout = useCallback(() => {
    clearStoredTokens();
    setUser(null);
    setOrganizations([]);
    setListings([]);
    setPickups([]);
    setVolunteers([]);
    setImpact(null);
    setLiveVolunteerPos(null);
    setSimulatingPickupId(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      handleLogout();
      notify('Your session expired. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, [handleLogout, notify]);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const me = await api.me();
      setUser(me.user);
      setOrganizations(me.organizations);
      await loadWorkspaceData(me.user, me.organizations);
    } catch (err) {
      notify((err as Error).message);
    }
  }, [user, loadWorkspaceData, notify]);

  useEffect(() => {
    async function bootstrap() {
      const token = getStoredToken();
      if (!token) {
        setBooting(false);
        return;
      }
      try {
        const me = await api.me();
        setUser(me.user);
        setOrganizations(me.organizations);
        await loadWorkspaceData(me.user, me.organizations);
      } catch {
        clearStoredTokens();
      } finally {
        setBooting(false);
      }
    }
    void bootstrap();
  }, [loadWorkspaceData]);

  useEffect(() => {
    if (!user) return;
    const socket = createRealtimeSocket();
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('join:ngo_feed');
      for (const p of pickups) {
        socket.emit('join:pickup', p.id);
      }
    });

    socket.on('listing:new', (newListing: FoodListing) => {
      if (user.active_role !== 'donor') {
        notify(`New surplus posted: ${newListing.title} (${newListing.meals_count} meals)`);
      }
      void loadWorkspaceData(user, organizations);
    });

    socket.on('listing:claimed', () => {
      void loadWorkspaceData(user, organizations);
    });

    socket.on('pickup:status_changed', (payload: { status: string; pickup?: Pickup }) => {
      if (payload.pickup?.order_code) {
        notify(`Order #${payload.pickup.order_code} is now ${payload.status.replace('_', ' ')}`);
      }
      void loadWorkspaceData(user, organizations);
    });

    socket.on(
      'volunteer:location_update',
      (payload: { pickup_id: string; lat: number; lng: number; eta_mins: number }) => {
        setLiveVolunteerPos(payload);
      }
    );

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user, organizations, pickups.length, loadWorkspaceData, notify]);

  async function handleRoleSwitch(targetRole: UserRole) {
    try {
      const res = await api.switchRole(targetRole);
      setStoredTokens(res.accessToken, res.refreshToken);
      setUser(res.user);
      setOrganizations(res.organizations);
      await loadWorkspaceData(res.user, res.organizations);
      notify(`Switched to ${targetRole === 'donor' ? 'Donor' : 'NGO'} Mode`);
    } catch (err) {
      notify((err as Error).message);
    }
  }

  function handleToggleSimulation(pickupId: string) {
    const next = simulatingPickupId === pickupId ? null : pickupId;
    setSimulatingPickupId(next);
    socketRef.current?.emit('join:pickup', pickupId);
    socketRef.current?.emit('demo:toggle_simulation', {
      pickup_id: pickupId,
      enabled: next !== null,
    });
    notify(next ? 'Simulating live volunteer GPS movement...' : 'GPS simulation paused.');
  }

  if (booting) {
    return (
      <div className="min-h-dvh bg-[#FBF7F0] flex items-center justify-center text-sm font-semibold text-[#5C6460]">
        Loading Anna Setu…
      </div>
    );
  }

  const donorOrg = organizations.find((o) => o.org_type === 'donor') ?? null;
  const ngoOrg = organizations.find((o) => o.org_type === 'ngo') ?? null;

  const liveEtaByPickup: Record<string, number> = {};
  if (liveVolunteerPos) {
    liveEtaByPickup[liveVolunteerPos.pickup_id] = liveVolunteerPos.eta_mins;
  }

  return (
    <>
      <ConsentDialog />

      {!user ? (
        <AuthOnboarding
          onSuccess={async (loggedUser, orgs) => {
            setUser(loggedUser);
            setOrganizations(orgs);
            await loadWorkspaceData(loggedUser, orgs);
          }}
        />
      ) : user.active_role === 'donor' ? (
        <DonorPortal
          user={user}
          donorOrg={donorOrg}
          listings={listings}
          pickups={pickups}
          impact={impact}
          liveEtaByPickup={liveEtaByPickup}
          onRefresh={refresh}
          onSwitchToNgo={() => handleRoleSwitch('ngo')}
          onLogout={handleLogout}
          onNotify={notify}
        />
      ) : (
        <NgoPortal
          user={user}
          ngoOrg={ngoOrg}
          listings={listings}
          pickups={pickups}
          volunteers={volunteers}
          impact={impact}
          liveVolunteerPos={liveVolunteerPos}
          simulatingPickupId={simulatingPickupId}
          onToggleSimulation={handleToggleSimulation}
          onRefresh={refresh}
          onSwitchToDonor={() => handleRoleSwitch('donor')}
          onLogout={handleLogout}
          onNotify={notify}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 right-4 z-50 max-w-sm rounded-2xl bg-[#1F2421] text-white px-4 py-3 text-xs sm:text-sm font-semibold shadow-xl border border-white/10"
        >
          {toast}
        </div>
      )}
    </>
  );
}

export default App;
