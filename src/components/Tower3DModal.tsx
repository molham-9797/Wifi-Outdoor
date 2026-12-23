import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Plus, RotateCcw, Server, Trash2, Eye } from 'lucide-react';
import { useApp } from '../store/useAppStore';
import { DeviceCategory, InstalledDevice } from '../types/network';
import { bearingDeg, haversineM } from '../utils/rf';
import { t } from '../utils/i18n';
import { Modal, btnDanger, btnPrimary, btnSecondary } from './ui/Common';

interface Props {
  open: boolean;
  onClose: () => void;
  towerId: string | null;
  onOpenRack: (towerId: string) => void;
}

function isSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const r = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    return /swiftshader|llvmpipe|software|mesa/i.test(r);
  } catch {
    return false;
  }
}

function buildLatticeTower(height: number, isPole: boolean): THREE.Group {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85, metalness: 0.08 });

  if (isPole) {
    // Concrete plinth
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.45, 16), baseMat);
    plinth.position.y = 0.225;
    plinth.receiveShadow = true;
    g.add(plinth);
    // Tapered galvanized light pole
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.42, metalness: 0.78 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.16, height, 18), steelMat);
    shaft.position.y = height / 2 + 0.3;
    shaft.castShadow = true;
    g.add(shaft);
    // Luminaire arm
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.4, 10), steelMat);
    arm.rotation.z = -Math.PI / 2.2;
    arm.position.set(0.65, height + 0.1, 0);
    g.add(arm);
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.12, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.6 })
    );
    lamp.position.set(1.28, height + 0.24, 0);
    g.add(lamp);
    const bulb = new THREE.Mesh(
      new THREE.PlaneGeometry(0.44, 0.18),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7, side: THREE.DoubleSide })
    );
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(1.28, height + 0.175, 0);
    g.add(bulb);
    return g;
  }

  // Concrete pad foundation
  const pad = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.5, 3.2), baseMat);
  pad.position.y = 0.25;
  pad.receiveShadow = true;
  g.add(pad);

  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.55 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.35 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.72 });

  const bays = Math.max(4, Math.round(height / 3));
  const bayH = height / bays;
  const rBottom = 1.25;
  const rTop = 0.38;
  const rAt = (y: number) => rBottom + (rTop - rBottom) * (y / height);

  const legPts = (y: number, r: number) => [
    new THREE.Vector3(Math.cos(0) * r, y, Math.sin(0) * r),
    new THREE.Vector3(Math.cos((Math.PI * 2) / 3) * r, y, Math.sin((Math.PI * 2) / 3) * r),
    new THREE.Vector3(Math.cos((Math.PI * 4) / 3) * r, y, Math.sin((Math.PI * 4) / 3) * r),
  ];

  const addStrut = (a: THREE.Vector3, b: THREE.Vector3, rad: number, mat: THREE.Material) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.01) return;
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 6), mat);
    cyl.position.copy(a).add(b).multiplyScalar(0.5);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    cyl.castShadow = true;
    g.add(cyl);
  };

  for (let i = 0; i < bays; i++) {
    const y0 = 0.5 + i * bayH;
    const y1 = 0.5 + (i + 1) * bayH;
    const mat = i % 2 === 0 ? whiteMat : redMat;
    const p0 = legPts(y0, rAt(y0 - 0.5));
    const p1 = legPts(y1, rAt(y1 - 0.5));
    for (let k = 0; k < 3; k++) {
      const kn = (k + 1) % 3;
      addStrut(p0[k], p1[k], 0.065, mat);
      addStrut(p1[k], p1[kn], 0.032, mat);
      addStrut(p0[k], p1[kn], 0.025, mat);
      addStrut(p0[kn], p1[k], 0.025, mat);
    }
  }

  // Lightning rod + aviation beacon
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.035, 2.2, 8), darkSteel);
  rod.position.y = height + 1.5;
  g.add(rod);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 14, 14),
    new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 1.5 })
  );
  beacon.position.y = height + 2.6;
  g.add(beacon);

  // Adjacent equipment cabinet
  const cab = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 1.5, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.65 })
  );
  cab.position.set(2.4, 0.75, 0.5);
  cab.castShadow = true;
  g.add(cab);
  const cabDoor = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 1.32, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.7 })
  );
  cabDoor.position.set(2.4, 0.75, 0.91);
  g.add(cabDoor);

  return g;
}

function buildDeviceMesh(dev: InstalledDevice, selected: boolean, showBeams: boolean): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: selected ? 0x0ea5e9 : 0xf1f5f9,
    roughness: 0.32,
    metalness: 0.25,
    emissive: selected ? 0x0369a1 : 0x000000,
    emissiveIntensity: selected ? 0.3 : 0,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.78 });

  // Mounting bracket arm back toward mast
  const armLen = Math.max(0.45, dev.side_offset_m);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, armLen, 8), metalMat);
  arm.rotation.x = Math.PI / 2;
  arm.position.set(0, 0, -armLen / 2);
  g.add(arm);

  if (dev.category === 'sector' || dev.category === 'ap') {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.15, 0.11), bodyMat);
    panel.castShadow = true;
    g.add(panel);
    const radioBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.09), metalMat);
    radioBox.position.set(0, -0.1, -0.1);
    g.add(radioBox);

    if (showBeams) {
      const beamRad = THREE.MathUtils.degToRad(Math.min(160, dev.beam_deg ?? 120));
      const range = 9;
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      const segs = 16;
      for (let i = 0; i <= segs; i++) {
        const ang = -beamRad / 2 + (beamRad * i) / segs;
        shape.lineTo(Math.sin(ang) * range, Math.cos(ang) * range);
      }
      shape.closePath();
      const geo = new THREE.ShapeGeometry(shape);
      const mat = new THREE.MeshBasicMaterial({
        color: selected ? 0x0ea5e9 : 0x14b8a6,
        transparent: true,
        opacity: selected ? 0.28 : 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const wedge = new THREE.Mesh(geo, mat);
      wedge.rotation.x = -Math.PI / 2;
      wedge.rotation.z = Math.PI;
      g.add(wedge);
    }
  } else if (dev.category === 'antenna' || dev.category === 'router') {
    // Parabolic dish via LatheGeometry
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) {
      const r = (i / 10) * 0.52;
      pts.push(new THREE.Vector2(r, r * r * 0.58));
    }
    const dishGeo = new THREE.LatheGeometry(pts, 24);
    const dish = new THREE.Mesh(dishGeo, bodyMat);
    dish.rotation.x = Math.PI / 2;
    dish.castShadow = true;
    g.add(dish);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.028, 8, 24), metalMat);
    rim.position.z = 0.16;
    g.add(rim);
    const feedArm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 8), metalMat);
    feedArm.rotation.x = Math.PI / 2;
    feedArm.position.z = 0.2;
    g.add(feedArm);
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.1, 12), metalMat);
    feed.rotation.x = Math.PI / 2;
    feed.position.z = 0.42;
    g.add(feed);

    if (showBeams) {
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(0.95, 14, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x0284c7,
          transparent: true,
          opacity: selected ? 0.3 : 0.15,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beam.rotation.x = -Math.PI / 2;
      beam.position.z = 7.3;
      g.add(beam);
    }
  } else {
    // Camera / Bullet / PTZ
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.38, 12), bodyMat);
    housing.rotation.x = Math.PI / 2;
    g.add(housing);
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, 0.05, 12),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.9 })
    );
    lens.rotation.x = Math.PI / 2;
    lens.position.z = 0.19;
    g.add(lens);

    if (showBeams) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.2, 6, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      cone.rotation.x = -Math.PI / 2;
      cone.position.z = 3.2;
      g.add(cone);
    }
  }

  return g;
}

export const Tower3DModal: React.FC<Props> = ({ open, onClose, towerId, onOpenRack }) => {
  const { state, upsertDevice, deleteDevice, toast } = useApp();
  const lang = state.settings.lang;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const reqRenderRef = useRef<() => void>(() => {});
  const dynamicGroupRef = useRef<THREE.Group | null>(null);

  const [selectedDevId, setSelectedDevId] = useState<string | null>(null);
  const [showBeams, setShowBeams] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [newDevCat, setNewDevCat] = useState<DeviceCategory>('sector');

  const tower = useMemo(() => state.towers.find((x) => x.id === towerId) ?? null, [state.towers, towerId]);
  const mastDevices = useMemo(
    () => (tower ? state.devices.filter((d) => d.tower_id === tower.id && (d.mount_type === 'mast' || d.mount_type === 'pole')) : []),
    [state.devices, tower]
  );
  const selectedDev = useMemo(() => mastDevices.find((d) => d.id === selectedDevId) ?? mastDevices[0] ?? null, [mastDevices, selectedDevId]);

  useEffect(() => {
    if (!open || !tower || !containerRef.current) return;
    const host = containerRef.current;

    const scene = new THREE.Scene();
    const isDark = state.settings.theme === 'dark';
    const bgHex = isDark ? 0x0b1220 : 0xdbeafe;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 38, 120);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(45, Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight), 0.2, 300);
    const focusY = Math.max(4, tower.height_m * 0.55);
    camera.position.set(tower.height_m * 0.85 + 8, focusY + 6, tower.height_m * 0.85 + 8);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const softGl = isSoftwareWebGL(renderer);
    renderer.setPixelRatio(softGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !softGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    // Three-point outdoor daylight
    const hemi = new THREE.HemisphereLight(isDark ? 0x93c5fd : 0xe0f2fe, isDark ? 0x1e293b : 0x94a3b8, isDark ? 0.8 : 1.0);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff7ed, 1.55);
    sun.position.set(22, 42, 18);
    sun.castShadow = !softGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -24;
    sun.shadow.camera.right = 24;
    sun.shadow.camera.top = 40;
    sun.shadow.camera.bottom = -10;
    scene.add(sun);
    const rim = new THREE.DirectionalLight(0xbae6fd, 0.5);
    rim.position.set(-18, 16, -16);
    scene.add(rim);

    // Terrain ground disc & subtle grid
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(70, 48),
      new THREE.MeshStandardMaterial({ color: isDark ? 0x1e293b : 0xcbd5e1, roughness: 0.94, metalness: 0.02 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(64, 32, isDark ? 0x334155 : 0x94a3b8, isDark ? 0x1e293b : 0xbfc9d6);
    grid.position.y = 0.02;
    scene.add(grid);

    // Compass ring markers (N = -Z, E = +X)
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(8.8, 9.0, 48),
      new THREE.MeshBasicMaterial({ color: 0x0284c7, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    scene.add(ring);

    const northPin = new THREE.Mesh(
      new THREE.ConeGeometry(0.4, 1.2, 8),
      new THREE.MeshStandardMaterial({ color: 0xef4444 })
    );
    northPin.rotation.x = -Math.PI / 2;
    northPin.position.set(0, 0.25, -9.8);
    scene.add(northPin);

    // Tower structure
    const towerMesh = buildLatticeTower(tower.height_m, tower.structure === 'light_pole' || tower.role === 'pole');
    scene.add(towerMesh);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);
    dynamicGroupRef.current = dynamicGroup;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, focusY, 0);
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 4;
    controls.maxDistance = 95;
    controlsRef.current = controls;

    let raf = 0;
    const renderNow = () => {
      raf = 0;
      controls.update();
      renderer.render(scene, camera);
    };
    const requestRender = () => {
      if (!raf) raf = window.requestAnimationFrame(renderNow);
    };
    reqRenderRef.current = requestRender;
    controls.addEventListener('change', requestRender);
    requestRender();

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(host);

    return () => {
      ro.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material.dispose();
        }
      });
    };
  }, [open, tower?.id, tower?.height_m, tower?.structure, state.settings.theme]);

  // Update dynamic devices & peer directions without rebuilding scene
  useEffect(() => {
    const dg = dynamicGroupRef.current;
    if (!dg || !tower) return;
    while (dg.children.length > 0) {
      const child = dg.children[0];
      dg.remove(child);
    }

    mastDevices.forEach((dev) => {
      const isSel = selectedDev?.id === dev.id;
      const mesh = buildDeviceMesh(dev, isSel, showBeams);
      const azRad = THREE.MathUtils.degToRad(dev.azimuth_deg);
      const offset = Math.max(0.55, dev.side_offset_m);
      // Azimuth 0° = North (-Z), 90° = East (+X)
      const dx = Math.sin(azRad);
      const dz = -Math.cos(azRad);
      mesh.position.set(dx * offset, Math.min(tower.height_m + 0.5, Math.max(1, dev.mount_height_m)), dz * offset);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = Math.PI - azRad;
      mesh.rotation.x = THREE.MathUtils.degToRad(dev.tilt_deg);
      dg.add(mesh);
    });

    // Peer tower direction arrows on ground
    state.links
      .filter((l) => l.from_tower_id === tower.id || l.to_tower_id === tower.id)
      .forEach((lk) => {
        const peerId = lk.from_tower_id === tower.id ? lk.to_tower_id : lk.from_tower_id;
        const peer = state.towers.find((x) => x.id === peerId);
        if (!peer) return;
        const br = bearingDeg(tower, peer);
        const rad = THREE.MathUtils.degToRad(br);
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, 0.15, 0),
            new THREE.Vector3(Math.sin(rad) * 14, 0.15, -Math.cos(rad) * 14),
          ]),
          new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.7 })
        );
        dg.add(line);
        const dKm = haversineM(tower, peer) / 1000;
        if (dKm > 0) {
          const pin = new THREE.Mesh(
            new THREE.SphereGeometry(0.28, 12, 12),
            new THREE.MeshStandardMaterial({ color: 0x0ea5e9 })
          );
          pin.position.set(Math.sin(rad) * 14, 0.35, -Math.cos(rad) * 14);
          dg.add(pin);
        }
      });

    reqRenderRef.current();
  }, [mastDevices, selectedDev?.id, showBeams, tower, state.links, state.towers]);

  const handleResetCam = () => {
    if (!tower || !cameraRef.current || !controlsRef.current) return;
    const focusY = Math.max(4, tower.height_m * 0.55);
    cameraRef.current.position.set(tower.height_m * 0.85 + 8, focusY + 6, tower.height_m * 0.85 + 8);
    controlsRef.current.target.set(0, focusY, 0);
    reqRenderRef.current();
  };

  const handleAddDevice = () => {
    if (!tower) return;
    const res = upsertDevice({
      tower_id: tower.id,
      name: `${newDevCat.toUpperCase()}-${mastDevices.length + 1}`,
      category: newDevCat,
      mount_type: tower.role === 'pole' ? 'pole' : 'mast',
      mount_height_m: Math.max(3, Math.round(tower.height_m * 0.8)),
      azimuth_deg: (mastDevices.length * 120) % 360,
      tilt_deg: -3,
      side_offset_m: 0.65,
      freq_mhz: newDevCat === 'camera' ? undefined : 5500,
      beam_deg: newDevCat === 'sector' ? 120 : 12,
      max_range_km: 3,
      status: 'planned',
    });
    if (res.ok && res.device) {
      setSelectedDevId(res.device.id);
      toast(t(lang, 'تمت إضافة الجهاز على البرج', 'Device mounted on tower'));
    }
  };

  return (
    <Modal
      open={open && Boolean(tower)}
      onClose={onClose}
      full
      title={`${t(lang, 'استوديو البرج ثلاثي الأبعاد', '3D Tower Studio')} — ${tower?.name ?? ''}`}
      subtitle={tower ? `${tower.height_m} m · ${mastDevices.length} ${t(lang, 'أجهزة مثبتة', 'mounted devices')}` : undefined}
    >
      <div className="relative flex-1 w-full h-full min-h-0 overflow-hidden bg-slate-900">
        <div ref={containerRef} className="w-full h-full" />

        {/* Discreet Top Corner Action Bar (NO backdrop-filter over WebGL) */}
        <div className="absolute top-3 end-3 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowBeams((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900/90 text-white border border-slate-700 hover:bg-slate-800 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            {showBeams ? t(lang, 'إخفاء الحزم', 'Hide Beams') : t(lang, 'إظهار الحزم', 'Show Beams')}
          </button>
          <button
            type="button"
            onClick={handleResetCam}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900/90 text-white border border-slate-700 hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t(lang, 'إعادة الضبط', 'Reset')}
          </button>
          {tower && (
            <button
              type="button"
              onClick={() => { onClose(); onOpenRack(tower.id); }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-sky-600 text-white border border-sky-500 hover:bg-sky-700 cursor-pointer"
            >
              <Server className="w-3.5 h-3.5" />
              {t(lang, 'الراك 3D', '3D Rack')}
            </button>
          )}
        </div>

        {/* Collapsible Bottom Control Dock (center scene stays 100% unobstructed) */}
        <div className="absolute bottom-3 inset-x-3 z-10 mx-auto max-w-4xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 cursor-pointer"
          >
            <span>
              {t(lang, 'لوحة التحكم بالهوائيات والأجهزة', 'Tower Hardware Inspector')}
              {selectedDev ? ` — ${selectedDev.name}` : ''}
            </span>
            {dockOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>

          {dockOpen && (
            <div className="p-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedDev?.id ?? ''}
                  onChange={(e) => setSelectedDevId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  {mastDevices.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.mount_height_m}m)</option>)}
                </select>
                <select
                  value={newDevCat}
                  onChange={(e) => setNewDevCat(e.target.value as DeviceCategory)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                >
                  <option value="sector">{t(lang, 'سكتور', 'Sector')}</option>
                  <option value="antenna">{t(lang, 'طبق PtP', 'PtP Dish')}</option>
                  <option value="camera">{t(lang, 'كاميرا', 'Camera')}</option>
                </select>
                <button type="button" onClick={handleAddDevice} className={btnPrimary}>
                  <Plus className="w-3.5 h-3.5" />
                  {t(lang, 'إضافة', 'Add')}
                </button>
              </div>

              {selectedDev && (
                <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-[260px]">
                  <label>
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>{t(lang, 'الارتفاع', 'Height')}</span>
                      <span className="font-num">{selectedDev.mount_height_m} m</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={tower?.height_m ?? 30}
                      step={0.5}
                      value={selectedDev.mount_height_m}
                      onChange={(e) => upsertDevice({ ...selectedDev, mount_height_m: Number(e.target.value) })}
                      className="w-full accent-sky-600"
                    />
                  </label>
                  <label>
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>{t(lang, 'السمت', 'Azimuth')}</span>
                      <span className="font-num">{selectedDev.azimuth_deg}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={359}
                      value={selectedDev.azimuth_deg}
                      onChange={(e) => upsertDevice({ ...selectedDev, azimuth_deg: Number(e.target.value) })}
                      className="w-full accent-sky-600"
                    />
                  </label>
                  <label>
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>{t(lang, 'الميل', 'Tilt')}</span>
                      <span className="font-num">{selectedDev.tilt_deg}°</span>
                    </div>
                    <input
                      type="range"
                      min={-30}
                      max={20}
                      step={0.5}
                      value={selectedDev.tilt_deg}
                      onChange={(e) => upsertDevice({ ...selectedDev, tilt_deg: Number(e.target.value) })}
                      className="w-full accent-sky-600"
                    />
                  </label>
                </div>
              )}

              {selectedDev && (
                <button
                  type="button"
                  onClick={() => {
                    deleteDevice(selectedDev.id);
                    setSelectedDevId(null);
                  }}
                  className={btnDanger}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
