import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Plus, Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import { useApp } from '../store/useAppStore';
import { DeviceCategory, InstalledDevice } from '../types/network';
import { t } from '../utils/i18n';
import { Modal, btnDanger, btnPrimary } from './ui/Common';

interface Props {
  open: boolean;
  onClose: () => void;
  towerId: string | null;
}

function makeFaceplateTexture(dev: InstalledDevice): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  const palette: Record<string, string> = {
    router: '#1e293b',
    switch: '#0f172a',
    poe: '#172554',
    odf: '#334155',
    ups: '#18181b',
    recorder: '#111827',
    pdu: '#27272a',
  };
  ctx.fillStyle = palette[dev.category] ?? '#1e293b';
  ctx.fillRect(0, 0, c.width, c.height);

  // Top & bottom thin metal bevel
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, c.width, 4);
  ctx.fillRect(0, c.height - 4, c.width, 4);

  // Device label
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 28px IBM Plex Mono, monospace';
  ctx.fillText(dev.name, 26, 48);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '18px IBM Plex Mono, monospace';
  ctx.fillText(dev.ip || `${dev.category.toUpperCase()} · U${dev.rack_u_start ?? 1}`, 26, 84);

  // Ports grid
  const ports = dev.category === 'switch' || dev.category === 'poe' ? 16 : dev.category === 'odf' ? 12 : dev.category === 'router' ? 8 : dev.category === 'ups' ? 4 : 6;
  const startX = 430;
  for (let i = 0; i < ports; i++) {
    const x = startX + i * 35;
    const isSfp = dev.category === 'odf' || i >= ports - 2;
    ctx.fillStyle = isSfp ? '#0f172a' : '#020617';
    ctx.fillRect(x, 38, 26, 44);
    ctx.strokeStyle = dev.category === 'odf' ? '#f59e0b' : isSfp ? '#38bdf8' : '#64748b';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, 38, 26, 44);
    // Tiny link LED
    ctx.fillStyle = i % 3 === 0 ? '#10b981' : i % 2 === 0 ? '#f59e0b' : '#22c55e';
    ctx.fillRect(x + 8, 22, 10, 6);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const Rack3DModal: React.FC<Props> = ({ open, onClose, towerId }) => {
  const { state, upsertDevice, deleteDevice, toast } = useApp();
  const lang = state.settings.lang;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [addCat, setAddCat] = useState<DeviceCategory>('switch');
  const [addU, setAddU] = useState(8);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const tower = useMemo(() => state.towers.find((x) => x.id === towerId) ?? null, [state.towers, towerId]);
  const rackDevices = useMemo(
    () =>
      tower
        ? state.devices
            .filter((d) => d.tower_id === tower.id && d.mount_type === 'rack')
            .sort((a, b) => (b.rack_u_start ?? 0) - (a.rack_u_start ?? 0))
        : [],
    [state.devices, tower]
  );
  const towerCables = useMemo(
    () => (tower ? state.cables.filter((c) => c.tower_id === tower.id) : []),
    [state.cables, tower]
  );

  useEffect(() => {
    if (!open || !tower || !hostRef.current) return;
    const host = hostRef.current;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a);
    const camera = new THREE.PerspectiveCamera(42, Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight), 0.1, 100);
    camera.position.set(1.8, 1.35, 3.1);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;

    scene.add(new THREE.HemisphereLight(0xe2e8f0, 0x0f172a, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(3, 5, 4);
    scene.add(key);

    // 19" Cabinet frame (18U tall)
    const totalU = 18;
    const uH = 0.09;
    const cabW = 1.25;
    const cabD = 0.85;
    const cabH = totalU * uH + 0.2;
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.85 });

    // Back / Top / Bottom / Sides
    const back = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabH, 0.04), frameMat);
    back.position.set(0, cabH / 2, -cabD / 2);
    scene.add(back);
    const top = new THREE.Mesh(new THREE.BoxGeometry(cabW, 0.05, cabD), frameMat);
    top.position.set(0, cabH, 0);
    scene.add(top);
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(cabW, 0.05, cabD), frameMat);
    bottom.position.set(0, 0.025, 0);
    scene.add(bottom);
    const leftSide = new THREE.Mesh(new THREE.BoxGeometry(0.04, cabH, cabD), frameMat);
    leftSide.position.set(-cabW / 2, cabH / 2, 0);
    scene.add(leftSide);
    const rightSide = new THREE.Mesh(new THREE.BoxGeometry(0.04, cabH, cabD), frameMat);
    rightSide.position.set(cabW / 2, cabH / 2, 0);
    scene.add(rightSide);

    // Vertical rack rails
    [-0.56, 0.56].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, cabH - 0.12, 0.05), railMat);
      rail.position.set(rx, cabH / 2, cabD / 2 - 0.08);
      scene.add(rail);
    });

    // Place rack devices
    const devPosY = new Map<string, number>();
    const textures: THREE.Texture[] = [];

    rackDevices.forEach((dev) => {
      const uStart = dev.rack_u_start ?? 1;
      const uSize = dev.rack_u_size ?? 1;
      const h = uSize * uH - 0.008;
      const y = 0.1 + (uStart - 1 + uSize / 2) * uH;
      devPosY.set(dev.id, y);

      const faceTex = makeFaceplateTexture(dev);
      textures.push(faceTex);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: selectedId === dev.id ? 0x0284c7 : 0x334155,
        roughness: 0.4,
        metalness: 0.72,
      });
      const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.35, metalness: 0.3 });

      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.12, h, cabD - 0.14),
        [bodyMat, bodyMat, bodyMat, bodyMat, faceMat, bodyMat]
      );
      box.position.set(0, y, -0.02);
      scene.add(box);
    });

    // Patch cables linking real ports
    towerCables.forEach((cb, i) => {
      const yA = devPosY.get(cb.from.device_id);
      const yB = devPosY.get(cb.to.device_id);
      if (yA === undefined || yB === undefined) return;
      const xOff = -0.15 + (i % 5) * 0.12;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(xOff, yA, cabD / 2 - 0.08),
        new THREE.Vector3(xOff + 0.08, yA, cabD / 2 + 0.14 + (i % 3) * 0.03),
        new THREE.Vector3(xOff + 0.12, (yA + yB) / 2, cabD / 2 + 0.18 + (i % 3) * 0.03),
        new THREE.Vector3(xOff, yB, cabD / 2 + 0.12),
        new THREE.Vector3(xOff, yB, cabD / 2 - 0.08),
      ]);
      const col = cb.kind.startsWith('fiber') ? 0xf59e0b : cb.kind === 'cat6' ? 0x0284c7 : 0x94a3b8;
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 18, 0.0085, 6, false),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })
      );
      scene.add(tube);
    });

    // Subtle floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(5, 32),
      new THREE.MeshStandardMaterial({ color: 0x020617, roughness: 0.9 })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, cabH * 0.52, 0);

    let raf = 0;
    const renderNow = () => {
      raf = 0;
      controls.update();
      renderer.render(scene, camera);
    };
    const req = () => {
      if (!raf) raf = window.requestAnimationFrame(renderNow);
    };
    controls.addEventListener('change', req);
    req();

    const ro = new ResizeObserver(() => {
      camera.aspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
      req();
    });
    ro.observe(host);

    return () => {
      ro.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
      controls.dispose();
      textures.forEach((tx) => tx.dispose());
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [open, tower?.id, rackDevices, towerCables, selectedId]);

  const handleAdd = () => {
    if (!tower) return;
    const res = upsertDevice({
      tower_id: tower.id,
      name: `${addCat.toUpperCase()}-U${addU}`,
      category: addCat,
      mount_type: 'rack',
      mount_height_m: 0,
      azimuth_deg: 0,
      tilt_deg: 0,
      side_offset_m: 0,
      rack_u_start: addU,
      rack_u_size: addCat === 'ups' ? 2 : 1,
      status: 'active',
    });
    if (!res.ok) toast(res.error ?? 'Overlap', 'bad');
    else toast(t(lang, 'تم تركيب الجهاز بالراك', 'Device installed in rack'));
  };

  return (
    <Modal
      open={open && Boolean(tower)}
      onClose={onClose}
      full
      title={`${t(lang, 'خزانة الراك ثلاثية الأبعاد (19")', '3D 19" Equipment Rack')} — ${tower?.name ?? ''}`}
      subtitle={`${rackDevices.length} ${t(lang, 'أجهزة', 'devices')} · ${towerCables.length} ${t(lang, 'كبلات توصيل', 'patch cables')}`}
    >
      <div className="relative flex-1 w-full h-full min-h-0 bg-slate-950 overflow-hidden">
        <div ref={hostRef} className="w-full h-full" />

        <div className="absolute bottom-3 inset-x-3 z-10 mx-auto max-w-3xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-2 text-xs font-semibold border-b border-slate-200 dark:border-slate-800 cursor-pointer"
          >
            <span>{t(lang, 'إدارة وحدات الراك (U-Slots) والوصلات', 'Rack U-Slots Inspector')}</span>
            {dockOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
          {dockOpen && (
            <div className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <select value={addCat} onChange={(e) => setAddCat(e.target.value as DeviceCategory)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5">
                  <option value="router">Router</option>
                  <option value="switch">PoE Switch</option>
                  <option value="odf">Fiber ODF</option>
                  <option value="recorder">NVR / DVR</option>
                  <option value="ups">UPS (2U)</option>
                  <option value="pdu">PDU</option>
                </select>
                <label className="flex items-center gap-1">
                  <span>U</span>
                  <input type="number" min={1} max={18} value={addU} onChange={(e) => setAddU(Number(e.target.value))} className="w-14 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-num" />
                </label>
                <button type="button" onClick={handleAdd} className={btnPrimary}>
                  <Plus className="w-3.5 h-3.5" />
                  {t(lang, 'إضافة', 'Install')}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <select value={selectedId ?? ''} onChange={(e) => setSelectedId(e.target.value || null)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5">
                  <option value="">{t(lang, 'اختر جهازاً...', 'Select unit...')}</option>
                  {rackDevices.map((d) => <option key={d.id} value={d.id}>U{d.rack_u_start} · {d.name}</option>)}
                </select>
                {selectedId && (
                  <button type="button" onClick={() => { deleteDevice(selectedId); setSelectedId(null); }} className={btnDanger}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
