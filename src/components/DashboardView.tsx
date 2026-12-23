import React, { useMemo } from 'react';
import {
  RadioTower,
  Link2,
  Users,
  Video,
  AlertTriangle,
  MapPin,
  Box,
  ArrowUpLeft,
  ArrowUpRight,
  Compass,
  FolderKanban,
  ShieldAlert,
  Activity,
} from 'lucide-react';
import { useApp } from '../store/useAppStore';
import { NavSection, Project } from '../types/network';
import { analyzeInterference, analyzeTopology, checkPointZones } from '../utils/rf';
import { PROJECT_STATUS_LABELS, PROJECT_TYPE_LABELS, t } from '../utils/i18n';
import { SectionHeader, StatusText, btnPrimary, btnSecondary } from './ui/Common';

interface Props {
  onNavigate: (sec: NavSection) => void;
  onOpenProject: (p: Project) => void;
  onNewProject: () => void;
  onOpenLos: (fromId?: string, toId?: string) => void;
  onOpenTower3D: (towerId: string) => void;
  onOpenAim: (fromId?: string, toId?: string) => void;
}

export const DashboardView: React.FC<Props> = ({
  onNavigate,
  onOpenProject,
  onNewProject,
  onOpenLos,
  onOpenTower3D,
  onOpenAim,
}) => {
  const { state } = useApp();
  const lang = state.settings.lang;
  const Arrow = lang === 'ar' ? ArrowUpLeft : ArrowUpRight;

  const stats = useMemo(() => {
    const topo = analyzeTopology(state.towers, state.links);
    const interference = analyzeInterference(state.links, state.towers, state.settings.noise_floor_dbm);
    const zoneViolations = state.towers.filter((tw) => checkPointZones(tw, state.zones).status === 'forbidden');
    const camsOutdoor = state.cctvNodes.filter((n) => n.kind === 'camera').length;
    const camsIndoor = state.projects.reduce((acc, p) => acc + (p.floor_plan?.cameras.length ?? 0), 0);
    const utpOver100 = state.cctvNodes.filter((n) => n.uplink_media === 'utp' && (n.cable_length_m ?? 0) > 100);
    const expiringLicenses = state.licenses.filter((l) => l.status !== 'active');

    return {
      topo,
      interference,
      zoneViolations,
      camsTotal: camsOutdoor + camsIndoor,
      camsOutdoor,
      camsIndoor,
      utpOver100,
      expiringLicenses,
      totalIssues:
        topo.spofIds.length +
        interference.filter((i) => i.severity === 'high').length +
        zoneViolations.length +
        utpOver100.length,
    };
  }, [state]);

  const kpis = [
    {
      label: t(lang, 'المشاريع النشطة', 'Active Projects'),
      value: state.projects.length,
      meta: `${state.projects.filter((p) => p.type === 'wireless').length} ${t(lang, 'لاسلكي', 'WISP')} · ${state.projects.filter((p) => p.type !== 'wireless').length} CCTV`,
      icon: FolderKanban,
      onClick: () => onNavigate('projects'),
    },
    {
      label: t(lang, 'الأبراج والأعمدة', 'Towers & Poles'),
      value: state.towers.length,
      meta: `${state.towers.filter((x) => x.status === 'active').length} ${t(lang, 'تشغيلي', 'active')} · ${state.devices.length} ${t(lang, 'جهاز', 'devices')}`,
      icon: RadioTower,
      onClick: () => onNavigate('map'),
    },
    {
      label: t(lang, 'الوصلات والمشتركين', 'Links & Clients'),
      value: `${state.links.length} / ${state.clients.length}`,
      meta: `${state.links.filter((l) => l.los_status === 'clear').length} ${t(lang, 'خط نظر واضح', 'clear LOS')}`,
      icon: Link2,
      onClick: () => onNavigate('wireless'),
    },
    {
      label: t(lang, 'منظومة الكاميرات', 'CCTV Cameras'),
      value: stats.camsTotal,
      meta: `${stats.camsOutdoor} ${t(lang, 'خارجي', 'outdoor')} · ${stats.camsIndoor} ${t(lang, 'داخلي', 'indoor')}`,
      icon: Video,
      onClick: () => onNavigate('cctv'),
    },
  ];

  const alerts: { tone: 'bad' | 'warn'; text: string; actionLabel: string; onClick: () => void }[] = [];
  stats.zoneViolations.forEach((tw) => {
    alerts.push({
      tone: 'bad',
      text: t(lang, `موقع داخل منطقة محظورة: ${tw.name}`, `Tower inside forbidden zone: ${tw.name}`),
      actionLabel: t(lang, 'فحص بالخريطة', 'Inspect on Map'),
      onClick: () => onNavigate('map'),
    });
  });
  stats.interference
    .filter((p) => p.severity === 'high')
    .slice(0, 2)
    .forEach((p) => {
      alerts.push({
        tone: 'bad',
        text: t(
          lang,
          `تداخل طيفي مرتفع (${p.inr_db} dB) بين ${p.linkA.name} و ${p.linkB.name}`,
          `High interference (${p.inr_db} dB) between ${p.linkA.name} and ${p.linkB.name}`
        ),
        actionLabel: t(lang, 'اقتراح قناة', 'Optimize Channel'),
        onClick: () => onNavigate('wireless'),
      });
    });
  stats.topo.spofIds.slice(0, 2).forEach((id) => {
    const tw = state.towers.find((x) => x.id === id);
    if (tw) {
      alerts.push({
        tone: 'warn',
        text: t(lang, `نقطة فشل مفردة (SPOF): ${tw.name}`, `Single point of failure: ${tw.name}`),
        actionLabel: t(lang, 'تحليل الطوبولوجيا', 'Topology'),
        onClick: () => onNavigate('wireless'),
      });
    }
  });
  stats.utpOver100.forEach((n) => {
    alerts.push({
      tone: 'warn',
      text: t(lang, `كبل UTP أطول من 100م (${n.cable_length_m}m): ${n.name}`, `UTP > 100m (${n.cable_length_m}m): ${n.name}`),
      actionLabel: t(lang, 'تعديل الوسيط', 'Fix Media'),
      onClick: () => onNavigate('cctv'),
    });
  });
  stats.expiringLicenses.forEach((l) => {
    alerts.push({
      tone: 'warn',
      text: t(lang, `ترخيص قرب الانتهاء: ${l.title} (${l.expires_at})`, `License expiring: ${l.title} (${l.expires_at})`),
      actionLabel: t(lang, 'الموافقات', 'Licenses'),
      onClick: () => onNavigate('library'),
    });
  });

  const mainTower = state.towers.find((tw) => tw.role === 'main') ?? state.towers[0];

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t(lang, 'لوحة القيادة الهندسية', 'Engineering Command Overview')}
        subtitle={t(
          lang,
          'إدارة مشاريع الشبكات اللاسلكية وكاميرات المراقبة خطوة بخطوة من المسح الجغرافي حتى التسليم النهائي',
          'Step-by-step control over Wireless ISP backhaul, distribution sectors, and indoor/outdoor CCTV projects'
        )}
        actions={
          <>
            <button type="button" onClick={() => onOpenLos()} className={btnSecondary}>
              <Activity className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              {t(lang, 'فحص خط النظر (LOS)', 'LOS Analyzer')}
            </button>
            <button type="button" onClick={() => onOpenAim()} className={btnSecondary}>
              <Compass className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              {t(lang, 'توجيه هوائي', 'Antenna Aim')}
            </button>
            <button type="button" onClick={onNewProject} className={btnPrimary}>
              + {t(lang, 'مشروع جديد', 'New Project')}
            </button>
          </>
        }
      />

      {/* Single-elevation KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <button
              key={k.label}
              type="button"
              onClick={k.onClick}
              className="group text-start p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-400 dark:hover:border-sky-600 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
                <span>{k.label}</span>
                <Icon className="w-4 h-4 text-slate-400 group-hover:text-sky-500 transition-colors" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2 font-num">
                {k.value}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{k.meta}</div>
            </button>
          );
        })}
      </div>

      {/* Main grid: Guided Projects + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t(lang, 'المشاريع قيد التنفيذ والتخطيط', 'Active Engineering Projects')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(lang, 'انقر لمتابعة خطوات التصميم المنهجي لكل مشروع', 'Open a project to continue its guided step-by-step workflow')}
              </p>
            </div>
            <button type="button" onClick={() => onNavigate('projects')} className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer">
              {t(lang, 'عرض الكل', 'View all')}
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {state.projects.map((p) => {
              const totalSteps = p.type === 'wireless' ? 7 : p.type === 'cctv_outdoor' ? 6 : 5;
              const doneCount = p.completed_steps.length;
              const pct = Math.min(100, Math.round((doneCount / totalSteps) * 100));
              const typeLbl = PROJECT_TYPE_LABELS[p.type]?.[lang === 'ar' ? 0 : 1] ?? p.type;
              const stLbl = PROJECT_STATUS_LABELS[p.status]?.[lang === 'ar' ? 0 : 1] ?? p.status;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenProject(p)}
                  className="w-full text-start px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-num font-medium text-slate-600 dark:text-slate-300">{p.code}</span>
                      <span>·</span>
                      <span>{typeLbl}</span>
                      <span>·</span>
                      <StatusText tone={p.status === 'active' || p.status === 'approved' ? 'ok' : p.status === 'survey' ? 'info' : 'warn'}>
                        {stLbl}
                      </StatusText>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1 truncate">
                      {p.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {p.client_name} · {p.area_name}
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <div className="w-28">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        <span>{t(lang, 'التقدم', 'Progress')}</span>
                        <span className="font-num">{doneCount}/{totalSteps}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-sky-600 dark:bg-sky-500 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <Arrow className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Engineering Findings / Alerts */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t(lang, 'تنبيهات الهندسة والامتثال', 'Engineering & Compliance Checks')}
              </h2>
            </div>
            <span className="text-xs font-num text-slate-500 dark:text-slate-400">{alerts.length}</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1 overflow-y-auto max-h-80">
            {alerts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {t(lang, 'لا توجد تعارضات أو تحذيرات حالياً.', 'No active engineering alerts.')}
              </div>
            ) : (
              alerts.map((a, idx) => (
                <div key={idx} className="px-4 py-3 flex items-start gap-2.5">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      a.tone === 'bad' ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">{a.text}</p>
                    <button
                      type="button"
                      onClick={a.onClick}
                      className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline mt-1 cursor-pointer"
                    >
                      {a.actionLabel}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Quick Scenario Launchers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('map')}
          className="flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-400 dark:hover:border-sky-600 transition-colors text-start cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t(lang, 'الخريطة التفاعلية GIS', 'Interactive GIS Map')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {t(lang, 'إحداثيات، مناطق حظر، تغطية سيكتورات', 'Coords, zones, sector wedges')}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => mainTower && onOpenTower3D(mainTower.id)}
          className="flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-400 dark:hover:border-sky-600 transition-colors text-start cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-950 flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
            <Box className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t(lang, 'عرض البرج 3D', '3D Tower Studio')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {mainTower ? mainTower.name : t(lang, 'تركيب الهوائيات والحزم', 'Mount antennas & beams')}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('wireless')}
          className="flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-400 dark:hover:border-sky-600 transition-colors text-start cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t(lang, 'هل يلقط المشترك؟', 'Subscriber Feasibility')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {t(lang, 'فحص السيكتورات والتداخل وVLAN', 'Sectors, interference & VLAN')}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('cctv')}
          className="flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-400 dark:hover:border-sky-600 transition-colors text-start cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            <Video className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t(lang, 'استوديو الكاميرات 2D/3D', 'CCTV 2D/3D Studio')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {t(lang, 'مخطط طابقي، أعمدة، NVR، UPS', 'Floorplan, poles, NVR & UPS')}
            </div>
          </div>
        </button>
      </div>
    </div>
  );
};
