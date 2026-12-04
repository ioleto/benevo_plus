'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import { addCommunityMarkers, type MapCommunity } from '@/lib/carte';

export default function CommunityMap({ communities }: { communities: MapCommunity[] }) {
  const node = useRef<HTMLDivElement>(null);
  const hasLocated = communities.some((c) => c.latitude !== null && c.longitude !== null);

  useEffect(() => {
    let map: LeafletMap | undefined;
    let cancelled = false;
    let resize: (() => void) | undefined;

    const load = async () => {
      if (!node.current || !hasLocated) return;
      const L = (await import('leaflet')).default;
      if (cancelled || !node.current) return;
      const instance = L.map(node.current, {
        minZoom: 5,
        maxBounds: [
          [41, -5.5],
          [51.5, 10],
        ],
        maxBoundsViscosity: 1,
      }).setView([46.6, 2.4], 6);
      map = instance;
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
      }).addTo(instance);
      addCommunityMarkers(L, instance, communities);
      const invalidate = () => instance.invalidateSize();
      resize = invalidate;
      window.addEventListener('resize', resize);
      window.setTimeout(invalidate, 0);
    };

    load().catch(() => {});
    return () => {
      cancelled = true;
      if (resize) window.removeEventListener('resize', resize);
      map?.remove();
    };
  }, [communities, hasLocated]);

  if (!hasLocated) {
    return (
      <p className="rounded-xl bg-slate-50 p-5 text-sm text-black/60">
        Aucune communauté avec coordonnées à afficher sur la carte.
      </p>
    );
  }
  return <div ref={node} className="h-[420px] w-full" aria-label="Carte des communautés" />;
}
