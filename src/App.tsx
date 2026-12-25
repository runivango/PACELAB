import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  FileSearch,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  Menu,
  Moon,
  Plus,
  Settings,
  Sun,
  Utensils,
  X,
} from 'lucide-react';
import type {
  AppBackupPayload,
  AthleteProfile,
  BiomarkerPanel,
  ExtractedBiomarkerDraft,
  TrainingSession,
} from './types/training';
import {
  calculateTrainingZones,
  evaluateSmartAlerts,
  formatShortDate,
} from './utils/physiology';
import { DEFAULT_ATHLETE_PROFILE, SEED_BIOMARKERS, SEED_SESSIONS } from './utils/seedData';
import {
  loadBiomarkers,
  loadProfile,
  loadSessions,
  loadTheme,
  saveBiomarkers,
  saveProfile,
  saveSessions,
  saveTheme,
} from './utils/storage';
import { DashboardView } from './components/DashboardView';
import { ZonesView } from './components/ZonesView';
import { SessionsView } from './components/SessionsView';
import { NutritionView } from './components/NutritionView';
import { BiochemistryView } from './components/BiochemistryView';
import { DocumentAnalyzerView } from './components/DocumentAnalyzerView';
import { SettingsView } from './components/SettingsView';
import { SessionFormModal, type SessionEntryMode } from './components/SessionFormModal';
import { InstagramShareModal } from './components/InstagramShareModal';

type NavTab =
  | 'dashboard'
  | 'sessions'
  | 'nutrition'
  | 'zones'
  | 'biochemistry'
  | 'documents'
  | 'settings';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Resumen', icon: LayoutDashboard },
  { id: 'sessions', label: 'Sesiones', icon: Activity },
  { id: 'nutrition', label: 'Nutrición y CHO', icon: Utensils },
  { id: 'zones', label: 'Zonas y Altitud', icon: Gauge },
  { id: 'biochemistry', label: 'Bioquímica', icon: FlaskConical },
  { id: 'documents', label: 'Documentos', icon: FileSearch },
  { id: 'settings', label: 'Configuración', icon: Settings },
];

const TAB_TITLES: Record<NavTab, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Resumen del Ciclo',
    subtitle: 'Plan semanal 01 Ene – 12 Abr, zonas piramidales, carga dual, sangre y CHO',
  },
  sessions: {
    title: 'Diario de Sesiones',
    subtitle: 'Dobles sesiones AM/PM, bloques con pausa/lactato e importación Strava',
  },
  nutrition: {
    title: 'Nutrición y Carbohidratos (CHO)',
    subtitle: 'Documenta tus geles, bebidas y tolerancia GI en fondos y sesiones específicas',
  },
  zones: {
    title: 'Zonas Fisiológicas y Altitud',
    subtitle: 'Ritmos a nivel del mar y equivalentes ajustados para Bogotá (+5%)',
  },
  biochemistry: {
    title: 'Control Bioquímico',
    subtitle: 'CK, Urea, Hemoglobina, Hematocrito, Hierro y Ferritina en altura',
  },
  documents: {
    title: 'Analizador de Documentos',
    subtitle: 'Extrae datos clave de analíticas PDF, planes Excel/Word o reportes PPTX',
  },
  settings: {
    title: 'Configuración y Respaldos',
    subtitle: 'Fechas del ciclo, metas sub-2:10, factor de altitud y copias JSON/CSV',
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [profile, setProfile] = useState<AthleteProfile>(() => loadProfile());
  const [sessions, setSessions] = useState<TrainingSession[]>(() => loadSessions());
  const [biomarkers, setBiomarkers] = useState<BiomarkerPanel[]>(() => loadBiomarkers());

  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [sessionModalMode, setSessionModalMode] = useState<SessionEntryMode>('manual_quick');
  const [editingSession, setEditingSession] = useState<TrainingSession | null>(null);
  const [docBiomarkerDraft, setDocBiomarkerDraft] = useState<ExtractedBiomarkerDraft | null>(null);
  const [shareModal, setShareModal] = useState<{
    open: boolean;
    mode: 'session' | 'weekly';
    sessionId?: string;
    weekStart?: string;
  }>({ open: false, mode: 'weekly' });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveBiomarkers(biomarkers);
  }, [biomarkers]);

  const zones = useMemo(() => calculateTrainingZones(profile), [profile]);
  const activeAlertsCount = useMemo(
    () => evaluateSmartAlerts(sessions, biomarkers, profile, zones).length,
    [sessions, biomarkers, profile, zones]
  );

  const openNewSession = (mode: SessionEntryMode = 'manual_quick') => {
    setEditingSession(null);
    setSessionModalMode(mode);
    setSessionModalOpen(true);
  };

  const handleSaveSession = (next: TrainingSession) => {
    setSessions((prev) => {
      const exists = prev.some((s) => s.id === next.id);
      if (exists) {
        return prev.map((s) => (s.id === next.id ? next : s));
      }
      return [next, ...prev];
    });
    setSessionModalOpen(false);
    setEditingSession(null);
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
  };

  const handleAddBiomarker = (panel: BiomarkerPanel) => {
    setBiomarkers((prev) => [panel, ...prev]);
  };

  const handleDeleteBiomarker = (id: string) => {
    setBiomarkers((prev) => prev.filter((p) => p.id !== id));
  };

  const handleImportBackup = (payload: AppBackupPayload) => {
    setProfile(payload.profile);
    setSessions(payload.sessions);
    setBiomarkers(payload.biomarkers);
  };

  const handleClearAll = () => {
    setProfile(DEFAULT_ATHLETE_PROFILE);
    setSessions([]);
    setBiomarkers([]);
  };

  const handleLoadDemo = () => {
    setProfile(DEFAULT_ATHLETE_PROFILE);
    setSessions(SEED_SESSIONS);
    setBiomarkers(SEED_BIOMARKERS);
  };

  const handleImportBiomarkersFromDoc = (draft: ExtractedBiomarkerDraft) => {
    setDocBiomarkerDraft(draft);
    setActiveTab('biochemistry');
  };

  const handleNavClick = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const meta = TAB_TITLES[activeTab];

  return (
    <div className="flex min-h-screen bg-[#F5F7FA] text-slate-900 dark:bg-[#0B0E14] dark:text-slate-100">
      {/* Sidebar Desktop */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200/90 bg-white lg:flex dark:border-[#1E2534] dark:bg-[#10141E]">
        <div className="flex h-16 items-center gap-3 border-b border-slate-200/90 px-5 dark:border-[#1E2534]">
          <span
            aria-hidden="true"
            className="h-7 w-1.5 rounded-full bg-slate-900 dark:bg-[#B4F000]"
          />
          <div className="leading-tight">
            <div className="font-display text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap dark:text-white">
              PACE LAB
            </div>
            <div className="font-mono text-[10px] font-medium tracking-wider text-slate-500 dark:text-[#22D3EE]">
              SUB-2:10 · {profile.altitudeMeters} M
            </div>
          </div>
        </div>

        <nav aria-label="Navegación principal" className="flex-1 space-y-1 p-3.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-[#D4FF33] dark:bg-[#B4F000]/12 dark:text-[#B4F000]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-slate-100'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#B4F000]"
                  />
                )}
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'dashboard' && activeAlertsCount > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-amber-500 dark:text-amber-400">
                    {activeAlertsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="m-3 rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs text-slate-500 dark:border-[#1E2534] dark:bg-[#0B0E14]/80 dark:text-slate-400">
          <div className="font-semibold text-slate-900 dark:text-slate-100">{profile.name}</div>
          <div className="mt-1 font-mono text-[11px] text-cyan-700 dark:text-[#22D3EE]">
            {formatShortDate(profile.cycleStartDate)} – {formatShortDate(profile.goalDate)}
          </div>
          <div className="mt-0.5 text-[11px]">
            {profile.trainingLocation} · +{profile.altitudeAdjustmentPct}%
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
            Meta &lt; 2:10:00 · {profile.targetChoPerHour} g/h CHO
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-64 flex-col bg-white dark:bg-[#10141E]">
            <div className="flex h-14 items-center justify-between border-b border-slate-200/80 px-5 dark:border-[#1E2534]">
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className="h-5 w-1 rounded-full bg-slate-900 dark:bg-[#B4F000]" />
                <span className="font-display text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                  PACE LAB
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav aria-label="Navegación móvil" className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                      isActive
                        ? 'bg-slate-900 text-[#D4FF33] dark:bg-[#B4F000]/12 dark:text-[#B4F000]'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/90 bg-white/95 px-4 backdrop-blur-md sm:px-8 dark:border-[#1E2534] dark:bg-[#0B0E14]/90">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú de navegación"
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-white/[0.06]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                {meta.title}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block dark:text-slate-400">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-[#242C3D] dark:bg-[#121722] dark:text-slate-300 dark:hover:border-[#364159] dark:hover:text-[#B4F000]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => openNewSession('manual_quick')}
              className="btn-volt inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition-colors sm:px-4"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Sesión manual</span>
              <span className="sm:hidden">Manual</span>
            </button>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {activeTab === 'dashboard' && (
            <DashboardView
              profile={profile}
              sessions={sessions}
              biomarkers={biomarkers}
              zones={zones}
              isDark={theme === 'dark'}
              onOpenNewSession={(mode) => openNewSession(mode ?? 'manual_quick')}
              onUpdateProfile={setProfile}
              onShareWeekly={(weekStart) =>
                setShareModal({ open: true, mode: 'weekly', weekStart })
              }
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'sessions' && (
            <SessionsView
              profile={profile}
              sessions={sessions}
              zones={zones}
              onOpenNewSession={(mode) => openNewSession(mode ?? 'manual_quick')}
              onEditSession={(s) => {
                setEditingSession(s);
                setSessionModalMode(
                  s.warmup || s.cooldown || s.mainBlocks.length > 1 || (s.mainBlocks[0]?.repetitions ?? 1) > 1
                    ? 'manual_blocks'
                    : 'manual_quick'
                );
                setSessionModalOpen(true);
              }}
              onShareSession={(s) =>
                setShareModal({ open: true, mode: 'session', sessionId: s.id })
              }
              onShareWeekly={() => setShareModal({ open: true, mode: 'weekly' })}
              onDeleteSession={handleDeleteSession}
            />
          )}

          {activeTab === 'nutrition' && (
            <NutritionView
              profile={profile}
              sessions={sessions}
              isDark={theme === 'dark'}
              onSaveSession={handleSaveSession}
            />
          )}

          {activeTab === 'zones' && (
            <ZonesView profile={profile} zones={zones} onUpdateProfile={setProfile} />
          )}

          {activeTab === 'biochemistry' && (
            <BiochemistryView
              profile={profile}
              biomarkers={biomarkers}
              draftFromDoc={docBiomarkerDraft}
              onClearDraft={() => setDocBiomarkerDraft(null)}
              onAddPanel={handleAddBiomarker}
              onDeletePanel={handleDeleteBiomarker}
              onGoToDocuments={() => setActiveTab('documents')}
            />
          )}

          {activeTab === 'documents' && (
            <DocumentAnalyzerView onImportBiomarkers={handleImportBiomarkersFromDoc} />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              profile={profile}
              sessions={sessions}
              biomarkers={biomarkers}
              onUpdateProfile={setProfile}
              onImportBackup={handleImportBackup}
              onClearAll={handleClearAll}
              onLoadDemo={handleLoadDemo}
            />
          )}
        </main>
      </div>

      {/* Modal de Sesión Manual / Bloques / Strava + CHO */}
      {sessionModalOpen && (
        <SessionFormModal
          profile={profile}
          zones={zones}
          initialSession={editingSession}
          initialMode={sessionModalMode}
          onSave={handleSaveSession}
          onClose={() => {
            setSessionModalOpen(false);
            setEditingSession(null);
          }}
        />
      )}

      {/* Modal de Compartir Resumen Semanal / Sesión en Instagram */}
      {shareModal.open && (
        <InstagramShareModal
          profile={profile}
          sessions={sessions}
          zones={zones}
          initialMode={shareModal.mode}
          initialSessionId={shareModal.sessionId}
          initialWeekStart={shareModal.weekStart}
          onOpenNewSession={() => openNewSession('manual_quick')}
          onClose={() => setShareModal((prev) => ({ ...prev, open: false }))}
        />
      )}
    </div>
  );
}
