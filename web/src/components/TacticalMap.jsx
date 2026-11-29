import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { quakeZone } from '../quake.js';
import { clockLabel } from '../photoMeta.js';

export default function TacticalMap({
  data,
  layers,
  focusTarget,
  basemap = 'hybrid',
  here = null,
  gpsPics = [],
  onOpenPic = null,
  followShip = false,
  onUserPan = null,
}) {
  const mapElRef = useRef(null);
  const mapRef = useRef(null);
  const baseLayerRef = useRef(null);
  const refLabelLayerRef = useRef(null);
  const seamarkLayerRef = useRef(null);
  const layerGroupRef = useRef(null);
  const radarLayerRef = useRef(null);
  const onUserPanRef = useRef(onUserPan);
  onUserPanRef.current = onUserPan;

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = L.map(mapElRef.current, {
      center: [33.46, -117.78],
      zoom: 8,
      maxZoom: 17,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    const handleDrag = () => {
      onUserPanRef.current?.();
    };
    map.on('dragstart', handleDrag);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const watch = new ResizeObserver(() => map.invalidateSize());
    watch.observe(mapElRef.current);

    return () => {
      map.off('dragstart', handleDrag);
      watch.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Keyless Basemap Switcher (Hybrid Satellite+Labels / Street / Dark Canvas / Ocean Floor)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
      baseLayerRef.current = null;
    }
    if (refLabelLayerRef.current) {
      map.removeLayer(refLabelLayerRef.current);
      refLabelLayerRef.current = null;
    }

    const tileConfigs = {
      hybrid: {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        labelsUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        attr: 'Tiles &copy; Esri &mdash; World Imagery &amp; Streets',
        className: 'tile-sat',
        maxNativeZoom: 17,
      },
      street: {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        attr: 'Tiles &copy; Esri &mdash; World Street Map',
        className: 'tile-street',
        maxNativeZoom: 17,
      },
      dark: {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        labelsUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        attr: 'Tiles &copy; Esri &mdash; Dark Gray Canvas',
        className: '',
        maxNativeZoom: 16,
      },
      ocean: {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}',
        labelsUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}',
        attr: 'Tiles &copy; Esri &mdash; GEBCO / NOAA Ocean Bathymetry',
        className: 'tile-ocean',
        maxNativeZoom: 10,
      },
    };

    const cfg = tileConfigs[basemap] || tileConfigs.hybrid;
    baseLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attr,
      maxZoom: 17,
      maxNativeZoom: cfg.maxNativeZoom,
      className: cfg.className,
    }).addTo(map);
    baseLayerRef.current.bringToBack();

    if (cfg.labelsUrl) {
      refLabelLayerRef.current = L.tileLayer(cfg.labelsUrl, {
        maxZoom: 17,
        maxNativeZoom: cfg.maxNativeZoom,
        opacity: 0.9,
        zIndex: 250,
      }).addTo(map);
    }
  }, [basemap]);

  // OpenSeaMap Keyless Nautical Chart Overlay (harbor channels, buoys, lighthouses)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (seamarkLayerRef.current) {
      map.removeLayer(seamarkLayerRef.current);
      seamarkLayerRef.current = null;
    }

    if (layers.nautical) {
      seamarkLayerRef.current = L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', {
        opacity: 0.9,
        zIndex: 350,
        maxZoom: 17,
        maxNativeZoom: 16,
        attribution: 'Nautical &copy; OpenSeaMap',
      }).addTo(map);
    }
  }, [layers.nautical]);

  // RainViewer Live Precipitation Radar Layer (free tier caps native tiles at z=7; upscale cleanly past z=7)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (radarLayerRef.current) {
      map.removeLayer(radarLayerRef.current);
      radarLayerRef.current = null;
    }

    const tileUrl = data?.radar?.tile_url;
    if (layers.radar && tileUrl) {
      radarLayerRef.current = L.tileLayer(tileUrl, {
        opacity: 0.55,
        zIndex: 400,
        maxZoom: 17,
        maxNativeZoom: 7,
        attribution: 'Radar &copy; RainViewer',
      }).addTo(map);
    }
  }, [data?.radar?.tile_url, layers.radar]);

  useEffect(() => {
    const map = mapRef.current;
    const grp = layerGroupRef.current;
    if (!map || !grp || !data) return;

    grp.clearLayers();

    // 1. Route polyline (use detailed navigable track if snapshot still holds older coarse 18-pt array)
    const rawRoute = data.trip?.route_waypoints || [];
    const routePts =
      rawRoute.length > 25
        ? rawRoute
        : [
            [33.746, -118.276],
            [33.7365, -118.275],
            [33.72, -118.268],
            [33.705, -118.252],
            [33.655, -118.253],
            [33.52, -118.235],
            [33.34, -118.175],
            [32.95, -117.95],
            [32.42, -117.65],
            [31.75, -117.28],
            [30.35, -116.55],
            [28.95, -115.98],
            [28.15, -115.78],
            [27.45, -115.2],
            [26.1, -113.65],
            [24.55, -112.35],
            [23.45, -110.65],
            [22.835, -110.03],
            [22.84, -109.91],
            [22.88, -109.904],
            [22.845, -109.885],
            [22.92, -108.9],
            [23.08, -107.4],
            [23.168, -106.455],
            [23.194, -106.421],
            [23.168, -106.455],
            [22.35, -106.15],
            [21.45, -105.85],
            [20.78, -105.7],
            [20.635, -105.63],
            [20.648, -105.38],
            [20.6534, -105.242],
            [20.648, -105.38],
            [20.58, -105.78],
            [21.25, -107.1],
            [22.65, -109.95],
            [23.5, -110.95],
            [24.55, -112.55],
            [26.2, -114.05],
            [27.55, -115.45],
            [28.3, -115.95],
            [29.43, -116.36],
            [30.98, -117.03],
            [31.89, -117.43],
            [32.6, -117.74],
            [33.25, -118.08],
            [33.56, -118.195],
            [33.66, -118.235],
            [33.705, -118.252],
            [33.722, -118.268],
            [33.746, -118.276],
          ];
    if (layers.route && routePts.length) {
      L.polyline(routePts, {
        color: '#38bdf8',
        weight: 2.2,
        opacity: 0.72,
        dashArray: '6 7',
      }).addTo(grp);
    }

    // 2a. Encore's previous sailing coming in to San Pedro (kept, but not part of this cruise)
    const inboundTrail = data.history?.inbound?.ais_track || [];
    if (layers.route && inboundTrail.length > 1) {
      L.polyline(
        inboundTrail.map((p) => [p.lat, p.lon]),
        { color: '#94a3b8', weight: 2, opacity: 0.55, dashArray: '2 6' }
      )
        .bindTooltip('Encore coming in from her previous sailing, before boarding', { sticky: true })
        .addTo(grp);
    }

    // 2b. This cruise's recorded track
    const aisTrail = data.history?.ais_track || [];
    if (layers.route && aisTrail.length > 1) {
      L.polyline(
        aisTrail.map((p) => [p.lat, p.lon]),
        { color: '#10b981', weight: 3.2, opacity: 0.95 }
      ).addTo(grp);
    }

    // 3. Predictive Swell Corridor Nodes (Day 3-10 color-coded by sea_rating)
    if (layers.swell && data.predictive_path?.length) {
      data.predictive_path.forEach((leg) => {
        const col =
          leg.sea_rating === 'ROUGH' ? '#ef4444' : leg.sea_rating === 'MODERATE' ? '#f59e0b' : '#10b981';
        const node = L.circleMarker([leg.lat, leg.lon], {
          radius: leg.sea_rating === 'ROUGH' ? 11 : 8,
          color: col,
          fillColor: col,
          fillOpacity: 0.22,
          weight: 2,
          dashArray: '3 3',
        });
        node.bindPopup(
          `<strong>Day ${leg.day} (${leg.date}) · ${leg.sea_rating}</strong><br/>` +
            `${leg.title}<br/>` +
            `Max Waves: ${leg.wave_max_ft != null ? leg.wave_max_ft.toFixed(1) + ' ft' : '—'}<br/>` +
            `Peak Gusts: ${leg.gust_max_mph != null ? Math.round(leg.gust_max_mph) + ' mph' : '—'}`
        );
        node.addTo(grp);
      });
    }

    // 3. Port markers
    const hereSub = here?.sub || '* estimated location based on itinerary';
    (data.ports || []).forEach((pt) => {
      const isHerePort = here ? here.target === 'port' && here.portId === pt.id : pt.id === 'hermosa';
      const marker = L.circleMarker([pt.lat, pt.lon], {
        radius: isHerePort ? 8 : 6,
        color: isHerePort ? '#f59e0b' : '#38bdf8',
        fillColor: isHerePort ? '#f59e0b' : '#0ea5e9',
        fillOpacity: 0.85,
        weight: 2,
      });
      const temp = pt.weather?.temperature_2m != null ? `${Math.round(pt.weather.temperature_2m)}°F` : '—';
      const wave = pt.marine?.wave_height != null ? `${pt.marine.wave_height.toFixed(1)} ft` : '—';
      marker.bindPopup(
        `<strong>${pt.name}</strong><br/>${pt.day}<br/>Temp: ${temp} · Waves: ${wave}` +
          (isHerePort ? `<br/><em>${hereSub}</em>` : '')
      );
      if (isHerePort) {
        marker.bindTooltip(
          `<strong>Heather &amp; Dan</strong><span>${hereSub}</span>`,
          {
            permanent: true,
            direction: 'right',
            offset: [10, -4],
            className: 'itin-tip',
          }
        );
      }
      marker.addTo(grp);
    });

    if (here?.target === 'coords' && here.lat != null && here.lon != null) {
      const estMarker = L.circleMarker([here.lat, here.lon], {
        radius: 8,
        color: '#f59e0b',
        fillColor: '#f59e0b',
        fillOpacity: 0.85,
        weight: 2,
      });
      estMarker.bindTooltip(
        `<strong>Heather &amp; Dan</strong><span>${hereSub}</span>`,
        {
          permanent: true,
          direction: 'right',
          offset: [10, -4],
          className: 'itin-tip',
        }
      );
      estMarker.addTo(grp);
    }

    // 4. NOAA Buoys
    if (layers.buoys) {
      (data.buoys || []).forEach((b) => {
        const buoyMarker = L.circleMarker([b.lat, b.lon], {
          radius: 5,
          color: '#2dd4bf',
          fillColor: '#14b8a6',
          fillOpacity: 0.8,
          weight: 1.5,
        });
        buoyMarker.bindPopup(
          `<strong>NOAA Buoy ${b.id}</strong><br/>${b.name}<br/>` +
            `Waves: ${b.wave_ft ?? '—'} ft (${b.dominant_period_s ?? '—'}s)<br/>` +
            `Water: ${b.water_temp_f ?? '—'}°F`
        );
        buoyMarker.addTo(grp);
      });

      (data.undersea?.dart_undersea || []).forEach((d) => {
        const dartMarker = L.circleMarker([d.lat, d.lon], {
          radius: 6,
          color: '#a78bfa',
          fillColor: d.status === 'live' ? '#8b5cf6' : '#64748b',
          fillOpacity: 0.8,
          weight: 2,
        });
        dartMarker.bindPopup(
          `<strong>${d.name}</strong><br/>Status: ${d.status}<br/>` +
            `Seafloor Depth: ${d.depth_m}m` +
            (d.water_col_m ? `<br/>Water Col: ${d.water_col_m}m` : '')
        );
        dartMarker.addTo(grp);
      });
    }

    // 6. USGS Earthquakes + Hotel vs Epicenter vs Port vs Planned Route Geometry
    if (layers.quakes) {
      const zone = quakeZone(data.earthquakes?.all || []);
      if (zone) {
        const ring = L.circle([zone.lat, zone.lon], {
          radius: zone.radiusM,
          color: '#ef4444',
          weight: 2.5,
          opacity: 0.95,
          fillColor: '#ef4444',
          fillOpacity: 0.06,
        });
        ring.bindPopup(
          `<strong>Quake zone</strong><br/>${zone.count} earthquakes inside this circle.<br/>USGS catalog since Nov 27, magnitude 1.5 and up.`
        );
        ring.addTo(grp);
        const northLat = zone.lat + zone.radiusM / 111320;
        L.marker([northLat, zone.lon], {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: 'quake-zone-label',
            html: `<div><strong>Quake zone</strong><span>${zone.count} inside</span></div>`,
            iconSize: [112, 32],
            iconAnchor: [56, 36],
          }),
        }).addTo(grp);
      }

      const geom = data.earthquakes?.geometry;
      if (geom?.mainshock && geom?.hotel && geom?.port) {
        const ms = geom.mainshock;
        const hPos = [geom.hotel.lat, geom.hotel.lon];
        const pPos = [geom.port.lat, geom.port.lon];
        const ePos = [ms.lat, ms.lon];

        // 10 km & 25 km concentric range rings around Hermosa Beach Hotel
        [
          { r: 10000, lbl: '10 km (6.2 mi) from Hotel' },
          { r: 25000, lbl: '25 km (15.5 mi) from Hotel' },
        ].forEach((ring) => {
          L.circle(hPos, {
            radius: ring.r,
            color: '#f59e0b',
            weight: 1.2,
            opacity: 0.45,
            fill: false,
            dashArray: '4 6',
          })
            .bindTooltip(ring.lbl, { sticky: true })
            .addTo(grp);
        });

        // Sightline: Epicenter <-> Hotel
        L.polyline([ePos, hPos], {
          color: '#ef4444',
          weight: 2.2,
          opacity: 0.9,
          dashArray: '5 4',
        })
          .bindPopup(
            `<strong>Epicenter ↔ Hermosa Hotel</strong><br/>` +
              `${ms.dist_hotel_mi} mi (${ms.dist_hotel_km} km) · ${ms.bearing_from_hotel}`
          )
          .addTo(grp);

        // Sightline: Epicenter <-> Port of LA (San Pedro)
        L.polyline([ePos, pPos], {
          color: '#f59e0b',
          weight: 2,
          opacity: 0.85,
          dashArray: '5 4',
        })
          .bindPopup(
            `<strong>Epicenter ↔ Port of LA (San Pedro)</strong><br/>` +
              `${ms.dist_port_mi} mi (${ms.dist_port_km} km)`
          )
          .addTo(grp);

        // Sightline: Epicenter <-> Closest Planned Cruise Route Point
        if (geom.closest_route_pt) {
          L.polyline([ePos, geom.closest_route_pt], {
            color: '#38bdf8',
            weight: 2,
            opacity: 0.85,
            dashArray: '3 5',
          })
            .bindPopup(
              `<strong>Epicenter ↔ Planned Cruise Route</strong><br/>` +
                `${ms.dist_route_mi} mi (${ms.dist_route_km} km)`
            )
            .addTo(grp);
        }
      }

      (data.earthquakes?.all || []).forEach((q) => {
        const isHigh = q.mag >= 4.0;
        const isMed = q.mag >= 3.0 && q.mag < 4.0;
        const selected = focusTarget?.type === 'quake' && focusTarget.id === q.id;
        const color = selected ? '#f8fafc' : isHigh ? '#ef4444' : isMed ? '#f59e0b' : '#38bdf8';
        const radius = Math.max(4, q.mag * 3.2);
        if (selected) {
          L.circle([q.lat, q.lon], {
            radius: 900,
            color: '#f8fafc',
            weight: 2,
            fill: false,
          }).addTo(grp);
        }
        const qMarker = L.circleMarker([q.lat, q.lon], {
          radius: selected ? radius + 2 : radius,
          color,
          fillColor: isHigh ? '#ef4444' : isMed ? '#f59e0b' : '#38bdf8',
          fillOpacity: isHigh ? 0.45 : 0.28,
          weight: selected ? 3 : isHigh ? 2.5 : 1.3,
        });
        qMarker.bindPopup(
          `<strong>M ${q.mag.toFixed(1)} earthquake</strong><br/>${q.place}<br/>` +
            (q.felt ? `Felt reports: <strong>${q.felt}</strong><br/>` : '') +
            `Hotel: <strong>${q.dist_hotel_mi ?? '—'} mi</strong> (${q.bearing_from_hotel || ''})<br/>` +
            `Port of LA: <strong>${q.dist_port_mi ?? '—'} mi</strong> · Route: <strong>${q.dist_route_mi ?? '—'} mi</strong><br/>` +
            `Depth: ${q.depth_km} km · ${q.time_iso}<br/>` +
            (q.url ? `<a href="${q.url}" target="_blank" rel="noreferrer">USGS page ↗</a>` : '')
        );
        qMarker.addTo(grp);
      });
    }

    // 6. Live Norwegian Encore Ship Marker
    const ais = data.ship?.ais;
    if (ais?.lat && ais?.lon) {
      const hdg = ais.heading ?? ais.cog ?? 0;
      const shipIcon = L.divIcon({
        className: 'ship-div-icon',
        html: `<div style="transform:rotate(${hdg}deg);width:26px;height:26px;display:flex;align-items:center;justify-content:center;">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="#10b981" stroke="#042f2e" stroke-width="1.5">
            <path d="M12 2L19 20L12 16L5 20L12 2Z" />
          </svg>
        </div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      const shipMarker = L.marker([ais.lat, ais.lon], { icon: shipIcon });
      shipMarker.bindPopup(
        `<strong>Norwegian Encore</strong><br/>` +
          `Position: ${ais.lat.toFixed(4)}°N, ${Math.abs(ais.lon).toFixed(4)}°W<br/>` +
          `Speed: ${ais.sog ?? '—'} kn · Heading: ${Math.round(hdg)}°<br/>` +
          `Bound for: ${ais.destination ?? '—'}${ais.eta ? ` · ETA ${ais.eta}` : ''}<br/>` +
          `Last report: ${ais.seen ?? '—'}`
      );
      if (here?.target === 'ship') {
        shipMarker.bindTooltip(
          `<strong>Heather &amp; Dan</strong><span>${here.sub || '* aboard Norwegian Encore · live AIS'}</span>`,
          {
            permanent: true,
            direction: 'right',
            offset: [12, -4],
            className: 'itin-tip',
          }
        );
      }
      shipMarker.addTo(grp);
    }

    // 7. Personal GPS-tagged Trip Pics (stored locally in browser IndexedDB)
    if (layers.pics !== false && gpsPics?.length) {
      const days = data.trip?.itinerary || [];
      gpsPics.forEach((pic) => {
        if (!Number.isFinite(pic.lat) || !Number.isFinite(pic.lon)) return;
        const selected = focusTarget?.type === 'pic' && focusTarget.id === pic.id;
        const pinIcon = L.divIcon({
          className: 'trip-pic-pin',
          html: `<div class="trip-pic-badge${selected ? ' selected' : ''}" title="Trip photo">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/>
              <circle cx="12" cy="13" r="3"/>
            </svg>
          </div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        const picMarker = L.marker([pic.lat, pic.lon], { icon: pinIcon, zIndexOffset: selected ? 900 : 400 });

        const wrap = document.createElement('div');
        wrap.className = 'pic-map-popup';
        if (pic.url) {
          const img = document.createElement('img');
          img.src = pic.url;
          img.alt = pic.name || 'Trip photo';
          img.className = 'pic-map-thumb';
          if (onOpenPic) img.addEventListener('click', () => onOpenPic(pic.id));
          wrap.appendChild(img);
        }
        const matched = days.find((d) => d.date === pic.dateKey);
        const titleEl = document.createElement('strong');
        titleEl.textContent = matched ? `Day ${matched.day} · ${clockLabel(pic.taken)}` : `${pic.dateKey || 'Trip Pic'} · ${clockLabel(pic.taken)}`;
        wrap.appendChild(titleEl);

        const subEl = document.createElement('div');
        subEl.className = 'pic-map-sub';
        subEl.textContent = `${Math.abs(pic.lat).toFixed(4)}°${pic.lat >= 0 ? 'N' : 'S'}, ${Math.abs(pic.lon).toFixed(4)}°${pic.lon >= 0 ? 'E' : 'W'} · on this device`;
        wrap.appendChild(subEl);

        if (onOpenPic) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'pic-map-open';
          btn.textContent = 'Open full photo';
          btn.addEventListener('click', () => onOpenPic(pic.id));
          wrap.appendChild(btn);
        }

        picMarker.bindPopup(wrap, { maxWidth: 220 });
        picMarker.addTo(grp);
        if (selected) {
          setTimeout(() => picMarker.openPopup(), 250);
        }
      });
    }
  }, [data, layers, focusTarget?.type, focusTarget?.id, here?.target, here?.portId, here?.sub, gpsPics, onOpenPic]);

  // Fly only when a new focus request arrives (focusTarget.t). Data refreshes must never move the map unless followShip is on.
  const dataForFlyRef = useRef(data);
  dataForFlyRef.current = data;
  const hereForFlyRef = useRef(here);
  hereForFlyRef.current = here;
  useEffect(() => {
    const map = mapRef.current;
    const data = dataForFlyRef.current;
    const here = hereForFlyRef.current;
    if (!map || !data || !focusTarget) return;
    const reduce = Boolean(focusTarget.instant) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const fly = (ll, z, d = 0.9) => (reduce ? map.setView(ll, z) : map.flyTo(ll, z, { duration: d }));
    if (focusTarget.type === 'bight') {
      fly([33.46, -117.78], 8);
    } else if (focusTarget.type === 'family') {
      const lat = here?.lat ?? data.trip.family_coords.lat;
      const lon = here?.lon ?? data.trip.family_coords.lon;
      fly([lat, lon], here?.target === 'ship' ? 8 : 13);
    } else if (focusTarget.type === 'swarm') {
      fly([33.805, -118.38], 10);
    } else if (focusTarget.type === 'embark') {
      const ais = data.ship?.ais;
      if (
        ais?.lat != null &&
        ais?.lon != null &&
        Math.abs(ais.lat - 33.749) < 0.45 &&
        Math.abs(ais.lon - -118.2775) < 0.45
      ) {
        map.flyToBounds(
          [
            [33.749, -118.2775],
            [ais.lat, ais.lon],
          ],
          { padding: [44, 44], maxZoom: 13, duration: reduce ? 0 : 0.9 }
        );
      } else {
        fly([33.742, -118.272], 12);
      }
    } else if (focusTarget.type === 'quake' && focusTarget.lat != null) {
      fly([focusTarget.lat, focusTarget.lon], 12, 0.8);
    } else if (focusTarget.type === 'pic' && focusTarget.lat != null) {
      fly([focusTarget.lat, focusTarget.lon], 15, 0.85);
    } else if (focusTarget.type === 'place' && focusTarget.lat != null) {
      fly([focusTarget.lat, focusTarget.lon], 13);
    } else if (focusTarget.type === 'ship' && data.ship?.ais?.lat != null) {
      const { lat, lon } = data.ship.ais;
      const nearHarbor = Math.abs(lat - 33.742) < 0.075 && Math.abs(lon - -118.272) < 0.075;
      const nearChannel = Math.abs(lat - 33.65) < 0.28 && Math.abs(lon - -118.3) < 0.35;
      fly([lat, lon], nearHarbor ? 13 : nearChannel ? 11 : 7);
    } else if (focusTarget.type === 'route') {
      map.flyToBounds(
        [
          [20.2, -119.2],
          [34.2, -104.8],
        ],
        { padding: [26, 26], duration: reduce ? 0 : 0.9 }
      );
    }
  }, [focusTarget?.t, focusTarget?.type]);

  // Keep Encore centered gently as new AIS positions arrive while Follow Ship is active.
  const aisLat = data?.ship?.ais?.lat;
  const aisLon = data?.ship?.ais?.lon;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !followShip || aisLat == null || aisLon == null) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const center = map.getCenter();
    const moved = Math.abs(center.lat - aisLat) > 0.002 || Math.abs(center.lng - aisLon) > 0.002;
    if (!moved) return;
    map.panTo([aisLat, aisLon], { animate: !reduce, duration: 0.8 });
  }, [followShip, aisLat, aisLon]);

  return <div ref={mapElRef} className="map-wrap" />;
}
