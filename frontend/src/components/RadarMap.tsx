import L from 'leaflet';
import { LocateFixed, Navigation, Play, Square, TrafficCone } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FoodListing, Organization, Pickup, Volunteer } from '../types';

interface RadarMapProps {
  center: { lat: number; lng: number };
  ngoOrg: Organization | null;
  listings: FoodListing[];
  selectedListingId: string | null;
  onSelectListing: (id: string) => void;
  activePickup: Pickup | null;
  volunteers: Volunteer[];
  liveVolunteerPos: { lat: number; lng: number; eta_mins?: number } | null;
  simulating: boolean;
  onToggleSimulation: () => void;
}

export function RadarMap({
  center,
  ngoOrg,
  listings,
  selectedListingId,
  onSelectListing,
  activePickup,
  volunteers,
  liveVolunteerPos,
  simulating,
  onToggleSimulation,
}: RadarMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const [trafficOverlay, setTrafficOverlay] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 14,
      zoomControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [center.lat, center.lng]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // 5 km Geo-Fence Radar Ring around NGO base
    const baseLat = ngoOrg?.lat ?? center.lat;
    const baseLng = ngoOrg?.lng ?? center.lng;
    L.circle([baseLat, baseLng], {
      radius: 1600,
      color: '#D95D39',
      weight: 1.5,
      dashArray: '6 6',
      fillColor: '#D95D39',
      fillOpacity: 0.04,
    }).addTo(group);

    // NGO Base Pin
    const ngoIcon = L.divIcon({
      className: 'fdc-pin',
      html: `<div style="background:#1F6E43;color:#fff;padding:5px 10px;border-radius:999px;font-weight:700;font-size:11px;border:2px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,0.22);white-space:nowrap;">🏠 ${ngoOrg?.name ?? 'Helping Hands NGO'}</div>`,
      iconSize: [140, 30],
      iconAnchor: [70, 15],
    });
    L.marker([baseLat, baseLng], { icon: ngoIcon }).addTo(group);

    // Available Donor Listing Pins
    for (const item of listings) {
      const isSelected = item.id === selectedListingId;
      const bg = isSelected ? '#D95D39' : '#1E1B18';
      const ring = isSelected ? 'box-shadow:0 0 0 5px rgba(217,93,57,0.28),0 6px 14px rgba(0,0,0,0.28);' : 'box-shadow:0 4px 10px rgba(0,0,0,0.22);';
      const icon = L.divIcon({
        className: 'fdc-pin',
        html: `<div style="background:${bg};color:#fff;padding:5px 10px;border-radius:999px;font-weight:700;font-size:12px;border:2px solid #fff;${ring}white-space:nowrap;cursor:pointer;">🍱 ${item.meals_count} meals</div>`,
        iconSize: [96, 30],
        iconAnchor: [48, 15],
      });
      const marker = L.marker([item.lat, item.lng], { icon });
      marker.on('click', () => onSelectListing(item.id));
      marker.bindTooltip(`${item.donor_name}: ${item.title}`, { direction: 'top' });
      marker.addTo(group);
    }

    // Active Volunteer Route + Live Moving Marker
    if (activePickup && activePickup.listing_status !== 'completed') {
      const vLat = liveVolunteerPos?.lat ?? activePickup.volunteer_lat ?? baseLat;
      const vLng = liveVolunteerPos?.lng ?? activePickup.volunteer_lng ?? baseLng;

      // Donor target pin for active pickup
      const targetIcon = L.divIcon({
        className: 'fdc-pin',
        html: `<div style="background:#D95D39;color:#fff;padding:5px 10px;border-radius:999px;font-weight:700;font-size:11px;border:2px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,0.25);white-space:nowrap;">📍 ${activePickup.donor_name}</div>`,
        iconSize: [140, 30],
        iconAnchor: [70, 15],
      });
      L.marker([activePickup.listing_lat, activePickup.listing_lng], { icon: targetIcon }).addTo(group);

      // Dashed Route Polyline
      L.polyline(
        [
          [vLat, vLng],
          [activePickup.listing_lat, activePickup.listing_lng],
        ],
        {
          color: trafficOverlay ? '#E07A16' : '#D95D39',
          weight: trafficOverlay ? 5 : 3.5,
          dashArray: '8 8',
          opacity: 0.9,
        }
      ).addTo(group);

      // Moving Volunteer Marker
      const volIcon = L.divIcon({
        className: 'fdc-pin',
        html: `<div style="background:#2563EB;color:#fff;padding:5px 10px;border-radius:999px;font-weight:700;font-size:11px;border:2px solid #fff;box-shadow:0 4px 14px rgba(37,99,235,0.45);white-space:nowrap;">🛵 ${activePickup.volunteer_name ?? 'Volunteer'}${liveVolunteerPos?.eta_mins !== undefined ? ` • ${liveVolunteerPos.eta_mins}m` : ''}</div>`,
        iconSize: [140, 30],
        iconAnchor: [70, 15],
      });
      L.marker([vLat, vLng], { icon: volIcon }).addTo(group);
    } else {
      // Show online volunteers on radar
      for (const vol of volunteers.filter((v) => v.is_online && v.lat && v.lng)) {
        const volIcon = L.divIcon({
          className: 'fdc-pin',
          html: `<div style="background:#2563EB;color:#fff;padding:3px 8px;border-radius:999px;font-weight:600;font-size:11px;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,0.2);white-space:nowrap;">🛵 ${vol.full_name.split(' ')[0]}</div>`,
          iconSize: [90, 26],
          iconAnchor: [45, 13],
        });
        L.marker([vol.lat!, vol.lng!], { icon: volIcon }).addTo(group);
      }
    }

    if (trafficOverlay) {
      // Simulated traffic corridor indicator along Faridkot - Moga Rd
      L.polyline(
        [
          [30.5845, 74.8165],
          [30.5811, 74.822],
          [30.5772, 74.8265],
        ],
        { color: '#1F6E43', weight: 4, opacity: 0.55 }
      ).addTo(group);
    }
  }, [ngoOrg, center, listings, selectedListingId, activePickup, volunteers, liveVolunteerPos, trafficOverlay, onSelectListing]);

  function handleRecenter() {
    mapRef.current?.setView([ngoOrg?.lat ?? center.lat, ngoOrg?.lng ?? center.lng], 14, { animate: true });
  }

  return (
    <div className="relative w-full h-full min-h-[380px] rounded-2xl overflow-hidden border border-[#EAE2D6] bg-[#EFE9DE]">
      <div ref={containerRef} className="w-full h-full min-h-[380px]" aria-label="Live Food Rescue Radar Map" />

      {/* Top Left Radar Status Pill */}
      <div className="absolute top-3 left-3 z-[400] flex flex-wrap items-center gap-2">
        <div className="bg-white/95 backdrop-blur px-3.5 py-2 rounded-xl border border-[#EAE2D6] shadow-sm flex items-center gap-2 text-xs font-semibold">
          <span className="w-2.5 h-2.5 rounded-full bg-[#1F6E43] animate-pulse" />
          <span>Kot Kapura Live Radar • {listings.length} active</span>
        </div>
        {activePickup && activePickup.listing_status !== 'completed' && (
          <div className="bg-[#1E1B18] text-white px-3.5 py-2 rounded-xl shadow-sm flex items-center gap-2 text-xs font-semibold">
            <Navigation className="w-3.5 h-3.5 text-[#D95D39]" />
            <span>
              #{activePickup.order_code} • {activePickup.volunteer_name ?? 'Assigned'}
              {liveVolunteerPos?.eta_mins !== undefined ? ` (${liveVolunteerPos.eta_mins} min ETA)` : ''}
            </span>
          </div>
        )}
      </div>

      {/* Top Right Map Controls */}
      <div className="absolute top-3 right-3 z-[400] flex flex-col gap-2">
        <button
          type="button"
          onClick={handleRecenter}
          className="min-h-11 px-3 py-2 rounded-xl bg-white/95 hover:bg-white border border-[#EAE2D6] shadow-sm text-xs font-semibold flex items-center gap-1.5"
        >
          <LocateFixed className="w-4 h-4 text-[#D95D39]" />
          Recenter
        </button>
        <button
          type="button"
          onClick={() => setTrafficOverlay((v) => !v)}
          aria-pressed={trafficOverlay}
          className={`min-h-11 px-3 py-2 rounded-xl border shadow-sm text-xs font-semibold flex items-center gap-1.5 ${
            trafficOverlay
              ? 'bg-[#D95D39] text-white border-[#D95D39]'
              : 'bg-white/95 hover:bg-white text-[#1E1B18] border-[#EAE2D6]'
          }`}
        >
          <TrafficCone className="w-4 h-4" />
          Traffic
        </button>
        {activePickup && activePickup.listing_status !== 'completed' && (
          <button
            type="button"
            onClick={onToggleSimulation}
            aria-pressed={simulating}
            className={`min-h-11 px-3 py-2 rounded-xl border shadow-sm text-xs font-semibold flex items-center gap-1.5 ${
              simulating
                ? 'bg-[#1F6E43] text-white border-[#1F6E43]'
                : 'bg-white/95 hover:bg-white text-[#1E1B18] border-[#EAE2D6]'
            }`}
          >
            {simulating ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 text-[#1F6E43]" />}
            {simulating ? 'Stop Sim' : 'Simulate GPS'}
          </button>
        )}
      </div>
    </div>
  );
}
