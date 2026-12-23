import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Map,
  Radio,
  Video,
  Database,
  Sun,
  Moon,
  Languages,
  Plus,
  Search,
  Menu,
  X,
} from 'lucide-react';
import { AppProvider, useApp } from './store/useAppStore';
import { GeoPoint, NavSection, Project } from './types/network';
import { t } from './utils/i18n';
import { DashboardView } from './components/DashboardView';
import { ProjectsView } from './components/ProjectsView';
import { MapWorkspace } from './components/MapWorkspace';
import { WirelessSuite } from './components/WirelessSuite';
import { CctvSuite } from './components/CctvSuite';
import { LibraryAndAdmin } from './components/LibraryAndAdmin';
import { LosAnalyzerModal } from './components/LosAnalyzerModal';
import { AntennaAimModal } from './components/AntennaAimModal';
import { Tower3DModal } from './components/Tower3DModal';
import { Rack3DModal } from './components/Rack3DModal';
import { Cctv3DModal } from './components/Cctv3DModal';
import { Modal, ToastStack, inputCls } from './components/ui/Common';

const AppShell: React.FC = () => {
  const { state, toasts, dismissToast, updateSettings, setActiveProject } = useApp();
  const lang = state.settings.lang;

  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQ, setSearchQ] = useState('');

  // Shared engineering modals
  const [losState, setLosState] = useState<{ open: boolean; fromId?: string; toId?: string; custom?: { a: GeoPoint; b: GeoPoint } | null }>({ open: false });
  const [aimState, setAimState] = useState<{ open: boolean; fromId?: string; toId?: string }>({ open: false });
  const [tower3DId, setTower3DId] = useState<string | null>(null);
  const [rack3DId, setRack3DId] = useState<string | null>(null);
  const [cctv3D, setCctv3D] = useState<{ open: boolean; mode: 'indoor' | 'outdoor'; projectId?: string }>({ open: false, mode: 'indoor' });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const navItems: { id: NavSection; ar: string; en: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', ar: 'لوحة القيادة', en: 'Dashboard', icon: LayoutDashboard },
    { id: 'projects', ar: 'المشاريع', en: 'Projects', icon: FolderKanban },
    { id: 'map', ar: 'الخريطة', en: 'GIS Map', icon: Map },
    { id: 'wireless', ar: 'اللاسلكي', en: 'Wireless', icon: Radio },
    { id: 'cctv', ar: 'الكاميرات', en: 'CCTV', icon: Video },
    { id: 'library', ar: 'المكتبة والإدارة', en: 'Library', icon: Database },
  ];

  const handleOpenProject = (p: Project) => {
    setActiveProject(p.id);
    setSection('projects');
  };

  const openLos = (fromId?: string, toId?: string, custom?: { a: GeoPoint; b: GeoPoint }) => {
    setLosState({ open: true, fromId, toId, custom: custom ?? null });
  };

  const openAim = (fromId?: string, toId?: string) => {
    setAimState({ open: true, fromId, toId });
  };

  const qNorm = searchQ.trim().toLowerCase();
  const quickTowers = state.towers.filter((tw) => !qNorm || tw.name.toLowerCase().includes(qNorm) || (tw.code ?? '').toLowerCase().includes(qNorm)).slice(0, 5);
  const quickProjects = state.projects.filter((p) => !qNorm || p.name.toLowerCase().includes(qNorm) || p.code.toLowerCase().includes(qNorm)).slice(0, 4);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Clean Single-Row Top Header */}
      <header className="sticky top-0 z-30 h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 flex items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Toggle Menu"
          >
            {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setSection('dashboard')}
            className="flex items-center gap-2 shrink-0 cursor-pointer"
          >
            <div className="w-7 h-7 rounded-lg bg-sky-600 flex items-center justify-center text-white font-bold text-xs font-num">
              MN
            </div>
            <span className="font-bold text-sm sm:text-[15px] tracking-tight whitespace-nowrap">
              {t(lang, 'مِحور للشبكات', 'Mihwar Net')}
            </span>
          </button>

          <nav className="hidden lg:flex items-center gap-1 ms-3">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? item.ar : item.en}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="Ctrl+K"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => updateSettings({ lang: lang === 'ar' ? 'en' : 'ar' })}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title={t(lang, 'Switch to English', 'التبديل للعربية')}
          >
            <Languages className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => updateSettings({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' })}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title={t(lang, 'تبديل المظهر', 'Toggle Theme')}
          >
            {state.settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setSection('projects');
              setShowNewProject(true);
            }}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t(lang, 'مشروع جديد', 'New Project')}</span>
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 py-2 grid grid-cols-2 gap-1.5 no-print">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileNavOpen(false);
                }}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                  active ? 'bg-sky-600 text-white' : 'text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{lang === 'ar' ? item.ar : item.en}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Content Area */}
      <main className={`flex-1 w-full mx-auto ${section === 'map' ? 'p-2 sm:p-3 max-w-full' : 'p-4 sm:p-6 max-w-7xl'}`}>
        {section === 'dashboard' && (
          <DashboardView
            onNavigate={setSection}
            onOpenProject={handleOpenProject}
            onNewProject={() => {
              setSection('projects');
              setShowNewProject(true);
            }}
            onOpenLos={openLos}
            onOpenTower3D={(id) => setTower3DId(id)}
            onOpenAim={openAim}
          />
        )}

        {section === 'projects' && (
          <ProjectsView
            onNavigate={setSection}
            onOpenLos={openLos}
            onOpenTower3D={(id) => setTower3DId(id)}
            onOpenRack3D={(id) => setRack3DId(id)}
            onOpenCctv3D={(mode, projectId) => setCctv3D({ open: true, mode, projectId })}
            onOpenAim={openAim}
            showNewModal={showNewProject}
            setShowNewModal={setShowNewProject}
          />
        )}

        {section === 'map' && (
          <MapWorkspace
            onOpenTower3D={(id) => setTower3DId(id)}
            onOpenRack3D={(id) => setRack3DId(id)}
            onOpenLos={openLos}
            onOpenAim={openAim}
          />
        )}

        {section === 'wireless' && (
          <WirelessSuite onOpenLos={openLos} onOpenAim={openAim} />
        )}

        {section === 'cctv' && (
          <CctvSuite onOpenCctv3D={(mode, projectId) => setCctv3D({ open: true, mode, projectId })} />
        )}

        {section === 'library' && <LibraryAndAdmin />}
      </main>

      {/* Quick Global Search (Ctrl+K) */}
      <Modal open={showSearch} onClose={() => setShowSearch(false)} title={t(lang, 'بحث سريع (Ctrl+K)', 'Quick Search (Ctrl+K)')}>
        <div className="space-y-3 text-xs">
          <input
            autoFocus
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder={t(lang, 'ابحث عن برج، مشروع أو جهاز...', 'Search towers, projects...')}
            className={inputCls}
          />
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-slate-400 uppercase px-1">{t(lang, 'المشاريع', 'Projects')}</div>
            {quickProjects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  handleOpenProject(p);
                  setShowSearch(false);
                }}
                className="w-full text-start px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
              >
                <span className="font-medium">{p.name}</span>
                <span className="font-num text-slate-400">{p.code}</span>
              </button>
            ))}
          </div>
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-slate-400 uppercase px-1">{t(lang, 'الأبراج والأعمدة', 'Towers & Poles')}</div>
            {quickTowers.map((tw) => (
              <button
                key={tw.id}
                type="button"
                onClick={() => {
                  setTower3DId(tw.id);
                  setShowSearch(false);
                }}
                className="w-full text-start px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
              >
                <span className="font-medium">{tw.name}</span>
                <span className="font-num text-sky-600 dark:text-sky-400">3D</span>
              </button>
            ))}
          </div>
        </div>
      </Modal>

      {/* Shared Modals */}
      <LosAnalyzerModal
        open={losState.open}
        onClose={() => setLosState({ open: false })}
        initialFromId={losState.fromId}
        initialToId={losState.toId}
        customPoints={losState.custom}
        onOpenAim={openAim}
      />

      <AntennaAimModal
        open={aimState.open}
        onClose={() => setAimState({ open: false })}
        initialFromId={aimState.fromId}
        initialToId={aimState.toId}
      />

      <Tower3DModal
        open={Boolean(tower3DId)}
        onClose={() => setTower3DId(null)}
        towerId={tower3DId}
        onOpenRack={(id) => setRack3DId(id)}
      />

      <Rack3DModal
        open={Boolean(rack3DId)}
        onClose={() => setRack3DId(null)}
        towerId={rack3DId}
      />

      <Cctv3DModal
        open={cctv3D.open}
        onClose={() => setCctv3D({ ...cctv3D, open: false })}
        mode={cctv3D.mode}
        projectId={cctv3D.projectId}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
