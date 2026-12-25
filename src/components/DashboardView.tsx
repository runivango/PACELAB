import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  Calendar,
  Check,
  FlaskConical,
  Instagram,
  PenLine,
  SlidersHorizontal,
  Upload,
  Utensils,
} from 'lucide-react';
import type { SessionEntryMode } from './SessionFormModal';
import type {
  AlertCategory,
  AthleteProfile,
  BiomarkerPanel,
  PlannedWeek,
  SmartAlert,
  TrainingSession,
  TrainingZone,
} from '../types/training';
import {
  buildMacrocycleWeeklyProgress,
  calculateDailyLoadTimeline,
  calculateNutritionMetrics,
  calculateSessionDualLoad,
  evaluateSmartAlerts,
  formatShortDate,
} from '../utils/physiology';

interface DashboardViewProps {
  profile: AthleteProfile;
  sessions: TrainingSession[];
  biomarkers: BiomarkerPanel[];
  zones: TrainingZone[];
  isDark: boolean;
  onOpenNewSession: (mode?: SessionEntryMode) => void;
  onUpdateProfile: (next: AthleteProfile) => void;
  onShareWeekly: (weekStart?: string) => void;
  onNavigate: (
    tab: 'sessions' | 'nutrition' | 'zones' | 'biochemistry' | 'documents' | 'settings'
  ) => void;
}

type BiomarkerChartKey = 'ck' | 'urea' | 'hb' | 'hto' | 'iron' | 'ferritin';

const BIOMARKER_OPTIONS: Array<{ key: BiomarkerChartKey; label: string; unit: string }> = [
  { key: 'ck', label: 'CK (Daño muscular)', unit: 'U/L' },
  { key: 'urea', label: 'Urea (Fatiga metabólica)', unit: 'mg/dL' },
  { key: 'ferritin', label: 'Ferritina (Reservas hierro)', unit: 'ng/mL' },
  { key: 'hb', label: 'Hemoglobina (Hb)', unit: 'g/dL' },
  { key: 'hto', label: 'Hematocrito (Hto)', unit: '%' },
  { key: 'iron', label: 'Hierro sérico', unit: 'µg/dL' },
];

const CATEGORY_LABELS: Record<AlertCategory | 'todas', string> = {
  todas: 'Todas',
  sobrecarga: 'Sobrecarga',
  bioquimica: 'Bioquímica',
  ineficiente: 'Zonas',
  nutricional: 'Nutrición',
};

const PHASE_SHORT: Record<PlannedWeek['phase'], string> = {
  base: 'Base',
  carga: 'Carga',
  descarga: 'Descarga',
  pre_competicion: 'Taper',
};

const GI_COLORS: Record<number, string> = {
  1: '#10B981',
  2: '#22D3EE',
  3: '#F59E0B',
  4: '#F97316',
  5: '#F43F5E',
};

export function DashboardView({
  profile,
  sessions,
  biomarkers,
  zones,
  isDark,
  onOpenNewSession,
  onUpdateProfile,
  onShareWeekly,
  onNavigate,
}: DashboardViewProps) {
  const [selectedBiomarker, setSelectedBiomarker] = useState<BiomarkerChartKey>('ck');
  const [overlayVolume, setOverlayVolume] = useState<boolean>(true);
  const [alertFilter, setAlertFilter] = useState<AlertCategory | 'todas'>('todas');
  const [selectedWeekIndex, setSelectedWeekIndex] = useState<number>(-1);

  // Editor inline del plan aproximado de km semanales (01 Ene – 12 Abr)
  const [editingPlan, setEditingPlan] = useState(false);
  const [planDraft, setPlanDraft] = useState<PlannedWeek[]>(profile.weeklyVolumePlan ?? []);
  const [planSavedMsg, setPlanSavedMsg] = useState(false);

  const macroWeeks = useMemo(
    () => buildMacrocycleWeeklyProgress(sessions, profile, zones),
    [sessions, profile, zones]
  );

  const weeksWithSessions = useMemo(
    () => macroWeeks.filter((w) => w.totalKm > 0),
    [macroWeeks]
  );

  const timeline = useMemo(
    () => calculateDailyLoadTimeline(sessions, profile, zones),
    [sessions, profile, zones]
  );

  const alerts = useMemo(
    () => evaluateSmartAlerts(sessions, biomarkers, profile, zones),
    [sessions, biomarkers, profile, zones]
  );

  const sessionLoads = useMemo(
    () => sessions.map((s) => ({ session: s, load: calculateSessionDualLoad(s, profile, zones) })),
    [sessions, profile, zones]
  );

  const avgPrecision = useMemo(() => {
    if (sessionLoads.length === 0) return { pct: 0, label: 'Sin datos' };
    const pct = Math.round(
      sessionLoads.reduce((acc, x) => acc + x.load.precisionPercent, 0) / sessionLoads.length
    );
    const label = pct >= 82 ? 'Alto' : pct >= 60 ? 'Intermedio' : 'Básico';
    return { pct, label };
  }, [sessionLoads]);

  // Totales del macrociclo (01 Ene – 12 Abr)
  const totalPlannedKm = useMemo(
    () => macroWeeks.reduce((acc, w) => acc + (w.plannedKm ?? 0), 0),
    [macroWeeks]
  );
  const totalLoggedKm = useMemo(
    () => Math.round(sessions.reduce((acc, s) => acc + s.totalDistanceKm, 0) * 10) / 10,
    [sessions]
  );
  const cyclePct =
    totalPlannedKm > 0 ? Math.min(100, Math.round((totalLoggedKm / totalPlannedKm) * 100)) : 0;

  // Semana activa para zonas piramidales y KPI de semana actual
  const activeWeek = useMemo(() => {
    if (weeksWithSessions.length === 0) return macroWeeks[0] ?? null;
    if (selectedWeekIndex >= 0 && selectedWeekIndex < weeksWithSessions.length) {
      return weeksWithSessions[selectedWeekIndex];
    }
    return weeksWithSessions[weeksWithSessions.length - 1];
  }, [weeksWithSessions, macroWeeks, selectedWeekIndex]);

  const latestLoadPoint = timeline[timeline.length - 1];

  // Datos CHO de sesiones documentadas (fondos y específicas)
  const documentedChoData = useMemo(() => {
    return [...sessions]
      .filter((s) => Boolean(s.nutrition))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((s) => {
        const m = calculateNutritionMetrics(
          s.nutrition,
          s.totalDurationSec,
          profile.targetChoPerHour
        );
        return {
          id: s.id,
          label: `${formatShortDate(s.date)} (${s.totalDistanceKm}k)`,
          title: s.title,
          rate: m?.rateGramsPerHour ?? 0,
          totalGrams: m?.totalDuringGrams ?? 0,
          compliancePct: m?.compliancePct ?? 0,
          gi: s.nutrition?.giTolerance ?? 1,
        };
      });
  }, [sessions, profile.targetChoPerHour]);

  const latestCho = documentedChoData[documentedChoData.length - 1];

  // Datos de biomarcadores correlacionados con la semana correspondiente
  const biomarkerChartData = useMemo(() => {
    return [...biomarkers]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((panel) => {
        const matched = macroWeeks.find(
          (w) => panel.date >= w.weekStart && panel.date <= (w.weekEnd ?? w.weekStart)
        );
        return {
          date: formatShortDate(panel.date),
          rawDate: panel.date,
          phase: panel.phase,
          value: panel[selectedBiomarker] ?? null,
          weeklyKm: matched ? (matched.totalKm > 0 ? matched.totalKm : matched.plannedKm ?? 0) : 0,
        };
      });
  }, [biomarkers, macroWeeks, selectedBiomarker]);

  const activeBiomarkerRef = profile.biomarkerRefs[selectedBiomarker];

  const pyramidalComparisonData = useMemo(() => {
    if (!activeWeek || activeWeek.totalKm === 0) return [];
    return [
      {
        name: 'Tu semana',
        'Z1–Z2 Base': activeWeek.z1z2Pct,
        'Z3–Z4 Específico': activeWeek.z3z4Pct,
        'Z5 Pista/VO2': activeWeek.z5Pct,
      },
      {
        name: 'Ideal maratón',
        'Z1–Z2 Base': 78,
        'Z3–Z4 Específico': 18,
        'Z5 Pista/VO2': 4,
      },
    ];
  }, [activeWeek]);

  const recentTimeline = useMemo(() => timeline.slice(-21), [timeline]);

  const filteredAlerts: SmartAlert[] = useMemo(() => {
    if (alertFilter === 'todas') return alerts;
    return alerts.filter((a) => a.category === alertFilter);
  }, [alerts, alertFilter]);

  const openPlanEditor = () => {
    setPlanDraft(profile.weeklyVolumePlan ?? []);
    setEditingPlan((prev) => !prev);
  };

  const handleSavePlan = () => {
    onUpdateProfile({
      ...profile,
      weeklyVolumePlan: planDraft,
    });
    setEditingPlan(false);
    setPlanSavedMsg(true);
    setTimeout(() => setPlanSavedMsg(false), 3000);
  };

  const gridStroke = isDark ? '#1E2636' : '#E2E8F0';
  const axisColor = isDark ? '#8B97AD' : '#64748B';
  const tooltipStyle = {
    backgroundColor: isDark ? '#121722' : '#FFFFFF',
    borderColor: isDark ? '#2A3447' : '#CBD5E1',
    borderRadius: '12px',
    color: isDark ? '#F1F5F9' : '#0F172A',
    fontSize: '12px',
  };

  const alertsSection = (
    <section
      aria-labelledby="alerts-heading"
      className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-[#1E2534] dark:bg-[#121722]"
    >
      <div className="flex flex-col gap-3 border-b border-slate-200/80 pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
        <div>
          <h2 id="alerts-heading" className="text-base font-bold text-slate-900 dark:text-slate-50">
            Alertas y Recomendaciones del Ciclo
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {alerts.length === 0
              ? 'Todo en orden. A medida que cargues sesiones, CHO y analíticas vigilaremos sobrecarga, zonas y ferritina.'
              : `${alerts.length} aviso(s) detectado(s) según tu carga, bioquímica y nutrición en Bogotá (${profile.altitudeMeters} m).`}
          </p>
        </div>

        {alerts.length > 0 && (
          <div
            role="tablist"
            aria-label="Filtrar alertas por categoría"
            className="flex shrink-0 items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-900"
          >
            {(['todas', 'sobrecarga', 'bioquimica', 'ineficiente', 'nutricional'] as const).map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={alertFilter === cat}
                  onClick={() => setAlertFilter(cat)}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    alertFilter === cat
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              )
            )}
          </div>
        )}
      </div>

      {filteredAlerts.length === 0 ? (
        <div className="pt-4 text-xs text-slate-600 dark:text-slate-400">
          ✓ Sin alertas activas en este momento.
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredAlerts.map((alert) => {
            const sevColor =
              alert.severity === 'alta'
                ? 'text-rose-600 dark:text-rose-400'
                : alert.severity === 'media'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-cyan-700 dark:text-[#22D3EE]';
            const sevText =
              alert.severity === 'alta'
                ? '▲ Prioridad alta'
                : alert.severity === 'media'
                ? '● Atención'
                : '○ Sugerencia';

            return (
              <article
                key={alert.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 dark:border-[#1E2534] dark:bg-[#0B0E14]/70"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold ${sevColor}`}>{sevText}</span>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="text-slate-600 dark:text-slate-400">
                      {CATEGORY_LABELS[alert.category]}
                    </span>
                    {alert.date && (
                      <>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {formatShortDate(alert.date)}
                        </span>
                      </>
                    )}
                  </div>
                  <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                    {alert.metricBadge}
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {alert.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {alert.detail}
                </p>
                <p className="mt-2.5 border-t border-slate-200/70 pt-2 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
                  <strong className="font-medium text-slate-900 dark:text-slate-100">
                    Qué hacer:{' '}
                  </strong>
                  {alert.recommendation}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      {/* Banner superior Telemetría Pro del Ciclo 01 Ene – 12 Abr */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-[#1E2534] dark:bg-[radial-gradient(ellipse_at_top_right,rgba(180,240,0,0.09),transparent_55%),linear-gradient(180deg,#121722,#10141E)]">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-medium text-cyan-700 dark:text-[#22D3EE]">
              <Calendar className="h-3.5 w-3.5" />
              <span>
                Ciclo {formatShortDate(profile.cycleStartDate)} – {formatShortDate(profile.goalDate)}
              </span>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">
                ·
              </span>
              <span className="text-slate-600 dark:text-slate-400">
                {macroWeeks.length} semanas · {profile.trainingLocation} (+
                {profile.altitudeAdjustmentPct}%)
              </span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              {profile.goalEvent}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {sessions.length === 0
                ? 'Tu diario empieza limpio: sube sesiones manuales o importa desde Strava para ir llenando tus semanas frente al plan aproximado.'
                : `${sessions.length} sesión(es) registrada(s) · ${totalLoggedKm.toFixed(
                    1
                  )} km acumulados de ${totalPlannedKm.toLocaleString('es-CO')} km planificados.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenNewSession('manual_quick')}
              className="btn-volt inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors"
            >
              <PenLine className="h-4 w-4" />
              Subir sesión manual
            </button>
            <button
              type="button"
              onClick={() => onOpenNewSession('strava')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#283247] dark:bg-[#0B0E14]/80 dark:text-slate-200 dark:hover:border-[#3A4866] dark:hover:bg-[#171E2E]"
            >
              <Upload className="h-4 w-4" />
              Importar Strava
            </button>
            <button
              type="button"
              onClick={() => onNavigate('nutrition')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
            >
              <Utensils className="h-4 w-4" />
              Documentar CHO
            </button>
          </div>
        </div>

        {/* Barra de avance global del ciclo */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-400">
              Avance del ciclo ({formatShortDate(profile.cycleStartDate)} →{' '}
              {formatShortDate(profile.goalDate)})
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-[#B4F000]">
              {totalLoggedKm.toFixed(1)} / {totalPlannedKm.toLocaleString('es-CO')} km aprox. (
              {cyclePct}%)
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1C2333]">
            <div
              className="h-full rounded-full bg-slate-900 transition-all duration-300 dark:bg-[#B4F000]"
              style={{ width: `${cyclePct}%` }}
            />
          </div>
        </div>
      </section>

      {/* 4 Tarjetas KPI de Telemetría */}
      <section
        aria-label="Indicadores principales"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-2xl border border-slate-200/80 border-t-2 border-t-slate-900 bg-white p-5 dark:border-[#1E2534] dark:border-t-[#B4F000] dark:bg-[#121722]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {weeksWithSessions.length > 0 ? `Semana activa (${activeWeek?.weekLabel})` : 'Semana 1 (01 Ene)'}
          </div>
          <div className="mt-2 flex items-baseline">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-[#B4F000]">
              {(activeWeek?.totalKm ?? 0).toFixed(1)}
            </span>
            <span className="ml-1.5 font-mono text-xs text-slate-500">km reales</span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Plan aprox.:{' '}
            <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
              {activeWeek?.plannedKm ?? profile.weeklyVolumeMinKm} km
            </strong>{' '}
            · Banda {profile.weeklyVolumeMinKm}–{profile.weeklyVolumeMaxKm}k
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 border-t-2 border-t-cyan-600 bg-white p-5 dark:border-[#1E2534] dark:border-t-[#22D3EE] dark:bg-[#121722]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Equilibrio de Carga (ACWR)
          </div>
          {sessions.length === 0 ? (
            <>
              <div className="mt-2 font-mono text-3xl font-bold text-slate-300 dark:text-slate-700">
                —
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Se calcula al registrar tus entrenamientos
              </p>
            </>
          ) : (
            <>
              <div className="mt-2 flex items-baseline gap-2">
                <span
                  className={`font-mono text-3xl font-bold tabular-nums ${
                    (latestLoadPoint?.acwr ?? 1) > 1.3
                      ? 'text-rose-600 dark:text-rose-400'
                      : (latestLoadPoint?.acwr ?? 1) < 0.8
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-[#34D399]'
                  }`}
                >
                  {(latestLoadPoint?.acwr ?? 1).toFixed(2)}
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {(latestLoadPoint?.acwr ?? 1) > 1.3
                    ? 'Sobrecarga'
                    : (latestLoadPoint?.acwr ?? 1) < 0.8
                    ? 'Descarga'
                    : 'Óptimo'}
                </span>
              </div>
              <p className="mt-2 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                Aguda {latestLoadPoint?.acuteLoad ?? 0} / Crónica{' '}
                {latestLoadPoint?.chronicLoad ?? 0}
              </p>
            </>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 border-t-2 border-t-amber-500 bg-white p-5 dark:border-[#1E2534] dark:border-t-[#F59E0B] dark:bg-[#121722]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Puntaje Dual (rTSS / 0–100)
          </div>
          {sessions.length === 0 ? (
            <>
              <div className="mt-2 font-mono text-3xl font-bold text-slate-300 dark:text-slate-700">
                —
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Compara carga fisiológica e impacto diario
              </p>
            </>
          ) : (
            <>
              <div className="mt-2 flex items-baseline gap-2.5">
                <span className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {activeWeek?.totalPhysiologicalLoad ?? 0}
                </span>
                <span className="font-mono text-xs text-slate-500">rTSS</span>
                <span className="text-slate-300 dark:text-slate-700">/</span>
                <span className="font-mono text-xl font-semibold tabular-nums text-cyan-700 dark:text-[#22D3EE]">
                  {activeWeek?.avgDailyImpact ?? 0}
                </span>
                <span className="font-mono text-xs text-slate-500">/100</span>
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Precisión: {avgPrecision.label} ({avgPrecision.pct}%)
              </p>
            </>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 border-t-2 border-t-emerald-500 bg-white p-5 dark:border-[#1E2534] dark:border-t-[#34D399] dark:bg-[#121722]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Carbohidratos en Fondos (CHO)
          </div>
          <div className="mt-2 flex items-baseline">
            <span className="font-mono text-3xl font-bold tabular-nums text-emerald-600 dark:text-[#34D399]">
              {latestCho ? latestCho.rate.toFixed(1) : '—'}
            </span>
            <span className="ml-1.5 font-mono text-xs text-slate-500">g/h</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              {latestCho
                ? `${latestCho.compliancePct}% de ${profile.targetChoPerHour} g/h · GI ${latestCho.gi}/5`
                : `Meta: ${profile.targetChoPerHour} g/h`}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('nutrition')}
              className="font-semibold text-emerald-700 hover:underline dark:text-[#34D399]"
            >
              Nutrición →
            </button>
          </div>
        </div>
      </section>

      {/* Si hay alertas activas, las mostramos arriba de las gráficas para atención rápida */}
      {alerts.length > 0 && alertsSection}

      {/* GRÁFICA PRINCIPAL: Plan Semanal 01 Ene – 12 Abr (Aproximado vs. Real) */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-[#1E2534] dark:bg-[#121722]">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Plan de Volumen Semanal: 01 de Enero al 12 de Abril ({macroWeeks.length} semanas)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Barras grafito: volumen aproximado planeado · Barras volt: kilómetros reales
              registrados · Franja cian: {profile.weeklyVolumeMinKm}–{profile.weeklyVolumeMaxKm}{' '}
              km/sem
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {planSavedMsg && (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                ✓ Plan guardado
              </span>
            )}
            <button
              type="button"
              onClick={() => onShareWeekly(activeWeek?.weekStart)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Instagram className="h-3.5 w-3.5" />
              Compartir IG
            </button>
            <button
              type="button"
              onClick={openPlanEditor}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {editingPlan ? 'Cerrar editor' : 'Ajustar km aprox. por semana'}
            </button>
          </div>
        </div>

        {/* Editor rápido plegable para ajustar km aproximados de cada semana */}
        {editingPlan && (
          <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Edita el kilometraje aproximado de cada semana (01 Ene – 12 Abr):
              </span>
              <button
                type="button"
                onClick={handleSavePlan}
                className="btn-volt inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold"
              >
                <Check className="h-3.5 w-3.5" />
                Guardar plan
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
              {planDraft.map((pw, idx) => (
                <div
                  key={pw.weekStart}
                  className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-[#1E2534] dark:bg-[#121722]"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    <span>{pw.label}</span>
                    <span>{PHASE_SHORT[pw.phase]}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1">
                    <input
                      type="number"
                      min="0"
                      max="300"
                      aria-label={`Km aproximados ${pw.label}`}
                      value={pw.plannedKm}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setPlanDraft((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, plannedKm: val } : item))
                        );
                      }}
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs font-semibold text-slate-900 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
                    />
                    <span className="font-mono text-[11px] text-slate-400">km</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="h-72 w-full" data-testid="chart-weekly-volume">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={macroWeeks}
              margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
              barGap={3}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis
                dataKey="weekLabel"
                tick={{ fill: axisColor, fontSize: 11 }}
                axisLine={{ stroke: gridStroke }}
                tickLine={false}
              />
              <YAxis
                domain={[0, Math.max(230, profile.weeklyVolumeMaxKm + 25)]}
                tick={{ fill: axisColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                unit=" km"
              />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(value, name) => [
                  `${Number(value).toFixed(1)} km`,
                  name === 'plannedKm' ? 'Plan aprox.' : 'Real registrado',
                ]}
              />
              <Legend
                wrapperStyle={{ fontSize: '12px' }}
                formatter={(val) => (
                  <span style={{ color: isDark ? '#CBD5E1' : '#334155', fontWeight: 500 }}>
                    {val === 'plannedKm' ? 'Plan aprox. (km)' : 'Real registrado (km)'}
                  </span>
                )}
              />
              <ReferenceArea
                y1={profile.weeklyVolumeMinKm}
                y2={profile.weeklyVolumeMaxKm}
                fill={isDark ? '#22D3EE' : '#0891B2'}
                fillOpacity={isDark ? 0.08 : 0.07}
                stroke={isDark ? '#22D3EE' : '#0891B2'}
                strokeOpacity={0.35}
                strokeDasharray="4 4"
              />
              <Bar
                dataKey="plannedKm"
                name="plannedKm"
                fill={isDark ? '#2B3548' : '#CBD5E1'}
                radius={[4, 4, 0, 0]}
                maxBarSize={20}
                isAnimationActive={false}
              />
              <Bar
                dataKey="totalKm"
                name="totalKm"
                fill={isDark ? '#B4F000' : '#0F172A'}
                radius={[4, 4, 0, 0]}
                maxBarSize={20}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Fila 2: Zonas Piramidales + Evolución Dual de Carga */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Distribución por Zonas */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-5 dark:border-[#1E2534] dark:bg-[#121722]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                Reparto por Zonas (Pirámide)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Guía maratón: 75–80% suave (Z1–Z2) · 15–20% específico (Z3–Z4) · 2–5% rápido (Z5)
              </p>
            </div>
            {weeksWithSessions.length > 0 && (
              <>
                <label className="sr-only" htmlFor="week-zone-selector">
                  Seleccionar semana
                </label>
                <select
                  id="week-zone-selector"
                  value={
                    activeWeek
                      ? Math.max(
                          0,
                          weeksWithSessions.findIndex((w) => w.weekStart === activeWeek.weekStart)
                        )
                      : 0
                  }
                  onChange={(e) => setSelectedWeekIndex(Number(e.target.value))}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  {weeksWithSessions.map((w, idx) => (
                    <option key={w.weekStart} value={idx}>
                      {w.weekLabel} ({w.totalKm} km)
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>

          {weeksWithSessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-6 py-10 text-center dark:border-slate-800">
              <Activity className="h-7 w-7 text-slate-300 dark:text-slate-700" />
              <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-300">
                Sin kilómetros por zonas todavía
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                Cada vez que registres una sesión, clasificaremos tus km en Z1–Z5 según tus ritmos
                ajustados a Bogotá (+{profile.altitudeAdjustmentPct}%).
              </p>
              <button
                type="button"
                onClick={() => onNavigate('zones')}
                className="mt-4 text-xs font-semibold text-cyan-700 hover:underline dark:text-[#22D3EE]"
              >
                Ver mis 5 zonas de ritmo →
              </button>
            </div>
          ) : (
            <>
              <div className="h-44 w-full" data-testid="chart-pyramidal-zones">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={pyramidalComparisonData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                    <XAxis
                      type="number"
                      domain={[0, 100]}
                      ticks={[0, 25, 50, 75, 100]}
                      unit="%"
                      tick={{ fill: axisColor, fontSize: 11 }}
                      axisLine={{ stroke: gridStroke }}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={96}
                      tick={{ fill: axisColor, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${v}%`} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="Z1–Z2 Base" stackId="a" fill="#22D3EE" isAnimationActive={false} />
                    <Bar dataKey="Z3–Z4 Específico" stackId="a" fill="#F59E0B" isAnimationActive={false} />
                    <Bar
                      dataKey="Z5 Pista/VO2"
                      stackId="a"
                      fill="#F43F5E"
                      radius={[0, 4, 4, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {activeWeek && (
                <div className="mt-4 grid grid-cols-5 divide-x divide-slate-200/80 border-t border-slate-200/80 pt-3 text-center dark:divide-[#1E2534] dark:border-[#1E2534]">
                  {(['Z1', 'Z2', 'Z3', 'Z4', 'Z5'] as const).map((z) => {
                    const km = activeWeek.zoneKm[z];
                    const pct =
                      activeWeek.totalKm > 0 ? Math.round((km / activeWeek.totalKm) * 100) : 0;
                    return (
                      <div key={z} className="px-1">
                        <div className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {z}
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {pct}%
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          {km.toFixed(1)}k
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>

        {/* Evolución Dual de Carga */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-7 dark:border-[#1E2534] dark:bg-[#121722]">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Evolución de Carga: Fisiológica (rTSS) vs. Impacto Diario (0–100)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Línea cian: forma acumulada (28 días) · Línea coral: fatiga reciente (7 días) ·
                Barras volt: exigencia del día (0–100)
              </p>
            </div>
            {latestLoadPoint && (
              <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                Frescura TSB:{' '}
                <strong className="text-slate-900 dark:text-[#B4F000]">
                  {latestLoadPoint.tsb > 0 ? `+${latestLoadPoint.tsb}` : latestLoadPoint.tsb}
                </strong>
              </span>
            )}
          </div>

          {recentTimeline.length === 0 ? (
            <div className="flex h-60 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-6 text-center dark:border-[#242C3D]">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Aquí verás tu curva de forma y fatiga
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Con cada sesión registrada o importada de Strava calculamos automáticamente tu rTSS,
                TRIMP e Índice de Impacto Diario 0–100.
              </p>
              <button
                type="button"
                onClick={() => onOpenNewSession('manual_quick')}
                className="btn-volt mt-4 rounded-xl px-4 py-2 text-xs font-bold"
              >
                Subir primera sesión manual
              </button>
            </div>
          ) : (
            <div className="h-64 w-full" data-testid="chart-dual-load">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={recentTimeline}
                  margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisColor, fontSize: 11 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fill: axisColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    tick={{ fill: axisColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    yAxisId="right"
                    dataKey="dailyImpactIndex"
                    name="Impacto Diario (0–100)"
                    fill={isDark ? 'rgba(180, 240, 0, 0.28)' : 'rgba(15, 23, 42, 0.16)'}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="acuteLoad"
                    name="Carga Aguda (7d)"
                    stroke="#F43F5E"
                    strokeWidth={2.2}
                    dot={recentTimeline.length <= 3 ? { r: 4 } : false}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="chronicLoad"
                    name="Carga Crónica (28d)"
                    stroke="#22D3EE"
                    strokeWidth={2.2}
                    dot={recentTimeline.length <= 3 ? { r: 4 } : false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Fila 3: Biomarcadores Sanguíneos + Progresión Nutricional CHO */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Biomarcadores */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-7 dark:border-[#1E2534] dark:bg-[#121722]">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                Control Bioquímico en Altitud
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Referencia Bogotá: {activeBiomarkerRef.min}–{activeBiomarkerRef.max}{' '}
                {activeBiomarkerRef.unit}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="sr-only" htmlFor="biomarker-chart-select">
                Seleccionar biomarcador
              </label>
              <select
                id="biomarker-chart-select"
                value={selectedBiomarker}
                onChange={(e) => setSelectedBiomarker(e.target.value as BiomarkerChartKey)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {BIOMARKER_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {biomarkers.length > 0 && (
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={overlayVolume}
                    onChange={(e) => setOverlayVolume(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Ver km/sem</span>
                </label>
              )}
            </div>
          </div>

          <div className="h-60 w-full" data-testid="chart-biomarkers">
            {biomarkerChartData.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-6 text-center dark:border-slate-800">
                <FlaskConical className="h-7 w-7 text-slate-300 dark:text-slate-700" />
                <p className="mt-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Sin analíticas de sangre registradas
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                  Registra tus exámenes de CK, Urea, Hemoglobina, Hierro y Ferritina (o súbelos en
                  PDF) para cruzarlos con tus semanas de carga.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('biochemistry')}
                  className="mt-3.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Registrar primera analítica
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={biomarkerChartData}
                  margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: axisColor, fontSize: 11 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="bio"
                    tick={{ fill: axisColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  {overlayVolume && (
                    <YAxis
                      yAxisId="km"
                      orientation="right"
                      domain={[0, 240]}
                      tick={{ fill: axisColor, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      unit="k"
                    />
                  )}
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <ReferenceArea
                    yAxisId="bio"
                    y1={activeBiomarkerRef.min}
                    y2={activeBiomarkerRef.max}
                    fill="#059669"
                    fillOpacity={isDark ? 0.12 : 0.08}
                  />
                  {overlayVolume && (
                    <Bar
                      yAxisId="km"
                      dataKey="weeklyKm"
                      name="Volumen Semanal (km)"
                      fill={isDark ? '#334155' : '#CBD5E1'}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                      isAnimationActive={false}
                    />
                  )}
                  <Line
                    yAxisId="bio"
                    type="monotone"
                    dataKey="value"
                    name={`${activeBiomarkerRef.label} (${activeBiomarkerRef.unit})`}
                    stroke="#22D3EE"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#22D3EE' }}
                    connectNulls
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* Progresión Nutricional CHO */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-5 dark:border-[#1E2534] dark:bg-[#121722]">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Carbohidratos en Fondos y Específicas
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Progresión de g/h frente a tu meta de {profile.targetChoPerHour} g/h
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('nutrition')}
              className="whitespace-nowrap text-xs font-semibold text-emerald-700 hover:underline dark:text-[#34D399]"
            >
              Abrir CHO →
            </button>
          </div>

          <div className="h-60 w-full" data-testid="chart-cho-progression">
            {documentedChoData.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-6 text-center dark:border-[#242C3D]">
                <Utensils className="h-7 w-7 text-slate-300 dark:text-slate-700" />
                <p className="mt-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Aún sin registros de carbohidratos
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                  Documenta cuántos gramos de CHO consumes en tus tiradas largas y sesiones
                  específicas para llegar a {profile.targetChoPerHour} g/h con buena tolerancia GI.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('nutrition')}
                  className="mt-3.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  Documentar CHO ahora
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={documentedChoData}
                  margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisColor, fontSize: 11 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, Math.max(105, profile.targetChoPerHour + 15)]}
                    tick={{ fill: axisColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    unit=" g/h"
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value, _name, item) => [
                      `${value} g/h (${item.payload.totalGrams} g · GI ${item.payload.gi}/5)`,
                      item.payload.title,
                    ]}
                  />
                  <ReferenceLine
                    y={profile.targetChoPerHour}
                    stroke={isDark ? '#B4F000' : '#059669'}
                    strokeDasharray="5 4"
                    label={{
                      value: `Meta ${profile.targetChoPerHour} g/h`,
                      position: 'insideTopRight',
                      fill: isDark ? '#B4F000' : '#059669',
                      fontSize: 11,
                    }}
                  />
                  <Bar
                    dataKey="rate"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={38}
                    isAnimationActive={false}
                  >
                    {documentedChoData.map((entry) => (
                      <Cell key={entry.id} fill={GI_COLORS[entry.gi] ?? '#22D3EE'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Si no hay alertas activas, mostramos el estado tranquilo al final */}
      {alerts.length === 0 && alertsSection}
    </div>
  );
}
