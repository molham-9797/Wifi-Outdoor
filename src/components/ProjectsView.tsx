import React, { useMemo, useState } from 'react';
import {
  Plus,
  Check,
  ChevronRight,
  ChevronLeft,
  RadioTower,
  MapPin,
  Activity,
  Cpu,
  Users,
  Server,
  Compass,
  Video,
  Trash2,
  Printer,
  Box,
  Layers,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../store/useAppStore';
import { NavSection, Project, ProjectStatus, ProjectType } from '../types/network';
import {
  checkPointZones,
  computeLinkBudget,
  formatCoord,
  haversineM,
  parseCoords,
} from '../utils/rf';
import {
  PROJECT_STATUS_LABELS,
  PROJECT_TYPE_LABELS,
  ROLE_LABELS,
  t,
} from '../utils/i18n';
import {
  Field,
  Modal,
  SectionHeader,
  StatusText,
  btnDanger,
  btnPrimary,
  btnSecondary,
  inputCls,
} from './ui/Common';

interface Props {
  onNavigate: (sec: NavSection) => void;
  onOpenLos: (fromId?: string, toId?: string) => void;
  onOpenTower3D: (towerId: string) => void;
  onOpenRack3D: (towerId: string) => void;
  onOpenCctv3D: (mode: 'indoor' | 'outdoor', projectId?: string) => void;
  onOpenAim: (fromId?: string, toId?: string) => void;
  showNewModal: boolean;
  setShowNewModal: (v: boolean) => void;
}

const STEPS_WISP = [
  { ar: 'الموقع والمنطقة', en: 'Site & Zone Check', descAr: 'إحداثيات المشروع وفحص مناطق الحظر والتصاريح', descEn: 'Coordinates, forbidden/warning zones & permits' },
  { ar: 'الأبراج والأدوار', en: 'Towers & Roles', descAr: 'برج رئيسي، ربط Relay، أو موزّع Reseller', descEn: 'Main Core, Relay or Reseller distribution tower' },
  { ar: 'خط النظر وفرينل', en: 'LOS & Fresnel', descAr: 'فحص التضاريس وأقل ارتفاع مطلوب ونقاط الترحيل', descEn: 'Terrain clearance, min height & relay peak' },
  { ar: 'اختيار التجهيزات والوصلة', en: 'Link & Equipment', descAr: 'مقارنة الهوائيات والراديوهات وهامش الخبو', descEn: 'Auto-ranked radios, FSPL, RSL & fade margin' },
  { ar: 'السيكتورات والمشتركين', en: 'Sectors & Reseller', descAr: 'زوايا البث وإعادة التوزيع وفحص التقاط العملاء', descEn: 'Azimuth/beamwidth, reseller sectors & CPE check' },
  { ar: 'الراك والمنافذ وVLAN', en: 'Rack, Ports & VLAN', descAr: 'توزيع U-Slots وكبلات الفايبر/UTP والـ CIDR', descEn: '3D rack, port patching, PoE & IP/VLAN plan' },
  { ar: 'التوجيه والتسليم', en: 'Aiming & Handover', descAr: 'دليل التوجيه، قياسات RSSI والتقرير النهائي', descEn: 'Aiming tool, RSSI logs & printable report' },
];

const STEPS_CCTV_OUT = [
  { ar: 'المنطقة والأبراج', en: 'Area & Towers', descAr: 'تحديد إحداثيات الموقع والتحقق من التصاريح البلدية', descEn: 'Site bounds, permits & existing ISP towers' },
  { ar: 'الأعمدة والكاميرات', en: 'Poles & Cameras', descAr: 'وضع الكاميرات وضبط DORI وزاوية الرؤية والـ PTZ', descEn: 'Light poles, FOV, DORI distances & pan ranges' },
  { ar: 'الربط والوسيط', en: 'Backhaul Media', descAr: 'UTP / فايبر / وصلة هوائية مع فحص حد 100م', descEn: 'UTP 100m check, fiber run or air bridge LOS' },
  { ar: 'الراك والـ PoE والـ NVR', en: 'Rack, PoE & NVR', descAr: 'توزيع المنافذ، ميزانية PoE، التخزين وUPS', descEn: 'Switches, PoE budget, retention & UPS sizing' },
  { ar: 'المعاينة 3D والمحاكاة', en: '3D View & Faults', descAr: 'مشهد ثلاثي الأبعاد للأعمدة ومحاكاة الأعطال', descEn: '3D poles/cameras POV & fault simulation' },
  { ar: 'جدول الكميات والتسليم', en: 'BOQ & Handover', descAr: 'تسعير التجهيزات والطباعة والتقرير النهائي', descEn: 'Bill of quantities, quotation & handover' },
];

const STEPS_CCTV_IN = [
  { ar: 'المشروع والعميل', en: 'Project Brief', descAr: 'بيانات الموقع وأبعاد الطابق ومدة التسجيل', descEn: 'Client details, floor size & retention target' },
  { ar: 'المخطط الطابقي 2D', en: '2D Floorplan', descAr: 'الجدران، المقياس، الكاميرات، النقاط العمياء', descEn: 'Walls, scale, camera cones & blind-spot check' },
  { ar: 'المسجل والتخزين وUPS', en: 'NVR, Storage & UPS', descAr: 'حساب التيرابايت، البت ريت، PoE والبطاريات', descEn: 'Disk sizing, PoE wattage & backup runtime' },
  { ar: 'المعاينة الداخلية 3D', en: '3D Walkthrough', descAr: 'معاينة الغرفة ومنظور كل كاميرا الفعلي', descEn: 'Extruded walls & true camera POV preview' },
  { ar: 'جدول الكميات والتسليم', en: 'BOQ & Handover', descAr: 'التكلفة التقديرية والتقرير القابل للطباعة', descEn: 'Printable quotation & installation checklist' },
];

export const ProjectsView: React.FC<Props> = ({
  onNavigate,
  onOpenLos,
  onOpenTower3D,
  onOpenRack3D,
  onOpenCctv3D,
  onOpenAim,
  showNewModal,
  setShowNewModal,
}) => {
  const { state, activeProject, setActiveProject, upsertProject, deleteProject, toast } = useApp();
  const lang = state.settings.lang;

  const [form, setForm] = useState({
    name: '',
    type: 'wireless' as ProjectType,
    client_name: '',
    client_phone: '',
    area_name: '',
    coords: '33.5138, 36.2765',
    target_mbps: 200,
    expected_clients: 40,
    budget_usd: 4500,
    notes: '',
  });
  const [showBoq, setShowBoq] = useState(false);

  const projectTowers = useMemo(
    () => state.towers.filter((tw) => !activeProject || tw.project_id === activeProject.id || activeProject.type !== 'cctv_indoor'),
    [state.towers, activeProject]
  );

  const pTowersExact = useMemo(
    () => (activeProject ? state.towers.filter((tw) => tw.project_id === activeProject.id) : []),
    [state.towers, activeProject]
  );

  const pLinks = useMemo(
    () => (activeProject ? state.links.filter((l) => l.project_id === activeProject.id) : []),
    [state.links, activeProject]
  );

  const pClients = useMemo(
    () => (activeProject ? state.clients.filter((c) => c.project_id === activeProject.id) : []),
    [state.clients, activeProject]
  );

  const pCctv = useMemo(
    () => (activeProject ? state.cctvNodes.filter((n) => n.project_id === activeProject.id) : []),
    [state.cctvNodes, activeProject]
  );

  const steps = useMemo(() => {
    if (!activeProject) return STEPS_WISP;
    if (activeProject.type === 'cctv_outdoor') return STEPS_CCTV_OUT;
    if (activeProject.type === 'cctv_indoor') return STEPS_CCTV_IN;
    return STEPS_WISP;
  }, [activeProject]);

  // Auto-ranked link equipment recommendations
  const recommendedGear = useMemo(() => {
    if (!activeProject || activeProject.type !== 'wireless') return [];
    const main = pTowersExact[0] ?? state.towers[0];
    const remote = pTowersExact[1] ?? state.towers[1];
    const distKm = main && remote ? Math.max(0.2, haversineM(main, remote) / 1000) : 4.2;
    const targetMbps = activeProject.target_mbps ?? 200;

    return state.library
      .filter((m) => (m.category === 'antenna' || m.category === 'router') && (m.gain_dbi ?? 0) > 0 && (m.tx_max_dbm ?? 0) > 0)
      .map((m) => {
        const b = computeLinkBudget({
          distanceKm: distKm,
          freqMhz: state.settings.default_freq_mhz,
          channelBwMhz: state.settings.default_bw_mhz,
          txDbmA: m.tx_max_dbm ?? 25,
          gainDbiA: m.gain_dbi ?? 20,
          txDbmB: m.tx_max_dbm ?? 25,
          gainDbiB: m.gain_dbi ?? 20,
          extraLossDb: 2,
          noiseFloorDbm: state.settings.noise_floor_dbm,
        });
        const meetsTarget = b.est_mbps >= targetMbps * 0.7;
        const pairPrice = (m.price_usd ?? 0) * 2;
        const score = b.fade_margin_db * 2 + (meetsTarget ? 40 : 0) - pairPrice * 0.02;
        return { model: m, budget: b, meetsTarget, pairPrice, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);
  }, [activeProject, pTowersExact, state.towers, state.library, state.settings]);

  // Project BOQ items
  const boqRows = useMemo(() => {
    if (!activeProject) return [];
    const counts = new Map<string, number>();
    if (activeProject.type === 'cctv_indoor' && activeProject.floor_plan) {
      activeProject.floor_plan.cameras.forEach((c) => {
        counts.set(c.model_id, (counts.get(c.model_id) ?? 0) + 1);
      });
      counts.set('hw_hik_nvr16', 1);
      counts.set('hw_ups_1500', 1);
    } else if (activeProject.type === 'cctv_outdoor') {
      pCctv.forEach((n) => {
        if (n.model_id) counts.set(n.model_id, (counts.get(n.model_id) ?? 0) + 1);
      });
    } else {
      const twIds = new Set(pTowersExact.map((t) => t.id));
      state.devices.filter((d) => twIds.has(d.tower_id)).forEach((d) => {
        if (d.model_id) counts.set(d.model_id, (counts.get(d.model_id) ?? 0) + 1);
      });
      pClients.forEach((c) => {
        if (c.cpe_model_id) counts.set(c.cpe_model_id, (counts.get(c.cpe_model_id) ?? 0) + 1);
      });
    }
    return Array.from(counts.entries()).map(([modelId, qty]) => {
      const m = state.library.find((x) => x.id === modelId);
      const unit = m?.price_usd ?? 0;
      return {
        modelId,
        label: m ? `${m.brand} ${m.model}` : modelId,
        qty,
        unit,
        total: unit * qty,
      };
    });
  }, [activeProject, pCctv, pTowersExact, pClients, state.devices, state.library]);

  const boqTotal = boqRows.reduce((a, r) => a + r.total, 0);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const pt = parseCoords(form.coords) ?? { lat: 33.5138, lng: 36.2765 };
    const codePrefix = form.type === 'wireless' ? 'WISP' : form.type === 'cctv_outdoor' ? 'CCTV-O' : 'CCTV-I';
    const created = upsertProject({
      name: form.name.trim(),
      code: `${codePrefix}-${new Date().getFullYear()}-${String(state.projects.length + 1).padStart(2, '0')}`,
      type: form.type,
      status: 'planning',
      client_name: form.client_name.trim() || t(lang, 'عميل جديد', 'New Client'),
      client_phone: form.client_phone.trim(),
      area_name: form.area_name.trim() || `${formatCoord(pt.lat)}, ${formatCoord(pt.lng)}`,
      center_lat: pt.lat,
      center_lng: pt.lng,
      current_step: 0,
      completed_steps: [],
      company_id: state.companies[0]?.id ?? 'co_main',
      network_id: state.networks[0]?.id,
      target_mbps: Number(form.target_mbps) || 200,
      expected_clients: Number(form.expected_clients) || 30,
      budget_usd: Number(form.budget_usd) || 0,
      notes: form.notes.trim(),
      floor_plan:
        form.type === 'cctv_indoor'
          ? {
              width_m: 16,
              height_m: 12,
              ceiling_height_m: 3.0,
              scale_px_per_m: 38,
              rack_x: 14,
              rack_y: 2,
              retention_days: 30,
              motion_pct: 65,
              ups_runtime_min: 30,
              walls: [
                { id: 'nw1', x1: 0, y1: 0, x2: 16, y2: 0, thickness_m: 0.25, kind: 'concrete' },
                { id: 'nw2', x1: 16, y1: 0, x2: 16, y2: 12, thickness_m: 0.25, kind: 'concrete' },
                { id: 'nw3', x1: 16, y1: 12, x2: 0, y2: 12, thickness_m: 0.25, kind: 'concrete' },
                { id: 'nw4', x1: 0, y1: 12, x2: 0, y2: 0, thickness_m: 0.25, kind: 'concrete' },
              ],
              cameras: [],
            }
          : undefined,
    });
    setShowNewModal(false);
    setForm({ ...form, name: '', client_name: '', client_phone: '', area_name: '', notes: '' });
    toast(t(lang, `تم إنشاء المشروع: ${created.name}`, `Created project: ${created.name}`));
  };

  const toggleStepDone = (idx: number) => {
    if (!activeProject) return;
    const has = activeProject.completed_steps.includes(idx);
    const next = has
      ? activeProject.completed_steps.filter((s) => s !== idx)
      : [...activeProject.completed_steps, idx].sort((a, b) => a - b);
    upsertProject({ ...activeProject, completed_steps: next });
  };

  const setStep = (idx: number) => {
    if (!activeProject) return;
    upsertProject({ ...activeProject, current_step: Math.max(0, Math.min(steps.length - 1, idx)) });
  };

  const zoneCheck = activeProject
    ? checkPointZones({ lat: activeProject.center_lat, lng: activeProject.center_lng }, state.zones)
    : null;

  const NextIcon = lang === 'ar' ? ChevronLeft : ChevronRight;
  const PrevIcon = lang === 'ar' ? ChevronRight : ChevronLeft;

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t(lang, 'المشاريع وسير العمل المنهجي', 'Guided Projects & Step-by-Step Workflow')}
        subtitle={t(
          lang,
          'كل سيناريو (مزود خدمة لاسلكي، كاميرات خارجية، أو مخطط داخلي) مرتب خطوة بخطوة بدون عشوائية',
          'Linear engineering workflows for WISP backbone/resellers, outdoor street CCTV, and indoor floorplans'
        )}
        actions={
          <>
            {activeProject && (
              <button type="button" onClick={() => setShowBoq(true)} className={btnSecondary}>
                <Printer className="w-4 h-4" />
                {t(lang, 'جدول الكميات BOQ', 'BOQ & Quote')}
              </button>
            )}
            <button type="button" onClick={() => setShowNewModal(true)} className={btnPrimary}>
              <Plus className="w-4 h-4" />
              {t(lang, 'مشروع جديد', 'New Project')}
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Project Selector List */}
        <div className="lg:col-span-4 space-y-2">
          {state.projects.map((p) => {
            const active = activeProject?.id === p.id;
            const totalS = p.type === 'wireless' ? 7 : p.type === 'cctv_outdoor' ? 6 : 5;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setActiveProject(p.id)}
                className={`w-full text-start p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40 dark:border-sky-500'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-num font-medium">{p.code}</span>
                  <span>
                    {PROJECT_STATUS_LABELS[p.status]?.[lang === 'ar' ? 0 : 1]} ·{' '}
                    <span className="font-num">{p.completed_steps.length}/{totalS}</span>
                  </span>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {p.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {PROJECT_TYPE_LABELS[p.type]?.[lang === 'ar' ? 0 : 1]}
                </div>
              </button>
            );
          })}
        </div>

        {/* Step-by-Step Guided Workspace */}
        <div className="lg:col-span-8">
          {!activeProject ? (
            <div className="p-10 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500">
              {t(lang, 'اختر مشروعاً من القائمة أو أنشئ مشروعاً جديداً.', 'Select a project or create a new one.')}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              {/* Project Header */}
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-num">{activeProject.code}</span> · {activeProject.client_name} · {activeProject.area_name}
                  </div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">
                    {activeProject.name}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={activeProject.status}
                    onChange={(e) => upsertProject({ ...activeProject, status: e.target.value as ProjectStatus })}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs"
                  >
                    {Object.entries(PROJECT_STATUS_LABELS).map(([k, [ar, en]]) => (
                      <option key={k} value={k}>{lang === 'ar' ? ar : en}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      deleteProject(activeProject.id);
                      toast(t(lang, 'تم حذف المشروع', 'Project deleted'), 'warn');
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                    title={t(lang, 'حذف المشروع', 'Delete project')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Horizontal Stepper */}
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 overflow-x-auto">
                <div className="flex items-center gap-1.5 min-w-max">
                  {steps.map((st, idx) => {
                    const isCur = activeProject.current_step === idx;
                    const isDone = activeProject.completed_steps.includes(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setStep(idx)}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          isCur
                            ? 'bg-sky-600 text-white'
                            : isDone
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:border-slate-300'
                        }`}
                      >
                        <span className="font-num text-[11px]">{isDone && !isCur ? <Check className="w-3.5 h-3.5" /> : idx + 1}</span>
                        <span>{lang === 'ar' ? st.ar : st.en}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step Body */}
              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {t(lang, `الخطوة ${activeProject.current_step + 1}: ${steps[activeProject.current_step]?.ar}`, `Step ${activeProject.current_step + 1}: ${steps[activeProject.current_step]?.en}`)}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {lang === 'ar' ? steps[activeProject.current_step]?.descAr : steps[activeProject.current_step]?.descEn}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleStepDone(activeProject.current_step)}
                    className={activeProject.completed_steps.includes(activeProject.current_step) ? btnSecondary : btnPrimary}
                  >
                    <Check className="w-4 h-4" />
                    {activeProject.completed_steps.includes(activeProject.current_step)
                      ? t(lang, 'مكتملة', 'Completed')
                      : t(lang, 'تحديد كمكتملة', 'Mark Complete')}
                  </button>
                </div>

                {/* Contextual Step Content */}
                {activeProject.type === 'wireless' && (
                  <>
                    {activeProject.current_step === 0 && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                            <div className="text-slate-500">{t(lang, 'مركز المنطقة', 'Center Coords')}</div>
                            <div className="font-num font-semibold mt-1">{formatCoord(activeProject.center_lat)}, {formatCoord(activeProject.center_lng)}</div>
                          </div>
                          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                            <div className="text-slate-500">{t(lang, 'السعة المستهدفة', 'Target Capacity')}</div>
                            <div className="font-num font-semibold mt-1">{activeProject.target_mbps ?? 200} Mbps · {activeProject.expected_clients ?? 0} {t(lang, 'مشترك', 'clients')}</div>
                          </div>
                          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                            <div className="text-slate-500">{t(lang, 'حالة المناطق القانونية', 'Zone Compliance')}</div>
                            <div className="mt-1">
                              {zoneCheck?.status === 'forbidden' ? (
                                <StatusText tone="bad">{t(lang, 'منطقة محظورة — راجع الخريطة', 'Forbidden zone hit')}</StatusText>
                              ) : zoneCheck?.status === 'warning' ? (
                                <StatusText tone="warn">{t(lang, 'يتطلب تنسيق/تصريح', 'Permit warning')}</StatusText>
                              ) : (
                                <StatusText tone="ok">{t(lang, 'سليم — لا يوجد تعارض', 'Clear — no conflict')}</StatusText>
                              )}
                            </div>
                          </div>
                        </div>
                        {activeProject.notes && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                            {activeProject.notes}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => onNavigate('map')} className={btnSecondary}>
                            <MapPin className="w-4 h-4" />
                            {t(lang, 'فتح المنطقة وفحص الحظر بالخريطة', 'Inspect Area & Zones on Map')}
                          </button>
                        </div>
                      </div>
                    )}

                    {activeProject.current_step === 1 && (
                      <div className="space-y-3">
                        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                              <tr>
                                <th className="text-start px-3 py-2 font-medium">{t(lang, 'البرج', 'Tower')}</th>
                                <th className="text-start px-3 py-2 font-medium">{t(lang, 'الدور', 'Role')}</th>
                                <th className="text-start px-3 py-2 font-medium">{t(lang, 'الارتفاع', 'Height')}</th>
                                <th className="text-start px-3 py-2 font-medium">{t(lang, 'الإحداثيات', 'Coords')}</th>
                                <th className="text-end px-3 py-2 font-medium">{t(lang, 'إجراءات', 'Actions')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {(pTowersExact.length ? pTowersExact : projectTowers.slice(0, 4)).map((tw) => (
                                <tr key={tw.id}>
                                  <td className="px-3 py-2 font-medium">{tw.name}</td>
                                  <td className="px-3 py-2 text-slate-500">{ROLE_LABELS[tw.role]?.[lang === 'ar' ? 0 : 1]}</td>
                                  <td className="px-3 py-2 font-num">{tw.height_m} m</td>
                                  <td className="px-3 py-2 font-num text-slate-500">{formatCoord(tw.lat)}, {formatCoord(tw.lng)}</td>
                                  <td className="px-3 py-2 text-end">
                                    <button type="button" onClick={() => onOpenTower3D(tw.id)} className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer">
                                      3D
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => onNavigate('map')} className={btnSecondary}>
                            <RadioTower className="w-4 h-4" />
                            {t(lang, 'إضافة أو تحريك الأبراج على الخريطة', 'Add / Move Towers on Map')}
                          </button>
                        </div>
                      </div>
                    )}

                    {activeProject.current_step === 2 && (
                      <div className="space-y-3">
                        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {t(lang, 'تحليل التضاريس ومنطقة فرينل 60% وانحناء الأرض (k=4/3)', 'Real Terrain Elevation, 60% Fresnel & Earth Curvature')}
                            </div>
                            <div className="text-xs text-slate-500">
                              {t(lang, 'يكشف العوائق تلقائياً ويقترح أقل ارتفاع إضافي أو نقطة Relay وسطية.', 'Detects obstructions, calculates minimum height, and locates relay peaks.')}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenLos(pTowersExact[0]?.id, pTowersExact[1]?.id)}
                            className={btnPrimary}
                          >
                            <Activity className="w-4 h-4" />
                            {t(lang, 'فتح محلل خط النظر', 'Open LOS Analyzer')}
                          </button>
                        </div>
                        <div className="space-y-1.5">
                          {pLinks.map((lk) => {
                            const a = state.towers.find((x) => x.id === lk.from_tower_id);
                            const b = state.towers.find((x) => x.id === lk.to_tower_id);
                            const km = a && b ? (haversineM(a, b) / 1000).toFixed(2) : '—';
                            return (
                              <div key={lk.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
                                <span className="font-medium">{lk.name}</span>
                                <span className="text-slate-500 font-num">{km} km · {lk.freq_mhz} MHz</span>
                                <button
                                  type="button"
                                  onClick={() => onOpenLos(lk.from_tower_id, lk.to_tower_id)}
                                  className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                                >
                                  {t(lang, 'فحص', 'Analyze')}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {activeProject.current_step === 3 && (
                      <div className="space-y-3">
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {t(lang, 'ترشيحات تلقائية لأفضل زوج تجهيزات PtP من مكتبتك حسب المسافة وهامش الخبو والسعر:', 'Auto-ranked PtP equipment pairs from your library based on link budget, fade margin & price:')}
                        </div>
                        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                              <tr>
                                <th className="text-start px-3 py-2 font-medium">{t(lang, 'الطراز', 'Model')}</th>
                                <th className="text-start px-3 py-2 font-medium">{t(lang, 'الإشارة المتوقعة', 'Est. RSSI')}</th>
                                <th className="text-start px-3 py-2 font-medium">{t(lang, 'هامش الخبو', 'Fade Margin')}</th>
                                <th className="text-start px-3 py-2 font-medium">{t(lang, 'السعة التقديرية', 'Est. Mbps')}</th>
                                <th className="text-start px-3 py-2 font-medium">{t(lang, 'سعر الزوج', 'Pair Cost')}</th>
                                <th className="text-end px-3 py-2 font-medium">{t(lang, 'التقييم', 'Fit')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {recommendedGear.map((r, i) => (
                                <tr key={r.model.id} className={i === 0 ? 'bg-sky-50/60 dark:bg-sky-950/30' : ''}>
                                  <td className="px-3 py-2 font-medium">{r.model.brand} {r.model.model}</td>
                                  <td className="px-3 py-2 font-num">{r.budget.avg_rx_dbm} dBm</td>
                                  <td className="px-3 py-2 font-num">{r.budget.fade_margin_db} dB</td>
                                  <td className="px-3 py-2 font-num">{r.budget.est_mbps} Mbps</td>
                                  <td className="px-3 py-2 font-num">${r.pairPrice || '—'}</td>
                                  <td className="px-3 py-2 text-end">
                                    <StatusText tone={r.meetsTarget ? 'ok' : 'warn'}>
                                      {i === 0 ? t(lang, 'الأفضل توازناً', 'Best Fit') : r.meetsTarget ? t(lang, 'مناسب', 'Good') : t(lang, 'أقل من الهدف', 'Below target')}
                                    </StatusText>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <button type="button" onClick={() => onNavigate('wireless')} className={btnSecondary}>
                          <Cpu className="w-4 h-4" />
                          {t(lang, 'فحص التداخل واختيار القنوات الأنظف', 'Interference & Channel Optimizer')}
                        </button>
                      </div>
                    )}

                    {activeProject.current_step === 4 && (
                      <div className="space-y-3">
                        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs text-slate-600 dark:text-slate-300">
                          {t(
                            lang,
                            'سيناريو الموزّع: يستقبل برج الموزع الحزمة من البرج الرئيسي ويعيد بثّها عبر سيكتورات 120°/90°/45°. استخدم أداة (هل يلقط؟) للتحقق من قدرة أي مشترك أو كاميرا على الالتقاط.',
                            'Reseller flow: remote tower receives backhaul and rebroadcasts via sectors. Use the feasibility checker to match any subscriber or camera.'
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => onNavigate('wireless')} className={btnPrimary}>
                            <Users className="w-4 h-4" />
                            {t(lang, 'فتح مدير السيكتورات وفحص المشتركين', 'Open Sectors & Feasibility Check')}
                          </button>
                          <button type="button" onClick={() => onNavigate('map')} className={btnSecondary}>
                            <Layers className="w-4 h-4" />
                            {t(lang, 'معاينة مراوح السيكتورات على الخريطة', 'View Sector Wedges on Map')}
                          </button>
                        </div>
                      </div>
                    )}

                    {activeProject.current_step === 5 && (
                      <div className="flex flex-wrap gap-2">
                        {(pTowersExact.length ? pTowersExact : state.towers.slice(0, 2)).map((tw) => (
                          <button key={tw.id} type="button" onClick={() => onOpenRack3D(tw.id)} className={btnSecondary}>
                            <Server className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                            {t(lang, `فتح راك 3D: ${tw.name}`, `3D Rack: ${tw.name}`)}
                          </button>
                        ))}
                        <button type="button" onClick={() => onNavigate('wireless')} className={btnSecondary}>
                          <ShieldCheck className="w-4 h-4" />
                          {t(lang, 'مخطط VLAN / CIDR والتأريض', 'VLAN / CIDR & Grounding Kits')}
                        </button>
                      </div>
                    )}

                    {activeProject.current_step === 6 && (
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => onOpenAim(pTowersExact[0]?.id, pTowersExact[1]?.id)} className={btnPrimary}>
                          <Compass className="w-4 h-4" />
                          {t(lang, 'تشغيل أداة توجيه الهوائي', 'Launch Antenna Aim Tool')}
                        </button>
                        <button type="button" onClick={() => setShowBoq(true)} className={btnSecondary}>
                          <Printer className="w-4 h-4" />
                          {t(lang, 'عرض وطباعة جدول الكميات والتقرير', 'Print BOQ & Handover Report')}
                        </button>
                      </div>
                    )}
                  </>
                )}

                {activeProject.type === 'cctv_outdoor' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-slate-500">{t(lang, 'عناصر المراقبة', 'CCTV Nodes')}</div>
                        <div className="font-num font-bold text-base mt-1">{pCctv.length}</div>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-slate-500">{t(lang, 'الكاميرات الخارجية', 'Outdoor Cameras')}</div>
                        <div className="font-num font-bold text-base mt-1">{pCctv.filter((n) => n.kind === 'camera').length}</div>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-slate-500">{t(lang, 'كبلات UTP > 100م', 'UTP > 100m')}</div>
                        <div className="font-num font-bold text-base mt-1">
                          {pCctv.filter((n) => n.uplink_media === 'utp' && (n.cable_length_m ?? 0) > 100).length}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => onNavigate('cctv')} className={btnPrimary}>
                        <Video className="w-4 h-4" />
                        {t(lang, 'إدارة الأعمدة والكاميرات ومحاكاة الأعطال', 'Manage Poles, Cameras & Fault Sim')}
                      </button>
                      <button type="button" onClick={() => onOpenCctv3D('outdoor', activeProject.id)} className={btnSecondary}>
                        <Box className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                        {t(lang, 'مشهد الشارع 3D', '3D Outdoor Site')}
                      </button>
                      <button type="button" onClick={() => onNavigate('map')} className={btnSecondary}>
                        <MapPin className="w-4 h-4" />
                        {t(lang, 'الخريطة', 'Open Map')}
                      </button>
                    </div>
                  </div>
                )}

                {activeProject.type === 'cctv_indoor' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-slate-500">{t(lang, 'أبعاد الطابق', 'Floor Dimensions')}</div>
                        <div className="font-num font-bold text-base mt-1">
                          {activeProject.floor_plan?.width_m ?? 16}m × {activeProject.floor_plan?.height_m ?? 12}m
                        </div>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-slate-500">{t(lang, 'الكاميرات الموزعة', 'Placed Cameras')}</div>
                        <div className="font-num font-bold text-base mt-1">{activeProject.floor_plan?.cameras.length ?? 0}</div>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="text-slate-500">{t(lang, 'الجدران المرسومة', 'Walls')}</div>
                        <div className="font-num font-bold text-base mt-1">{activeProject.floor_plan?.walls.length ?? 0}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => onNavigate('cctv')} className={btnPrimary}>
                        <Layers className="w-4 h-4" />
                        {t(lang, 'فتح محرر المخطط الطابقي 2D', 'Open 2D Floorplan Editor')}
                      </button>
                      <button type="button" onClick={() => onOpenCctv3D('indoor', activeProject.id)} className={btnSecondary}>
                        <Box className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                        {t(lang, 'معاينة داخلية 3D ومنظور الكاميرات', '3D Room & Camera POV')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Navigation Footer */}
                <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={activeProject.current_step <= 0}
                    onClick={() => setStep(activeProject.current_step - 1)}
                    className={btnSecondary}
                  >
                    <PrevIcon className="w-4 h-4" />
                    {t(lang, 'الخطوة السابقة', 'Previous')}
                  </button>
                  <button
                    type="button"
                    disabled={activeProject.current_step >= steps.length - 1}
                    onClick={() => setStep(activeProject.current_step + 1)}
                    className={btnPrimary}
                  >
                    {t(lang, 'الخطوة التالية', 'Next Step')}
                    <NextIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* New Project Modal */}
      <Modal
        open={showNewModal}
        onClose={() => setShowNewModal(false)}
        title={t(lang, 'إنشاء مشروع هندسي جديد', 'Create New Engineering Project')}
        subtitle={t(lang, 'اختر نوع السيناريو وسيتم تجهيز جميع الخطوات تلقائياً', 'Choose a scenario type to launch its guided engineering workflow')}
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(['wireless', 'cctv_outdoor', 'cctv_indoor'] as ProjectType[]).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setForm({ ...form, type: tp })}
                className={`p-3 rounded-lg border text-xs font-medium text-start cursor-pointer transition-colors ${
                  form.type === tp
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                {PROJECT_TYPE_LABELS[tp][lang === 'ar' ? 0 : 1]}
              </button>
            ))}
          </div>

          <Field label={t(lang, 'اسم المشروع', 'Project Name')}>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={t(lang, 'مثال: تخديم حي الروضة الغربي', 'e.g. West District Backhaul')}
              className={inputCls}
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t(lang, 'العميل / الموزّع', 'Client / Reseller')}>
              <input value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} className={inputCls} />
            </Field>
            <Field label={t(lang, 'رقم التواصل', 'Phone')}>
              <input value={form.client_phone} onChange={(e) => setForm({ ...form, client_phone: e.target.value })} className={`${inputCls} font-num`} />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t(lang, 'المنطقة / العنوان', 'Area Name')}>
              <input value={form.area_name} onChange={(e) => setForm({ ...form, area_name: e.target.value })} className={inputCls} />
            </Field>
            <Field label={t(lang, 'الإحداثيات (DD أو DMS)', 'Center Coordinates')}>
              <input value={form.coords} onChange={(e) => setForm({ ...form, coords: e.target.value })} className={`${inputCls} font-num`} />
            </Field>
          </div>

          {form.type === 'wireless' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={t(lang, 'السعة المطلوبة (Mbps)', 'Target Bandwidth (Mbps)')}>
                <input type="number" value={form.target_mbps} onChange={(e) => setForm({ ...form, target_mbps: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
              <Field label={t(lang, 'عدد المشتركين المتوقع', 'Expected Subscribers')}>
                <input type="number" value={form.expected_clients} onChange={(e) => setForm({ ...form, expected_clients: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
            </div>
          )}

          <Field label={t(lang, 'ملاحظات هندسية', 'Engineering Notes')}>
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
          </Field>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNewModal(false)} className={btnSecondary}>
              {t(lang, 'إلغاء', 'Cancel')}
            </button>
            <button type="submit" className={btnPrimary}>
              {t(lang, 'إنشاء وبدء الخطوات', 'Create & Launch')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable BOQ Modal */}
      <Modal
        open={showBoq}
        onClose={() => setShowBoq(false)}
        wide
        title={t(lang, 'جدول الكميات والتسليم (BOQ)', 'Bill of Quantities & Handover Report')}
        subtitle={activeProject?.name}
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="font-bold text-slate-900 dark:text-slate-100 text-sm">{state.settings.company_name}</div>
              <div>{state.settings.company_phone}</div>
            </div>
            <div className="text-end font-num">
              <div>{activeProject?.code}</div>
              <div>{new Date().toISOString().slice(0, 10)}</div>
            </div>
          </div>

          {boqRows.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center flex items-center justify-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              {t(lang, 'لا توجد أجهزة مرتبطة بهذا المشروع بعد.', 'No equipment assigned to this project yet.')}
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="text-start px-3 py-2">{t(lang, 'البند / الطراز', 'Item / Model')}</th>
                    <th className="text-end px-3 py-2">{t(lang, 'الكمية', 'Qty')}</th>
                    <th className="text-end px-3 py-2">{t(lang, 'سعر الوحدة', 'Unit')}</th>
                    <th className="text-end px-3 py-2">{t(lang, 'الإجمالي', 'Total')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {boqRows.map((r) => (
                    <tr key={r.modelId}>
                      <td className="px-3 py-2 font-medium">{r.label}</td>
                      <td className="px-3 py-2 text-end font-num">{r.qty}</td>
                      <td className="px-3 py-2 text-end font-num">${r.unit.toFixed(0)}</td>
                      <td className="px-3 py-2 text-end font-num font-semibold">${r.total.toFixed(0)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-950 font-bold">
                    <td className="px-3 py-2.5" colSpan={3}>{t(lang, 'الإجمالي التقديري للتجهيزات', 'Estimated Hardware Total')}</td>
                    <td className="px-3 py-2.5 text-end font-num">${boqTotal.toFixed(0)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 no-print">
            <button type="button" onClick={() => setShowBoq(false)} className={btnSecondary}>
              {t(lang, 'إغلاق', 'Close')}
            </button>
            <button type="button" onClick={() => window.print()} className={btnPrimary}>
              <Printer className="w-4 h-4" />
              {t(lang, 'طباعة / حفظ PDF', 'Print / Save PDF')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
