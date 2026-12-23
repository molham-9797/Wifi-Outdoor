import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Compass, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { useApp } from '../store/useAppStore';
import { GeoPoint, LosResult } from '../types/network';
import {
  buildSamplePoints,
  computeLinkBudget,
  computeLos,
  fetchElevationProfile,
} from '../utils/rf';
import { t } from '../utils/i18n';
import { Field, Modal, StatusText, btnPrimary, btnSecondary, inputCls } from './ui/Common';

interface Props {
  open: boolean;
  onClose: () => void;
  initialFromId?: string;
  initialToId?: string;
  customPoints?: { a: GeoPoint; b: GeoPoint } | null;
  onOpenAim?: (fromId?: string, toId?: string) => void;
}

export const LosAnalyzerModal: React.FC<Props> = ({
  open,
  onClose,
  initialFromId,
  initialToId,
  customPoints,
  onOpenAim,
}) => {
  const { state, upsertLink, toast } = useApp();
  const lang = state.settings.lang;

  const [fromId, setFromId] = useState(initialFromId ?? state.towers[0]?.id ?? '');
  const [toId, setToId] = useState(initialToId ?? state.towers[1]?.id ?? '');
  const [heightA, setHeightA] = useState(25);
  const [heightB, setHeightB] = useState(18);
  const [freqMhz, setFreqMhz] = useState(state.settings.default_freq_mhz);
  const [bwMhz, setBwMhz] = useState(state.settings.default_bw_mhz);
  const [txDbm, setTxDbm] = useState(25);
  const [gainDb, setGainDb] = useState(25);
  const [clutterM, setClutterM] = useState(state.settings.clutter_m);
  const [loading, setLoading] = useState(false);
  const [elevs, setElevs] = useState<number[]>([]);
  const [source, setSource] = useState<'open-meteo' | 'synthetic'>('synthetic');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const f = initialFromId ?? state.towers[0]?.id ?? '';
    const to = initialToId ?? state.towers.find((x) => x.id !== f)?.id ?? '';
    setFromId(f);
    setToId(to);
    const twA = state.towers.find((x) => x.id === f);
    const twB = state.towers.find((x) => x.id === to);
    if (twA) setHeightA(twA.height_m);
    if (twB) setHeightB(twB.height_m);
  }, [open, initialFromId, initialToId, state.towers]);

  const pointA = useMemo(
    () => (customPoints ? customPoints.a : state.towers.find((x) => x.id === fromId) ?? null),
    [customPoints, state.towers, fromId]
  );
  const pointB = useMemo(
    () => (customPoints ? customPoints.b : state.towers.find((x) => x.id === toId) ?? null),
    [customPoints, state.towers, toId]
  );

  const loadTerrain = async () => {
    if (!pointA || !pointB) return;
    setLoading(true);
    const pts = buildSamplePoints(pointA, pointB, 41);
    const res = await fetchElevationProfile(pts);
    setElevs(res.elevations);
    setSource(res.source);
    setLoading(false);
  };

  useEffect(() => {
    if (open && pointA && pointB) {
      void loadTerrain();
    }
  }, [open, pointA?.lat, pointA?.lng, pointB?.lat, pointB?.lng]);

  const los: LosResult | null = useMemo(() => {
    if (!pointA || !pointB || elevs.length < 2) return null;
    return computeLos(
      pointA,
      pointB,
      heightA,
      heightB,
      freqMhz,
      elevs,
      source,
      state.settings.k_factor,
      clutterM
    );
  }, [pointA, pointB, heightA, heightB, freqMhz, elevs, source, state.settings.k_factor, clutterM]);

  const budget = useMemo(() => {
    if (!los) return null;
    return computeLinkBudget({
      distanceKm: los.distance_m / 1000,
      freqMhz,
      channelBwMhz: bwMhz,
      txDbmA: txDbm,
      gainDbiA: gainDb,
      txDbmB: txDbm,
      gainDbiB: gainDb,
      extraLossDb: 2,
      noiseFloorDbm: state.settings.noise_floor_dbm,
    });
  }, [los, freqMhz, bwMhz, txDbm, gainDb, state.settings.noise_floor_dbm]);

  // SVG chart dimensions
  const W = 760;
  const H = 260;
  const PAD = { l: 48, r: 22, t: 24, b: 32 };
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;

  const chart = useMemo(() => {
    if (!los) return null;
    const vals: number[] = [];
    los.samples.forEach((s) => {
      vals.push(s.ground_m + s.earth_bulge_m);
      vals.push(s.ground_m + s.earth_bulge_m + s.clutter_m);
      vals.push(s.los_m + s.fresnel_r_m);
      vals.push(s.los_m - s.fresnel_r_m);
    });
    const minY = Math.floor(Math.min(...vals) - 10);
    const maxY = Math.ceil(Math.max(...vals) + 12);
    const spanY = Math.max(20, maxY - minY);
    const xOf = (i: number) => PAD.l + (i / (los.samples.length - 1)) * plotW;
    const yOf = (v: number) => PAD.t + plotH - ((v - minY) / spanY) * plotH;

    const terrainPath =
      `M ${xOf(0)} ${PAD.t + plotH} ` +
      los.samples.map((s, i) => `L ${xOf(i)} ${yOf(s.ground_m + s.earth_bulge_m)}`).join(' ') +
      ` L ${xOf(los.samples.length - 1)} ${PAD.t + plotH} Z`;

    const clutterPath = los.samples
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i)} ${yOf(s.ground_m + s.earth_bulge_m + s.clutter_m)}`)
      .join(' ');

    const losPath = `M ${xOf(0)} ${yOf(los.samples[0].los_m)} L ${xOf(los.samples.length - 1)} ${yOf(los.samples[los.samples.length - 1].los_m)}`;

    const fresnelUpper = los.samples.map((s, i) => `L ${xOf(i)} ${yOf(s.los_m + s.fresnel_60_m)}`).join(' ');
    const fresnelLower = [...los.samples].reverse().map((s, i) => `L ${xOf(los.samples.length - 1 - i)} ${yOf(s.los_m - s.fresnel_60_m)}`).join(' ');
    const fresnelBand = `M ${xOf(0)} ${yOf(los.samples[0].los_m)} ${fresnelUpper} ${fresnelLower} Z`;

    let worstIdx = 1;
    let bestDiff = Infinity;
    los.samples.forEach((s, i) => {
      const diff = Math.abs(s.distance_m - los.worst_dist_m);
      if (diff < bestDiff) {
        bestDiff = diff;
        worstIdx = i;
      }
    });

    return { minY, maxY, xOf, yOf, terrainPath, clutterPath, losPath, fresnelBand, worstIdx };
  }, [los]);

  const handleSaveLink = () => {
    if (!pointA || !pointB || !los || !budget || customPoints) return;
    upsertLink({
      name: `${state.towers.find((x) => x.id === fromId)?.name ?? 'A'} ← ${state.towers.find((x) => x.id === toId)?.name ?? 'B'}`,
      from_tower_id: fromId,
      to_tower_id: toId,
      kind: 'ptp',
      freq_mhz: freqMhz,
      channel_bw_mhz: bwMhz,
      tx_dbm_a: txDbm,
      gain_dbi_a: gainDb,
      tx_dbm_b: txDbm,
      gain_dbi_b: gainDb,
      extra_loss_db: 2,
      capacity_mbps: budget.est_mbps,
      status: 'planned',
      los_status: los.status,
    });
    toast(t(lang, 'تم حفظ الوصلة مع نتيجة خط النظر', 'Link saved with LOS result'));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={t(lang, 'محلل خط النظر ومنطقة فرينل وميزانية الوصلة', 'LOS, Fresnel Zone & Link Budget Analyzer')}
      subtitle={
        los
          ? `${(los.distance_m / 1000).toFixed(2)} km · ${t(lang, 'المصدر:', 'Source:')} ${source === 'open-meteo' ? 'Open-Meteo Elevation' : t(lang, 'تضاريس تقديرية (وضع عدم اتصال)', 'Synthetic fallback')}`
          : undefined
      }
    >
      <div className="space-y-4">
        {!customPoints && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label={t(lang, 'البرج A (الإرسال)', 'Tower A')}>
              <select
                value={fromId}
                onChange={(e) => {
                  setFromId(e.target.value);
                  const tw = state.towers.find((x) => x.id === e.target.value);
                  if (tw) setHeightA(tw.height_m);
                }}
                className={inputCls}
              >
                {state.towers.map((tw) => <option key={tw.id} value={tw.id}>{tw.name}</option>)}
              </select>
            </Field>
            <Field label={t(lang, 'البرج B (الاستقبال)', 'Tower B')}>
              <select
                value={toId}
                onChange={(e) => {
                  setToId(e.target.value);
                  const tw = state.towers.find((x) => x.id === e.target.value);
                  if (tw) setHeightB(tw.height_m);
                }}
                className={inputCls}
              >
                {state.towers.map((tw) => <option key={tw.id} value={tw.id}>{tw.name}</option>)}
              </select>
            </Field>
            <Field label={t(lang, 'التردد (MHz)', 'Frequency (MHz)')}>
              <input type="number" value={freqMhz} onChange={(e) => setFreqMhz(Number(e.target.value))} className={`${inputCls} font-num`} />
            </Field>
            <Field label={t(lang, 'العرض (MHz)', 'Channel BW')}>
              <select value={bwMhz} onChange={(e) => setBwMhz(Number(e.target.value))} className={`${inputCls} font-num`}>
                {[10, 20, 40, 80].map((v) => <option key={v} value={v}>{v} MHz</option>)}
              </select>
            </Field>
          </div>
        )}

        {/* Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs">
          <div>
            <div className="flex justify-between mb-1">
              <span>{t(lang, 'ارتفاع A (م)', 'Height A (m)')}</span>
              <span className="font-num font-bold">{heightA} m</span>
            </div>
            <input type="range" min={3} max={80} value={heightA} onChange={(e) => setHeightA(Number(e.target.value))} className="w-full accent-sky-600" />
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <span>{t(lang, 'ارتفاع B (م)', 'Height B (m)')}</span>
              <span className="font-num font-bold">{heightB} m</span>
            </div>
            <input type="range" min={3} max={80} value={heightB} onChange={(e) => setHeightB(Number(e.target.value))} className="w-full accent-sky-600" />
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <span>{t(lang, 'ارتفاع العوائق (أشجار/مبانٍ)', 'Clutter (m)')}</span>
              <span className="font-num font-bold">{clutterM} m</span>
            </div>
            <input type="range" min={0} max={25} value={clutterM} onChange={(e) => setClutterM(Number(e.target.value))} className="w-full accent-sky-600" />
          </div>
        </div>

        {/* Verdict Banner */}
        {los && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-xs ${
              los.status === 'clear'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100'
                : los.status === 'marginal'
                  ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100'
                  : 'border-red-300 bg-red-50 text-red-950 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {los.status === 'clear' ? <CheckCircle2 className="w-4 h-4" /> : los.status === 'marginal' ? <AlertTriangle className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
              <span>
                {los.status === 'clear'
                  ? t(lang, 'خط نظر واضح مع فرينل ≥ 60%', 'Clear Line of Sight (Fresnel ≥ 60%)')
                  : los.status === 'marginal'
                    ? t(lang, `خط نظر حرج (فرينل ${los.worst_fresnel_pct}%)`, `Marginal Fresnel (${los.worst_fresnel_pct}%)`)
                    : t(lang, `خط نظر محجوب بعائق (${los.worst_clearance_m} م)`, `Obstructed LOS (${los.worst_clearance_m} m)`)}
              </span>
            </div>
            {(los.min_add_height_a_m > 0 || los.min_add_height_b_m > 0) && (
              <div className="font-num">
                {t(lang, 'الحل المقترح:', 'Add height:')} A +{los.min_add_height_a_m}m · B +{los.min_add_height_b_m}m · {t(lang, 'كلاهما', 'Both')} +{los.min_add_height_both_m}m
              </div>
            )}
          </div>
        )}

        {/* Elevation SVG Chart */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-2">
          {loading ? (
            <div className="h-[240px] flex items-center justify-center text-xs text-slate-500 gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" />
              {t(lang, 'جاري تحميل بيانات الارتفاع...', 'Fetching terrain elevation...')}
            </div>
          ) : chart && los ? (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" onMouseLeave={() => setHoverIdx(null)}>
              {/* Horizontal grid */}
              {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                const v = chart.minY + (chart.maxY - chart.minY) * f;
                const y = chart.yOf(v);
                return (
                  <g key={f}>
                    <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} stroke="currentColor" strokeOpacity="0.1" />
                    <text x={PAD.l - 6} y={y + 4} textAnchor="end" fontSize="10" fill="currentColor" opacity="0.55" fontFamily="IBM Plex Mono">
                      {Math.round(v)}m
                    </text>
                  </g>
                );
              })}

              {/* 60% Fresnel zone */}
              <path
                d={chart.fresnelBand}
                fill={los.status === 'clear' ? '#10b981' : los.status === 'marginal' ? '#f59e0b' : '#ef4444'}
                fillOpacity="0.22"
                stroke={los.status === 'clear' ? '#10b981' : los.status === 'marginal' ? '#f59e0b' : '#ef4444'}
                strokeOpacity="0.55"
                strokeWidth="1"
              />

              {/* Terrain + Earth bulge */}
              <path d={chart.terrainPath} fill="#64748b" fillOpacity="0.32" stroke="#475569" strokeWidth="1.5" />
              {clutterM > 0 && (
                <path d={chart.clutterPath} fill="none" stroke="#b45309" strokeWidth="1.1" strokeDasharray="3 3" />
              )}

              {/* LOS ray */}
              <path d={chart.losPath} stroke="#0284c7" strokeWidth="2.2" fill="none" />

              {/* Towers */}
              <line x1={chart.xOf(0)} y1={chart.yOf(los.samples[0].ground_m)} x2={chart.xOf(0)} y2={chart.yOf(los.samples[0].los_m)} stroke="#0284c7" strokeWidth="3" />
              <line
                x1={chart.xOf(los.samples.length - 1)}
                y1={chart.yOf(los.samples[los.samples.length - 1].ground_m)}
                x2={chart.xOf(los.samples.length - 1)}
                y2={chart.yOf(los.samples[los.samples.length - 1].los_m)}
                stroke="#0d9488"
                strokeWidth="3"
              />

              {/* Worst obstacle marker */}
              <circle
                cx={chart.xOf(chart.worstIdx)}
                cy={chart.yOf(los.samples[chart.worstIdx].ground_m + los.samples[chart.worstIdx].earth_bulge_m + los.samples[chart.worstIdx].clutter_m)}
                r="4"
                fill={los.status === 'clear' ? '#10b981' : '#dc2626'}
              />

              {/* X labels */}
              <text x={PAD.l} y={H - 10} fontSize="10" fill="currentColor" opacity="0.65" fontFamily="IBM Plex Mono">0 km (A)</text>
              <text x={W - PAD.r} y={H - 10} textAnchor="end" fontSize="10" fill="currentColor" opacity="0.65" fontFamily="IBM Plex Mono">
                {(los.distance_m / 1000).toFixed(2)} km (B)
              </text>

              {/* Hover targets */}
              {los.samples.map((s, i) => (
                <rect
                  key={i}
                  x={chart.xOf(i) - plotW / los.samples.length / 2}
                  y={PAD.t}
                  width={plotW / los.samples.length}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(i)}
                />
              ))}
              {hoverIdx !== null && los.samples[hoverIdx] && (
                <g>
                  <line x1={chart.xOf(hoverIdx)} x2={chart.xOf(hoverIdx)} y1={PAD.t} y2={PAD.t + plotH} stroke="#0284c7" strokeDasharray="3 3" strokeOpacity="0.6" />
                  <text x={Math.min(W - 140, chart.xOf(hoverIdx) + 8)} y={PAD.t + 14} fontSize="10" fill="currentColor" fontFamily="IBM Plex Mono">
                    {(los.samples[hoverIdx].distance_m / 1000).toFixed(2)}km | {Math.round(los.samples[hoverIdx].ground_m)}m | clr {Math.round(los.samples[hoverIdx].clearance_m)}m
                  </text>
                </g>
              )}
            </svg>
          ) : null}
        </div>

        {/* Link Budget Grid */}
        {budget && los && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">{t(lang, 'المسافة', 'Distance')}</div>
              <div className="font-num font-bold mt-0.5">{budget.distance_km.toFixed(2)} km</div>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">{t(lang, 'السمت A→B', 'Bearing A→B')}</div>
              <div className="font-num font-bold mt-0.5">{los.bearing_ab_deg.toFixed(1)}°</div>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">{t(lang, 'الميل (Tilt)', 'Downtilt')}</div>
              <div className="font-num font-bold mt-0.5">{los.downtilt_ab_deg}°</div>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">FSPL</div>
              <div className="font-num font-bold mt-0.5">{budget.fspl_db} dB</div>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">{t(lang, 'الإشارة RSSI', 'Est. RSSI')}</div>
              <div className="font-num font-bold mt-0.5">{budget.avg_rx_dbm} dBm</div>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">{t(lang, 'السعة / الخبو', 'Throughput / FM')}</div>
              <div className="font-num font-bold mt-0.5">{budget.est_mbps} Mbps · <StatusText tone={budget.quality === 'excellent' || budget.quality === 'good' ? 'ok' : budget.quality === 'marginal' ? 'warn' : 'bad'}>{budget.fade_margin_db}dB</StatusText></div>
            </div>
          </div>
        )}

        {/* Radio tweak */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-slate-500">TX dBm</span>
              <input type="number" value={txDbm} onChange={(e) => setTxDbm(Number(e.target.value))} className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-transparent px-1.5 py-0.5 font-num" />
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-slate-500">Gain dBi</span>
              <input type="number" value={gainDb} onChange={(e) => setGainDb(Number(e.target.value))} className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-transparent px-1.5 py-0.5 font-num" />
            </label>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={loadTerrain} className={btnSecondary}>
              <RefreshCw className="w-3.5 h-3.5" />
              {t(lang, 'تحديث الارتفاعات', 'Refresh')}
            </button>
            {!customPoints && onOpenAim && (
              <button type="button" onClick={() => { onClose(); onOpenAim(fromId, toId); }} className={btnSecondary}>
                <Compass className="w-3.5 h-3.5" />
                {t(lang, 'توجيه الهوائي', 'Aim Tool')}
              </button>
            )}
            {!customPoints && (
              <button type="button" onClick={handleSaveLink} className={btnPrimary}>
                {t(lang, 'حفظ كوصلة', 'Save Link')}
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
