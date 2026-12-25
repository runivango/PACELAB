import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, Plus, Trash2, Utensils } from 'lucide-react';
import type {
  AthleteProfile,
  NutritionData,
  NutritionIntake,
  SessionType,
  TrainingSession,
} from '../types/training';
import {
  calculateNutritionMetrics,
  formatDuration,
  formatShortDate,
  parseTimeToSeconds,
  SESSION_TYPE_LABELS,
} from '../utils/physiology';

interface NutritionViewProps {
  profile: AthleteProfile;
  sessions: TrainingSession[];
  isDark: boolean;
  onSaveSession: (session: TrainingSession) => void;
}

const GI_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: '1 · Sin molestias',
  2: '2 · Leve',
  3: '3 · Moderada',
  4: '4 · Incómoda',
  5: '5 · Severa',
};

const GI_COLORS: Record<number, string> = {
  1: '#10B981',
  2: '#22D3EE',
  3: '#F59E0B',
  4: '#F97316',
  5: '#F43F5E',
};

const QUICK_PRODUCTS = [
  { label: '+ Gel 40g (1:0.8)', product: 'Gel 1:0.8', grams: 40 },
  { label: '+ Gel 30g', product: 'Gel estándar', grams: 30 },
  { label: '+ Bidón 45g', product: 'Bebida mezcla 500 ml', grams: 45 },
  { label: '+ Bidón 60g', product: 'Bebida alta CHO', grams: 60 },
];

export function NutritionView({
  profile,
  sessions,
  isDark,
  onSaveSession,
}: NutritionViewProps) {
  const [mode, setMode] = useState<'new' | 'existing'>(
    sessions.length > 0 ? 'existing' : 'new'
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');

  // Campos para crear fondo/sesión específica directa con CHO
  const [date, setDate] = useState(profile.cycleStartDate || '2027-01-01');
  const [title, setTitle] = useState('');
  const [sessionType, setSessionType] = useState<SessionType>('tirada_larga');
  const [distanceKm, setDistanceKm] = useState('32');
  const [durationText, setDurationText] = useState('1:50:00');

  // Campos de Nutrición CHO
  const [preCho, setPreCho] = useState('120');
  const [preDetails, setPreDetails] = useState('');
  const [duringDirectCho, setDuringDirectCho] = useState('');
  const [intakes, setIntakes] = useState<NutritionIntake[]>([
    { id: 'init-1', timing: 'Min 25', product: 'Gel 1:0.8', gramsCho: 40 },
    { id: 'init-2', timing: 'Min 50', product: 'Bebida mezcla 500 ml', gramsCho: 45 },
    { id: 'init-3', timing: 'Min 75', product: 'Gel 1:0.8', gramsCho: 40 },
  ]);
  const [giTolerance, setGiTolerance] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Sesiones elegibles para vincular CHO (fondos, específicas, tempo, competición, o cualquiera)
  const linkableSessions = useMemo(
    () => [...sessions].sort((a, b) => b.date.localeCompare(a.date)),
    [sessions]
  );

  const selectedExistingSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId]
  );

  const loadSessionIntoForm = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    const found = sessions.find((s) => s.id === sessionId);
    if (!found) return;
    if (found.nutrition) {
      setPreCho(
        found.nutrition.preSessionGramsCho ? String(found.nutrition.preSessionGramsCho) : ''
      );
      setPreDetails(found.nutrition.preSessionDetails ?? '');
      setIntakes(found.nutrition.intakes ?? []);
      setDuringDirectCho(
        found.nutrition.intakes?.length
          ? ''
          : found.nutrition.duringTotalGramsCho
          ? String(found.nutrition.duringTotalGramsCho)
          : ''
      );
      setGiTolerance(found.nutrition.giTolerance ?? 1);
      setNotes(found.nutrition.notes ?? '');
    } else {
      setPreCho('120');
      setPreDetails('');
      setIntakes([]);
      setDuringDirectCho('');
      setGiTolerance(1);
      setNotes('');
    }
  };

  // Cálculo en tiempo real de tasa g/h
  const activeDurationSec =
    mode === 'existing' && selectedExistingSession
      ? selectedExistingSession.totalDurationSec
      : parseTimeToSeconds(durationText);

  const liveMetrics = useMemo(() => {
    const nut: NutritionData = {
      preSessionGramsCho: preCho ? Number(preCho) : undefined,
      preSessionDetails: preDetails || undefined,
      duringTotalGramsCho: duringDirectCho ? Number(duringDirectCho) : undefined,
      intakes,
      giTolerance,
      notes: notes || undefined,
    };
    return calculateNutritionMetrics(nut, activeDurationSec, profile.targetChoPerHour);
  }, [preCho, preDetails, duringDirectCho, intakes, giTolerance, notes, activeDurationSec, profile.targetChoPerHour]);

  // Historial de sesiones con CHO documentado
  const documentedRecords = useMemo(() => {
    return [...sessions]
      .filter((s) => Boolean(s.nutrition))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((s) => ({
        session: s,
        metrics: calculateNutritionMetrics(
          s.nutrition,
          s.totalDurationSec,
          profile.targetChoPerHour
        )!,
      }));
  }, [sessions, profile.targetChoPerHour]);

  const chartData = useMemo(
    () =>
      documentedRecords.map(({ session, metrics }) => ({
        id: session.id,
        label: `${formatShortDate(session.date)} (${session.totalDistanceKm}k)`,
        title: session.title,
        rate: metrics.rateGramsPerHour,
        totalGrams: metrics.totalDuringGrams,
        compliancePct: metrics.compliancePct,
        gi: session.nutrition?.giTolerance ?? 1,
      })),
    [documentedRecords]
  );

  // KPIs de resumen nutricional
  const avgRate =
    documentedRecords.length > 0
      ? Math.round(
          (documentedRecords.reduce((acc, r) => acc + r.metrics.rateGramsPerHour, 0) /
            documentedRecords.length) *
            10
        ) / 10
      : 0;
  const bestRate =
    documentedRecords.length > 0
      ? Math.max(...documentedRecords.map((r) => r.metrics.rateGramsPerHour))
      : 0;
  const avgGi =
    documentedRecords.length > 0
      ? Math.round(
          (documentedRecords.reduce((acc, r) => acc + (r.metrics.giTolerance ?? 1), 0) /
            documentedRecords.length) *
            10
        ) / 10
      : 0;

  const addQuickIntake = (product: string, grams: number) => {
    setDuringDirectCho('');
    setIntakes((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}-${prev.length + 1}`,
        timing: `Min ${(prev.length + 1) * 20}`,
        product,
        gramsCho: grams,
      },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sumIntakes = intakes.reduce((acc, i) => acc + (Number(i.gramsCho) || 0), 0);
    const totalDuring = sumIntakes > 0 ? sumIntakes : Number(duringDirectCho) || 0;

    const nutritionPayload: NutritionData = {
      preSessionGramsCho: preCho ? Number(preCho) : undefined,
      preSessionDetails: preDetails.trim() || undefined,
      duringTotalGramsCho: totalDuring,
      intakes,
      giTolerance,
      notes: notes.trim() || undefined,
    };

    if (mode === 'existing') {
      if (!selectedExistingSession) {
        setFeedback('Selecciona primero una sesión de la lista o crea una nueva.');
        return;
      }
      onSaveSession({
        ...selectedExistingSession,
        nutrition: nutritionPayload,
      });
      setFeedback(`Protocolo CHO guardado en "${selectedExistingSession.title}".`);
      setTimeout(() => setFeedback(null), 4000);
      return;
    }

    const km = Number(distanceKm) || 0;
    const dur = parseTimeToSeconds(durationText);
    if (km <= 0 || dur <= 0) {
      setFeedback('Ingresa distancia (km) y duración válidas (ej. 1:50:00).');
      return;
    }

    const newSession: TrainingSession = {
      id: `cho-sess-${Date.now()}`,
      date,
      turn: 'AM',
      title: title.trim() || `${SESSION_TYPE_LABELS[sessionType]} ${km} km`,
      type: sessionType,
      atAltitude: true,
      mainBlocks: [
        {
          id: `b-${Date.now()}`,
          label: SESSION_TYPE_LABELS[sessionType],
          repetitions: 1,
          distanceKm: km,
          durationSec: dur,
          pauseType: 'ninguna',
        },
      ],
      totalDistanceKm: km,
      totalDurationSec: dur,
      nutrition: nutritionPayload,
      source: 'manual',
    };

    onSaveSession(newSession);
    setTitle('');
    setNotes('');
    setFeedback(
      `Registro guardado: ${totalDuring} g totales (${liveMetrics?.rateGramsPerHour ?? 0} g/h · ${
        liveMetrics?.compliancePct ?? 0
      }% de meta).`
    );
    setTimeout(() => setFeedback(null), 4000);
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

  const complianceBarPct = Math.min(100, liveMetrics?.compliancePct ?? 0);

  return (
    <div className="space-y-6">
      {/* KPIs sencillos y claros de Entrenamiento Digestivo */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 border-t-2 border-t-emerald-500 bg-white p-5 dark:border-[#1E2534] dark:border-t-[#34D399] dark:bg-[#121722]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Meta en fondos / maratón
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-[#34D399]">
            {profile.targetChoPerHour}
            <span className="ml-1 text-xs font-normal text-slate-500">g/h</span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Objetivo digestivo para el 12 Abr
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 border-t-2 border-t-slate-900 bg-white p-5 dark:border-[#1E2534] dark:border-t-[#B4F000] dark:bg-[#121722]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Promedio alcanzado
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-[#B4F000]">
            {documentedRecords.length > 0 ? avgRate.toFixed(1) : '—'}
            <span className="ml-1 text-xs font-normal text-slate-500">g/h</span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {documentedRecords.length} sesión(es) documentada(s)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 border-t-2 border-t-cyan-600 bg-white p-5 dark:border-[#1E2534] dark:border-t-[#22D3EE] dark:bg-[#121722]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Mejor tasa lograda
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-cyan-700 dark:text-[#22D3EE]">
            {documentedRecords.length > 0 ? bestRate.toFixed(1) : '—'}
            <span className="ml-1 text-xs font-normal text-slate-500">g/h</span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {bestRate >= profile.targetChoPerHour * 0.9
              ? '✓ En zona objetivo'
              : 'Escala progresivamente'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 border-t-2 border-t-amber-500 bg-white p-5 dark:border-[#1E2534] dark:border-t-[#F59E0B] dark:bg-[#121722]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tolerancia GI media
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {documentedRecords.length > 0 ? `${avgGi}/5` : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            1 = sin molestias · 5 = malestar severo
          </p>
        </div>
      </section>

      {/* Constructor rápido de Nutrición CHO + Gráfico */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-7 dark:border-[#1E2534] dark:bg-[#121722]"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                Documentar CHO en Sesión Específica o Fondo
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Registra gramos previos, geles/bebidas durante el entreno y tu tolerancia estomacal.
              </p>
            </div>

            <div className="flex shrink-0 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setMode('new')}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'new'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Nuevo fondo / específica
              </button>
              <button
                type="button"
                onClick={() => setMode('existing')}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'existing'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sesión ya guardada ({sessions.length})
              </button>
            </div>
          </div>

          {/* Selección de sesión existente o datos rápidos de nueva sesión */}
          {mode === 'existing' ? (
            <div>
              <label
                htmlFor="cho-existing-session"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Elige la sesión donde quieres añadir o editar los CHO
              </label>
              {linkableSessions.length === 0 ? (
                <p className="mt-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-900/60 dark:text-slate-400">
                  Todavía no tienes sesiones registradas. Cambia a{' '}
                  <strong>Nuevo fondo / específica</strong> para registrarla aquí directamente.
                </p>
              ) : (
                <select
                  id="cho-existing-session"
                  value={selectedSessionId}
                  onChange={(e) => loadSessionIntoForm(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="">— Seleccionar sesión —</option>
                  {linkableSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatShortDate(s.date)} · {s.title} ({s.totalDistanceKm} km ·{' '}
                      {formatDuration(s.totalDurationSec)})
                      {s.nutrition ? ' · [CHO guardado]' : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-12">
              <div className="col-span-1 sm:col-span-4">
                <label htmlFor="nut-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Fecha
                </label>
                <input
                  id="nut-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div className="col-span-1 sm:col-span-4">
                <label htmlFor="nut-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Tipo de entreno
                </label>
                <select
                  id="nut-type"
                  value={sessionType}
                  onChange={(e) => setSessionType(e.target.value as SessionType)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="tirada_larga">Tirada larga / Fondo</option>
                  <option value="tempo_umbral">Sesión específica / Tempo</option>
                  <option value="intervalos_pista">Intervalos / Pista</option>
                  <option value="competicion">Competición / Test</option>
                </select>
              </div>
              <div className="col-span-1 sm:col-span-2">
                <label htmlFor="nut-km" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Km
                </label>
                <input
                  id="nut-km"
                  type="number"
                  step="0.5"
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div className="col-span-1 sm:col-span-2">
                <label htmlFor="nut-dur" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Duración
                </label>
                <input
                  id="nut-dur"
                  type="text"
                  value={durationText}
                  onChange={(e) => setDurationText(e.target.value)}
                  placeholder="1:50:00"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div className="col-span-2 sm:col-span-12">
                <label htmlFor="nut-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nombre de la sesión (opcional)
                </label>
                <input
                  id="nut-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Fondo 34 km Sabana (ensayo geles cada 20 min)"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>
          )}

          {/* Barra visual en tiempo real de g/h vs 90 g/h */}
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900/70">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Tasa calculada:
                </span>
                <span className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {liveMetrics ? liveMetrics.rateGramsPerHour.toFixed(1) : '0.0'} g/h
                </span>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                {liveMetrics?.totalDuringGrams ?? 0} g totales ·{' '}
                <strong>{liveMetrics?.compliancePct ?? 0}%</strong> de {profile.targetChoPerHour}{' '}
                g/h
              </span>
            </div>
            <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${
                  (liveMetrics?.compliancePct ?? 0) >= 90
                    ? 'bg-emerald-500 dark:bg-[#B4F000]'
                    : (liveMetrics?.compliancePct ?? 0) >= 70
                    ? 'bg-cyan-600 dark:bg-[#22D3EE]'
                    : 'bg-amber-500'
                }`}
                style={{ width: `${complianceBarPct}%` }}
              />
            </div>
          </div>

          {/* 1. Consumo Previo */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label htmlFor="nut-pre-g" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                CHO antes de salir (g)
              </label>
              <input
                id="nut-pre-g"
                type="number"
                value={preCho}
                onChange={(e) => setPreCho(e.target.value)}
                placeholder="120"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div className="sm:col-span-8">
              <label htmlFor="nut-pre-txt" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                ¿Qué comiste 2–3 h antes?
              </label>
              <input
                id="nut-pre-txt"
                type="text"
                value={preDetails}
                onChange={(e) => setPreDetails(e.target.value)}
                placeholder="Ej. Avena con miel, pan blanco, banano y gel pre-salida"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          {/* 2. Tomas durante la sesión */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Consumo durante la sesión (añade tomas o ingresa total directo)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PRODUCTS.map((qp) => (
                  <button
                    key={qp.label}
                    type="button"
                    onClick={() => addQuickIntake(qp.product, qp.grams)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-cyan-500 hover:bg-cyan-50 hover:text-cyan-800 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-300 dark:hover:border-[#B4F000]/50 dark:hover:text-[#B4F000]"
                  >
                    {qp.label}
                  </button>
                ))}
              </div>
            </div>

            {intakes.length > 0 ? (
              <div className="space-y-2">
                {intakes.map((item, idx) => (
                  <div key={item.id} className="grid grid-cols-12 items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Momento toma ${idx + 1}`}
                      value={item.timing}
                      onChange={(e) =>
                        setIntakes((prev) =>
                          prev.map((x) =>
                            x.id === item.id ? { ...x, timing: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Min 25"
                      className="col-span-3 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <input
                      type="text"
                      aria-label={`Producto toma ${idx + 1}`}
                      value={item.product}
                      onChange={(e) =>
                        setIntakes((prev) =>
                          prev.map((x) =>
                            x.id === item.id ? { ...x, product: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Gel / Bebida"
                      className="col-span-5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <div className="col-span-3 flex items-center gap-1">
                      <input
                        type="number"
                        aria-label={`Gramos CHO toma ${idx + 1}`}
                        value={item.gramsCho}
                        onChange={(e) =>
                          setIntakes((prev) =>
                            prev.map((x) =>
                              x.id === item.id
                                ? { ...x, gramsCho: Number(e.target.value) || 0 }
                                : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <span className="font-mono text-[11px] text-slate-400">g</span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Eliminar toma ${idx + 1}`}
                      onClick={() => setIntakes((prev) => prev.filter((x) => x.id !== item.id))}
                      className="col-span-1 flex justify-center text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="max-w-xs">
                <label htmlFor="nut-direct-g" className="block text-xs text-slate-500">
                  O escribe directamente el total consumido (g)
                </label>
                <input
                  id="nut-direct-g"
                  type="number"
                  value={duringDirectCho}
                  onChange={(e) => setDuringDirectCho(e.target.value)}
                  placeholder="160"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            )}
          </div>

          {/* 3. Tolerancia GI y Notas */}
          <div className="space-y-3">
            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                ¿Cómo respondió tu estómago? (Tolerancia GI)
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {([1, 2, 3, 4, 5] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setGiTolerance(lvl)}
                    className={`rounded-xl border px-2 py-2 text-xs font-medium transition-colors ${
                      giTolerance === lvl
                        ? 'border-slate-900 bg-slate-900 text-[#D4FF33] dark:border-[#B4F000] dark:bg-[#B4F000] dark:text-[#0B0E14] font-bold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-300'
                    }`}
                  >
                    {GI_LABELS[lvl]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="nut-gi-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Notas de hidratación / absorción
              </label>
              <input
                id="nut-gi-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Excelente absorción tomando 150 ml de agua con cada gel."
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-[#242C3D] dark:bg-[#0B0E14]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="submit"
              className="btn-volt inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition-colors"
            >
              <Check className="h-4 w-4" />
              Guardar registro de CHO
            </button>
            {feedback && (
              <span className="text-xs font-medium text-emerald-700 dark:text-[#34D399]">
                {feedback}
              </span>
            )}
          </div>
        </form>

        {/* Columna derecha: Progresión gráfica CHO */}
        <section className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-5 dark:border-[#1E2534] dark:bg-[#121722]">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Progresión hacia {profile.targetChoPerHour} g/h
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Evolución de tu tasa de carbohidratos por hora en fondos y sesiones específicas.
            </p>
          </div>

          <div className="mt-4 flex-1 min-h-64 w-full" data-testid="nutrition-view-chart">
            {chartData.length === 0 ? (
              <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 p-6 text-center dark:border-slate-800">
                <Utensils className="h-7 w-7 text-slate-300 dark:text-slate-700" />
                <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                  Sin registros de CHO todavía
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                  Cuando guardes tu primer fondo o sesión específica a la izquierda, verás tu
                  progreso hacia los {profile.targetChoPerHour} g/h aquí.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={270}>
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 4 }}>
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
                    formatter={(val, _name, item) => [
                      `${val} g/h (${item.payload.totalGrams} g · GI ${item.payload.gi}/5)`,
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
                    maxBarSize={42}
                    isAnimationActive={false}
                  >
                    {chartData.map((entry) => (
                      <Cell key={entry.id} fill={GI_COLORS[entry.gi] ?? '#22D3EE'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600 dark:bg-[#0B0E14] dark:text-slate-400">
            <strong className="text-slate-800 dark:text-slate-200">Guía práctica: </strong>
            Empieza en 60–70 g/h en enero y sube +10 g/h cada 2 semanas con mezcla glucosa:fructosa
            (1:0.8) hasta dominar 90 g/h sin molestias GI antes del 12 de abril.
          </div>
        </section>
      </div>

      {/* Historial de protocolos documentados */}
      <section className="rounded-2xl border border-slate-200/80 bg-white dark:border-[#1E2534] dark:bg-[#121722]">
        <div className="border-b border-slate-200/80 px-6 py-4 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
            Historial Nutricional de Fondos y Específicas ({documentedRecords.length})
          </h3>
        </div>

        {documentedRecords.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Aún no has documentado protocolos de carbohidratos. Usa el formulario superior para tu
            próxima tirada larga o sesión de ritmo maratón.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  <th className="px-6 py-3">Fecha y Sesión</th>
                  <th className="px-4 py-3 text-right">Previo</th>
                  <th className="px-4 py-3 text-right">Durante</th>
                  <th className="px-4 py-3 text-right">Tasa (g/h)</th>
                  <th className="px-4 py-3 text-right">% Meta</th>
                  <th className="px-4 py-3 text-right">Tolerancia GI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {[...documentedRecords].reverse().map(({ session, metrics }) => (
                  <tr key={session.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-6 py-3.5">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {session.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {formatShortDate(session.date)} · {session.totalDistanceKm} km ·{' '}
                        {formatDuration(session.totalDurationSec)}
                        {session.nutrition?.intakes?.length
                          ? ` · ${session.nutrition.intakes.length} tomas`
                          : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                      {session.nutrition?.preSessionGramsCho
                        ? `${session.nutrition.preSessionGramsCho} g`
                        : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                      {metrics.totalDuringGrams} g
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {metrics.rateGramsPerHour} g/h
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                      {metrics.compliancePct}%
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium">
                      {metrics.giTolerance ? GI_LABELS[metrics.giTolerance] : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
