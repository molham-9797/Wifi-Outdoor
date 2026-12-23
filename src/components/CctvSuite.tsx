import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Camera,
  HardDrive,
  Layers,
  Plus,
  Trash2,
  ZapOff,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../store/useAppStore';
import { CctvNode, FloorWall, IndoorCamera, UplinkMedia } from '../types/network';
import { calcCctvStorage, calcDori, checkCctvCompatibility, rayHitsSegment, uid } from '../utils/rf';
import { MEDIA_LABELS, t } from '../utils/i18n';
import { Field, Modal, SectionHeader, StatusText, btnPrimary, btnSecondary, inputCls } from './ui/Common';

interface Props {
  onOpenCctv3D: (mode: 'indoor' | 'outdoor', projectId?: string) => void;
}

type CTab = 'indoor' | 'outdoor' | 'calc' | 'faults';

export const CctvSuite: React.FC<Props> = ({ onOpenCctv3D }) => {
  const { state, updateFloorPlan, upsertCctvNode, deleteCctvNode, toast } = useApp();
  const lang = state.settings.lang;
  const [tab, setTab] = useState<CTab>('indoor');

  // Indoor floorplan editor state
  const indoorProject = state.projects.find((p) => p.type === 'cctv_indoor') ?? null;
  const fp = indoorProject?.floor_plan;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<'camera' | 'wall' | 'rack' | 'select'>('select');
  const [wallStart, setWallStart] = useState<{ x: number; y: number } | null>(null);
  const [selectedCamId, setSelectedCamId] = useState<string | null>(null);

  // Outdoor CCTV modal
  const [showAddNode, setShowAddNode] = useState(false);
  const [nodeForm, setNodeForm] = useState({
    name: '',
    kind: 'camera' as CctvNode['kind'],
    uplink_id: '',
    uplink_media: 'utp' as UplinkMedia,
    cable_length_m: 35,
    poe_w: 9,
    bitrate_mbps: 5,
    model_id: 'hw_hik_bul4',
  });

  // Fault simulation
  const [failedIds, setFailedIds] = useState<Set<string>>(new Set());

  // Storage & UPS calculator state
  const [calcInput, setCalcInput] = useState({
    cams: 8,
    resMp: 4,
    fov: 103,
    bitrateEach: 5,
    poeEach: 9,
    days: 30,
    motionPct: 65,
    upsMin: 45,
  });

  const dori = useMemo(() => calcDori(calcInput.resMp, calcInput.fov), [calcInput.resMp, calcInput.fov]);
  const storage = useMemo(
    () =>
      calcCctvStorage({
        totalBitrateMbps: calcInput.cams * calcInput.bitrateEach,
        retentionDays: calcInput.days,
        motionPct: calcInput.motionPct,
        totalPowerW: calcInput.cams * calcInput.poeEach + 35,
        upsRuntimeMin: calcInput.upsMin,
      }),
    [calcInput]
  );

  // Compute offline CCTV nodes based on failedIds
  const offlineIds = useMemo(() => {
    const off = new Set<string>(failedIds);
    let changed = true;
    while (changed) {
      changed = false;
      state.cctvNodes.forEach((n) => {
        if (!off.has(n.id) && n.uplink_id && off.has(n.uplink_id)) {
          off.add(n.id);
          changed = true;
        }
      });
    }
    return off;
  }, [failedIds, state.cctvNodes]);

  // Draw 2D Indoor Floorplan with real ray-casted camera blind spots
  useEffect(() => {
    if (tab !== 'indoor' || !fp || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const px = fp.scale_px_per_m || 36;
    canvas.width = Math.round(fp.width_m * px);
    canvas.height = Math.round(fp.height_m * px);

    const isDark = state.settings.theme === 'dark';
    ctx.fillStyle = isDark ? '#0f172a' : '#f8fafc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 1m grid
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(100,116,139,0.16)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= fp.width_m; x++) {
      ctx.beginPath();
      ctx.moveTo(x * px, 0);
      ctx.lineTo(x * px, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= fp.height_m; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * px);
      ctx.lineTo(canvas.width, y * px);
      ctx.stroke();
    }

    // Raycasted Camera Coverage Polygons
    fp.cameras.forEach((cam) => {
      const rays = 36;
      const startAng = cam.azimuth_deg - cam.fov_h_deg / 2;
      ctx.beginPath();
      ctx.moveTo(cam.x * px, cam.y * px);
      for (let i = 0; i <= rays; i++) {
        const angDeg = startAng + (cam.fov_h_deg * i) / rays;
        const rad = (angDeg * Math.PI) / 180;
        const dx = Math.sin(rad);
        const dy = -Math.cos(rad);
        let bestT = cam.range_m;
        fp.walls.forEach((w) => {
          if (w.kind === 'glass') return;
          const hit = rayHitsSegment(cam.x, cam.y, dx, dy, w.x1, w.y1, w.x2, w.y2);
          if (hit !== null && hit > 0.15 && hit < bestT) bestT = hit;
        });
        ctx.lineTo((cam.x + dx * bestT) * px, (cam.y + dy * bestT) * px);
      }
      ctx.closePath();
      const sel = selectedCamId === cam.id;
      ctx.fillStyle = sel ? 'rgba(14,165,233,0.28)' : 'rgba(16,185,129,0.18)';
      ctx.fill();
      ctx.strokeStyle = sel ? '#0284c7' : '#059669';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });

    // Cable lines from cameras to rack
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = isDark ? 'rgba(56,189,248,0.45)' : 'rgba(2,132,199,0.45)';
    ctx.lineWidth = 1.2;
    fp.cameras.forEach((cam) => {
      ctx.beginPath();
      ctx.moveTo(cam.x * px, cam.y * px);
      ctx.lineTo(fp.rack_x * px, fp.rack_y * px);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // Walls
    fp.walls.forEach((w) => {
      ctx.beginPath();
      ctx.moveTo(w.x1 * px, w.y1 * px);
      ctx.lineTo(w.x2 * px, w.y2 * px);
      ctx.strokeStyle = w.kind === 'glass' ? '#38bdf8' : w.kind === 'drywall' ? '#94a3b8' : isDark ? '#e2e8f0' : '#334155';
      ctx.lineWidth = Math.max(3, w.thickness_m * px);
      ctx.lineCap = 'round';
      ctx.stroke();
    });

    // Rack marker
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(fp.rack_x * px - 12, fp.rack_y * px - 9, 24, 18);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(fp.rack_x * px - 12, fp.rack_y * px - 9, 24, 18);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 9px IBM Plex Mono';
    ctx.textAlign = 'center';
    ctx.fillText('RACK', fp.rack_x * px, fp.rack_y * px + 3);

    // Camera icons
    fp.cameras.forEach((cam) => {
      const sel = selectedCamId === cam.id;
      ctx.beginPath();
      ctx.arc(cam.x * px, cam.y * px, sel ? 9 : 7, 0, Math.PI * 2);
      ctx.fillStyle = sel ? '#0284c7' : '#0d9488';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = isDark ? '#f1f5f9' : '#0f172a';
      ctx.font = '600 10px IBM Plex Sans Arabic, sans-serif';
      ctx.fillText(cam.label, cam.x * px, cam.y * px - 12);
    });
  }, [tab, fp, selectedCamId, state.settings.theme]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!indoorProject || !fp || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = canvasRef.current.width / rect.width;
    const scaleY = canvasRef.current.height / rect.height;
    const px = fp.scale_px_per_m || 36;
    const x = Math.round((((e.clientX - rect.left) * scaleX) / px) * 2) / 2;
    const y = Math.round((((e.clientY - rect.top) * scaleY) / px) * 2) / 2;

    if (tool === 'rack') {
      updateFloorPlan(indoorProject.id, { ...fp, rack_x: x, rack_y: y });
      toast(t(lang, 'تم نقل خزانة الراك', 'Rack moved'));
    } else if (tool === 'camera') {
      const cam: IndoorCamera = {
        id: uid('ic'),
        label: `CAM-${String(fp.cameras.length + 1).padStart(2, '0')}`,
        model_id: 'hw_hik_dom4',
        x,
        y,
        height_m: 2.8,
        azimuth_deg: 180,
        tilt_deg: 24,
        fov_h_deg: 103,
        range_m: 10,
        bitrate_mbps: 4,
        poe_w: 6.5,
      };
      updateFloorPlan(indoorProject.id, { ...fp, cameras: [...fp.cameras, cam] });
      setSelectedCamId(cam.id);
      toast(t(lang, 'تمت إضافة كاميرا على المخطط', 'Camera placed'));
    } else if (tool === 'wall') {
      if (!wallStart) setWallStart({ x, y });
      else {
        const w: FloorWall = { id: uid('w'), x1: wallStart.x, y1: wallStart.y, x2: x, y2: y, thickness_m: 0.2, kind: 'concrete' };
        updateFloorPlan(indoorProject.id, { ...fp, walls: [...fp.walls, w] });
        setWallStart(null);
      }
    } else {
      const hit = fp.cameras.find((c) => Math.hypot(c.x - x, c.y - y) < 1.1);
      setSelectedCamId(hit ? hit.id : null);
    }
  };

  const selectedCam = fp?.cameras.find((c) => c.id === selectedCamId) ?? null;
  const totalIndoorCableM = fp
    ? Math.round(
        fp.cameras.reduce(
          (sum, c) => sum + (Math.abs(c.x - fp.rack_x) + Math.abs(c.y - fp.rack_y) + 4),
          0
        )
      )
    : 0;

  const handleAddOutdoorNode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nodeForm.name.trim()) return;
    const res = upsertCctvNode({
      name: nodeForm.name.trim(),
      kind: nodeForm.kind,
      uplink_id: nodeForm.uplink_id || undefined,
      uplink_media: nodeForm.uplink_media,
      cable_length_m: Number(nodeForm.cable_length_m) || 0,
      poe_w: Number(nodeForm.poe_w) || 0,
      bitrate_mbps: Number(nodeForm.bitrate_mbps) || 0,
      model_id: nodeForm.model_id,
      status: 'planned',
    });
    if (!res.ok) toast(res.error ?? 'Error', 'bad');
    else {
      setShowAddNode(false);
      setNodeForm({ ...nodeForm, name: '' });
      toast(t(lang, 'تمت إضافة عنصر المراقبة', 'CCTV node added'));
    }
  };

  const toggleFault = (id: string) => {
    setFailedIds((prev) => {
      const nxt = new Set(prev);
      if (nxt.has(id)) nxt.delete(id);
      else nxt.add(id);
      return nxt;
    });
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t(lang, 'استوديو كاميرات المراقبة (داخلي وخارجي)', 'Indoor & Outdoor CCTV Engineering')}
        subtitle={t(
          lang,
          'محرر مخططات طابقية 2D بالنقاط العمياء، إدارة أعمدة الشوارع، حاسبة DORI والتخزين وUPS، ومحاكاة الأعطال',
          '2D floorplan blind-spot raycasting, outdoor poles, DORI/storage/UPS calculators & fault simulation'
        )}
        actions={
          <>
            <button type="button" onClick={() => onOpenCctv3D('indoor', indoorProject?.id)} className={btnSecondary}>
              <Box className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              {t(lang, 'معاينة داخلية 3D', '3D Indoor')}
            </button>
            <button type="button" onClick={() => onOpenCctv3D('outdoor')} className={btnSecondary}>
              <Box className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              {t(lang, 'مشهد خارجي 3D', '3D Outdoor')}
            </button>
          </>
        }
      />

      <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'indoor', icon: Layers, ar: 'المخطط الطابقي 2D', en: '2D Floorplan' },
          { id: 'outdoor', icon: Camera, ar: 'الكاميرات الخارجية والأعمدة', en: 'Outdoor Nodes' },
          { id: 'calc', icon: HardDrive, ar: 'حاسبة DORI والتخزين وUPS', en: 'DORI & Storage' },
          { id: 'faults', icon: ZapOff, ar: 'محاكاة الأعطال', en: 'Fault Simulation' },
        ].map((tb) => {
          const Icon = tb.icon;
          return (
            <button
              key={tb.id}
              type="button"
              onClick={() => setTab(tb.id as CTab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                tab === tb.id ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {lang === 'ar' ? tb.ar : tb.en}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Indoor 2D Floorplan */}
      {tab === 'indoor' && indoorProject && fp && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs">
              <div className="flex items-center gap-1">
                {[
                  ['select', t(lang, 'تحديد', 'Select')],
                  ['camera', t(lang, '+ كاميرا', '+ Camera')],
                  ['wall', t(lang, '+ جدار', '+ Wall')],
                  ['rack', t(lang, 'نقل الراك', 'Move Rack')],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => { setTool(k as typeof tool); setWallStart(null); }}
                    className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${tool === k ? 'bg-sky-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="font-num text-slate-500">
                {fp.width_m}m × {fp.height_m}m · {fp.cameras.length} cams · ~{totalIndoorCableM}m Cat6
              </div>
            </div>
            <div className="p-3 overflow-auto flex justify-center bg-slate-100/70 dark:bg-slate-950/60">
              <canvas
                ref={canvasRef}
                onClick={handleCanvasClick}
                className="max-w-full h-auto border border-slate-300 dark:border-slate-700 rounded cursor-crosshair"
              />
            </div>
          </div>

          <div className="lg:col-span-3 space-y-3 text-xs">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="font-semibold text-sm">{t(lang, 'خصائص الكاميرا المحددة', 'Selected Camera')}</div>
              {!selectedCam ? (
                <p className="text-slate-500">{t(lang, 'انقر على كاميرا داخل المخطط لتعديل زاويتها ومداها.', 'Click a camera on the floorplan to adjust azimuth/FOV/range.')}</p>
              ) : (
                <>
                  <div className="font-bold">{selectedCam.label}</div>
                  <label className="block">
                    <div className="flex justify-between"><span>{t(lang, 'الاتجاه (°)', 'Azimuth')}</span><span className="font-num">{selectedCam.azimuth_deg}°</span></div>
                    <input
                      type="range"
                      min={0}
                      max={359}
                      value={selectedCam.azimuth_deg}
                      onChange={(e) =>
                        updateFloorPlan(indoorProject.id, {
                          ...fp,
                          cameras: fp.cameras.map((c) => c.id === selectedCam.id ? { ...c, azimuth_deg: Number(e.target.value) } : c),
                        })
                      }
                      className="w-full accent-sky-600"
                    />
                  </label>
                  <label className="block">
                    <div className="flex justify-between"><span>FOV (°)</span><span className="font-num">{selectedCam.fov_h_deg}°</span></div>
                    <input
                      type="range"
                      min={35}
                      max={180}
                      value={selectedCam.fov_h_deg}
                      onChange={(e) =>
                        updateFloorPlan(indoorProject.id, {
                          ...fp,
                          cameras: fp.cameras.map((c) => c.id === selectedCam.id ? { ...c, fov_h_deg: Number(e.target.value) } : c),
                        })
                      }
                      className="w-full accent-sky-600"
                    />
                  </label>
                  <label className="block">
                    <div className="flex justify-between"><span>{t(lang, 'المدى (م)', 'Range (m)')}</span><span className="font-num">{selectedCam.range_m}m</span></div>
                    <input
                      type="range"
                      min={3}
                      max={20}
                      value={selectedCam.range_m}
                      onChange={(e) =>
                        updateFloorPlan(indoorProject.id, {
                          ...fp,
                          cameras: fp.cameras.map((c) => c.id === selectedCam.id ? { ...c, range_m: Number(e.target.value) } : c),
                        })
                      }
                      className="w-full accent-sky-600"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      updateFloorPlan(indoorProject.id, { ...fp, cameras: fp.cameras.filter((c) => c.id !== selectedCam.id) });
                      setSelectedCamId(null);
                    }}
                    className="inline-flex items-center gap-1 text-red-600 hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t(lang, 'حذف الكاميرا', 'Remove Camera')}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Outdoor CCTV Nodes */}
      {tab === 'outdoor' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button type="button" onClick={() => setShowAddNode(true)} className={btnPrimary}>
              <Plus className="w-4 h-4" />
              {t(lang, 'إضافة كاميرا / سويتش / NVR', 'Add CCTV Node')}
            </button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'العنصر', 'Node')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'النوع', 'Kind')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'الربط للأعلى', 'Uplink')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'الوسيط / الطول', 'Media / Length')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'IP / VLAN', 'IP / VLAN')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'الفحص الهندسي', 'Checks')}</th>
                  <th className="text-end px-3.5 py-2.5">{t(lang, 'حذف', 'Del')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.cctvNodes.map((n) => {
                  const up = state.cctvNodes.find((x) => x.id === n.uplink_id);
                  const model = state.library.find((m) => m.id === n.model_id);
                  const upModel = up ? state.library.find((m) => m.id === up.model_id) : null;
                  const compatErr = checkCctvCompatibility(model?.cam_signal, upModel?.rec_type);
                  const utpWarn = n.uplink_media === 'utp' && (n.cable_length_m ?? 0) > 100;
                  return (
                    <tr key={n.id}>
                      <td className="px-3.5 py-2.5 font-semibold">{n.name}</td>
                      <td className="px-3.5 py-2.5 uppercase font-num text-slate-500">{n.kind}</td>
                      <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-300">{up?.name ?? '—'}</td>
                      <td className="px-3.5 py-2.5">
                        {MEDIA_LABELS[n.uplink_media]?.[lang === 'ar' ? 0 : 1]}
                        {n.cable_length_m ? ` · ${n.cable_length_m}m` : ''}
                      </td>
                      <td className="px-3.5 py-2.5 font-num text-slate-500">{n.ip ?? '—'} · V{n.vlan ?? '—'}</td>
                      <td className="px-3.5 py-2.5">
                        {compatErr || utpWarn ? (
                          <StatusText tone="bad">
                            <AlertTriangle className="w-3.5 h-3.5 inline me-1" />
                            {compatErr ?? t(lang, 'UTP > 100م!', 'UTP > 100m!')}
                          </StatusText>
                        ) : (
                          <StatusText tone="ok">{t(lang, 'سليم', 'OK')}</StatusText>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-end">
                        <button type="button" onClick={() => deleteCctvNode(n.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DORI, Storage & UPS Calculator */}
      {tab === 'calc' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="text-sm font-bold">{t(lang, 'معطيات الحساب', 'Sizing Parameters')}</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t(lang, 'عدد الكاميرات', 'Camera Count')}>
                <input type="number" value={calcInput.cams} onChange={(e) => setCalcInput({ ...calcInput, cams: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
              <Field label={t(lang, 'الدقة (MP)', 'Resolution (MP)')}>
                <input type="number" value={calcInput.resMp} onChange={(e) => setCalcInput({ ...calcInput, resMp: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
              <Field label="FOV (°)">
                <input type="number" value={calcInput.fov} onChange={(e) => setCalcInput({ ...calcInput, fov: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
              <Field label={t(lang, 'البت ريت لكل كاميرا (Mbps)', 'Bitrate / cam (Mbps)')}>
                <input type="number" value={calcInput.bitrateEach} onChange={(e) => setCalcInput({ ...calcInput, bitrateEach: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
              <Field label={t(lang, 'مدة التسجيل (يوم)', 'Retention (days)')}>
                <input type="number" value={calcInput.days} onChange={(e) => setCalcInput({ ...calcInput, days: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
              <Field label={t(lang, 'مدة تشغيل UPS (دقيقة)', 'UPS Runtime (min)')}>
                <input type="number" value={calcInput.upsMin} onChange={(e) => setCalcInput({ ...calcInput, upsMin: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div>
              <h3 className="text-sm font-bold mb-2">{t(lang, 'مسافات DORI القياسية (EN 62676-4)', 'DORI Ranges')}</h3>
              <div className="grid grid-cols-4 gap-2 text-xs text-center">
                {[
                  ['Detect', dori.detect_m],
                  ['Observe', dori.observe_m],
                  ['Recognize', dori.recognize_m],
                  ['Identify', dori.identify_m],
                ].map(([k, v]) => (
                  <div key={String(k)} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500 text-[11px]">{k}</div>
                    <div className="font-num font-bold mt-1">{v}m</div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h3 className="text-sm font-bold mb-2">{t(lang, 'التخزين والطاقة الاحتياطية UPS', 'Storage & UPS Recommendation')}</h3>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">{t(lang, 'الاستهلاك اليومي', 'Daily Storage')}</div>
                  <div className="font-num font-bold text-base mt-1">{storage.gbPerDay} GB/day</div>
                </div>
                <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800">
                  <div className="text-sky-700 dark:text-sky-300">{t(lang, 'القرص الموصى به', 'Recommended Disk')}</div>
                  <div className="font-num font-bold text-base mt-1">{storage.recommendedDiskTb} TB ({storage.neededTb} TB req)</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">{t(lang, 'حجم جهاز UPS', 'UPS Rating')}</div>
                  <div className="font-num font-bold text-base mt-1">{storage.upsVa} VA</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">{t(lang, 'بطارية 12V مقترحة', '12V Battery')}</div>
                  <div className="font-num font-bold text-base mt-1">{storage.batteryAh12v} Ah</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Fault Simulation */}
      {tab === 'faults' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
            <span>
              {t(lang, 'انقر أي جهاز لمحاكاة تعطّله ومعرفة جميع الكاميرات المتأثرة فوراً.', 'Click any device to simulate an outage and trace affected cameras.')}
              {' · '}
              <span className="font-num font-bold text-red-600 dark:text-red-400">
                {offlineIds.size} {t(lang, 'عنصر متوقف', 'offline')}
              </span>
            </span>
            <button type="button" onClick={() => setFailedIds(new Set())} className={btnSecondary}>
              <RotateCcw className="w-3.5 h-3.5" />
              {t(lang, 'إعادة التشغيل', 'Reset Faults')}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {state.cctvNodes.map((n) => {
              const isRoot = failedIds.has(n.id);
              const isOff = offlineIds.has(n.id);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => toggleFault(n.id)}
                  className={`p-3.5 rounded-xl border text-start transition-colors cursor-pointer ${
                    isRoot
                      ? 'border-red-500 bg-red-50 dark:bg-red-950/60'
                      : isOff
                        ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/50'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold">{n.name}</span>
                    <StatusText tone={isRoot ? 'bad' : isOff ? 'warn' : 'ok'}>
                      {isRoot ? t(lang, 'عطل مباشر', 'FAILED') : isOff ? t(lang, 'مقطوع بالتبعية', 'OFFLINE') : t(lang, 'يعمل', 'ONLINE')}
                    </StatusText>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 font-num uppercase">{n.kind} · {n.uplink_media}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <Modal open={showAddNode} onClose={() => setShowAddNode(false)} title={t(lang, 'إضافة عنصر مراقبة خارجي', 'Add Outdoor CCTV Node')}>
        <form onSubmit={handleAddOutdoorNode} className="space-y-3">
          <Field label={t(lang, 'الاسم', 'Name')}>
            <input required value={nodeForm.name} onChange={(e) => setNodeForm({ ...nodeForm, name: e.target.value })} className={inputCls} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, 'النوع', 'Kind')}>
              <select value={nodeForm.kind} onChange={(e) => setNodeForm({ ...nodeForm, kind: e.target.value as CctvNode['kind'] })} className={inputCls}>
                <option value="camera">Camera</option>
                <option value="switch">PoE Switch</option>
                <option value="receiver">Wireless Receiver</option>
                <option value="router">Router</option>
                <option value="nvr">NVR</option>
                <option value="dvr">DVR</option>
                <option value="xvr">XVR</option>
              </select>
            </Field>
            <Field label={t(lang, 'الربط للأعلى (Uplink)', 'Uplink Node')}>
              <select value={nodeForm.uplink_id} onChange={(e) => setNodeForm({ ...nodeForm, uplink_id: e.target.value })} className={inputCls}>
                <option value="">—</option>
                {state.cctvNodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, 'وسيط الربط', 'Uplink Media')}>
              <select value={nodeForm.uplink_media} onChange={(e) => setNodeForm({ ...nodeForm, uplink_media: e.target.value as UplinkMedia })} className={inputCls}>
                {Object.entries(MEDIA_LABELS).map(([k, [ar, en]]) => <option key={k} value={k}>{lang === 'ar' ? ar : en}</option>)}
              </select>
            </Field>
            <Field label={t(lang, 'طول الكبل (م)', 'Cable Length (m)')}>
              <input type="number" value={nodeForm.cable_length_m} onChange={(e) => setNodeForm({ ...nodeForm, cable_length_m: Number(e.target.value) })} className={`${inputCls} font-num`} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddNode(false)} className={btnSecondary}>{t(lang, 'إلغاء', 'Cancel')}</button>
            <button type="submit" className={btnPrimary}>{t(lang, 'حفظ', 'Save')}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
