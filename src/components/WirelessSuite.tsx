import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Compass,
  Plus,
  Radio,
  ShieldCheck,
  Trash2,
  Users,
  Network,
  Zap,
} from 'lucide-react';
import { useApp } from '../store/useAppStore';
import {
  analyzeInterference,
  analyzeTopology,
  angleDiffDeg,
  bearingDeg,
  cidrsOverlap,
  computeLinkBudget,
  formatCoord,
  haversineM,
  parseCoords,
  suggestChannels,
} from '../utils/rf';
import { t } from '../utils/i18n';
import { Field, Modal, SectionHeader, StatusText, btnPrimary, btnSecondary, inputCls } from './ui/Common';

interface Props {
  onOpenLos: (fromId?: string, toId?: string) => void;
  onOpenAim: (fromId?: string, toId?: string) => void;
}

type WTab = 'feasibility' | 'sectors' | 'interference' | 'kits' | 'topology';

export const WirelessSuite: React.FC<Props> = ({ onOpenLos, onOpenAim }) => {
  const { state, upsertClient, deleteClient, upsertLink, toast } = useApp();
  const lang = state.settings.lang;
  const [tab, setTab] = useState<WTab>('feasibility');

  // Feasibility ("هل يلقط؟")
  const [checkCoords, setCheckCoords] = useState('33.5260, 36.2150');
  const [checkHeight, setCheckHeight] = useState(10);
  const [checkCpeGain, setCheckCpeGain] = useState(23);
  const [showAddClient, setShowAddClient] = useState(false);
  const [newCl, setNewCl] = useState({ name: '', coords: '33.5260, 36.2150', package_mbps: 25, mount_height_m: 10 });

  const sectors = useMemo(
    () => state.devices.filter((d) => d.category === 'sector' || d.category === 'ap'),
    [state.devices]
  );

  const feasibilityResults = useMemo(() => {
    const pt = parseCoords(checkCoords);
    if (!pt) return [];
    const tMap = new Map(state.towers.map((tw) => [tw.id, tw]));
    return sectors
      .map((sec) => {
        const tw = tMap.get(sec.tower_id);
        if (!tw) return null;
        const distM = haversineM(tw, pt);
        const br = bearingDeg(tw, pt);
        const beam = sec.beam_deg ?? 120;
        const angleOff = angleDiffDeg(br, sec.azimuth_deg);
        const inBeam = beam >= 355 || angleOff <= beam / 2;
        const inRange = distM <= (sec.max_range_km ?? 4) * 1000;
        const budget = computeLinkBudget({
          distanceKm: distM / 1000,
          freqMhz: sec.freq_mhz ?? 5500,
          channelBwMhz: sec.channel_bw_mhz ?? 20,
          txDbmA: sec.tx_dbm ?? 24,
          gainDbiA: sec.gain_dbi ?? 15,
          txDbmB: 23,
          gainDbiB: checkCpeGain,
          extraLossDb: 2 + (inBeam ? 0 : Math.min(18, (angleOff - beam / 2) * 0.4)),
          noiseFloorDbm: state.settings.noise_floor_dbm,
        });
        const verdict =
          inBeam && inRange && budget.avg_rx_dbm >= -68
            ? 'great'
            : inBeam && budget.avg_rx_dbm >= -76
              ? 'ok'
              : 'poor';
        return { sec, tw, distM, br, angleOff, inBeam, inRange, budget, verdict };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.budget.avg_rx_dbm - a.budget.avg_rx_dbm);
  }, [checkCoords, checkCpeGain, sectors, state.towers, state.settings.noise_floor_dbm]);

  const interference = useMemo(
    () => analyzeInterference(state.links, state.towers, state.settings.noise_floor_dbm),
    [state.links, state.towers, state.settings.noise_floor_dbm]
  );

  const topo = useMemo(() => analyzeTopology(state.towers, state.links), [state.towers, state.links]);

  const vlanConflicts = useMemo(() => {
    const conflicts: string[] = [];
    for (let i = 0; i < state.kits.length; i++) {
      for (let j = i + 1; j < state.kits.length; j++) {
        const a = state.kits[i];
        const b = state.kits[j];
        if (a.vlan_id === b.vlan_id) {
          conflicts.push(t(lang, `تعارض VLAN ${a.vlan_id} بين تجهيزين`, `Duplicate VLAN ${a.vlan_id}`));
        }
        if (cidrsOverlap(a.subnet_cidr, b.subnet_cidr)) {
          conflicts.push(t(lang, `تداخل CIDR بين ${a.subnet_cidr} و ${b.subnet_cidr}`, `Overlapping CIDR: ${a.subnet_cidr} / ${b.subnet_cidr}`));
        }
      }
    }
    return conflicts;
  }, [state.kits, lang]);

  const handleAddClient = (e: React.FormEvent) => {
    e.preventDefault();
    const pt = parseCoords(newCl.coords);
    if (!pt || !newCl.name.trim()) return;
    upsertClient({
      name: newCl.name.trim(),
      lat: pt.lat,
      lng: pt.lng,
      mount_height_m: Number(newCl.mount_height_m) || 10,
      kind: 'subscriber',
      package_mbps: Number(newCl.package_mbps) || 20,
      status: 'survey',
    });
    setShowAddClient(false);
    setNewCl({ name: '', coords: checkCoords, package_mbps: 25, mount_height_m: 10 });
    toast(t(lang, 'تمت إضافة المشترك', 'Subscriber added'));
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t(lang, 'هندسة الشبكات اللاسلكية (WISP)', 'Wireless ISP Engineering Suite')}
        subtitle={t(
          lang,
          'فحص التقاط المشتركين، إدارة السيكتورات، تحليل التداخل واقتراح القنوات، خطط VLAN/CIDR، والطوبولوجيا',
          'Subscriber feasibility, sector planning, interference & channel optimizer, VLAN/CIDR & topology'
        )}
        actions={
          <button type="button" onClick={() => setShowAddClient(true)} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            {t(lang, 'مشترك جديد', 'Add Subscriber')}
          </button>
        }
      />

      {/* Segmented Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'feasibility', icon: Radio, ar: 'هل يلقط المشترك؟', en: 'Feasibility Check' },
          { id: 'sectors', icon: Users, ar: 'السيكتورات والمشتركون', en: 'Sectors & Clients' },
          { id: 'interference', icon: Zap, ar: 'التداخل والقنوات', en: 'Interference' },
          { id: 'kits', icon: ShieldCheck, ar: 'تجهيز العميل وVLAN', en: 'Kits & VLAN' },
          { id: 'topology', icon: Network, ar: 'الطوبولوجيا وSPOF', en: 'Topology' },
        ].map((tb) => {
          const Icon = tb.icon;
          const active = tab === tb.id;
          return (
            <button
              key={tb.id}
              type="button"
              onClick={() => setTab(tb.id as WTab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {lang === 'ar' ? tb.ar : tb.en}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Feasibility */}
      {tab === 'feasibility' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <Field label={t(lang, 'إحداثيات المشترك أو الكاميرا', 'Target Coordinates')} className="sm:col-span-2">
              <input value={checkCoords} onChange={(e) => setCheckCoords(e.target.value)} className={`${inputCls} font-num`} />
            </Field>
            <Field label={t(lang, 'ارتفاع التثبيت (م)', 'Mount Height (m)')}>
              <input type="number" value={checkHeight} onChange={(e) => setCheckHeight(Number(e.target.value))} className={`${inputCls} font-num`} />
            </Field>
            <Field label={t(lang, 'كسب مستقبل CPE (dBi)', 'CPE Gain (dBi)')}>
              <input type="number" value={checkCpeGain} onChange={(e) => setCheckCpeGain(Number(e.target.value))} className={`${inputCls} font-num`} />
            </Field>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'البرج / السيكتور', 'Tower / Sector')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'المسافة', 'Distance')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'زاوية الحزمة', 'Beam Match')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'الإشارة المتوقعة', 'Est. RSSI')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'السعة', 'Throughput')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'القرار', 'Verdict')}</th>
                  <th className="text-end px-3.5 py-2.5">{t(lang, 'أدوات', 'Tools')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {feasibilityResults.map((r) => (
                  <tr key={r.sec.id}>
                    <td className="px-3.5 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{r.tw.name}</div>
                      <div className="text-[11px] text-slate-500">{r.sec.name} · <span className="font-num">{r.sec.freq_mhz} MHz</span></div>
                    </td>
                    <td className="px-3.5 py-2.5 font-num">{(r.distM / 1000).toFixed(2)} km</td>
                    <td className="px-3.5 py-2.5">
                      <StatusText tone={r.inBeam ? 'ok' : 'bad'}>
                        {r.inBeam ? t(lang, 'ضمن الحزمة', 'Inside Beam') : t(lang, `خارج (${Math.round(r.angleOff)}°)`, `Outside (${Math.round(r.angleOff)}°)`)}
                      </StatusText>
                    </td>
                    <td className="px-3.5 py-2.5 font-num font-semibold">{r.budget.avg_rx_dbm} dBm</td>
                    <td className="px-3.5 py-2.5 font-num">{r.budget.est_mbps} Mbps</td>
                    <td className="px-3.5 py-2.5">
                      <StatusText tone={r.verdict === 'great' ? 'ok' : r.verdict === 'ok' ? 'warn' : 'bad'}>
                        {r.verdict === 'great'
                          ? t(lang, 'ممتاز — يلقط بثبات', 'Excellent Match')
                          : r.verdict === 'ok'
                            ? t(lang, 'مقبول — افحص LOS', 'Acceptable — Check LOS')
                            : t(lang, 'ضعيف / غير مناسب', 'Weak / Out of sector')}
                      </StatusText>
                    </td>
                    <td className="px-3.5 py-2.5 text-end whitespace-nowrap">
                      <button type="button" onClick={() => onOpenLos(r.tw.id)} className="text-sky-600 dark:text-sky-400 hover:underline font-medium me-2 cursor-pointer">
                        LOS
                      </button>
                      <button type="button" onClick={() => onOpenAim(r.tw.id)} className="text-teal-600 dark:text-teal-400 hover:underline font-medium cursor-pointer">
                        <Compass className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Sectors & Subscribers */}
      {tab === 'sectors' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
              {t(lang, 'السيكتورات الفعالة', 'Active Sectors')} ({sectors.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sectors.map((s) => {
                const tw = state.towers.find((x) => x.id === s.tower_id);
                const connected = state.clients.filter((c) => c.assigned_sector_id === s.id).length;
                return (
                  <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold">{s.name} · <span className="text-slate-500 font-normal">{tw?.name}</span></div>
                      <div className="font-num text-slate-500 mt-0.5">
                        {s.freq_mhz} MHz · {s.channel_bw_mhz ?? 20}MHz · Az {s.azimuth_deg}° · {s.beam_deg ?? 120}° · {s.max_range_km ?? 3}km
                      </div>
                    </div>
                    <div className="font-num text-slate-600 dark:text-slate-300 shrink-0">
                      {connected} {t(lang, 'مشترك', 'clients')}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
              {t(lang, 'قائمة المشتركين CPE', 'Subscribers & CPEs')} ({state.clients.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.clients.map((c) => {
                const tw = state.towers.find((x) => x.id === c.assigned_tower_id);
                return (
                  <div key={c.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{c.name}</div>
                      <div className="text-slate-500 mt-0.5 font-num">
                        {c.package_mbps} Mbps · {c.ip ?? '—'} · VLAN {c.vlan ?? '—'} · {tw?.name ?? formatCoord(c.lat)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusText tone={c.status === 'connected' ? 'ok' : c.status === 'blocked' ? 'bad' : 'warn'}>
                        {c.status}
                      </StatusText>
                      <button
                        type="button"
                        onClick={() => { deleteClient(c.id); toast(t(lang, 'تم حذف المشترك', 'Deleted'), 'warn'); }}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Interference & Channel Optimizer */}
      {tab === 'interference' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-semibold">{t(lang, 'تداخلات القنوات المكتشفة (INR / ACIR)', 'Detected RF Interference Pairs')}</span>
              <span className="font-num text-xs text-slate-500">{interference.length}</span>
            </div>
            {interference.length === 0 ? (
              <div className="p-6 text-center text-xs text-emerald-700 dark:text-emerald-400 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                {t(lang, 'ممتاز! لا يوجد تداخل طيفي مؤثر بين الوصلات الحالية.', 'No significant spectral interference detected.')}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {interference.map((p, idx) => (
                  <div key={idx} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold flex items-center gap-2">
                        <AlertTriangle className={`w-4 h-4 ${p.severity === 'high' ? 'text-red-600' : 'text-amber-600'}`} />
                        <span>{p.linkA.name}</span>
                        <span className="text-slate-400">↔</span>
                        <span>{p.linkB.name}</span>
                      </div>
                      <div className="text-slate-500 mt-1 font-num">
                        {p.linkA.freq_mhz}/{p.linkB.freq_mhz} MHz · overlap {Math.round(p.overlap * 100)}% · dist {p.distance_m}m · INR {p.inr_db} dB
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const best = suggestChannels(p.linkB, state.links)[0];
                        if (best) {
                          upsertLink({ ...p.linkB, freq_mhz: best.freq_mhz });
                          toast(t(lang, `تم نقل ${p.linkB.name} إلى القناة ${best.freq_mhz} MHz`, `Moved to ${best.freq_mhz} MHz`));
                        }
                      }}
                      className={btnSecondary}
                    >
                      {t(lang, 'تحسين القناة تلقائياً', 'Auto-Assign Clean Channel')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* RSSI Log History */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
              {t(lang, 'سجل قياسات الإشارة (RSSI / SNR)', 'AirLink RSSI Measurements')}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="text-start px-3.5 py-2">{t(lang, 'الوصلة', 'Link')}</th>
                    <th className="text-start px-3.5 py-2">RSSI A/B</th>
                    <th className="text-start px-3.5 py-2">SNR</th>
                    <th className="text-start px-3.5 py-2">DL / UL</th>
                    <th className="text-start px-3.5 py-2">CCQ</th>
                    <th className="text-start px-3.5 py-2">{t(lang, 'ملاحظة', 'Notes')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {state.measurements.map((m) => {
                    const lk = state.links.find((l) => l.id === m.link_id);
                    return (
                      <tr key={m.id}>
                        <td className="px-3.5 py-2 font-medium">{lk?.name ?? m.link_id}</td>
                        <td className="px-3.5 py-2 font-num">{m.rssi_a_dbm} / {m.rssi_b_dbm} dBm</td>
                        <td className="px-3.5 py-2 font-num">{m.snr_db} dB</td>
                        <td className="px-3.5 py-2 font-num">{m.throughput_dl_mbps} / {m.throughput_ul_mbps} Mbps</td>
                        <td className="px-3.5 py-2 font-num">{m.ccq_pct}%</td>
                        <td className="px-3.5 py-2 text-slate-500">{m.notes ?? '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Client Kits & VLAN */}
      {tab === 'kits' && (
        <div className="space-y-4">
          {vlanConflicts.length > 0 && (
            <div className="p-3 rounded-lg border border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200 text-xs">
              {vlanConflicts.join(' · ')}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {state.kits.map((k) => {
              const cl = state.clients.find((c) => c.id === k.client_id);
              return (
                <div key={k.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm">{cl?.name ?? k.client_id}</span>
                    <span className="font-num text-sky-600 dark:text-sky-400 font-semibold">VLAN {k.vlan_id}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 font-num text-slate-600 dark:text-slate-300">
                    <div>CIDR: {k.subnet_cidr}</div>
                    <div>GW: {k.gateway_ip}</div>
                    <div>CPE: {k.cpe_ip}</div>
                    <div>PoE: {k.poe_w}W · {k.cable_length_m}m</div>
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-3 text-[11px]">
                    <StatusText tone={k.grounding ? 'ok' : 'bad'}>{t(lang, 'التأريض', 'Ground')}: {k.grounding ? 'OK' : 'Missing'}</StatusText>
                    <StatusText tone={k.surge_protector ? 'ok' : 'warn'}>{t(lang, 'حماية صواعق', 'Surge')}: {k.surge_protector ? 'OK' : 'No'}</StatusText>
                    <StatusText tone={k.ups_included ? 'ok' : 'muted'}>UPS: {k.ups_included ? 'Yes' : 'No'}</StatusText>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: Topology */}
      {tab === 'topology' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
            <div className="font-semibold text-sm flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              {t(lang, 'نقاط الفشل المفردة (SPOF)', 'Single Points of Failure')}
            </div>
            {topo.spofIds.length === 0 ? (
              <StatusText tone="ok">{t(lang, 'لا توجد نقاط حرجة', 'None detected')}</StatusText>
            ) : (
              topo.spofIds.map((id) => {
                const tw = state.towers.find((x) => x.id === id);
                return <div key={id} className="text-slate-700 dark:text-slate-300">• {tw?.name ?? id}</div>;
              })
            )}
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
            <div className="font-semibold text-sm flex items-center gap-2">
              <Activity className="w-4 h-4 text-sky-500" />
              {t(lang, 'الحلقات (Loops)', 'Network Loops')}
            </div>
            {topo.loops.length === 0 ? (
              <StatusText tone="ok">{t(lang, 'شبكة شجرية نظيفة بدون حلقات', 'Loop-free topology')}</StatusText>
            ) : (
              topo.loops.map((pair, i) => <div key={i} className="font-num">{pair.join(' ↔ ')}</div>)
            )}
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
            <div className="font-semibold text-sm flex items-center gap-2">
              <Radio className="w-4 h-4 text-red-500" />
              {t(lang, 'مواقع معزولة', 'Isolated Towers')}
            </div>
            {topo.isolatedIds.length === 0 ? (
              <StatusText tone="ok">{t(lang, 'جميع الأبراج مربوطة', 'All towers linked')}</StatusText>
            ) : (
              topo.isolatedIds.map((id) => {
                const tw = state.towers.find((x) => x.id === id);
                return <div key={id} className="text-slate-700 dark:text-slate-300">• {tw?.name ?? id}</div>;
              })
            )}
          </div>
        </div>
      )}

      <Modal open={showAddClient} onClose={() => setShowAddClient(false)} title={t(lang, 'إضافة مشترك جديد', 'Add Subscriber')}>
        <form onSubmit={handleAddClient} className="space-y-3">
          <Field label={t(lang, 'الاسم', 'Name')}>
            <input required value={newCl.name} onChange={(e) => setNewCl({ ...newCl, name: e.target.value })} className={inputCls} />
          </Field>
          <Field label={t(lang, 'الإحداثيات', 'Coordinates')}>
            <input required value={newCl.coords} onChange={(e) => setNewCl({ ...newCl, coords: e.target.value })} className={`${inputCls} font-num`} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, 'الباقة (Mbps)', 'Plan (Mbps)')}>
              <input type="number" value={newCl.package_mbps} onChange={(e) => setNewCl({ ...newCl, package_mbps: Number(e.target.value) })} className={`${inputCls} font-num`} />
            </Field>
            <Field label={t(lang, 'الارتفاع (م)', 'Height (m)')}>
              <input type="number" value={newCl.mount_height_m} onChange={(e) => setNewCl({ ...newCl, mount_height_m: Number(e.target.value) })} className={`${inputCls} font-num`} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddClient(false)} className={btnSecondary}>{t(lang, 'إلغاء', 'Cancel')}</button>
            <button type="submit" className={btnPrimary}>{t(lang, 'حفظ', 'Save')}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
