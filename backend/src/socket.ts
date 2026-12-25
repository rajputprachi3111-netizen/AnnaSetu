import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import type { Store } from './db/store.js';
import { haversineMeters } from './utils/geo.js';

export interface RealtimeHub {
  io: SocketIOServer;
  emitListingNew(listing: unknown): void;
  emitListingClaimed(payload: { listing_id: string; pickup_id: string; order_code: string }): void;
  emitPickupStatusChanged(payload: {
    pickup_id: string;
    listing_id: string;
    status: string;
    pickup: unknown;
  }): void;
  emitVolunteerLocation(payload: { pickup_id: string; lat: number; lng: number; eta_mins: number }): void;
  stopSimulations(): void;
}

export function setupSocket(httpServer: HttpServer, store: Store): RealtimeHub {
  const io = new SocketIOServer(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST', 'PATCH'] },
  });

  const activeSimulators = new Map<string, NodeJS.Timeout>();

  io.on('connection', (socket) => {
    socket.on('join:ngo_feed', () => {
      socket.join('ngo:feed');
    });

    socket.on('join:pickup', (pickupId: string) => {
      if (pickupId) socket.join(`pickup:${pickupId}`);
    });

    socket.on(
      'volunteer:location_update',
      async (data: { pickup_id: string; volunteer_id?: string; lat: number; lng: number; eta_mins?: number }) => {
        if (!data?.pickup_id || typeof data.lat !== 'number' || typeof data.lng !== 'number') return;
        if (data.volunteer_id) {
          await store.updateVolunteerLocation(data.volunteer_id, data.lat, data.lng);
        }
        io.to(`pickup:${data.pickup_id}`).to('ngo:feed').emit('volunteer:location_update', {
          pickup_id: data.pickup_id,
          lat: data.lat,
          lng: data.lng,
          eta_mins: data.eta_mins ?? 5,
        });
      }
    );

    socket.on('demo:toggle_simulation', async (data: { pickup_id: string; enabled: boolean }) => {
      if (!data?.pickup_id) return;
      const existing = activeSimulators.get(data.pickup_id);
      if (existing) {
        clearInterval(existing);
        activeSimulators.delete(data.pickup_id);
      }
      if (!data.enabled) return;

      const timer = setInterval(async () => {
        const pickup = await store.getPickupById(data.pickup_id);
        if (!pickup || !pickup.volunteer_id || pickup.listing_status === 'completed') {
          clearInterval(timer);
          activeSimulators.delete(data.pickup_id);
          return;
        }
        const curLat = pickup.volunteer_lat ?? 30.5804;
        const curLng = pickup.volunteer_lng ?? 74.8212;
        const dLat = pickup.listing_lat - curLat;
        const dLng = pickup.listing_lng - curLng;
        const dist = haversineMeters(curLat, curLng, pickup.listing_lat, pickup.listing_lng);

        if (dist < 40) {
          const updated = await store.updatePickupStatus(pickup.id, 'arrived');
          io.to(`pickup:${pickup.id}`).to('ngo:feed').emit('pickup:status_changed', {
            pickup_id: pickup.id,
            listing_id: pickup.listing_id,
            status: 'arrived',
            pickup: updated,
          });
          io.to(`pickup:${pickup.id}`).to('ngo:feed').emit('volunteer:location_update', {
            pickup_id: pickup.id,
            lat: pickup.listing_lat,
            lng: pickup.listing_lng,
            eta_mins: 0,
          });
          clearInterval(timer);
          activeSimulators.delete(data.pickup_id);
          return;
        }

        const stepLat = curLat + dLat * 0.25;
        const stepLng = curLng + dLng * 0.25;
        await store.updateVolunteerLocation(pickup.volunteer_id, stepLat, stepLng);
        const newDist = haversineMeters(stepLat, stepLng, pickup.listing_lat, pickup.listing_lng);
        const etaMins = Math.max(1, Math.round(newDist / 250));

        io.to(`pickup:${pickup.id}`).to('ngo:feed').emit('volunteer:location_update', {
          pickup_id: pickup.id,
          lat: stepLat,
          lng: stepLng,
          eta_mins: etaMins,
        });
      }, 2500);

      activeSimulators.set(data.pickup_id, timer);
    });
  });

  return {
    io,
    emitListingNew(listing) {
      io.to('ngo:feed').emit('listing:new', listing);
    },
    emitListingClaimed(payload) {
      io.to('ngo:feed').emit('listing:claimed', payload);
    },
    emitPickupStatusChanged(payload) {
      io.to(`pickup:${payload.pickup_id}`).to('ngo:feed').emit('pickup:status_changed', payload);
    },
    emitVolunteerLocation(payload) {
      io.to(`pickup:${payload.pickup_id}`).to('ngo:feed').emit('volunteer:location_update', payload);
    },
    stopSimulations() {
      for (const t of activeSimulators.values()) clearInterval(t);
      activeSimulators.clear();
    },
  };
}
