import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Compass } from 'lucide-react';
import { useApp } from '../store/useAppStore';
import { angleDiffDeg, bearingDeg, haversineM, wrap360 } from '../utils/rf';
import { t } from '../utils/i18n';
import { Field, Modal, btnPrimary, btnSecondary, inputCls } from './ui/Common';

interface Props {
  open: boolean;
  onClose: () => void;
  initialFromId?: string;
  initialToId?: string;
}

export const AntennaAimModal: React.FC<Props> = ({ open, onClose, initialFromId, initialToId }) => {
  const { state, addMeasurement, toast } = useApp();
  const lang = state.settings.lang;

  const [fromId, setFromId] = useState(initialFromId ?? state.towers[0]?.id ?? '');
  const [toId, setToId] = useState(initialToId ?? state.towers[1]?.id ?? '');
  const [currentHeading, setCurrentHeading] = useState(250);
  const [currentPitch, setCurrentPitch] = useState(-2);
  const [declination, setDeclination] = useState(state.settings.magnetic_declination_deg);
  const [rssi, setRssi] = useState(-56);
  const [noise, setNoise] = useState(-94);
  const [notes, setNotes] = useState('');

  const twA = state.towers.find((x) => x.id === fromId) ?? state.towers[0];
  const twB = state.towers.find((x) => x.id === toId) ?? state.towers[1];

  const aim = useMemo(() => {
    if (!twA || !twB) return null;
    const distM = haversineM(twA, twB);
    const trueBearing = bearingDeg(twA, twB);
    const magBearing = wrap360(trueBearing - declination);
    const elevA = (twA.ground_elev_m ?? 700) + twA.height_m;
    const elevB = (twB.ground_elev_m ?? 700) + twB.height_m;
    const targetPitch = (Math.atan2(elevB - elevA, Math.max(1, distM)) * 180) / Math.PI;
    const diffAz = angleDiffDeg(currentHeading, magBearing);
    const signedAz = ((magBearing - currentHeading + 540) % 360) - 180;
    const diffPitch = targetPitch - currentPitch;
    const locked = diffAz <= 3 && Math.abs(diffPitch) <= 1.5;
    return { distM, trueBearing, magBearing, targetPitch, diffAz, signedAz, diffPitch, locked };
  }, [twA, twB, declination, currentHeading, currentPitch]);

  const swapSides = () => {
    const tmp = fromId;
    setFromId(toId);
    setToId(tmp);
  };

  const handleLogRssi = () => {
    const lk = state.links.find(
      (l) =>
        (l.from_tower_id === fromId && l.to_tower_id === toId) ||
        (l.from_tower_id === toId && l.to_tower_id === fromId)
    );
    if (!lk) {
      toast(t(lang, 'لا توجد وصلة محفوظة بين البرجين — أنشئها أولاً', 'No saved link between these towers'), 'warn');
      return;
    }
    addMeasurement({
      link_id: lk.id,
      timestamp: new Date().toISOString(),
      rssi_a_dbm: rssi,
      rssi_b_dbm: rssi - 1,
      noise_floor_dbm: noise,
      snr_db: rssi - noise,
      throughput_dl_mbps: Math.max(10, Math.round((rssi - noise) * 9)),
      throughput_ul_mbps: Math.max(10, Math.round((rssi - noise) * 8)),
      ccq_pct: aim?.locked ? 98 : 88,
      notes: notes || t(lang, 'قياس من أداة التوجيه الميدانية', 'Logged from aiming guide'),
    });
    toast(t(lang, 'تم تسجيل قياس الإشارة بنجاح', 'RSSI measurement logged'));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={t(lang, 'دليل توجيه الهوائي الميداني (Compass & Elevation)', 'Field Antenna Aiming Guide')}
      subtitle={t(lang, 'يدعم البوصلة اليدوية/المغناطيسية، تصحيح الانحراف المغناطيسي، التبديل بين الطرفين A/B وتسجيل RSSI', 'True vs magnetic bearing, pitch tilt, A/B swap & RSSI logging')}
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-3">
          <div className="flex items-end gap-2">
            <Field label={t(lang, 'أنت واقف عند (A)', 'Standing at (A)')} className="flex-1">
              <select value={fromId} onChange={(e) => setFromId(e.target.value)} className={inputCls}>
                {state.towers.map((tw) => <option key={tw.id} value={tw.id}>{tw.name}</option>)}
              </select>
            </Field>
            <button type="button" onClick={swapSides} className={`${btnSecondary} mb-0.5`} title={t(lang, 'تبديل A/B', 'Swap A/B')}>
              <ArrowLeftRight className="w-4 h-4" />
            </button>
            <Field label={t(lang, 'الهدف المقابل (B)', 'Target (B)')} className="flex-1">
              <select value={toId} onChange={(e) => setToId(e.target.value)} className={inputCls}>
                {state.towers.map((tw) => <option key={tw.id} value={tw.id}>{tw.name}</option>)}
              </select>
            </Field>
          </div>

          {aim && (
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">{t(lang, 'السمت الحقيقي', 'True Azimuth')}</div>
                <div className="font-num font-bold text-sm mt-0.5">{aim.trueBearing.toFixed(1)}°</div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">{t(lang, 'البوصلة المغناطيسية', 'Mag Bearing')}</div>
                <div className="font-num font-bold text-sm mt-0.5 text-sky-600 dark:text-sky-400">{aim.magBearing.toFixed(1)}°</div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">{t(lang, 'زاوية الميل', 'Target Tilt')}</div>
                <div className="font-num font-bold text-sm mt-0.5">{aim.targetPitch.toFixed(1)}°</div>
              </div>
            </div>
          )}

          <div className="space-y-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span>{t(lang, 'اتجاه الطبق الحالي (°)', 'Current Dish Heading')}</span>
                <span className="font-num font-bold">{currentHeading}°</span>
              </div>
              <input type="range" min={0} max={359} value={currentHeading} onChange={(e) => setCurrentHeading(Number(e.target.value))} className="w-full accent-sky-600" />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span>{t(lang, 'الميل العمودي الحالي (°)', 'Current Pitch')}</span>
                <span className="font-num font-bold">{currentPitch.toFixed(1)}°</span>
              </div>
              <input type="range" min={-20} max={20} step={0.5} value={currentPitch} onChange={(e) => setCurrentPitch(Number(e.target.value))} className="w-full accent-sky-600" />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span>{t(lang, 'الانحراف المغناطيسي (°)', 'Magnetic Declination')}</span>
                <span className="font-num font-bold">{declination}°</span>
              </div>
              <input type="range" min={-15} max={15} step={0.1} value={declination} onChange={(e) => setDeclination(Number(e.target.value))} className="w-full accent-slate-500" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Field label="RSSI (dBm)">
              <input type="number" value={rssi} onChange={(e) => setRssi(Number(e.target.value))} className={`${inputCls} font-num`} />
            </Field>
            <Field label={t(lang, 'أرضية الضجيج (dBm)', 'Noise Floor')}>
              <input type="number" value={noise} onChange={(e) => setNoise(Number(e.target.value))} className={`${inputCls} font-num`} />
            </Field>
          </div>
          <Field label={t(lang, 'ملاحظة القياس', 'Notes')}>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
          </Field>
          <button type="button" onClick={handleLogRssi} className={`${btnPrimary} w-full`}>
            {t(lang, 'تسجيل قراءة الإشارة RSSI', 'Log RSSI Measurement')}
          </button>
        </div>

        {/* Visual Compass Dial */}
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-white p-6 space-y-4">
          {aim && (
            <>
              <div className="text-xs font-medium flex items-center gap-2">
                {aim.locked ? (
                  <span className="text-emerald-400 flex items-center gap-1.5 font-bold">
                    <CheckCircle2 className="w-4 h-4" />
                    {t(lang, 'تم القفل على الهدف — اربط البراغي الآن', 'Target Locked — Tighten Mount')}
                  </span>
                ) : (
                  <span className="text-amber-300 flex items-center gap-1.5">
                    <Compass className="w-4 h-4" />
                    {aim.signedAz > 0
                      ? t(lang, `لف يميناً ${Math.abs(aim.signedAz).toFixed(1)}°`, `Turn RIGHT ${Math.abs(aim.signedAz).toFixed(1)}°`)
                      : t(lang, `لف يساراً ${Math.abs(aim.signedAz).toFixed(1)}°`, `Turn LEFT ${Math.abs(aim.signedAz).toFixed(1)}°`)}
                  </span>
                )}
              </div>

              <svg viewBox="0 0 240 240" className="w-56 h-56">
                <circle cx="120" cy="120" r="102" fill="none" stroke="#334155" strokeWidth="2" />
                <circle cx="120" cy="120" r="76" fill="none" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 4" />
                <text x="120" y="14" textAnchor="middle" fill="#94a3b8" fontSize="11" fontFamily="IBM Plex Mono">N</text>
                <text x="228" y="124" textAnchor="middle" fill="#94a3b8" fontSize="11" fontFamily="IBM Plex Mono">E</text>
                <text x="120" y="236" textAnchor="middle" fill="#94a3b8" fontSize="11" fontFamily="IBM Plex Mono">S</text>
                <text x="12" y="124" textAnchor="middle" fill="#94a3b8" fontSize="11" fontFamily="IBM Plex Mono">W</text>

                {/* Target Bearing Arrow */}
                <g transform={`rotate(${aim.magBearing} 120 120)`}>
                  <line x1="120" y1="120" x2="120" y2="28" stroke="#10b981" strokeWidth="3" strokeDasharray="5 4" />
                  <circle cx="120" cy="28" r="6" fill="#10b981" />
                </g>

                {/* Current Dish Heading */}
                <g transform={`rotate(${currentHeading} 120 120)`}>
                  <polygon points="120,34 112,118 128,118" fill={aim.locked ? '#10b981' : '#38bdf8'} fillOpacity="0.88" />
                </g>
                <circle cx="120" cy="120" r="6" fill="#f8fafc" />
              </svg>

              <div className="flex items-center gap-6 text-xs font-num text-slate-300">
                <span>ΔAz: {aim.diffAz.toFixed(1)}°</span>
                <span>ΔTilt: {aim.diffPitch.toFixed(1)}°</span>
                <span>Dist: {(aim.distM / 1000).toFixed(2)} km</span>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
};
