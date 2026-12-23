import React, { useMemo, useRef, useState } from 'react';
import {
  Database,
  Download,
  FileJson,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Building2,
  Settings,
} from 'lucide-react';
import { useApp } from '../store/useAppStore';
import { AppState, DeviceCategory } from '../types/network';
import { exportJsonBackup, exportLibraryCsv, exportTowersCsv, parseCsvRows } from '../utils/io';
import { CAT_LABELS, t } from '../utils/i18n';
import { Field, Modal, SectionHeader, StatusText, btnDanger, btnPrimary, btnSecondary, inputCls } from './ui/Common';

type LTab = 'hardware' | 'org' | 'compliance' | 'audit' | 'settings';

export const LibraryAndAdmin: React.FC = () => {
  const { state, upsertHardware, deleteHardware, updateSettings, restoreState, resetDemoData, toast } = useApp();
  const lang = state.settings.lang;
  const [tab, setTab] = useState<LTab>('hardware');
  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [reviewOnly, setReviewOnly] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const csvRef = useRef<HTMLInputElement | null>(null);

  const [hwForm, setHwForm] = useState({
    category: 'antenna' as DeviceCategory,
    brand: '',
    model: '',
    gain_dbi: 23,
    beam_deg: 10,
    tx_max_dbm: 25,
    rate_mbps: 450,
    price_usd: 99,
    notes: '',
  });

  const filteredLib = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return state.library.filter((m) => {
      if (catFilter !== 'all' && m.category !== catFilter) return false;
      if (reviewOnly && !m.review) return false;
      if (qq && !`${m.brand} ${m.model} ${m.notes ?? ''}`.toLowerCase().includes(qq)) return false;
      return true;
    });
  }, [state.library, q, catFilter, reviewOnly]);

  const handleAddHw = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hwForm.brand.trim() || !hwForm.model.trim()) return;
    upsertHardware({
      category: hwForm.category,
      brand: hwForm.brand.trim(),
      model: hwForm.model.trim(),
      gain_dbi: Number(hwForm.gain_dbi) || undefined,
      beam_deg: Number(hwForm.beam_deg) || undefined,
      tx_max_dbm: Number(hwForm.tx_max_dbm) || undefined,
      rate_mbps: Number(hwForm.rate_mbps) || undefined,
      price_usd: Number(hwForm.price_usd) || undefined,
      notes: hwForm.notes.trim(),
    });
    setShowAdd(false);
    setHwForm({ ...hwForm, brand: '', model: '', notes: '' });
    toast(t(lang, 'تمت إضافة الطراز للمكتبة', 'Model added to library'));
  };

  const handleRestoreJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppState;
        if (Array.isArray(parsed.towers) && Array.isArray(parsed.library)) {
          restoreState(parsed);
          toast(t(lang, 'تم استعادة النسخة الاحتياطية', 'Backup restored'));
        } else toast(t(lang, 'صيغة ملف غير صالحة', 'Invalid backup JSON'), 'bad');
      } catch {
        toast(t(lang, 'تعذر قراءة الملف', 'Failed to read JSON'), 'bad');
      }
    };
    reader.readAsText(f);
    e.target.value = '';
  };

  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rows = parseCsvRows(String(reader.result));
      rows.forEach((r) => {
        if (!r.brand || !r.model) return;
        upsertHardware({
          category: (r.category as DeviceCategory) || 'other',
          brand: r.brand,
          model: r.model,
          gain_dbi: r.gain_dbi ? Number(r.gain_dbi) : undefined,
          beam_deg: r.beam_deg ? Number(r.beam_deg) : undefined,
          tx_max_dbm: r.tx_max_dbm ? Number(r.tx_max_dbm) : undefined,
          rate_mbps: r.rate_mbps ? Number(r.rate_mbps) : undefined,
          price_usd: r.price_usd ? Number(r.price_usd) : undefined,
          notes: r.notes,
        });
      });
      toast(t(lang, `تم استيراد ${rows.length} سجل`, `Imported ${rows.length} rows`));
    };
    reader.readAsText(f);
    e.target.value = '';
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t(lang, 'مكتبة التجهيزات والإدارة والامتثال', 'Hardware Library, Compliance & Admin')}
        subtitle={t(
          lang,
          'مواصفات MikroTik وUbiquiti وMimosa وكاميرات المراقبة، التراخيص، سجل التدقيق، والنسخ الاحتياطي',
          'Device catalog, organizations, compliance rules, licenses, audit chain & JSON/CSV backups'
        )}
        actions={
          <button type="button" onClick={() => setShowAdd(true)} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            {t(lang, 'إضافة جهاز للمكتبة', 'Add Model')}
          </button>
        }
      />

      <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'hardware', icon: Database, ar: 'مكتبة الأجهزة', en: 'Hardware Catalog' },
          { id: 'org', icon: Building2, ar: 'الشركات والشبكات', en: 'Companies & Networks' },
          { id: 'compliance', icon: ShieldCheck, ar: 'الامتثال والتراخيص', en: 'Compliance & Licenses' },
          { id: 'audit', icon: FileJson, ar: 'سجل التدقيق', en: 'Audit Log' },
          { id: 'settings', icon: Settings, ar: 'الإعدادات والنسخ', en: 'Settings & Backup' },
        ].map((tb) => {
          const Icon = tb.icon;
          return (
            <button
              key={tb.id}
              type="button"
              onClick={() => setTab(tb.id as LTab)}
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

      {/* Hardware Library */}
      {tab === 'hardware' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[200px] max-w-xs flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t(lang, 'ابحث بالشركة أو الطراز...', 'Search brand or model...')}
                  className={`${inputCls} ps-8 text-xs`}
                />
              </div>
              <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs">
                <option value="all">{t(lang, 'كل الفئات', 'All Categories')}</option>
                {Object.entries(CAT_LABELS).map(([k, [ar, en]]) => <option key={k} value={k}>{lang === 'ar' ? ar : en}</option>)}
              </select>
              <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                <input type="checkbox" checked={reviewOnly} onChange={(e) => setReviewOnly(e.target.checked)} className="accent-sky-600" />
                <span>{t(lang, 'تحتاج مراجعة فقط', 'Needs review')}</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <input ref={csvRef} type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
              <button type="button" onClick={() => csvRef.current?.click()} className={btnSecondary}>
                <Upload className="w-3.5 h-3.5" />
                CSV
              </button>
              <button type="button" onClick={() => exportLibraryCsv(state.library as unknown as Record<string, unknown>[])} className={btnSecondary}>
                <Download className="w-3.5 h-3.5" />
                {t(lang, 'تصدير CSV', 'Export')}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'الفئة', 'Category')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'الطراز', 'Brand / Model')}</th>
                  <th className="text-start px-3.5 py-2.5">{t(lang, 'مواصفات رئيسية', 'Specs')}</th>
                  <th className="text-end px-3.5 py-2.5">{t(lang, 'السعر', 'Price')}</th>
                  <th className="text-end px-3.5 py-2.5">{t(lang, 'حذف', 'Del')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLib.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3.5 py-2.5 text-slate-500">{CAT_LABELS[m.category]?.[lang === 'ar' ? 0 : 1] ?? m.category}</td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {m.brand} {m.model}
                        {m.review && <span className="ms-2 text-[11px] font-medium text-amber-600 dark:text-amber-400">· {t(lang, 'مراجعة', 'review')}</span>}
                      </div>
                      {m.notes && <div className="text-[11px] text-slate-500">{m.notes}</div>}
                    </td>
                    <td className="px-3.5 py-2.5 font-num text-slate-600 dark:text-slate-300">
                      {[
                        m.gain_dbi ? `${m.gain_dbi} dBi` : '',
                        m.beam_deg ? `${m.beam_deg}°` : '',
                        m.tx_max_dbm ? `${m.tx_max_dbm} dBm` : '',
                        m.rate_mbps ? `${m.rate_mbps} Mbps` : '',
                        m.resolution_mp ? `${m.resolution_mp}MP` : '',
                        m.fov_h_deg ? `FOV ${m.fov_h_deg}°` : '',
                        m.channels ? `${m.channels}CH ${m.rec_type?.toUpperCase() ?? ''}` : '',
                        m.poe_out_w ? `PoE ${m.poe_out_w}W` : '',
                      ].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-end font-num">{m.price_usd ? `$${m.price_usd}` : '—'}</td>
                    <td className="px-3.5 py-2.5 text-end">
                      <button type="button" onClick={() => deleteHardware(m.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Companies & Networks */}
      {tab === 'org' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">{t(lang, 'الشركات والموزّعون', 'Companies & Resellers')}</div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.companies.map((c) => (
                <div key={c.id} className="px-4 py-3">
                  <div className="font-semibold">{c.name} <span className="font-num text-slate-400">({c.code})</span></div>
                  <div className="text-slate-500 mt-0.5">{c.kind} · {c.contact ?? '—'} · <span className="font-num">{c.phone ?? ''}</span></div>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">{t(lang, 'الشبكات ونطاقات IP', 'Networks & CIDR')}</div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.networks.map((n) => (
                <div key={n.id} className="px-4 py-3 flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{n.name}</div>
                    <div className="font-num text-slate-500 mt-0.5">VLAN base {n.vlan_base} · {n.cidr}</div>
                  </div>
                  <span className="w-4 h-4 rounded-full border border-white/50" style={{ backgroundColor: n.color }} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Compliance */}
      {tab === 'compliance' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">{t(lang, 'قواعد الطيف والتردد', 'Regulatory RF Rules')}</div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.rules.map((r) => (
                <div key={r.id} className="px-4 py-3">
                  <div className="font-semibold">{r.name}</div>
                  <div className="font-num text-slate-500 mt-0.5">
                    {r.band_min_mhz}–{r.band_max_mhz} MHz · Max TX {r.max_tx_dbm} dBm · Max EIRP {r.max_eirp_dbm} dBm
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">{t(lang, 'التراخيص والموافقات', 'Licenses & Permits')}</div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.licenses.map((l) => (
                <div key={l.id} className="px-4 py-3 flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{l.title}</div>
                    <div className="font-num text-slate-500 mt-0.5">{l.ref_no} · {l.band} · {l.expires_at}</div>
                  </div>
                  <StatusText tone={l.status === 'active' ? 'ok' : l.status === 'expiring' ? 'warn' : 'bad'}>{l.status}</StatusText>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Audit Log */}
      {tab === 'audit' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="text-start px-3.5 py-2">{t(lang, 'الوقت', 'Time')}</th>
                <th className="text-start px-3.5 py-2">{t(lang, 'العملية', 'Action')}</th>
                <th className="text-start px-3.5 py-2">{t(lang, 'الوصف', 'Summary')}</th>
                <th className="text-end px-3.5 py-2">Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.audit.map((a) => (
                <tr key={a.id}>
                  <td className="px-3.5 py-2 font-num text-slate-500">{a.timestamp.slice(0, 19).replace('T', ' ')}</td>
                  <td className="px-3.5 py-2 font-num font-semibold">{a.action}</td>
                  <td className="px-3.5 py-2">{a.summary}</td>
                  <td className="px-3.5 py-2 text-end font-num text-slate-400">{a.hash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Settings & Backup */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="text-sm font-bold">{t(lang, 'الإعدادات العامة والهندسية', 'Workspace & RF Defaults')}</h3>
            <Field label={t(lang, 'اسم الشركة للتقارير', 'Company Header Name')}>
              <input value={state.settings.company_name} onChange={(e) => updateSettings({ company_name: e.target.value })} className={inputCls} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t(lang, 'أرضية الضجيج (dBm)', 'Noise Floor')}>
                <input type="number" value={state.settings.noise_floor_dbm} onChange={(e) => updateSettings({ noise_floor_dbm: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
              <Field label={t(lang, 'الانحراف المغناطيسي (°)', 'Mag Declination')}>
                <input type="number" step={0.1} value={state.settings.magnetic_declination_deg} onChange={(e) => updateSettings({ magnetic_declination_deg: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
              <Field label={t(lang, 'معامل k (انحناء الأرض)', 'Earth k-factor')}>
                <input type="number" step={0.01} value={state.settings.k_factor} onChange={(e) => updateSettings({ k_factor: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
              <Field label={t(lang, 'عوائق افتراضية (م)', 'Default Clutter (m)')}>
                <input type="number" value={state.settings.clutter_m} onChange={(e) => updateSettings({ clutter_m: Number(e.target.value) })} className={`${inputCls} font-num`} />
              </Field>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="text-sm font-bold">{t(lang, 'النسخ الاحتياطي والاستيراد', 'Backup & Export')}</h3>
            <p className="text-xs text-slate-500">
              {t(lang, 'يتم حفظ جميع البيانات تلقائياً في المتصفح. يمكنك تصدير نسخة كاملة أو استعادتها بأي وقت.', 'All data persists locally in your browser. Export or restore a full JSON snapshot anytime.')}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => exportJsonBackup(state)} className={btnPrimary}>
                <Download className="w-4 h-4" />
                {t(lang, 'تنزيل نسخة JSON', 'Export JSON Backup')}
              </button>
              <input ref={fileRef} type="file" accept=".json" onChange={handleRestoreJson} className="hidden" />
              <button type="button" onClick={() => fileRef.current?.click()} className={btnSecondary}>
                <Upload className="w-4 h-4" />
                {t(lang, 'استعادة JSON', 'Restore JSON')}
              </button>
              <button type="button" onClick={() => exportTowersCsv(state.towers)} className={btnSecondary}>
                <Download className="w-4 h-4" />
                {t(lang, 'تصدير الأبراج CSV', 'Towers CSV')}
              </button>
            </div>
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  resetDemoData();
                  toast(t(lang, 'تمت استعادة البيانات المرجعية الافتراضية', 'Demo workspace restored'), 'info');
                }}
                className={btnDanger}
              >
                <RotateCcw className="w-4 h-4" />
                {t(lang, 'إعادة تعيين للبيانات المرجعية', 'Reset to Demo Data')}
              </button>
            </div>
          </div>
        </div>
      )}

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title={t(lang, 'إضافة جهاز جديد للمكتبة', 'Add Hardware Model')}>
        <form onSubmit={handleAddHw} className="space-y-3">
          <Field label={t(lang, 'الفئة', 'Category')}>
            <select value={hwForm.category} onChange={(e) => setHwForm({ ...hwForm, category: e.target.value as DeviceCategory })} className={inputCls}>
              {Object.entries(CAT_LABELS).map(([k, [ar, en]]) => <option key={k} value={k}>{lang === 'ar' ? ar : en}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t(lang, 'الشركة المصنعة', 'Brand')}>
              <input required value={hwForm.brand} onChange={(e) => setHwForm({ ...hwForm, brand: e.target.value })} className={inputCls} />
            </Field>
            <Field label={t(lang, 'الطراز', 'Model')}>
              <input required value={hwForm.model} onChange={(e) => setHwForm({ ...hwForm, model: e.target.value })} className={inputCls} />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Gain (dBi)"><input type="number" value={hwForm.gain_dbi} onChange={(e) => setHwForm({ ...hwForm, gain_dbi: Number(e.target.value) })} className={`${inputCls} font-num`} /></Field>
            <Field label="TX (dBm)"><input type="number" value={hwForm.tx_max_dbm} onChange={(e) => setHwForm({ ...hwForm, tx_max_dbm: Number(e.target.value) })} className={`${inputCls} font-num`} /></Field>
            <Field label="Price ($)"><input type="number" value={hwForm.price_usd} onChange={(e) => setHwForm({ ...hwForm, price_usd: Number(e.target.value) })} className={`${inputCls} font-num`} /></Field>
          </div>
          <Field label={t(lang, 'ملاحظات', 'Notes')}>
            <input value={hwForm.notes} onChange={(e) => setHwForm({ ...hwForm, notes: e.target.value })} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAdd(false)} className={btnSecondary}>{t(lang, 'إلغاء', 'Cancel')}</button>
            <button type="submit" className={btnPrimary}>{t(lang, 'حفظ', 'Save')}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
