import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Eye, RotateCcw } from 'lucide-react';
import { useApp } from '../store/useAppStore';
import { t } from '../utils/i18n';
import { Modal } from './ui/Common';

interface Props {
  open: boolean;
  onClose: () => void;
  mode: 'indoor' | 'outdoor';
  projectId?: string;
}

export const Cctv3DModal: React.FC<Props> = ({ open, onClose, mode, projectId }) => {
  const { state } = useApp();
  const lang = state.settings.lang;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const reqRenderRef = useRef<() => void>(() => {});
  const [povId, setPovId] = useState<string>('orbit');
  const [showCeiling, setShowCeiling] = useState(false);

  const project = useMemo(
    () =>
      state.projects.find((p) => p.id === projectId) ??
      state.projects.find((p) => p.type === (mode === 'indoor' ? 'cctv_indoor' : 'cctv_outdoor')) ??
      null,
    [state.projects, projectId, mode]
  );

  const indoorPlan = project?.floor_plan;
  const outdoorCams = useMemo(
    () => state.cctvNodes.filter((n) => n.kind === 'camera'),
    [state.cctvNodes]
  );

  useEffect(() => {
    if (!open || !hostRef.current) return;
    const host = hostRef.current;

    const scene = new THREE.Scene();
    const isIndoor = mode === 'indoor';
    scene.background = new THREE.Color(isIndoor ? 0x1e293b : 0xcbd5e1);
    scene.fog = new THREE.Fog(isIndoor ? 0x1e293b : 0xcbd5e1, 35, 95);

    const camera = new THREE.PerspectiveCamera(48, Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight), 0.1, 200);
    cameraRef.current = camera;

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

    scene.add(new THREE.HemisphereLight(0xf8fafc, 0x334155, 0.95));
    const key = new THREE.DirectionalLight(0xfff7ed, 1.3);
    key.position.set(16, 28, 16);
    scene.add(key);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controlsRef.current = controls;

    if (isIndoor && indoorPlan) {
      const { width_m: W, height_m: H, ceiling_height_m: CH } = indoorPlan;
      const cx = W / 2;
      const cz = H / 2;

      camera.position.set(cx + 14, 15, cz + 15);
      controls.target.set(cx, 1.2, cz);

      // Floor
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(W, H),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85, metalness: 0.05 })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(cx, 0, cz);
      scene.add(floor);
      const grid = new THREE.GridHelper(Math.max(W, H), Math.max(W, H), 0x94a3b8, 0xcbd5e1);
      grid.position.set(cx, 0.01, cz);
      scene.add(grid);

      if (showCeiling) {
        const ceil = new THREE.Mesh(
          new THREE.PlaneGeometry(W, H),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
        );
        ceil.rotation.x = Math.PI / 2;
        ceil.position.set(cx, CH, cz);
        scene.add(ceil);
      }

      // Extruded walls
      indoorPlan.walls.forEach((w) => {
        const dx = w.x2 - w.x1;
        const dy = w.y2 - w.y1;
        const len = Math.hypot(dx, dy);
        if (len < 0.05) return;
        const ang = Math.atan2(dy, dx);
        const isGlass = w.kind === 'glass';
        const mat = new THREE.MeshStandardMaterial({
          color: w.kind === 'concrete' ? 0x64748b : w.kind === 'drywall' ? 0x94a3b8 : 0x38bdf8,
          transparent: isGlass,
          opacity: isGlass ? 0.38 : 1,
          roughness: isGlass ? 0.1 : 0.82,
        });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, CH, Math.max(0.12, w.thickness_m)), mat);
        mesh.position.set((w.x1 + w.x2) / 2, CH / 2, (w.y1 + w.y2) / 2);
        mesh.rotation.y = -ang;
        scene.add(mesh);
      });

      // Rack cabinet
      const rack = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 1.8, 0.6),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.72 })
      );
      rack.position.set(indoorPlan.rack_x, 0.9, indoorPlan.rack_y);
      scene.add(rack);

      // Cameras + FOV cones
      indoorPlan.cameras.forEach((cam) => {
        const grp = new THREE.Group();
        grp.position.set(cam.x, cam.height_m, cam.y);
        const body = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 14, 14),
          new THREE.MeshStandardMaterial({ color: povId === cam.id ? 0x0ea5e9 : 0xf8fafc, roughness: 0.3 })
        );
        grp.add(body);

        const azRad = THREE.MathUtils.degToRad(cam.azimuth_deg);
        const tiltRad = THREE.MathUtils.degToRad(cam.tilt_deg);
        const coneR = Math.min(8, cam.range_m * 0.55);
        const rad = Math.tan(THREE.MathUtils.degToRad(Math.min(110, cam.fov_h_deg) / 2)) * coneR;
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(Math.min(rad, 7), coneR, 18, 1, true),
          new THREE.MeshBasicMaterial({
            color: povId === cam.id ? 0x0ea5e9 : 0x10b981,
            transparent: true,
            opacity: povId === cam.id ? 0.06 : 0.16,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        const pivot = new THREE.Group();
        pivot.rotation.order = 'YXZ';
        pivot.rotation.y = Math.PI - azRad;
        pivot.rotation.x = -tiltRad;
        cone.rotation.x = -Math.PI / 2;
        cone.position.z = coneR / 2;
        pivot.add(cone);
        grp.add(pivot);
        scene.add(grp);
      });

      // Apply camera POV if selected
      if (povId !== 'orbit') {
        const cam = indoorPlan.cameras.find((c) => c.id === povId);
        if (cam) {
          const az = THREE.MathUtils.degToRad(cam.azimuth_deg);
          const tilt = THREE.MathUtils.degToRad(cam.tilt_deg);
          camera.fov = Math.min(105, Math.max(45, cam.fov_h_deg * 0.72));
          camera.updateProjectionMatrix();
          camera.position.set(cam.x, cam.height_m - 0.1, cam.y);
          controls.target.set(
            cam.x + Math.sin(az) * 6,
            Math.max(0.2, cam.height_m - Math.sin(tilt) * 6),
            cam.y - Math.cos(az) * 6
          );
        }
      }
    } else {
      // Outdoor street scene
      camera.position.set(22, 16, 26);
      controls.target.set(0, 4, 0);

      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(80, 60),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.92 })
      );
      ground.rotation.x = -Math.PI / 2;
      scene.add(ground);

      const road = new THREE.Mesh(
        new THREE.PlaneGeometry(70, 9),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 })
      );
      road.rotation.x = -Math.PI / 2;
      road.position.y = 0.02;
      scene.add(road);

      // Dashed road centerline
      for (let x = -28; x <= 28; x += 6) {
        const dash = new THREE.Mesh(
          new THREE.PlaneGeometry(2.6, 0.2),
          new THREE.MeshBasicMaterial({ color: 0xf8fafc })
        );
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(x, 0.04, 0);
        scene.add(dash);
      }

      // Place poles & cameras along the street
      outdoorCams.forEach((cam, idx) => {
        const x = -12 + idx * 12;
        const z = idx % 2 === 0 ? -5.8 : 5.8;
        const h = cam.mount_height_m ?? 8;
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.16, h, 14),
          new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.78 })
        );
        pole.position.set(x, h / 2, z);
        scene.add(pole);

        // IP66 Box
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.55, 0.7, 0.4),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 })
        );
        box.position.set(x, 3.2, z + (z < 0 ? 0.28 : -0.28));
        scene.add(box);

        // Camera head + FOV
        const head = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.26, 0.5),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
        );
        head.position.set(x, h - 0.3, z);
        scene.add(head);

        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(4.2, 12, 18, 1, true),
          new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
        );
        cone.position.set(x, h / 2 - 0.5, z < 0 ? z + 5.2 : z - 5.2);
        cone.rotation.x = z < 0 ? -Math.PI / 2.6 : Math.PI / 2.6;
        scene.add(cone);

        if (povId === cam.id) {
          camera.position.set(x, h - 0.2, z);
          controls.target.set(x + 2, 1, 0);
        }
      });
    }

    let raf = 0;
    const renderNow = () => {
      raf = 0;
      controls.update();
      renderer.render(scene, camera);
    };
    const req = () => {
      if (!raf) raf = window.requestAnimationFrame(renderNow);
    };
    reqRenderRef.current = req;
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
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [open, mode, indoorPlan, outdoorCams, povId, showCeiling]);

  const camsList = mode === 'indoor' ? indoorPlan?.cameras ?? [] : outdoorCams;

  return (
    <Modal
      open={open}
      onClose={onClose}
      full
      title={mode === 'indoor' ? t(lang, 'المعاينة الداخلية ثلاثية الأبعاد ومنظور الكاميرات', '3D Indoor Walkthrough & Camera POV') : t(lang, 'مشهد الشارع والأعمدة ثلاثي الأبعاد', '3D Outdoor Street CCTV Scene')}
      subtitle={project?.name}
    >
      <div className="relative flex-1 w-full h-full min-h-0 bg-slate-900 overflow-hidden">
        <div ref={hostRef} className="w-full h-full" />

        {/* Bottom POV switcher dock */}
        <div className="absolute bottom-3 inset-x-3 z-10 mx-auto max-w-4xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPovId('orbit')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                povId === 'orbit' ? 'bg-sky-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t(lang, 'منظور حر', 'Orbit View')}
            </button>
            {camsList.map((c) => {
              const label = 'label' in c ? c.label : c.name;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setPovId(c.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                    povId === c.id ? 'bg-sky-600 text-white' : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
          {mode === 'indoor' && (
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={showCeiling} onChange={(e) => setShowCeiling(e.target.checked)} className="accent-sky-600" />
              <span>{t(lang, 'إظهار السقف', 'Ceiling')}</span>
            </label>
          )}
        </div>
      </div>
    </Modal>
  );
};
