import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Layers,
  MapPin,
  Plus,
  Ruler,
  ShieldAlert,
  Box,
  Server,
  Activity,
  Compass,
  Link2,
  Trash2,
  Search,
  Crosshair,
  Users,
  Pentagon,
  Download,
} from 'lucide-react';
import { useApp } from '../store/useAppStore';
import { GeoPoint, Tower, TowerRole, TowerStructure, ZoneKind } from '../types/network';
import {
  checkLinkCrossesZones,
  checkPointZones,
  destinationPoint,
  formatCoord,
  haversineM,
  parseCoords,
} from '../utils/rf';
import { exportKml } from '../utils/io';
import { ROLE_LABELS, STRUCT_LABELS, ZONE_KIND_LABELS, t } from '../utils/i18n';
import { Field, Modal, StatusText, btnDanger, btnPrimary, btnSecondary, inputCls } from './ui/Common';

interface Props {
  onOpenTower3D: (towerId: string) => void;
  onOpenRack3D: (towerId: string) => void;
  onOpenLos: (fromId?: string, toId?: string, customPt?: { a: GeoPoint; b: GeoPoint }) => void;
  onOpenAim: (fromId?: string, toId?: string) => void;
}

type MapMode = 'select' | 'add_tower' | 'add_client' | 'add_zone' | 'ruler' | 'check_point';

function makeTowerIcon(tw: Tower, selected: boolean): L.DivIcon {
  const color =
    tw.status === 'down'
      ? '#dc2626'
      : tw.role === 'main'
        ? '#0284c7'
        : tw.role === 'reseller'
          ? '#0d9488'
          : tw.role === 'relay'
            ? '#6366f1'
            : tw.role === 'pole'
              ? '#d97706'
              : '#475569';
  const size = selected ? 38 : tw.role === 'main' ? 34 : 28;
  const ring = selected ? `<circle cx="18" cy="18" r="16" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="3 2"/>` : '';
  const body =
    tw.role === 'pole'
      ? `<line x1="18" y1="8" x2="18" y2="27" stroke="#fff" stroke-width="2.2"/><path d="M12 10 L18 8 L24 10" stroke="#fff" stroke-width="2" fill="none"/><circle cx="18" cy="10" r="2.2" fill="#fde68a"/>`
      : `<path d="M18 7 L11 26 M18 7 L25 26 M13.5 20 L22.5 20 M15 15 L21 15" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="18" cy="7" r="2.2" fill="#fff"/>`;

  return L.divIcon({
    className: 'net-marker-wrap',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<svg width="${size}" height="${size}" viewBox="0 0 36 36" style="filter:drop-shadow(0 2px 5px rgba(15,23,42,.38))">
      ${ring}
      <circle cx="18" cy="18" r="13" fill="${color}" stroke="#ffffff" stroke-width="2"/>
      ${body}
    </svg>`,
  });
}

function makeClientIcon(status: string): L.DivIcon {
  const color = status === 'connected' ? '#16a34a' : status === 'blocked' ? '#dc2626' : '#f59e0b';
  return L.divIcon({
    className: 'net-marker-wrap',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    html: `<svg width="20" height="20" viewBox="0 0 20 20" style="filter:drop-shadow(0 1px 3px rgba(15,23,42,.3))">
      <rect x="3" y="3" width="14" height="14" rx="4" fill="${color}" stroke="#fff" stroke-width="1.8"/>
      <circle cx="10" cy="10" r="2.5" fill="#fff"/>
    </svg>`,
  });
}

export const MapWorkspace: React.FC<Props> = ({ onOpenTower3D, onOpenRack3D, onOpenLos, onOpenAim }) => {
  const { state, activeProject, upsertTower, deleteTower, upsertLink, upsertClient, upsertZone, toast } = useApp();
  const lang = state.settings.lang;

  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const draftGroupRef = useRef<L.LayerGroup | null>(null);

  const [basemap, setBasemap] = useState<'osm' | 'sat'>('osm');
  const [mode, setMode] = useState<MapMode>('select');
  const [selectedTowerId, setSelectedTowerId] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [showLayerMenu, setShowLayerMenu] = useState(false);

  const [layers, setLayers] = useState({
    towers: true,
    links: true,
    sectors: true,
    clients: true,
    zones: true,
    labels: true,
  });

  // Drafts
  const [zoneDraft, setZoneDraft] = useState<GeoPoint[]>([]);
  const [rulerPts, setRulerPts] = useState<GeoPoint[]>([]);
  const [checkedPoint, setCheckedPoint] = useState<GeoPoint | null>(null);

  // Modals
  const [newTowerPos, setNewTowerPos] = useState<GeoPoint | null>(null);
  const [towerForm, setTowerForm] = useState({
    name: '',
    role: 'relay' as TowerRole,
    structure: 'lattice' as TowerStructure,
    height_m: 18,
    owner_name: '',
    power_source: 'ups_grid' as Tower['power_source'],
  });
  const [newClientPos, setNewClientPos] = useState<GeoPoint | null>(null);
  const [clientForm, setClientForm] = useState({ name: '', package_mbps: 20, mount_height_m: 10 });
  const [showZoneModal, setShowZoneModal] = useState(false);
  const [zoneForm, setZoneForm] = useState({ name: '', kind: 'forbidden' as ZoneKind, buffer_m: 50, reason: '' });
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkToId, setLinkToId] = useState('');
  const [linkFreq, setLinkFreq] = useState(5500);

  const modeRef = useRef<MapMode>(mode);
  modeRef.current = mode;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const centerLat = activeProject?.center_lat ?? state.towers[0]?.lat ?? 33.52;
    const centerLng = activeProject?.center_lng ?? state.towers[0]?.lng ?? 36.25;

    const map = L.map(mapElRef.current, {
      center: [centerLat, centerLng],
      zoom: 13,
      zoomControl: false,
    });
    L.control.zoom({ position: 'bottomleft' }).addTo(map);

    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    baseLayerRef.current = osm;

    layerGroupRef.current = L.layerGroup().addTo(map);
    draftGroupRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const pt = { lat: e.latlng.lat, lng: e.latlng.lng };
      const m = modeRef.current;
      if (m === 'add_tower') {
        setNewTowerPos(pt);
        setMode('select');
      } else if (m === 'add_client') {
        setNewClientPos(pt);
        setMode('select');
      } else if (m === 'add_zone') {
        setZoneDraft((prev) => [...prev, pt]);
      } else if (m === 'ruler') {
        setRulerPts((prev) => (prev.length >= 2 ? [pt] : [...prev, pt]));
      } else if (m === 'check_point') {
        setCheckedPoint(pt);
      } else {
        setSelectedTowerId(null);
      }
    });

    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(mapElRef.current);

    window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemap
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) map.removeLayer(baseLayerRef.current);
    const url =
      basemap === 'sat'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    baseLayerRef.current = L.tileLayer(url, {
      maxZoom: 19,
      attribution: basemap === 'sat' ? '&copy; Esri Imagery' : '&copy; OpenStreetMap',
    }).addTo(map);
    baseLayerRef.current.bringToBack();
  }, [basemap]);

  // Render data layers
  useEffect(() => {
    const lg = layerGroupRef.current;
    if (!lg) return;
    lg.clearLayers();
    const tMap = new Map(state.towers.map((tw) => [tw.id, tw]));

    // 1. Zones
    if (layers.zones) {
      state.zones.forEach((z) => {
        if (z.points.length < 3) return;
        const color = z.kind === 'forbidden' ? '#dc2626' : z.kind === 'warning' ? '#d97706' : '#16a34a';
        const poly = L.polygon(
          z.points.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color,
            weight: 2,
            fillColor: color,
            fillOpacity: 0.14,
            dashArray: z.kind === 'warning' ? '6 5' : undefined,
          }
        );
        poly.bindTooltip(`${z.name} (${ZONE_KIND_LABELS[z.kind][lang === 'ar' ? 0 : 1]})`, { sticky: true });
        lg.addLayer(poly);
      });
    }

    // 2. Sector Coverage Wedges
    if (layers.sectors) {
      state.devices
        .filter((d) => d.category === 'sector' && d.mount_type === 'mast')
        .forEach((sec) => {
          const tw = tMap.get(sec.tower_id);
          if (!tw) return;
          const beam = Math.min(360, sec.beam_deg ?? 120);
          const rangeM = (sec.max_range_km ?? 3) * 1000;
          if (beam >= 355) {
            L.circle([tw.lat, tw.lng], {
              radius: rangeM,
              color: '#0d9488',
              weight: 1,
              fillColor: '#0d9488',
              fillOpacity: 0.08,
            }).addTo(lg);
          } else {
            const pts: [number, number][] = [[tw.lat, tw.lng]];
            const steps = 16;
            const start = sec.azimuth_deg - beam / 2;
            for (let i = 0; i <= steps; i++) {
              const p = destinationPoint(tw, start + (beam * i) / steps, rangeM);
              pts.push([p.lat, p.lng]);
            }
            const wedge = L.polygon(pts, {
              color: '#0d9488',
              weight: 1.2,
              fillColor: '#14b8a6',
              fillOpacity: 0.12,
            });
            wedge.bindTooltip(`${sec.name} · ${sec.freq_mhz ?? 0} MHz · ${beam}°`);
            lg.addLayer(wedge);
          }
        });
    }

    // 3. Links
    if (layers.links) {
      state.links.forEach((lk) => {
        const a = tMap.get(lk.from_tower_id);
        const b = tMap.get(lk.to_tower_id);
        if (!a || !b) return;
        const zoneHits = checkLinkCrossesZones(a, b, state.zones);
        const color =
          lk.status === 'down' || lk.los_status === 'blocked'
            ? '#dc2626'
            : zoneHits.some((z) => z.kind === 'forbidden')
              ? '#ef4444'
              : lk.kind === 'fiber'
                ? '#f59e0b'
                : lk.kind === 'utp'
                  ? '#64748b'
                  : lk.status === 'active'
                    ? '#0284c7'
                    : '#6366f1';
        const line = L.polyline(
          [
            [a.lat, a.lng],
            [b.lat, b.lng],
          ],
          {
            color,
            weight: lk.kind === 'ptp' || lk.kind === 'fiber' ? 3 : 2,
            opacity: 0.88,
            dashArray: lk.status === 'planned' ? '7 6' : undefined,
          }
        );
        const km = (haversineM(a, b) / 1000).toFixed(2);
        line.bindTooltip(`${lk.name} · ${km} km · ${lk.capacity_mbps} Mbps`, { sticky: true });
        line.on('click', () => {
          onOpenLos(lk.from_tower_id, lk.to_tower_id);
        });
        lg.addLayer(line);
      });
    }

    // 4. Clients
    if (layers.clients) {
      state.clients.forEach((cl) => {
        const m = L.marker([cl.lat, cl.lng], { icon: makeClientIcon(cl.status) });
        m.bindTooltip(`${cl.name} · ${cl.package_mbps} Mbps`);
        lg.addLayer(m);
        if (cl.assigned_tower_id) {
          const tw = tMap.get(cl.assigned_tower_id);
          if (tw) {
            lg.addLayer(
              L.polyline(
                [
                  [cl.lat, cl.lng],
                  [tw.lat, tw.lng],
                ],
                { color: '#16a34a', weight: 1.2, dashArray: '3 5', opacity: 0.65 }
              )
            );
          }
        }
      });
    }

    // 5. Towers
    if (layers.towers) {
      state.towers.forEach((tw) => {
        const marker = L.marker([tw.lat, tw.lng], {
          icon: makeTowerIcon(tw, tw.id === selectedTowerId),
        });
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          setSelectedTowerId(tw.id);
        });
        if (layers.labels) {
          marker.bindTooltip(tw.name, {
            permanent: true,
            direction: 'top',
            offset: [0, -18],
            className: 'text-[11px] font-semibold !bg-white/90 dark:!bg-slate-900/90 !text-slate-900 dark:!text-slate-100 !border !border-slate-300 dark:!border-slate-700 !rounded !px-1.5 !py-0.5 !shadow-sm',
          });
        }
        lg.addLayer(marker);
      });
    }
  }, [state.towers, state.links, state.devices, state.clients, state.zones, layers, selectedTowerId, lang, onOpenLos]);

  // Render draft overlays (zone polygon / ruler / checked point)
  useEffect(() => {
    const dg = draftGroupRef.current;
    if (!dg) return;
    dg.clearLayers();
    if (zoneDraft.length > 0) {
      zoneDraft.forEach((p) => {
        L.circleMarker([p.lat, p.lng], { radius: 5, color: '#dc2626', fillColor: '#fff', fillOpacity: 1, weight: 2 }).addTo(dg);
      });
      if (zoneDraft.length >= 2) {
        L.polygon(
          zoneDraft.map((p) => [p.lat, p.lng] as [number, number]),
          { color: '#dc2626', weight: 2, dashArray: '5 5', fillOpacity: 0.1 }
        ).addTo(dg);
      }
    }
    if (rulerPts.length > 0) {
      rulerPts.forEach((p) => {
        L.circleMarker([p.lat, p.lng], { radius: 5, color: '#0284c7', fillColor: '#0284c7', fillOpacity: 1 }).addTo(dg);
      });
      if (rulerPts.length === 2) {
        L.polyline(
          [
            [rulerPts[0].lat, rulerPts[0].lng],
            [rulerPts[1].lat, rulerPts[1].lng],
          ],
          { color: '#0284c7', weight: 2.5, dashArray: '6 4' }
        ).addTo(dg);
      }
    }
    if (checkedPoint) {
      const res = checkPointZones(checkedPoint, state.zones);
      const col = res.status === 'forbidden' ? '#dc2626' : res.status === 'warning' ? '#d97706' : '#16a34a';
      L.circleMarker([checkedPoint.lat, checkedPoint.lng], { radius: 8, color: col, fillColor: col, fillOpacity: 0.35, weight: 2.5 }).addTo(dg);
    }
  }, [zoneDraft, rulerPts, checkedPoint, state.zones]);

  const selectedTower = useMemo(
    () => state.towers.find((tw) => tw.id === selectedTowerId) ?? null,
    [state.towers, selectedTowerId]
  );

  const selectedTowerZone = selectedTower ? checkPointZones(selectedTower, state.zones) : null;
  const selectedTowerDevices = selectedTower ? state.devices.filter((d) => d.tower_id === selectedTower.id) : [];

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const map = mapRef.current;
    if (!map || !searchText.trim()) return;
    const pt = parseCoords(searchText);
    if (pt) {
      map.flyTo([pt.lat, pt.lng], 15);
      setCheckedPoint(pt);
      return;
    }
    const q = searchText.trim().toLowerCase();
    const tw = state.towers.find((x) => x.name.toLowerCase().includes(q) || (x.code ?? '').toLowerCase().includes(q));
    if (tw) {
      map.flyTo([tw.lat, tw.lng], 15);
      setSelectedTowerId(tw.id);
      return;
    }
    toast(t(lang, 'لم يتم العثور على برج أو إحداثيات مطابقة', 'No matching tower or coordinates'), 'warn');
  };

  const handleSaveTower = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTowerPos || !towerForm.name.trim()) return;
    const zone = checkPointZones(newTowerPos, state.zones);
    const created = upsertTower({
      project_id: activeProject?.id,
      name: towerForm.name.trim(),
      code: `TW-${state.towers.length + 1}`,
      role: towerForm.role,
      structure: towerForm.structure,
      lat: newTowerPos.lat,
      lng: newTowerPos.lng,
      height_m: Number(towerForm.height_m) || 18,
      company_id: state.companies[0]?.id ?? 'co_main',
      network_id: state.networks[0]?.id,
      owner_name: towerForm.owner_name.trim(),
      power_source: towerForm.power_source,
      status: 'planned',
    });
    setNewTowerPos(null);
    setSelectedTowerId(created.id);
    setTowerForm({ ...towerForm, name: '', owner_name: '' });
    if (zone.status === 'forbidden') {
      toast(t(lang, 'تمت إضافة البرج لكنه يقع داخل منطقة محظورة!', 'Tower added inside a forbidden zone!'), 'bad');
    } else {
      toast(t(lang, 'تمت إضافة البرج بنجاح', 'Tower added successfully'));
    }
  };

  const handleSaveClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClientPos || !clientForm.name.trim()) return;
    upsertClient({
      project_id: activeProject?.id,
      name: clientForm.name.trim(),
      lat: newClientPos.lat,
      lng: newClientPos.lng,
      mount_height_m: Number(clientForm.mount_height_m) || 10,
      kind: 'subscriber',
      package_mbps: Number(clientForm.package_mbps) || 20,
      status: 'lead',
    });
    setNewClientPos(null);
    setClientForm({ name: '', package_mbps: 20, mount_height_m: 10 });
    toast(t(lang, 'تم تسجيل موقع المشترك', 'Subscriber site saved'));
  };

  const handleSaveZone = (e: React.FormEvent) => {
    e.preventDefault();
    if (zoneDraft.length < 3 || !zoneForm.name.trim()) return;
    upsertZone({
      name: zoneForm.name.trim(),
      kind: zoneForm.kind,
      buffer_m: Number(zoneForm.buffer_m) || 0,
      reason: zoneForm.reason.trim(),
      points: zoneDraft,
    });
    setZoneDraft([]);
    setShowZoneModal(false);
    setMode('select');
    setZoneForm({ name: '', kind: 'forbidden', buffer_m: 50, reason: '' });
    toast(t(lang, 'تم حفظ المنطقة القانونية', 'Zone saved'));
  };

  const handleCreateLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTower || !linkToId) return;
    const target = state.towers.find((x) => x.id === linkToId);
    if (!target) return;
    upsertLink({
      project_id: activeProject?.id,
      name: `${selectedTower.name} ← ${target.name}`,
      from_tower_id: selectedTower.id,
      to_tower_id: target.id,
      kind: 'ptp',
      freq_mhz: Number(linkFreq) || 5500,
      channel_bw_mhz: 40,
      tx_dbm_a: 25,
      gain_dbi_a: 25,
      tx_dbm_b: 25,
      gain_dbi_b: 25,
      extra_loss_db: 2,
      capacity_mbps: 300,
      status: 'planned',
      los_status: 'unchecked',
    });
    setShowLinkModal(false);
    setLinkToId('');
    toast(t(lang, 'تم إنشاء الوصلة اللاسلكية', 'Link created'));
  };

  const rulerDistM = rulerPts.length === 2 ? haversineM(rulerPts[0], rulerPts[1]) : 0;
  const checkedResult = checkedPoint ? checkPointZones(checkedPoint, state.zones) : null;

  return (
    <div className="relative flex-1 flex flex-col min-h-[calc(100vh-110px)] h-[calc(100vh-110px)] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
      {/* Top Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 z-10">
        <form onSubmit={handleSearch} className="flex items-center gap-1.5 flex-1 min-w-[200px] max-w-xs">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t(lang, 'ابحث ببرج أو إحداثيات...', 'Search tower or coords...')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 ps-8 pe-2.5 py-1 text-xs focus:outline-none focus:border-sky-500"
            />
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-1">
          {[
            { id: 'select', icon: Crosshair, ar: 'تحديد', en: 'Select' },
            { id: 'add_tower', icon: Plus, ar: 'برج/عمود', en: 'Tower' },
            { id: 'add_client', icon: Users, ar: 'مشترك', en: 'Client' },
            { id: 'add_zone', icon: Pentagon, ar: 'منطقة حظر', en: 'Zone' },
            { id: 'ruler', icon: Ruler, ar: 'مسافة/LOS', en: 'Ruler' },
            { id: 'check_point', icon: ShieldAlert, ar: 'فحص موقع', en: 'Check' },
          ].map((btn) => {
            const Icon = btn.icon;
            const active = mode === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  setMode(btn.id as MapMode);
                  if (btn.id !== 'add_zone') setZoneDraft([]);
                  if (btn.id !== 'ruler') setRulerPts([]);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? btn.ar : btn.en}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setBasemap('osm')}
              className={`px-2 py-1 cursor-pointer ${basemap === 'osm' ? 'bg-slate-900 text-white dark:bg-sky-600' : 'text-slate-600 dark:text-slate-300'}`}
            >
              {t(lang, 'خريطة', 'Map')}
            </button>
            <button
              type="button"
              onClick={() => setBasemap('sat')}
              className={`px-2 py-1 cursor-pointer ${basemap === 'sat' ? 'bg-slate-900 text-white dark:bg-sky-600' : 'text-slate-600 dark:text-slate-300'}`}
            >
              {t(lang, 'قمر صناعي', 'Sat')}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowLayerMenu((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            {t(lang, 'الطبقات', 'Layers')}
          </button>
          <button
            type="button"
            onClick={() => {
              exportKml(state.towers, state.links, state.zones);
              toast(t(lang, 'تم تصدير ملف KML بنجاح', 'KML exported'));
            }}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            title={t(lang, 'تصدير KML لـ Google Earth', 'Export KML')}
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mode Banner */}
      {mode !== 'select' && (
        <div className="px-3 py-1.5 bg-sky-600 text-white text-xs flex flex-wrap items-center justify-between gap-2 z-10">
          <span>
            {mode === 'add_tower' && t(lang, 'انقر على الخريطة لتحديد إحداثيات البرج أو العمود الجديد.', 'Click on the map to place a new tower or pole.')}
            {mode === 'add_client' && t(lang, 'انقر على الخريطة لإضافة موقع مشترك جديد.', 'Click on the map to place a subscriber site.')}
            {mode === 'add_zone' && t(lang, `ارسم نقاط المضلع (${zoneDraft.length} نقطة) ثم اضغط حفظ.`, `Click polygon vertices (${zoneDraft.length}) then Save.`)}
            {mode === 'ruler' && (rulerPts.length < 2 ? t(lang, 'اختر نقطتين لقياس المسافة وفحص خط النظر.', 'Pick 2 points to measure distance & LOS.') : `${t(lang, 'المسافة:', 'Distance:')} ${(rulerDistM / 1000).toFixed(2)} km`)}
            {mode === 'check_point' && t(lang, 'انقر أي نقطة لفحص تداخلها مع مناطق الحظر والتصاريح.', 'Click any point to check forbidden/warning zones.')}
          </span>
          <div className="flex items-center gap-2">
            {mode === 'add_zone' && zoneDraft.length >= 3 && (
              <button
                type="button"
                onClick={() => setShowZoneModal(true)}
                className="px-2.5 py-0.5 rounded bg-white text-sky-700 font-semibold cursor-pointer"
              >
                {t(lang, 'حفظ المنطقة', 'Save Zone')}
              </button>
            )}
            {mode === 'ruler' && rulerPts.length === 2 && (
              <button
                type="button"
                onClick={() => onOpenLos(undefined, undefined, { a: rulerPts[0], b: rulerPts[1] })}
                className="px-2.5 py-0.5 rounded bg-white text-sky-700 font-semibold cursor-pointer"
              >
                {t(lang, 'فحص خط النظر هنا', 'Analyze LOS')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMode('select');
                setZoneDraft([]);
                setRulerPts([]);
                setCheckedPoint(null);
              }}
              className="underline cursor-pointer"
            >
              {t(lang, 'إنهاء', 'Done')}
            </button>
          </div>
        </div>
      )}

      {/* Map Viewport */}
      <div className="relative flex-1 min-h-0">
        <div ref={mapElRef} className="w-full h-full" />

        {/* Layers Popover */}
        {showLayerMenu && (
          <div className="absolute top-3 end-3 z-[400] w-48 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg p-3 space-y-1.5 text-xs">
            {[
              ['towers', t(lang, 'الأبراج والأعمدة', 'Towers & Poles')],
              ['links', t(lang, 'الوصلات والكبلات', 'Links & Cables')],
              ['sectors', t(lang, 'مراوح السيكتورات', 'Sector Wedges')],
              ['clients', t(lang, 'المشتركون CPE', 'Subscribers')],
              ['zones', t(lang, 'المناطق القانونية', 'Legal Zones')],
              ['labels', t(lang, 'أسماء الأبراج', 'Tower Labels')],
            ].map(([k, lbl]) => (
              <label key={k} className="flex items-center gap-2 cursor-pointer py-0.5">
                <input
                  type="checkbox"
                  checked={layers[k as keyof typeof layers]}
                  onChange={(e) => setLayers((prev) => ({ ...prev, [k]: e.target.checked }))}
                  className="accent-sky-600"
                />
                <span>{lbl}</span>
              </label>
            ))}
          </div>
        )}

        {/* Legal Point Check Result Card */}
        {checkedPoint && checkedResult && (
          <div className="absolute bottom-4 end-4 z-[400] w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-3.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{t(lang, 'نتيجة فحص الإحداثيات', 'Coordinate Zone Check')}</span>
              <button type="button" onClick={() => setCheckedPoint(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">×</button>
            </div>
            <div className="font-num text-slate-500">{formatCoord(checkedPoint.lat)}, {formatCoord(checkedPoint.lng)}</div>
            <StatusText tone={checkedResult.status === 'forbidden' ? 'bad' : checkedResult.status === 'warning' ? 'warn' : 'ok'}>
              {checkedResult.status === 'forbidden'
                ? t(lang, 'منطقة محظورة — لا يُسمح بالتركيب', 'Forbidden Zone — Do not build')
                : checkedResult.status === 'warning'
                  ? t(lang, 'تحذير — يتطلب تصريح مسبق', 'Warning — Permit required')
                  : t(lang, 'آمن — خارج مناطق الحظر', 'Clear — Outside restrictions')}
            </StatusText>
            {checkedResult.matches.map((m) => (
              <div key={m.zone.id} className="text-[11px] text-slate-500">
                • {m.zone.name} ({m.inside ? t(lang, 'داخل', 'Inside') : `${Math.round(m.distance_m)}m`})
              </div>
            ))}
          </div>
        )}

        {/* Selected Tower Drawer */}
        {selectedTower && (
          <div className="absolute top-3 start-3 z-[400] w-80 max-w-[92%] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-4 space-y-3 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] text-slate-500">
                  <span className="font-num">{selectedTower.code}</span> · {ROLE_LABELS[selectedTower.role]?.[lang === 'ar' ? 0 : 1]}
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">{selectedTower.name}</h3>
                <div className="font-num text-[11px] text-slate-500 mt-0.5">
                  {formatCoord(selectedTower.lat)}, {formatCoord(selectedTower.lng)} · {selectedTower.height_m}m
                </div>
              </div>
              <button type="button" onClick={() => setSelectedTowerId(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer text-base leading-none">×</button>
            </div>

            {selectedTowerZone && (
              <div>
                <StatusText tone={selectedTowerZone.status === 'forbidden' ? 'bad' : selectedTowerZone.status === 'warning' ? 'warn' : 'ok'}>
                  {selectedTowerZone.status === 'forbidden'
                    ? t(lang, 'تنبيه: داخل منطقة محظورة', 'Alert: Inside forbidden zone')
                    : selectedTowerZone.status === 'warning'
                      ? t(lang, 'يتطلب موافقة / تصريح', 'Permit required')
                      : t(lang, 'الموقع متوافق قانونياً', 'Compliant location')}
                </StatusText>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 border-y border-slate-100 dark:border-slate-800 py-2">
              <div>{t(lang, 'الأجهزة:', 'Devices:')} <span className="font-num font-semibold">{selectedTowerDevices.length}</span></div>
              <div>{t(lang, 'التأريض:', 'Ground:')} {selectedTower.grounding_ok ? t(lang, 'مؤرض', 'OK') : t(lang, 'ناقص', 'Missing')}</div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" onClick={() => onOpenTower3D(selectedTower.id)} className={btnPrimary}>
                <Box className="w-3.5 h-3.5" />
                {t(lang, 'البرج 3D', '3D Tower')}
              </button>
              <button type="button" onClick={() => onOpenRack3D(selectedTower.id)} className={btnSecondary}>
                <Server className="w-3.5 h-3.5" />
                {t(lang, 'الراك 3D', '3D Rack')}
              </button>
              <button type="button" onClick={() => onOpenLos(selectedTower.id)} className={btnSecondary}>
                <Activity className="w-3.5 h-3.5" />
                {t(lang, 'خط النظر', 'LOS')}
              </button>
              <button type="button" onClick={() => onOpenAim(selectedTower.id)} className={btnSecondary}>
                <Compass className="w-3.5 h-3.5" />
                {t(lang, 'التوجيه', 'Aim')}
              </button>
              <button type="button" onClick={() => setShowLinkModal(true)} className={btnSecondary}>
                <Link2 className="w-3.5 h-3.5" />
                {t(lang, 'ربط وصلة', 'Add Link')}
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteTower(selectedTower.id);
                  setSelectedTowerId(null);
                  toast(t(lang, 'تم حذف البرج وروابطه', 'Tower deleted'), 'warn');
                }}
                className={btnDanger}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t(lang, 'حذف', 'Delete')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add Tower Modal */}
      <Modal
        open={Boolean(newTowerPos)}
        onClose={() => setNewTowerPos(null)}
        title={t(lang, 'إضافة برج أو عمود جديد', 'Add Tower / Pole')}
        subtitle={newTowerPos ? `${formatCoord(newTowerPos.lat)}, ${formatCoord(newTowerPos.lng)}` : undefined}
      >
        <form onSubmit={handleSaveTower} className="space-y-3">
          <Field label={t(lang, 'الاسم', 'Site Name')}>
            <input required value={towerForm.name} onChange={(e) => setTowerForm({ ...towerForm, name: e.target.value })} className={inputCls} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, 'الدور', 'Role')}>
              <select value={towerForm.role} onChange={(e) => setTowerForm({ ...towerForm, role: e.target.value as TowerRole })} className={inputCls}>
                {Object.entries(ROLE_LABELS).map(([k, [ar, en]]) => <option key={k} value={k}>{lang === 'ar' ? ar : en}</option>)}
              </select>
            </Field>
            <Field label={t(lang, 'نوع الهيكل', 'Structure')}>
              <select value={towerForm.structure} onChange={(e) => setTowerForm({ ...towerForm, structure: e.target.value as TowerStructure })} className={inputCls}>
                {Object.entries(STRUCT_LABELS).map(([k, [ar, en]]) => <option key={k} value={k}>{lang === 'ar' ? ar : en}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, 'الارتفاع (متر)', 'Height (m)')}>
              <input type="number" min={2} max={120} value={towerForm.height_m} onChange={(e) => setTowerForm({ ...towerForm, height_m: Number(e.target.value) })} className={`${inputCls} font-num`} />
            </Field>
            <Field label={t(lang, 'مصدر الطاقة', 'Power Source')}>
              <select value={towerForm.power_source} onChange={(e) => setTowerForm({ ...towerForm, power_source: e.target.value as Tower['power_source'] })} className={inputCls}>
                <option value="ups_grid">{t(lang, 'كهرباء + UPS', 'Grid + UPS')}</option>
                <option value="solar">{t(lang, 'طاقة شمسية', 'Solar')}</option>
                <option value="grid">{t(lang, 'كهرباء فقط', 'Grid')}</option>
                <option value="poe">PoE</option>
              </select>
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewTowerPos(null)} className={btnSecondary}>{t(lang, 'إلغاء', 'Cancel')}</button>
            <button type="submit" className={btnPrimary}>{t(lang, 'إضافة للخريطة', 'Add to Map')}</button>
          </div>
        </form>
      </Modal>

      {/* Add Client Modal */}
      <Modal
        open={Boolean(newClientPos)}
        onClose={() => setNewClientPos(null)}
        title={t(lang, 'إضافة موقع مشترك CPE', 'Add Subscriber Location')}
        subtitle={newClientPos ? `${formatCoord(newClientPos.lat)}, ${formatCoord(newClientPos.lng)}` : undefined}
      >
        <form onSubmit={handleSaveClient} className="space-y-3">
          <Field label={t(lang, 'اسم المشترك', 'Subscriber Name')}>
            <input required value={clientForm.name} onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })} className={inputCls} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, 'الباقة (Mbps)', 'Plan (Mbps)')}>
              <input type="number" value={clientForm.package_mbps} onChange={(e) => setClientForm({ ...clientForm, package_mbps: Number(e.target.value) })} className={`${inputCls} font-num`} />
            </Field>
            <Field label={t(lang, 'ارتفاع التثبيت (م)', 'Mount Height (m)')}>
              <input type="number" value={clientForm.mount_height_m} onChange={(e) => setClientForm({ ...clientForm, mount_height_m: Number(e.target.value) })} className={`${inputCls} font-num`} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewClientPos(null)} className={btnSecondary}>{t(lang, 'إلغاء', 'Cancel')}</button>
            <button type="submit" className={btnPrimary}>{t(lang, 'حفظ المشترك', 'Save')}</button>
          </div>
        </form>
      </Modal>

      {/* Save Zone Modal */}
      <Modal open={showZoneModal} onClose={() => setShowZoneModal(false)} title={t(lang, 'حفظ المنطقة القانونية', 'Save Legal Zone')}>
        <form onSubmit={handleSaveZone} className="space-y-3">
          <Field label={t(lang, 'اسم المنطقة', 'Zone Name')}>
            <input required value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} className={inputCls} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, 'التصنيف', 'Classification')}>
              <select value={zoneForm.kind} onChange={(e) => setZoneForm({ ...zoneForm, kind: e.target.value as ZoneKind })} className={inputCls}>
                <option value="forbidden">{t(lang, 'محظور', 'Forbidden')}</option>
                <option value="warning">{t(lang, 'تحذير / تصريح', 'Warning')}</option>
                <option value="allowed">{t(lang, 'مسموح', 'Allowed')}</option>
              </select>
            </Field>
            <Field label={t(lang, 'هامش الأمان (م)', 'Buffer (m)')}>
              <input type="number" value={zoneForm.buffer_m} onChange={(e) => setZoneForm({ ...zoneForm, buffer_m: Number(e.target.value) })} className={`${inputCls} font-num`} />
            </Field>
          </div>
          <Field label={t(lang, 'السبب / الملاحظة', 'Reason / Notes')}>
            <textarea rows={2} value={zoneForm.reason} onChange={(e) => setZoneForm({ ...zoneForm, reason: e.target.value })} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowZoneModal(false)} className={btnSecondary}>{t(lang, 'إلغاء', 'Cancel')}</button>
            <button type="submit" className={btnPrimary}>{t(lang, 'حفظ', 'Save')}</button>
          </div>
        </form>
      </Modal>

      {/* Quick Create Link Modal */}
      <Modal open={showLinkModal} onClose={() => setShowLinkModal(false)} title={t(lang, `ربط وصلة من ${selectedTower?.name ?? ''}`, 'Create Wireless Link')}>
        <form onSubmit={handleCreateLink} className="space-y-3">
          <Field label={t(lang, 'إلى البرج المقابل', 'Target Tower')}>
            <select required value={linkToId} onChange={(e) => setLinkToId(e.target.value)} className={inputCls}>
              <option value="">{t(lang, 'اختر برجاً...', 'Select tower...')}</option>
              {state.towers
                .filter((tw) => tw.id !== selectedTower?.id)
                .map((tw) => (
                  <option key={tw.id} value={tw.id}>{tw.name}</option>
                ))}
            </select>
          </Field>
          <Field label={t(lang, 'التردد (MHz)', 'Frequency (MHz)')}>
            <input type="number" value={linkFreq} onChange={(e) => setLinkFreq(Number(e.target.value))} className={`${inputCls} font-num`} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowLinkModal(false)} className={btnSecondary}>{t(lang, 'إلغاء', 'Cancel')}</button>
            <button type="submit" className={btnPrimary}>{t(lang, 'إنشاء الوصلة', 'Create Link')}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
