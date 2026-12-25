import { useMemo, useState } from 'react';
import { Layers, PenLine, Plus, Trash2, Upload, X } from 'lucide-react';
import type {
  AthleteProfile,
  MainBlockRep,
  NutritionIntake,
  PauseType,
  SessionTurn,
  SessionType,
  TrainingSession,
  TrainingZone,
} from '../types/training';
import {
  calculateNutritionMetrics,
  calculateSessionDualLoad,
  computeDurationFromPace,
  formatDuration,
  formatPace,
  normalizeAltitudePaceToSeaLevel,
  parseTimeToSeconds,
  SESSION_TYPE_LABELS,
} from '../utils/physiology';
import {
  parseFitArrayBuffer,
  parseGpxContent,
  parseStravaCsvContent,
  stravaActivityToSessionDraft,
} from '../utils/stravaParser';

export type SessionEntryMode = 'manual_quick' | 'manual_blocks' | 'strava';

interface SessionFormModalProps {
  profile: AthleteProfile;
  zones: TrainingZone[];
  initialSession?: TrainingSession | null;
  initialMode?: SessionEntryMode;
  onSave: (session: TrainingSession) => void;
  onClose: () => void;
}

interface EditableBlock {
  id: string;
  label: string;
  repetitions: number;
  distanceKm: number;
  durationText: string; // mm:ss or h:mm:ss
  targetPaceText: string;
  pauseType: PauseType;
  pauseDurationText: string;
  avgHr: string;
  lactateMmol: string;
}

function makeDefaultBlock(index = 1): EditableBlock {
  return {
    id: `blk-${Date.now()}-${index}`,
    label: index === 1 ? 'Bloque principal' : `Bloque ${index}`,
    repetitions: 1,
    distanceKm: 12,
    durationText: '42:00',
    targetPaceText: '',
    pauseType: 'ninguna',
    pauseDurationText: '',
    avgHr: '',
    lactateMmol: '',
  };
}

function blockToEditable(b: MainBlockRep): EditableBlock {
  return {
    id: b.id,
    label: b.label,
    repetitions: b.repetitions,
    distanceKm: b.distanceKm,
    durationText: formatDuration(b.durationSec),
    targetPaceText: b.targetPaceSecPerKm ? formatPace(b.targetPaceSecPerKm) : '',
    pauseType: b.pauseType,
    pauseDurationText: b.pauseDurationSec ? formatDuration(b.pauseDurationSec) : '',
    avgHr: b.avgHr ? String(b.avgHr) : '',
    lactateMmol: b.lactateMmol ? String(b.lactateMmol) : '',
  };
}

function resolveInitialMode(
  initialMode: SessionEntryMode | undefined,
  initialSession: TrainingSession | null | undefined
): SessionEntryMode {
  if (initialMode) return initialMode;
  if (initialSession) {
    const hasStructured =
      Boolean(initialSession.warmup) ||
      Boolean(initialSession.cooldown) ||
      initialSession.mainBlocks.length > 1 ||
      (initialSession.mainBlocks[0]?.repetitions ?? 1) > 1;
    return hasStructured ? 'manual_blocks' : 'manual_quick';
  }
  return 'manual_quick';
}

export function SessionFormModal({
  profile,
  zones,
  initialSession,
  initialMode,
  onSave,
  onClose,
}: SessionFormModalProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const defaultCycleDate =
    todayIso >= profile.cycleStartDate && todayIso <= profile.goalDate
      ? todayIso
      : profile.cycleStartDate || '2027-01-01';

  const [entryMode, setEntryMode] = useState<SessionEntryMode>(() =>
    resolveInitialMode(initialMode, initialSession)
  );

  const [date, setDate] = useState(initialSession?.date ?? defaultCycleDate);
  const [turn, setTurn] = useState<SessionTurn>(initialSession?.turn ?? 'AM');
  const [title, setTitle] = useState(initialSession?.title ?? '');
  const [type, setType] = useState<SessionType>(initialSession?.type ?? 'aerobico');
  const [atAltitude, setAtAltitude] = useState<boolean>(initialSession?.atAltitude ?? true);
  const [source, setSource] = useState<TrainingSession['source']>(
    initialSession?.source ?? 'manual'
  );

  // Registro manual rápido (Distancia + Tiempo total o Ritmo medio)
  const [quickDistanceKm, setQuickDistanceKm] = useState<string>(
    initialSession && initialSession.totalDistanceKm > 0
      ? String(initialSession.totalDistanceKm)
      : ''
  );
  const [quickInputBy, setQuickInputBy] = useState<'duration' | 'pace'>('duration');
  const [quickDurationText, setQuickDurationText] = useState<string>(
    initialSession && initialSession.totalDurationSec > 0
      ? formatDuration(initialSession.totalDurationSec)
      : ''
  );
  const [quickPaceText, setQuickPaceText] = useState<string>(() => {
    if (
      initialSession &&
      initialSession.totalDistanceKm > 0 &&
      initialSession.totalDurationSec > 0
    ) {
      return formatPace(initialSession.totalDurationSec / initialSession.totalDistanceKm);
    }
    return '';
  });

  // Calentamiento / Enfriamiento (modo bloques)
  const [useWarmup, setUseWarmup] = useState(Boolean(initialSession?.warmup));
  const [wuKm, setWuKm] = useState(initialSession?.warmup?.distanceKm ?? 4);
  const [wuTime, setWuTime] = useState(
    initialSession?.warmup ? formatDuration(initialSession.warmup.durationSec) : '15:30'
  );
  const [wuHr, setWuHr] = useState(
    initialSession?.warmup?.avgHr ? String(initialSession.warmup.avgHr) : ''
  );

  const [useCooldown, setUseCooldown] = useState(Boolean(initialSession?.cooldown));
  const [cdKm, setCdKm] = useState(initialSession?.cooldown?.distanceKm ?? 4);
  const [cdTime, setCdTime] = useState(
    initialSession?.cooldown ? formatDuration(initialSession.cooldown.durationSec) : '16:00'
  );
  const [cdHr, setCdHr] = useState(
    initialSession?.cooldown?.avgHr ? String(initialSession.cooldown.avgHr) : ''
  );

  // Bloques principales
  const [blocks, setBlocks] = useState<EditableBlock[]>(
    initialSession && initialSession.mainBlocks.length > 0
      ? initialSession.mainBlocks.map(blockToEditable)
      : [makeDefaultBlock(1)]
  );

  // Globales fisiológicas
  const [avgHr, setAvgHr] = useState(initialSession?.avgHr ? String(initialSession.avgHr) : '');
  const [maxHr, setMaxHr] = useState(initialSession?.maxHr ? String(initialSession.maxHr) : '');
  const [rpe, setRpe] = useState<string>(initialSession?.rpe ? String(initialSession.rpe) : '');
  const [postLactate, setPostLactate] = useState(
    initialSession?.postLactateMmol ? String(initialSession.postLactateMmol) : ''
  );
  const [notes, setNotes] = useState(initialSession?.notes ?? '');

  // Nutrición CHO
  const [preCho, setPreCho] = useState(
    initialSession?.nutrition?.preSessionGramsCho
      ? String(initialSession.nutrition.preSessionGramsCho)
      : ''
  );
  const [preDetails, setPreDetails] = useState(initialSession?.nutrition?.preSessionDetails ?? '');
  const [duringDirectCho, setDuringDirectCho] = useState(
    initialSession?.nutrition?.duringTotalGramsCho
      ? String(initialSession.nutrition.duringTotalGramsCho)
      : ''
  );
  const [intakes, setIntakes] = useState<NutritionIntake[]>(
    initialSession?.nutrition?.intakes ?? []
  );
  const [giTolerance, setGiTolerance] = useState<1 | 2 | 3 | 4 | 5 | undefined>(
    initialSession?.nutrition?.giTolerance
  );
  const [nutNotes, setNutNotes] = useState(initialSession?.nutrition?.notes ?? '');
  const [showNutritionOverride, setShowNutritionOverride] = useState(
    Boolean(initialSession?.nutrition)
  );

  // Importación Strava
  const [importFeedback, setImportFeedback] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(
    null
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  // Cálculos en vivo del modo manual rápido
  const quickDistNum = Math.max(0, Number(quickDistanceKm) || 0);
  const quickDurationSec = useMemo(() => {
    if (quickInputBy === 'pace') {
      return computeDurationFromPace(quickDistNum, quickPaceText);
    }
    return parseTimeToSeconds(quickDurationText);
  }, [quickInputBy, quickDistNum, quickPaceText, quickDurationText]);

  const quickPaceSecPerKm =
    quickDistNum > 0 && quickDurationSec > 0 ? quickDurationSec / quickDistNum : 0;

  // Cambio fluido entre pestañas preservando distancia/tiempo
  const handleSwitchMode = (nextMode: SessionEntryMode) => {
    setValidationError(null);
    if (nextMode === 'manual_blocks' && entryMode === 'manual_quick') {
      if (quickDistNum > 0 && quickDurationSec > 0 && blocks.length === 1) {
        setBlocks([
          {
            ...blocks[0],
            label: title.trim() || 'Bloque principal',
            repetitions: 1,
            distanceKm: quickDistNum,
            durationText: formatDuration(quickDurationSec),
            avgHr: avgHr || blocks[0].avgHr,
          },
        ]);
      }
    } else if (nextMode === 'manual_quick' && entryMode === 'manual_blocks') {
      const bKm =
        (useWarmup ? Number(wuKm) || 0 : 0) +
        (useCooldown ? Number(cdKm) || 0 : 0) +
        blocks.reduce((acc, b) => acc + (Number(b.distanceKm) || 0) * Math.max(1, Number(b.repetitions) || 1), 0);
      const bSec =
        (useWarmup ? parseTimeToSeconds(wuTime) : 0) +
        (useCooldown ? parseTimeToSeconds(cdTime) : 0) +
        blocks.reduce((acc, b) => acc + parseTimeToSeconds(b.durationText) * Math.max(1, Number(b.repetitions) || 1), 0);
      if (bKm > 0 && !quickDistanceKm) {
        setQuickDistanceKm(String(Math.round(bKm * 100) / 100));
      }
      if (bSec > 0 && !quickDurationText) {
        setQuickDurationText(formatDuration(bSec));
      }
    }
    setEntryMode(nextMode);
  };

  // Construimos el borrador de sesión en vivo para vista previa del Motor Dual y CHO
  const draftSession: TrainingSession = useMemo(() => {
    const sumIntakes = intakes.reduce((acc, i) => acc + (Number(i.gramsCho) || 0), 0);
    const hasNutrition =
      Boolean(preCho) ||
      Boolean(duringDirectCho) ||
      sumIntakes > 0 ||
      Boolean(giTolerance) ||
      Boolean(preDetails.trim()) ||
      Boolean(nutNotes.trim());

    const nutritionObj = hasNutrition
      ? {
          preSessionGramsCho: preCho ? Number(preCho) : undefined,
          preSessionDetails: preDetails.trim() || undefined,
          duringTotalGramsCho:
            sumIntakes > 0 ? sumIntakes : duringDirectCho ? Number(duringDirectCho) : undefined,
          intakes,
          giTolerance,
          notes: nutNotes.trim() || undefined,
        }
      : undefined;

    if (entryMode === 'manual_quick') {
      const singleBlock: MainBlockRep[] =
        quickDistNum > 0 && quickDurationSec > 0
          ? [
              {
                id: initialSession?.mainBlocks[0]?.id ?? `blk-manual-${Date.now()}`,
                label: title.trim() || SESSION_TYPE_LABELS[type],
                repetitions: 1,
                distanceKm: Math.round(quickDistNum * 100) / 100,
                durationSec: Math.round(quickDurationSec),
                pauseType: 'ninguna',
                avgHr: avgHr ? Number(avgHr) : undefined,
                lactateMmol: postLactate ? Number(postLactate) : undefined,
              },
            ]
          : [];

      return {
        id: initialSession?.id ?? `sess-${Date.now()}`,
        date,
        turn,
        title: title.trim() || SESSION_TYPE_LABELS[type],
        type,
        atAltitude,
        mainBlocks: singleBlock,
        totalDistanceKm: Math.round(quickDistNum * 100) / 100,
        totalDurationSec: Math.round(quickDurationSec),
        avgHr: avgHr ? Number(avgHr) : undefined,
        maxHr: maxHr ? Number(maxHr) : undefined,
        rpe: rpe ? Number(rpe) : undefined,
        postLactateMmol: postLactate ? Number(postLactate) : undefined,
        notes: notes.trim() || undefined,
        nutrition: nutritionObj,
        source: initialSession?.source ?? 'manual',
      };
    }

    const parsedBlocks: MainBlockRep[] = blocks.map((b) => ({
      id: b.id,
      label: b.label.trim() || 'Bloque',
      repetitions: Math.max(1, Number(b.repetitions) || 1),
      distanceKm: Math.max(0, Number(b.distanceKm) || 0),
      durationSec: parseTimeToSeconds(b.durationText),
      targetPaceSecPerKm: b.targetPaceText ? parseTimeToSeconds(b.targetPaceText) : undefined,
      pauseType: b.pauseType,
      pauseDurationSec: b.pauseDurationText ? parseTimeToSeconds(b.pauseDurationText) : undefined,
      avgHr: b.avgHr ? Number(b.avgHr) : undefined,
      lactateMmol: b.lactateMmol ? Number(b.lactateMmol) : undefined,
    }));

    const warmup =
      useWarmup && wuKm > 0
        ? {
            distanceKm: Number(wuKm) || 0,
            durationSec: parseTimeToSeconds(wuTime),
            avgHr: wuHr ? Number(wuHr) : undefined,
          }
        : undefined;

    const cooldown =
      useCooldown && cdKm > 0
        ? {
            distanceKm: Number(cdKm) || 0,
            durationSec: parseTimeToSeconds(cdTime),
            avgHr: cdHr ? Number(cdHr) : undefined,
          }
        : undefined;

    let totalKm = (warmup?.distanceKm ?? 0) + (cooldown?.distanceKm ?? 0);
    let totalSec = (warmup?.durationSec ?? 0) + (cooldown?.durationSec ?? 0);
    for (const b of parsedBlocks) {
      totalKm += b.distanceKm * b.repetitions;
      totalSec += b.durationSec * b.repetitions;
    }

    return {
      id: initialSession?.id ?? `sess-${Date.now()}`,
      date,
      turn,
      title: title.trim() || SESSION_TYPE_LABELS[type],
      type,
      atAltitude,
      warmup,
      mainBlocks: parsedBlocks,
      cooldown,
      totalDistanceKm: Math.round(totalKm * 100) / 100,
      totalDurationSec: Math.round(totalSec),
      avgHr: avgHr ? Number(avgHr) : undefined,
      maxHr: maxHr ? Number(maxHr) : undefined,
      rpe: rpe ? Number(rpe) : undefined,
      postLactateMmol: postLactate ? Number(postLactate) : undefined,
      notes: notes.trim() || undefined,
      nutrition: nutritionObj,
      source,
    };
  }, [
    entryMode,
    quickDistNum,
    quickDurationSec,
    blocks,
    useWarmup,
    wuKm,
    wuTime,
    wuHr,
    useCooldown,
    cdKm,
    cdTime,
    cdHr,
    intakes,
    preCho,
    duringDirectCho,
    giTolerance,
    preDetails,
    nutNotes,
    initialSession?.id,
    initialSession?.mainBlocks,
    initialSession?.source,
    date,
    turn,
    title,
    type,
    atAltitude,
    avgHr,
    maxHr,
    rpe,
    postLactate,
    notes,
    source,
  ]);

  const liveLoad = useMemo(
    () => calculateSessionDualLoad(draftSession, profile, zones),
    [draftSession, profile, zones]
  );

  const isSpecificOrLong =
    type === 'tirada_larga' ||
    type === 'tempo_umbral' ||
    type === 'intervalos_pista' ||
    type === 'competicion' ||
    draftSession.totalDurationSec >= 5400;

  const highlightNutrition = isSpecificOrLong || showNutritionOverride;

  const liveNutrition = useMemo(
    () =>
      calculateNutritionMetrics(
        draftSession.nutrition,
        draftSession.totalDurationSec,
        profile.targetChoPerHour
      ),
    [draftSession.nutrition, draftSession.totalDurationSec, profile.targetChoPerHour]
  );

  const handleStravaImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFeedback(null);

    try {
      const lower = file.name.toLowerCase();
      let parsed;
      if (lower.endsWith('.gpx')) {
        const text = await file.text();
        parsed = parseGpxContent(text, file.name);
      } else if (lower.endsWith('.csv')) {
        const text = await file.text();
        parsed = parseStravaCsvContent(text, file.name);
      } else if (lower.endsWith('.fit')) {
        const buf = await file.arrayBuffer();
        parsed = parseFitArrayBuffer(buf, file.name);
      } else {
        throw new Error('Formato no soportado. Usa archivos .gpx, .csv o .fit de Strava.');
      }

      const draft = stravaActivityToSessionDraft(parsed);
      if (draft.date) setDate(draft.date);
      if (draft.title) setTitle(draft.title);
      if (draft.type) setType(draft.type);
      if (draft.avgHr) setAvgHr(String(draft.avgHr));
      if (draft.maxHr) setMaxHr(String(draft.maxHr));
      if (draft.notes) setNotes(draft.notes);
      if (draft.source) setSource(draft.source);
      if (draft.mainBlocks && draft.mainBlocks.length > 0) {
        setBlocks(draft.mainBlocks.map(blockToEditable));
        setUseWarmup(false);
        setUseCooldown(false);
      }
      setQuickDistanceKm(String(parsed.totalDistanceKm));
      setQuickDurationText(formatDuration(parsed.totalDurationSec));
      setEntryMode('manual_blocks');

      setImportFeedback({
        kind: 'ok',
        msg: `Precargado "${parsed.title}" (${parsed.totalDistanceKm} km · ${formatDuration(
          parsed.totalDurationSec
        )} · ${parsed.mainBlocks.length} parciales). Revisa los bloques y añade lactato, PSE o CHO.`,
      });
    } catch (err) {
      setImportFeedback({
        kind: 'err',
        msg: err instanceof Error ? err.message : 'No se pudo importar el archivo.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const updateBlock = (id: string, patch: Partial<EditableBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const addIntakeRow = () => {
    setIntakes((prev) => [
      ...prev,
      {
        id: `int-${Date.now()}-${prev.length + 1}`,
        timing: `Min ${(prev.length + 1) * 25}`,
        product: 'Gel 40 g (1:0.8)',
        gramsCho: 40,
      },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setValidationError('Selecciona una fecha válida.');
      return;
    }
    if (entryMode === 'strava') {
      setValidationError('Sube un archivo GPX/CSV/FIT de Strava o cambia a Manual rápido / Manual por bloques.');
      return;
    }
    if (draftSession.totalDistanceKm <= 0 || draftSession.totalDurationSec <= 0) {
      setValidationError(
        entryMode === 'manual_quick'
          ? 'Ingresa la distancia (km) y el tiempo total o ritmo medio para guardar la sesión manual.'
          : 'Ingresa al menos un bloque con distancia y duración mayores a cero.'
      );
      return;
    }
    setValidationError(null);
    onSave(draftSession);
  };

  const seaLevelQuickPace =
    atAltitude && quickPaceSecPerKm > 0
      ? normalizeAltitudePaceToSeaLevel(quickPaceSecPerKm, profile.altitudeAdjustmentPct)
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-modal-title"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-xs sm:p-6"
    >
      <div className="my-4 w-full max-w-4xl rounded-2xl border border-slate-200/80 bg-white shadow-2xl dark:border-[#1E2534] dark:bg-[#121722]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-[#1E2534]">
          <div>
            <h2
              id="session-modal-title"
              className="text-lg font-semibold text-slate-900 dark:text-white"
            >
              {initialSession ? 'Editar sesión de entrenamiento' : 'Subir sesión de entrenamiento'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Registra manualmente en segundos, arma series por bloques o importa desde Strava.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar formulario de sesión"
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/[0.06] dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 p-6">
          {/* Selector de modo: Manual rápido / Manual por bloques / Importar Strava */}
          <div
            role="tablist"
            aria-label="Modo de registro de sesión"
            className="grid grid-cols-1 gap-2 rounded-xl bg-slate-100 p-1.5 sm:grid-cols-3 dark:bg-[#0B0E14]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={entryMode === 'manual_quick'}
              onClick={() => handleSwitchMode('manual_quick')}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors ${
                entryMode === 'manual_quick'
                  ? 'bg-slate-900 text-[#D4FF33] shadow-xs dark:bg-[#B4F000]/15 dark:text-[#B4F000]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <PenLine className="h-4 w-4" />
              <span>Manual rápido</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={entryMode === 'manual_blocks'}
              onClick={() => handleSwitchMode('manual_blocks')}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors ${
                entryMode === 'manual_blocks'
                  ? 'bg-slate-900 text-[#D4FF33] shadow-xs dark:bg-[#B4F000]/15 dark:text-[#B4F000]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Layers className="h-4 w-4" />
              <span>Manual por bloques</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={entryMode === 'strava'}
              onClick={() => handleSwitchMode('strava')}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors ${
                entryMode === 'strava'
                  ? 'bg-slate-900 text-[#D4FF33] shadow-xs dark:bg-[#B4F000]/15 dark:text-[#B4F000]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Upload className="h-4 w-4" />
              <span>Importar Strava</span>
            </button>
          </div>

          {/* Feedback de importación Strava (si acaba de importar) */}
          {importFeedback && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs font-medium ${
                importFeedback.kind === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
              }`}
            >
              {importFeedback.msg}
            </div>
          )}

          {/* MODO 3: IMPORTAR STRAVA */}
          {entryMode === 'strava' ? (
            <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-8 text-center dark:border-[#283247] dark:bg-[#0B0E14]/70">
              <Upload className="mx-auto h-8 w-8 text-cyan-700 dark:text-[#22D3EE]" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Subir archivo de Strava (CSV / GPX / FIT)
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Precargamos automáticamente fecha, distancia, tiempo, parciales y frecuencia cardíaca.
                Luego podrás revisar los bloques y añadir PSE, lactato y CHO.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <label className="btn-volt inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors">
                  <Upload className="h-4 w-4" />
                  <span>Seleccionar archivo .gpx / .csv / .fit</span>
                  <input
                    type="file"
                    accept=".gpx,.csv,.fit"
                    onChange={handleStravaImport}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => handleSwitchMode('manual_quick')}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#283247] dark:bg-[#121722] dark:text-slate-200"
                >
                  Prefiero subirla manualmente
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Variables globales */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <label
                    htmlFor="sess-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Fecha
                  </label>
                  <input
                    id="sess-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="sess-turn"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Turno
                  </label>
                  <select
                    id="sess-turn"
                    value={turn}
                    onChange={(e) => setTurn(e.target.value as SessionTurn)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="AM">AM</option>
                    <option value="PM">PM (Doble)</option>
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor="sess-type"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Tipo de sesión
                  </label>
                  <select
                    id="sess-type"
                    value={type}
                    onChange={(e) => setType(e.target.value as SessionType)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {(Object.keys(SESSION_TYPE_LABELS) as SessionType[]).map((k) => (
                      <option key={k} value={k}>
                        {SESSION_TYPE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor="sess-env"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Entorno
                  </label>
                  <select
                    id="sess-env"
                    value={atAltitude ? 'alt' : 'sl'}
                    onChange={(e) => setAtAltitude(e.target.value === 'alt')}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="alt">Bogotá (+{profile.altitudeAdjustmentPct}%)</option>
                    <option value="sl">Nivel del mar</option>
                  </select>
                </div>

                <div className="sm:col-span-12">
                  <label
                    htmlFor="sess-title"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Nombre de la sesión (opcional)
                  </label>
                  <input
                    id="sess-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej. Rodaje aeróbico Parque Simón Bolívar o Fondo 34 km Sabana"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* MODO 1: MANUAL RÁPIDO */}
              {entryMode === 'manual_quick' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 dark:border-[#B4F000]/25 dark:bg-[#0B0E14]/90">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Datos principales de la sesión manual
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Ingresa distancia y tiempo total, o si prefieres ingresa tu ritmo medio por km.
                      </p>
                    </div>

                    <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-[#242C3D] dark:bg-[#121722]">
                      <button
                        type="button"
                        onClick={() => setQuickInputBy('duration')}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                          quickInputBy === 'duration'
                            ? 'bg-slate-900 text-[#D4FF33] dark:bg-[#B4F000] dark:text-[#0B0E14]'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Por tiempo total
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!quickPaceText && quickPaceSecPerKm > 0) {
                            setQuickPaceText(formatPace(quickPaceSecPerKm));
                          }
                          setQuickInputBy('pace');
                        }}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                          quickInputBy === 'pace'
                            ? 'bg-slate-900 text-[#D4FF33] dark:bg-[#B4F000] dark:text-[#0B0E14]'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Por ritmo (/km)
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="quick-distance"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Distancia total (km)
                      </label>
                      <input
                        id="quick-distance"
                        type="number"
                        step="0.1"
                        min="0"
                        value={quickDistanceKm}
                        onChange={(e) => setQuickDistanceKm(e.target.value)}
                        placeholder="Ej. 18.0"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base font-semibold text-slate-900 dark:border-[#283247] dark:bg-[#121722] dark:text-white"
                      />
                    </div>

                    {quickInputBy === 'duration' ? (
                      <div>
                        <label
                          htmlFor="quick-duration"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Tiempo total (H:MM:SS o MM:SS)
                        </label>
                        <input
                          id="quick-duration"
                          type="text"
                          value={quickDurationText}
                          onChange={(e) => setQuickDurationText(e.target.value)}
                          placeholder="Ej. 1:06:00 o 58:30"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base font-semibold text-slate-900 dark:border-[#283247] dark:bg-[#121722] dark:text-white"
                        />
                      </div>
                    ) : (
                      <div>
                        <label
                          htmlFor="quick-pace"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Ritmo promedio (MM:SS /km)
                        </label>
                        <input
                          id="quick-pace"
                          type="text"
                          value={quickPaceText}
                          onChange={(e) => setQuickPaceText(e.target.value)}
                          placeholder="Ej. 3:40"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base font-semibold text-slate-900 dark:border-[#283247] dark:bg-[#121722] dark:text-white"
                        />
                      </div>
                    )}

                    <div className="flex flex-col justify-center rounded-lg border border-slate-200/80 bg-white px-3.5 py-2 dark:border-[#1E2534] dark:bg-[#121722]">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {quickInputBy === 'duration' ? 'Ritmo medio calculado' : 'Tiempo total estimado'}
                      </span>
                      <span className="mt-0.5 font-mono text-lg font-bold tabular-nums text-cyan-700 dark:text-[#B4F000]">
                        {quickInputBy === 'duration'
                          ? quickPaceSecPerKm > 0
                            ? `${formatPace(quickPaceSecPerKm)} /km`
                            : '—'
                          : quickDurationSec > 0
                          ? formatDuration(quickDurationSec)
                          : '—'}
                      </span>
                      {seaLevelQuickPace && (
                        <span className="font-mono text-[11px] text-slate-500 dark:text-[#22D3EE]">
                          Eq. nivel del mar: {formatPace(seaLevelQuickPace)}/km
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('manual_blocks')}
                      className="text-xs font-medium text-cyan-700 hover:underline dark:text-[#22D3EE]"
                    >
                      ¿Hiciste series, calentamiento o lactato por bloque? Desglosar en bloques →
                    </button>
                  </div>
                </div>
              )}

              {/* MODO 2: MANUAL POR BLOQUES */}
              {entryMode === 'manual_blocks' && (
                <div className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Bloques y parciales (calentamiento, series y enfriamiento)
                    </h3>
                    <div className="flex items-center gap-4 text-xs">
                      <label className="flex cursor-pointer items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={useWarmup}
                          onChange={(e) => setUseWarmup(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        Calentamiento
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={useCooldown}
                          onChange={(e) => setUseCooldown(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        Enfriamiento
                      </label>
                    </div>
                  </div>

                  {useWarmup && (
                    <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                      <div>
                        <label htmlFor="wu-km" className="block text-[11px] font-medium text-slate-500">
                          Calentamiento (km)
                        </label>
                        <input
                          id="wu-km"
                          type="number"
                          step="0.1"
                          min="0"
                          value={wuKm}
                          onChange={(e) => setWuKm(Number(e.target.value))}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label htmlFor="wu-time" className="block text-[11px] font-medium text-slate-500">
                          Tiempo (MM:SS)
                        </label>
                        <input
                          id="wu-time"
                          type="text"
                          value={wuTime}
                          onChange={(e) => setWuTime(e.target.value)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label htmlFor="wu-hr" className="block text-[11px] font-medium text-slate-500">
                          FC media (lpm)
                        </label>
                        <input
                          id="wu-hr"
                          type="number"
                          value={wuHr}
                          onChange={(e) => setWuHr(e.target.value)}
                          placeholder="138"
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  )}

                  {/* Bloques principales */}
                  <div className="space-y-3">
                    {blocks.map((blk, idx) => {
                      const durSec = parseTimeToSeconds(blk.durationText);
                      const paceSec = blk.distanceKm > 0 && durSec > 0 ? durSec / blk.distanceKm : 0;
                      return (
                        <div
                          key={blk.id}
                          className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800"
                        >
                          <div className="mb-2.5 flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              Bloque {idx + 1} · Ritmo real:{' '}
                              <span className="font-mono text-blue-600 dark:text-blue-400">
                                {formatPace(paceSec)}/km
                              </span>
                            </span>
                            {blocks.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setBlocks((prev) => prev.filter((x) => x.id !== blk.id))}
                                aria-label={`Eliminar bloque ${idx + 1}`}
                                className="text-xs text-slate-500 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                            <div className="col-span-2">
                              <label className="block text-[11px] text-slate-500">Descripción</label>
                              <input
                                type="text"
                                value={blk.label}
                                onChange={(e) => updateBlock(blk.id, { label: e.target.value })}
                                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-500">Reps</label>
                              <input
                                type="number"
                                min="1"
                                value={blk.repetitions}
                                onChange={(e) =>
                                  updateBlock(blk.id, { repetitions: Math.max(1, Number(e.target.value)) })
                                }
                                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-500">Dist/rep (km)</label>
                              <input
                                type="number"
                                step="0.05"
                                min="0"
                                value={blk.distanceKm}
                                onChange={(e) =>
                                  updateBlock(blk.id, { distanceKm: Number(e.target.value) })
                                }
                                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-500">Tiempo/rep</label>
                              <input
                                type="text"
                                value={blk.durationText}
                                onChange={(e) => updateBlock(blk.id, { durationText: e.target.value })}
                                placeholder="15:30"
                                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-500">Ritmo obj.</label>
                              <input
                                type="text"
                                value={blk.targetPaceText}
                                onChange={(e) => updateBlock(blk.id, { targetPaceText: e.target.value })}
                                placeholder="3:14"
                                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>

                            <div className="col-span-2 sm:col-span-2">
                              <label className="block text-[11px] text-slate-500">Tipo de pausa</label>
                              <select
                                value={blk.pauseType}
                                onChange={(e) =>
                                  updateBlock(blk.id, { pauseType: e.target.value as PauseType })
                                }
                                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                              >
                                <option value="ninguna">Sin pausa (continuo)</option>
                                <option value="activa">Pausa activa (trote)</option>
                                <option value="estatica">Pausa estática</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-500">Dur. pausa</label>
                              <input
                                type="text"
                                value={blk.pauseDurationText}
                                onChange={(e) =>
                                  updateBlock(blk.id, { pauseDurationText: e.target.value })
                                }
                                placeholder="2:00"
                                disabled={blk.pauseType === 'ninguna'}
                                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-500">FC bloque</label>
                              <input
                                type="number"
                                value={blk.avgHr}
                                onChange={(e) => updateBlock(blk.id, { avgHr: e.target.value })}
                                placeholder="170"
                                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>
                            <div className="col-span-2">
                              <label className="block text-[11px] text-slate-500">
                                Lactato bloque (mmol/L)
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                value={blk.lactateMmol}
                                onChange={(e) => updateBlock(blk.id, { lactateMmol: e.target.value })}
                                placeholder="2.6"
                                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setBlocks((prev) => [...prev, makeDefaultBlock(prev.length + 1)])}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Añadir bloque / repetición
                    </button>
                  </div>

                  {useCooldown && (
                    <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                      <div>
                        <label htmlFor="cd-km" className="block text-[11px] font-medium text-slate-500">
                          Enfriamiento (km)
                        </label>
                        <input
                          id="cd-km"
                          type="number"
                          step="0.1"
                          min="0"
                          value={cdKm}
                          onChange={(e) => setCdKm(Number(e.target.value))}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label htmlFor="cd-time" className="block text-[11px] font-medium text-slate-500">
                          Tiempo (MM:SS)
                        </label>
                        <input
                          id="cd-time"
                          type="text"
                          value={cdTime}
                          onChange={(e) => setCdTime(e.target.value)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label htmlFor="cd-hr" className="block text-[11px] font-medium text-slate-500">
                          FC media (lpm)
                        </label>
                        <input
                          id="cd-hr"
                          type="number"
                          value={cdHr}
                          onChange={(e) => setCdHr(e.target.value)}
                          placeholder="140"
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Previsualización en vivo del Motor Dual de Carga */}
              <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-slate-50 sm:grid-cols-4 dark:divide-[#1E2534] dark:border-[#1E2534] dark:bg-[#0B0E14]">
                <div className="p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Total sesión</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                    {draftSession.totalDistanceKm.toFixed(2)} km ·{' '}
                    {formatDuration(draftSession.totalDurationSec)}
                  </div>
                  <div className="font-mono text-[11px] tabular-nums text-slate-500">
                    Ritmo {formatPace(liveLoad.avgPaceSecPerKm)}/km
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Escala Fisiológica (rTSS/TRIMP)
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-cyan-700 dark:text-[#22D3EE]">
                    {liveLoad.physiologicalScore}{' '}
                    <span className="text-[11px] font-normal text-slate-500">
                      (rTSS {liveLoad.rTss}
                      {liveLoad.trimp ? ` · TRIMP ${liveLoad.trimp}` : ''})
                    </span>
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Índice Diario (0–100)
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-[#B4F000]">
                    {liveLoad.dailyImpactIndex}/100{' '}
                    <span className="font-sans text-xs font-medium text-slate-600 dark:text-slate-300">
                      · {liveLoad.dailyImpactLabel}
                    </span>
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Precisión del cálculo
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {liveLoad.precisionLevel}{' '}
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      ({liveLoad.precisionPercent}%)
                    </span>
                  </div>
                </div>
              </div>

              {/* Variables fisiológicas globales */}
              <div className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-4 dark:border-slate-800">
                <div>
                  <label
                    htmlFor="sess-avghr"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    FC media (lpm)
                  </label>
                  <input
                    id="sess-avghr"
                    type="number"
                    value={avgHr}
                    onChange={(e) => setAvgHr(e.target.value)}
                    placeholder="Opcional · 158"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sess-maxhr"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    FC máxima (lpm)
                  </label>
                  <input
                    id="sess-maxhr"
                    type="number"
                    value={maxHr}
                    onChange={(e) => setMaxHr(e.target.value)}
                    placeholder="Opcional · 176"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sess-rpe"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    PSE / RPE (1–10)
                  </label>
                  <input
                    id="sess-rpe"
                    type="number"
                    min="1"
                    max="10"
                    value={rpe}
                    onChange={(e) => setRpe(e.target.value)}
                    placeholder="Opcional · 7"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sess-lac"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Lactato post (mmol/L)
                  </label>
                  <input
                    id="sess-lac"
                    type="number"
                    step="0.1"
                    value={postLactate}
                    onChange={(e) => setPostLactate(e.target.value)}
                    placeholder="Opcional · 2.8"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>

              {/* Módulo de Nutrición y Entrenamiento Digestivo (CHO) */}
              <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Nutrición y Carbohidratos (CHO · Meta {profile.targetChoPerHour} g/h)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isSpecificOrLong
                        ? 'Abierto automáticamente para sesiones específicas, fondos y competiciones.'
                        : 'Opcional para rodajes suaves; puedes abrirlo cuando necesites.'}
                    </p>
                  </div>
                  {!highlightNutrition && (
                    <button
                      type="button"
                      onClick={() => setShowNutritionOverride(true)}
                      className="text-xs font-medium text-emerald-700 hover:underline dark:text-[#34D399]"
                    >
                      Añadir registro de CHO
                    </button>
                  )}
                </div>

                {highlightNutrition && (
                  <div className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/40">
                    {/* Resumen automático tasa g/h */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Tasa calculada durante sesión:
                        </span>
                        <span className="font-mono text-lg font-bold tabular-nums text-blue-700 dark:text-blue-400">
                          {liveNutrition ? `${liveNutrition.rateGramsPerHour} g/h` : '0 g/h'}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                          ({liveNutrition?.totalDuringGrams ?? 0} g en{' '}
                          {liveNutrition?.durationHours ?? 0} h · {liveNutrition?.compliancePct ?? 0}%
                          de meta)
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="cho-pre"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          CHO Pre-sesión (g)
                        </label>
                        <input
                          id="cho-pre"
                          type="number"
                          value={preCho}
                          onChange={(e) => setPreCho(e.target.value)}
                          placeholder="120"
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="cho-pre-desc"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Detalle previo (desayuno, bebida, gel pre-salida)
                        </label>
                        <input
                          id="cho-pre-desc"
                          type="text"
                          value={preDetails}
                          onChange={(e) => setPreDetails(e.target.value)}
                          placeholder="Ej. Arroz con miel + bebida 35 g 2.5 h antes"
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    </div>

                    {/* Tomas parciales o total directo */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          Consumo durante la sesión (tomas parciales o total directo)
                        </span>
                        <button
                          type="button"
                          onClick={addIntakeRow}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Añadir toma (gel/bebida)
                        </button>
                      </div>

                      {intakes.length === 0 ? (
                        <div className="max-w-xs">
                          <label
                            htmlFor="cho-during-direct"
                            className="block text-[11px] text-slate-500"
                          >
                            Total CHO durante sesión (g)
                          </label>
                          <input
                            id="cho-during-direct"
                            type="number"
                            value={duringDirectCho}
                            onChange={(e) => setDuringDirectCho(e.target.value)}
                            placeholder="180"
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      ) : (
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
                                placeholder="Min 25 / Km 8"
                                className="col-span-3 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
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
                                placeholder="Gel 40g / Bidón"
                                className="col-span-5 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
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
                                className="col-span-3 rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                              />
                              <button
                                type="button"
                                aria-label={`Quitar toma ${idx + 1}`}
                                onClick={() =>
                                  setIntakes((prev) => prev.filter((x) => x.id !== item.id))
                                }
                                className="col-span-1 flex justify-center text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Tolerancia GI + notas */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Tolerancia Gastrointestinal (1 = sin molestias, 5 = severo)
                        </span>
                        <div className="mt-1.5 flex gap-1">
                          {([1, 2, 3, 4, 5] as const).map((level) => (
                            <button
                              key={level}
                              type="button"
                              onClick={() => setGiTolerance(level)}
                              className={`flex-1 rounded-md border py-1.5 font-mono text-xs font-semibold transition-colors ${
                                giTolerance === level
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                              }`}
                            >
                              {level}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="sm:col-span-7">
                        <label
                          htmlFor="nut-notes"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Notas de absorción e hidratación
                        </label>
                        <input
                          id="nut-notes"
                          type="text"
                          value={nutNotes}
                          onChange={(e) => setNutNotes(e.target.value)}
                          placeholder="Ej. Buena tolerancia con sorbos de agua cada 15 min"
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Notas generales */}
              <div>
                <label
                  htmlFor="sess-notes"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Notas de la sesión (sensaciones, clima, terreno, fatiga)
                </label>
                <textarea
                  id="sess-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </>
          )}

          {validationError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{validationError}</p>
          )}

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            {entryMode !== 'strava' && (
              <button
                type="submit"
                className="btn-volt rounded-xl px-5 py-2 text-xs font-bold transition-colors"
              >
                {initialSession
                  ? 'Guardar cambios'
                  : source && source !== 'manual'
                  ? 'Guardar sesión importada'
                  : 'Guardar sesión manual'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
