import type {
  AthleteProfile,
  BiomarkerPanel,
  DailyImpactLabel,
  DailyLoadPoint,
  DualLoadScore,
  NutritionData,
  NutritionMetrics,
  PrecisionLevel,
  SessionType,
  SmartAlert,
  TrainingSession,
  TrainingZone,
  WeeklySummary,
  ZoneId,
} from '../types/training';

// ============================================================================
// UTILIDADES DE TIEMPO Y RITMO
// ============================================================================

/** Convierte "H:MM:SS" o "MM:SS" a segundos totales. */
export function parseTimeToSeconds(input: string): number {
  const cleaned = input.trim();
  if (!cleaned) return 0;
  const parts = cleaned.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] ?? 0;
}

/** Formatea segundos a "H:MM:SS" o "MM:SS". */
export function formatDuration(totalSeconds: number, forceHours = false): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0 || forceHours) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Formatea segundos por kilómetro a "M:SS". */
export function formatPace(secPerKm: number): string {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) return '--:--';
  const rounded = Math.round(secPerKm);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Calcula la duración total en segundos a partir de distancia (km) y ritmo (MM:SS /km). */
export function computeDurationFromPace(distanceKm: number, paceText: string): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 0;
  const paceSec = parseTimeToSeconds(paceText);
  if (paceSec <= 0) return 0;
  return Math.round(distanceKm * paceSec);
}

/** Aplica el factor de ajuste por altitud (+5% por defecto en Bogotá ~2,600 m). */
export function applyAltitudeFactor(seaLevelSecPerKm: number, altitudeAdjustmentPct: number): number {
  return seaLevelSecPerKm * (1 + altitudeAdjustmentPct / 100);
}

/** Convierte un ritmo corrido en altitud a su equivalente a nivel del mar. */
export function normalizeAltitudePaceToSeaLevel(
  altitudeSecPerKm: number,
  altitudeAdjustmentPct: number
): number {
  const factor = 1 + altitudeAdjustmentPct / 100;
  return factor > 0 ? altitudeSecPerKm / factor : altitudeSecPerKm;
}

// ============================================================================
// 1. MOTOR DE ZONAS DE ENTRENAMIENTO (MARCAS + AJUSTE ALTITUD)
// ============================================================================

/**
 * Calcula el ritmo umbral funcional (LT2 / FTPace) a nivel del mar combinando
 * la marca de Media Maratón (21.0975 km) y Maratón (42.195 km).
 * Para un atleta de 1:01:38 en MM (2:55.3/km) y 2:11:07 en M (3:06.4/km),
 * el ritmo umbral ~60 min coincide prácticamente con su ritmo de Media Maratón (~2:55/km).
 */
export function calculateSeaLevelThresholdPace(profile: AthleteProfile): number {
  const hmPace = profile.pbHalfMarathonSec / 21.0975; // ~175.3 s/km (2:55/km)
  const marPace = profile.pbMarathonSec / 42.195; // ~186.4 s/km (3:06/km)
  // En fondistas élite sub-2:12, el ritmo umbral (~60 min) está a ~99.5% del ritmo de MM
  // y ~94.0% del ritmo de Maratón. Ponderamos 70% MM y 30% Maratón para estabilidad.
  const fromHm = hmPace * 0.995;
  const fromMar = marPace * 0.94;
  return Math.round((fromHm * 0.7 + fromMar * 0.3) * 10) / 10;
}

/**
 * Genera las 5 zonas fisiológicas a partir de las marcas personales y el ajuste por altitud.
 * Incluye rangos de ritmo (nivel del mar y Bogotá), %FCmáx, %FC reserva (Karvonen) y Lactato.
 */
export function calculateTrainingZones(profile: AthleteProfile): TrainingZone[] {
  const ltPace = calculateSeaLevelThresholdPace(profile); // ~175s/km (2:55/km)
  const marGoalPace = profile.goalMarathonSec / 42.195; // ~184.8s/km (3:05/km)
  const adj = profile.altitudeAdjustmentPct;
  const hrr = Math.max(40, profile.hrMax - profile.hrRest);

  const bpmFromHrr = (pct: number) => Math.round(profile.hrRest + (hrr * pct) / 100);

  // Multiplicadores calibrados para maratonista élite sub-2:10
  // Z1: > 1.24 * LT (~3:37+ SL / ~3:48+ Bogotá)
  // Z2: 1.11 - 1.24 * LT (~3:14 - 3:37 SL / ~3:24 - 3:48 Bogotá)
  // Z3: 1.03 - 1.11 * LT (incluye ritmo maratón objetivo ~3:04-3:05 SL / ~3:13-3:14 Bogotá)
  // Z4: 0.96 - 1.03 * LT (~2:48 - 3:00 SL / ~2:56 - 3:09 Bogotá)
  // Z5: 0.87 - 0.96 * LT (~2:32 - 2:48 SL / ~2:40 - 2:56 Bogotá)
  const specs: Array<{
    id: ZoneId;
    name: string;
    shortName: string;
    description: string;
    minMult: number;
    maxMult: number;
    hrMaxMinPct: number;
    hrMaxMaxPct: number;
    hrReserveMinPct: number;
    hrReserveMaxPct: number;
    lactateMinMmol: number;
    lactateMaxMmol: number;
    pyramidalGroup: 'Z1-Z2' | 'Z3-Z4' | 'Z5';
  }> = [
    {
      id: 'Z1',
      name: 'Z1 · Regenerativo',
      shortName: 'Regenerativo',
      description: 'Recuperación activa, dobles sesiones suaves (PM), capilarización sin fatiga mecánica.',
      minMult: 1.24,
      maxMult: 1.42,
      hrMaxMinPct: 60,
      hrMaxMaxPct: 72,
      hrReserveMinPct: 50,
      hrReserveMaxPct: 64,
      lactateMinMmol: 0.7,
      lactateMaxMmol: 1.3,
      pyramidalGroup: 'Z1-Z2',
    },
    {
      id: 'Z2',
      name: 'Z2 · Aeróbico Extensivo',
      shortName: 'Aeróbico Ext.',
      description: 'Base mitocondrial, oxidación lipídica y volumen principal de la pirámide (180–210 km).',
      minMult: 1.11,
      maxMult: 1.24,
      hrMaxMinPct: 72,
      hrMaxMaxPct: 81,
      hrReserveMinPct: 64,
      hrReserveMaxPct: 75,
      lactateMinMmol: 1.2,
      lactateMaxMmol: 1.9,
      pyramidalGroup: 'Z1-Z2',
    },
    {
      id: 'Z3',
      name: 'Z3 · Ritmo Maratón / Tempo',
      shortName: 'Maratón / Tempo',
      description: `Ritmo específico objetivo (${formatPace(marGoalPace)}/km SL · ${formatPace(
        applyAltitudeFactor(marGoalPace, adj)
      )}/km altitud) y bloques largos.`,
      minMult: 1.03,
      maxMult: 1.11,
      hrMaxMinPct: 81,
      hrMaxMaxPct: 88,
      hrReserveMinPct: 75,
      hrReserveMaxPct: 84,
      lactateMinMmol: 1.9,
      lactateMaxMmol: 2.8,
      pyramidalGroup: 'Z3-Z4',
    },
    {
      id: 'Z4',
      name: 'Z4 · Umbral Anaeróbico',
      shortName: 'Umbral (LT2)',
      description: 'Cruceros de umbral, series largas (2–5 km) y tolerancia al lactato en estado estable.',
      minMult: 0.96,
      maxMult: 1.03,
      hrMaxMinPct: 88,
      hrMaxMaxPct: 93,
      hrReserveMinPct: 84,
      hrReserveMaxPct: 91,
      lactateMinMmol: 2.8,
      lactateMaxMmol: 4.2,
      pyramidalGroup: 'Z3-Z4',
    },
    {
      id: 'Z5',
      name: 'Z5 · VO2máx / Pista',
      shortName: 'VO2máx / Pista',
      description: 'Potencia aeróbica máxima, economía de carrera y repeticiones rápidas en pista.',
      minMult: 0.87,
      maxMult: 0.96,
      hrMaxMinPct: 93,
      hrMaxMaxPct: 100,
      hrReserveMinPct: 91,
      hrReserveMaxPct: 100,
      lactateMinMmol: 4.2,
      lactateMaxMmol: 8.5,
      pyramidalGroup: 'Z5',
    },
  ];

  return specs.map((s) => {
    const seaMin = Math.round(ltPace * s.minMult);
    const seaMax = Math.round(ltPace * s.maxMult);
    return {
      id: s.id,
      name: s.name,
      shortName: s.shortName,
      description: s.description,
      seaLevelMinSecPerKm: seaMin,
      seaLevelMaxSecPerKm: seaMax,
      altitudeMinSecPerKm: Math.round(applyAltitudeFactor(seaMin, adj)),
      altitudeMaxSecPerKm: Math.round(applyAltitudeFactor(seaMax, adj)),
      hrMaxMinPct: s.hrMaxMinPct,
      hrMaxMaxPct: s.hrMaxMaxPct,
      hrReserveMinPct: s.hrReserveMinPct,
      hrReserveMaxPct: s.hrReserveMaxPct,
      hrMinBpm: bpmFromHrr(s.hrReserveMinPct),
      hrMaxBpm: bpmFromHrr(s.hrReserveMaxPct),
      lactateMinMmol: s.lactateMinMmol,
      lactateMaxMmol: s.lactateMaxMmol,
      pyramidalGroup: s.pyramidalGroup,
    };
  });
}

/** Clasifica un ritmo (seg/km) en su zona fisiológica Z1–Z5. */
export function classifyPaceZone(
  paceSecPerKm: number,
  atAltitude: boolean,
  zones: TrainingZone[]
): ZoneId {
  if (!Number.isFinite(paceSecPerKm) || paceSecPerKm <= 0) return 'Z1';
  // Buscamos de la zona más rápida (Z5) a la más lenta (Z1)
  const ordered: ZoneId[] = ['Z5', 'Z4', 'Z3', 'Z2', 'Z1'];
  for (const id of ordered) {
    const z = zones.find((zone) => zone.id === id);
    if (!z) continue;
    const maxBound = atAltitude ? z.altitudeMaxSecPerKm : z.seaLevelMaxSecPerKm;
    if (paceSecPerKm <= maxBound) {
      return id;
    }
  }
  return 'Z1';
}

// ============================================================================
// 2. NUTRICIÓN Y ENTRENAMIENTO DIGESTIVO (CHO g/h)
// ============================================================================

export function calculateNutritionMetrics(
  nutrition: NutritionData | undefined,
  durationSec: number,
  targetChoPerHour: number
): NutritionMetrics | null {
  if (!nutrition) return null;
  const sumIntakes = (nutrition.intakes ?? []).reduce(
    (acc, item) => acc + (Number(item.gramsCho) || 0),
    0
  );
  const totalDuringGrams =
    sumIntakes > 0 ? sumIntakes : Number(nutrition.duringTotalGramsCho) || 0;

  const durationHours = durationSec / 3600;
  if (durationHours <= 0) {
    return {
      totalDuringGrams,
      durationHours: 0,
      rateGramsPerHour: 0,
      compliancePct: 0,
      meetsTarget: false,
      giTolerance: nutrition.giTolerance,
    };
  }

  const rateGramsPerHour = Math.round((totalDuringGrams / durationHours) * 10) / 10;
  const compliancePct =
    targetChoPerHour > 0 ? Math.round((rateGramsPerHour / targetChoPerHour) * 100) : 0;

  return {
    totalDuringGrams,
    durationHours: Math.round(durationHours * 100) / 100,
    rateGramsPerHour,
    compliancePct,
    meetsTarget: rateGramsPerHour >= targetChoPerHour * 0.9,
    giTolerance: nutrition.giTolerance,
  };
}

// ============================================================================
// 3. MOTOR DUAL DE PUNTAJE DE CARGA (rTSS/TRIMP + ÍNDICE DIARIO 0–100)
// ============================================================================

function computeSegmentTotals(session: TrainingSession): {
  distanceKm: number;
  durationSec: number;
} {
  let km = 0;
  let sec = 0;
  if (session.warmup && session.warmup.distanceKm > 0) {
    km += session.warmup.distanceKm;
    sec += session.warmup.durationSec;
  }
  for (const b of session.mainBlocks) {
    const reps = Math.max(1, b.repetitions || 1);
    km += (b.distanceKm || 0) * reps;
    sec += (b.durationSec || 0) * reps;
  }
  if (session.cooldown && session.cooldown.distanceKm > 0) {
    km += session.cooldown.distanceKm;
    sec += session.cooldown.durationSec;
  }

  return {
    distanceKm: km > 0 ? Math.round(km * 100) / 100 : session.totalDistanceKm,
    durationSec: sec > 0 ? Math.round(sec) : session.totalDurationSec,
  };
}

/**
 * Calcula en paralelo:
 * 1) Escala fisiológica abierta (rTSS / TRIMP ponderado por lactato/PSE)
 * 2) Índice de Impacto Diario (0–100 normalizado con etiquetas claras)
 * 3) Nivel de Precisión Dinámica (Básico / Intermedio / Alto)
 * 4) Desglose exacto de kilómetros por zona Z1–Z5.
 */
export function calculateSessionDualLoad(
  session: TrainingSession,
  profile: AthleteProfile,
  zones: TrainingZone[]
): DualLoadScore {
  const ltSeaLevelSecPerKm = calculateSeaLevelThresholdPace(profile);
  const ltEffectiveSecPerKm = session.atAltitude
    ? applyAltitudeFactor(ltSeaLevelSecPerKm, profile.altitudeAdjustmentPct)
    : ltSeaLevelSecPerKm;

  const totals = computeSegmentTotals(session);
  const totalKm = Math.max(0.1, totals.distanceKm || session.totalDistanceKm || 0.1);
  const totalSec = Math.max(60, totals.durationSec || session.totalDurationSec || 60);
  const avgPaceSecPerKm = totalSec / totalKm;

  // Desglose por zonas y cálculo de rTSS por segmentos para mayor fidelidad en series
  const zoneKm: Record<ZoneId, number> = { Z1: 0, Z2: 0, Z3: 0, Z4: 0, Z5: 0 };
  let segmentedRtss = 0;
  let segmentedDurationSec = 0;

  const addSegment = (distKm: number, durSec: number) => {
    if (distKm <= 0 || durSec <= 0) return;
    const pace = durSec / distKm;
    const z = classifyPaceZone(pace, session.atAltitude, zones);
    zoneKm[z] += distKm;
    // Intensity Factor (IF) = Velocidad / Velocidad Umbral = ltEffectivePace / pace
    const intensityFactor = Math.min(1.28, Math.max(0.55, ltEffectiveSecPerKm / pace));
    const hours = durSec / 3600;
    segmentedRtss += hours * intensityFactor * intensityFactor * 100;
    segmentedDurationSec += durSec;
  };

  if (session.warmup && session.warmup.distanceKm > 0 && session.warmup.durationSec > 0) {
    addSegment(session.warmup.distanceKm, session.warmup.durationSec);
  }
  for (const b of session.mainBlocks) {
    const reps = Math.max(1, b.repetitions || 1);
    addSegment(b.distanceKm * reps, b.durationSec * reps);
  }
  if (session.cooldown && session.cooldown.distanceKm > 0 && session.cooldown.durationSec > 0) {
    addSegment(session.cooldown.distanceKm, session.cooldown.durationSec);
  }

  // Fallback si no hay segmentos estructurados
  if (segmentedDurationSec === 0) {
    addSegment(totalKm, totalSec);
  }

  // Redondeamos km por zona a 2 decimales
  (Object.keys(zoneKm) as ZoneId[]).forEach((z) => {
    zoneKm[z] = Math.round(zoneKm[z] * 100) / 100;
  });

  const overallIf = Math.round((ltEffectiveSecPerKm / avgPaceSecPerKm) * 100) / 100;
  const rTss = Math.round(segmentedRtss);

  // Banister TRIMP si disponemos de FC media (global o ponderada de bloques)
  const blockHrs = [
    ...(session.warmup?.avgHr ? [{ hr: session.warmup.avgHr, w: session.warmup.durationSec }] : []),
    ...session.mainBlocks
      .filter((b) => typeof b.avgHr === 'number' && b.avgHr > 0)
      .map((b) => ({ hr: b.avgHr as number, w: b.durationSec * Math.max(1, b.repetitions) })),
    ...(session.cooldown?.avgHr ? [{ hr: session.cooldown.avgHr, w: session.cooldown.durationSec }] : []),
  ];
  const weightedBlockHr =
    blockHrs.length > 0
      ? blockHrs.reduce((s, x) => s + x.hr * x.w, 0) /
        Math.max(1, blockHrs.reduce((s, x) => s + x.w, 0))
      : undefined;

  const effectiveAvgHr = session.avgHr || weightedBlockHr;
  let trimp: number | undefined;
  if (effectiveAvgHr && effectiveAvgHr > profile.hrRest) {
    const hrrFraction = Math.min(
      1,
      Math.max(0.1, (effectiveAvgHr - profile.hrRest) / Math.max(40, profile.hrMax - profile.hrRest))
    );
    const durationMin = totalSec / 60;
    // Fórmula clásica Banister (coeficiente masculino resistencia: 0.64 * e^(1.92 * HRR))
    trimp = Math.round(durationMin * hrrFraction * 0.64 * Math.exp(1.92 * hrrFraction));
  }

  // Recolectamos lactato (por bloque o post-sesión)
  const blockLactates = session.mainBlocks
    .map((b) => b.lactateMmol)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const maxLactate =
    blockLactates.length > 0 || (session.postLactateMmol ?? 0) > 0
      ? Math.max(...blockLactates, session.postLactateMmol ?? 0)
      : undefined;

  const hasHr = Boolean(effectiveAvgHr);
  const hasRpe = typeof session.rpe === 'number' && session.rpe >= 1;
  const hasLactate = typeof maxLactate === 'number' && maxLactate > 0;

  // Nivel de precisión del cálculo
  let precisionLevel: PrecisionLevel = 'Básico';
  let precisionPercent = 45;
  const extraSignals = Number(hasHr) + Number(hasRpe) + Number(hasLactate);
  if (hasLactate && (hasHr || hasRpe)) {
    precisionLevel = 'Alto';
    precisionPercent = extraSignals === 3 ? 96 : 88;
  } else if (extraSignals >= 1) {
    precisionLevel = 'Intermedio';
    precisionPercent = extraSignals >= 2 ? 76 : 65;
  }

  // Combinación fisiológica ponderada (rTSS base + ajuste por TRIMP + lactato + PSE)
  let physiologicalScore = rTss;
  if (trimp !== undefined) {
    // Mezcla 65% rTSS mecánico/ritmo + 35% TRIMP cardíaco (escala compatible ~100/h umbral)
    const normalizedTrimp = trimp * 0.72;
    physiologicalScore = rTss * 0.65 + normalizedTrimp * 0.35;
  }
  if (maxLactate !== undefined) {
    // Mayor estrés glucolítico incrementa costo metabólico real hasta +14%
    const lactateFactor = maxLactate >= 4.0 ? 1.12 : maxLactate >= 2.5 ? 1.06 : 1.0;
    physiologicalScore *= lactateFactor;
  }
  if (hasRpe && session.rpe) {
    // Si PSE percibido se desvía de la intensidad mecánica, ajusta suavemente +/-8%
    const expectedRpe = Math.min(9.5, Math.max(2, (overallIf - 0.55) * 15));
    const rpeDelta = Math.max(-2, Math.min(3, session.rpe - expectedRpe));
    physiologicalScore *= 1 + rpeDelta * 0.03;
  }

  physiologicalScore = Math.round(physiologicalScore);

  // Índice de Impacto Diario (Escala 0–100) calibrado para un maratonista de 180–210 km/sem:
  // ~45 rTSS (rodaje 10 km suave) -> ~28 (Regenerativo)
  // ~105 rTSS (aeróbico 20 km) -> ~56 (Moderado)
  // ~175 rTSS (tempo/intervalos exigentes) -> ~78 (Exigente)
  // ~245+ rTSS (tirada larga específica 35-38 km o maratón) -> ~92-100 (Máximo)
  const rawIndex = 100 * (1 - Math.exp(-physiologicalScore / 128));
  const dailyImpactIndex = Math.min(100, Math.max(5, Math.round(rawIndex)));

  let dailyImpactLabel: DailyImpactLabel = 'Regenerativo';
  if (dailyImpactIndex >= 83) {
    dailyImpactLabel = 'Máximo';
  } else if (dailyImpactIndex >= 60) {
    dailyImpactLabel = 'Exigente';
  } else if (dailyImpactIndex >= 35) {
    dailyImpactLabel = 'Moderado';
  }

  return {
    rTss,
    trimp,
    physiologicalScore,
    dailyImpactIndex,
    dailyImpactLabel,
    precisionLevel,
    precisionPercent,
    intensityFactor: overallIf,
    avgPaceSecPerKm: Math.round(avgPaceSecPerKm),
    zoneKm,
  };
}

// ============================================================================
// 4. AGREGACIÓN SEMANAL, ACWR Y EVOLUCIÓN DE CARGA
// ============================================================================

/** Devuelve el lunes (YYYY-MM-DD) de la semana ISO para una fecha dada. */
export function getMondayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const day = dt.getUTCDay(); // 0=Dom, 1=Lun, ...
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

export function formatShortDate(dateStr: string): string {
  const [, m, d] = dateStr.split('-').map(Number);
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return `${String(d).padStart(2, '0')} ${months[(m || 1) - 1] ?? ''}`;
}

export function calculateWeeklySummaries(
  sessions: TrainingSession[],
  profile: AthleteProfile,
  zones: TrainingZone[]
): WeeklySummary[] {
  const byWeek = new Map<
    string,
    {
      totalKm: number;
      sessionsCount: number;
      totalDurationSec: number;
      totalPhysLoad: number;
      impactSum: number;
      zoneKm: Record<ZoneId, number>;
    }
  >();

  for (const s of sessions) {
    const wk = getMondayOfWeek(s.date);
    const load = calculateSessionDualLoad(s, profile, zones);
    const entry = byWeek.get(wk) ?? {
      totalKm: 0,
      sessionsCount: 0,
      totalDurationSec: 0,
      totalPhysLoad: 0,
      impactSum: 0,
      zoneKm: { Z1: 0, Z2: 0, Z3: 0, Z4: 0, Z5: 0 },
    };

    entry.totalKm += s.totalDistanceKm;
    entry.sessionsCount += 1;
    entry.totalDurationSec += s.totalDurationSec;
    entry.totalPhysLoad += load.physiologicalScore;
    entry.impactSum += load.dailyImpactIndex;
    (Object.keys(load.zoneKm) as ZoneId[]).forEach((z) => {
      entry.zoneKm[z] += load.zoneKm[z];
    });

    byWeek.set(wk, entry);
  }

  return Array.from(byWeek.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, data]) => {
      const zTotal = Math.max(
        0.1,
        data.zoneKm.Z1 + data.zoneKm.Z2 + data.zoneKm.Z3 + data.zoneKm.Z4 + data.zoneKm.Z5
      );
      const z1z2Pct = Math.round(((data.zoneKm.Z1 + data.zoneKm.Z2) / zTotal) * 1000) / 10;
      const z3z4Pct = Math.round(((data.zoneKm.Z3 + data.zoneKm.Z4) / zTotal) * 1000) / 10;
      const z5Pct = Math.max(0, Math.round((100 - z1z2Pct - z3z4Pct) * 10) / 10);

      return {
        weekStart,
        weekLabel: `Sem ${formatShortDate(weekStart)}`,
        totalKm: Math.round(data.totalKm * 10) / 10,
        sessionsCount: data.sessionsCount,
        totalDurationSec: data.totalDurationSec,
        totalPhysiologicalLoad: Math.round(data.totalPhysLoad),
        avgDailyImpact: Math.round(data.impactSum / Math.max(1, data.sessionsCount)),
        zoneKm: {
          Z1: Math.round(data.zoneKm.Z1 * 10) / 10,
          Z2: Math.round(data.zoneKm.Z2 * 10) / 10,
          Z3: Math.round(data.zoneKm.Z3 * 10) / 10,
          Z4: Math.round(data.zoneKm.Z4 * 10) / 10,
          Z5: Math.round(data.zoneKm.Z5 * 10) / 10,
        },
        z1z2Pct,
        z3z4Pct,
        z5Pct,
      };
    });
}

/**
 * Combina el plan aproximado semanal del ciclo (01 Ene – 12 Abr) con las sesiones
 * reales registradas por el atleta. Siempre devuelve las semanas planificadas
 * (incluso con 0 sesiones registradas) para visualizar la hoja de ruta completa.
 */
export function buildMacrocycleWeeklyProgress(
  sessions: TrainingSession[],
  profile: AthleteProfile,
  zones: TrainingZone[]
): WeeklySummary[] {
  const plan = profile.weeklyVolumePlan ?? [];
  if (plan.length === 0) {
    return calculateWeeklySummaries(sessions, profile, zones);
  }

  return plan.map((pw) => {
    const matched = sessions.filter(
      (s) => s.date >= pw.weekStart && s.date <= pw.weekEnd
    );

    let totalKm = 0;
    let totalDurationSec = 0;
    let totalPhysLoad = 0;
    let impactSum = 0;
    const zoneKm: Record<ZoneId, number> = { Z1: 0, Z2: 0, Z3: 0, Z4: 0, Z5: 0 };

    for (const s of matched) {
      const load = calculateSessionDualLoad(s, profile, zones);
      totalKm += s.totalDistanceKm;
      totalDurationSec += s.totalDurationSec;
      totalPhysLoad += load.physiologicalScore;
      impactSum += load.dailyImpactIndex;
      (Object.keys(load.zoneKm) as ZoneId[]).forEach((z) => {
        zoneKm[z] += load.zoneKm[z];
      });
    }

    const zTotal = zoneKm.Z1 + zoneKm.Z2 + zoneKm.Z3 + zoneKm.Z4 + zoneKm.Z5;
    const z1z2Pct =
      zTotal > 0 ? Math.round(((zoneKm.Z1 + zoneKm.Z2) / zTotal) * 1000) / 10 : 0;
    const z3z4Pct =
      zTotal > 0 ? Math.round(((zoneKm.Z3 + zoneKm.Z4) / zTotal) * 1000) / 10 : 0;
    const z5Pct =
      zTotal > 0 ? Math.max(0, Math.round((100 - z1z2Pct - z3z4Pct) * 10) / 10) : 0;

    return {
      weekStart: pw.weekStart,
      weekEnd: pw.weekEnd,
      weekNumber: pw.weekNumber,
      weekLabel: pw.label,
      phase: pw.phase,
      plannedKm: pw.plannedKm,
      totalKm: Math.round(totalKm * 10) / 10,
      sessionsCount: matched.length,
      totalDurationSec,
      totalPhysiologicalLoad: Math.round(totalPhysLoad),
      avgDailyImpact:
        matched.length > 0 ? Math.round(impactSum / matched.length) : 0,
      zoneKm: {
        Z1: Math.round(zoneKm.Z1 * 10) / 10,
        Z2: Math.round(zoneKm.Z2 * 10) / 10,
        Z3: Math.round(zoneKm.Z3 * 10) / 10,
        Z4: Math.round(zoneKm.Z4 * 10) / 10,
        Z5: Math.round(zoneKm.Z5 * 10) / 10,
      },
      z1z2Pct,
      z3z4Pct,
      z5Pct,
    };
  });
}

/**
 * Genera la serie diaria de carga fisiológica, índice 0–100, carga aguda (EWMA 7d),
 * carga crónica (EWMA 28d), relación ACWR y frescura/fatiga (TSB).
 */
export function calculateDailyLoadTimeline(
  sessions: TrainingSession[],
  profile: AthleteProfile,
  zones: TrainingZone[]
): DailyLoadPoint[] {
  if (sessions.length === 0) return [];

  const dailyMap = new Map<string, { physLoad: number; maxImpact: number; count: number }>();
  const dates = sessions.map((s) => s.date).sort();
  const minDate = dates[0];
  const maxDate = dates[dates.length - 1];

  for (const s of sessions) {
    const load = calculateSessionDualLoad(s, profile, zones);
    const cur = dailyMap.get(s.date) ?? { physLoad: 0, maxImpact: 0, count: 0 };
    cur.physLoad += load.physiologicalScore;
    // En dobles sesiones AM+PM combinamos el impacto diario con rendimientos decrecientes (tope 100)
    cur.maxImpact = Math.min(
      100,
      Math.round(100 * (1 - Math.exp(-cur.physLoad / 138)))
    );
    cur.count += 1;
    dailyMap.set(s.date, cur);
  }

  const timeline: DailyLoadPoint[] = [];
  const cursor = new Date(`${minDate}T00:00:00Z`);
  const end = new Date(`${maxDate}T00:00:00Z`);

  // Semilla realista para atleta élite de 180-210 km/semana (~135 rTSS/día crónico)
  let acute = 132;
  let chronic = 132;
  const alphaAcute = 2 / (7 + 1);
  const alphaChronic = 2 / (28 + 1);

  while (cursor <= end) {
    const iso = cursor.toISOString().slice(0, 10);
    const day = dailyMap.get(iso) ?? { physLoad: 0, maxImpact: 0, count: 0 };
    acute = day.physLoad * alphaAcute + acute * (1 - alphaAcute);
    chronic = day.physLoad * alphaChronic + chronic * (1 - alphaChronic);
    const acwr = chronic > 1 ? Math.round((acute / chronic) * 100) / 100 : 1;
    const tsb = Math.round(chronic - acute);

    timeline.push({
      date: iso,
      label: formatShortDate(iso),
      physiologicalLoad: Math.round(day.physLoad),
      dailyImpactIndex: day.maxImpact,
      acuteLoad: Math.round(acute),
      chronicLoad: Math.round(chronic),
      acwr,
      tsb,
    });

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return timeline;
}

// ============================================================================
// 5. SISTEMA DE ALERTAS INTELIGENTES (PIRAMIDAL + BIOQUÍMICA + CHO)
// ============================================================================

export function evaluateSmartAlerts(
  sessions: TrainingSession[],
  biomarkers: BiomarkerPanel[],
  profile: AthleteProfile,
  zones: TrainingZone[]
): SmartAlert[] {
  const alerts: SmartAlert[] = [];
  const weekly = calculateWeeklySummaries(sessions, profile, zones);
  const timeline = calculateDailyLoadTimeline(sessions, profile, zones);

  // --------------------------------------------------------------------------
  // A. ALERTAS DE SOBRECARGA (MECÁNICA Y FISIOLÓGICA)
  // --------------------------------------------------------------------------
  const latestDay = timeline[timeline.length - 1];
  if (latestDay && latestDay.acwr > 1.3) {
    alerts.push({
      id: 'overload-acwr',
      category: 'sobrecarga',
      severity: latestDay.acwr >= 1.45 ? 'alta' : 'media',
      title: 'Relación carga aguda/crónica elevada (ACWR)',
      detail: `Tu ACWR actual alcanzó ${latestDay.acwr.toFixed(2)} (Aguda ${latestDay.acuteLoad} vs. Crónica ${latestDay.chronicLoad}, umbral seguro ≤ 1.30).`,
      recommendation:
        'Reduce 15–20% el volumen de los próximos 3 días o convierte la siguiente doble sesión PM en regenerativo Z1 de 35–40 min.',
      metricBadge: `ACWR ${latestDay.acwr.toFixed(2)}`,
      date: latestDay.date,
    });
  }

  if (weekly.length >= 2) {
    const curr = weekly[weekly.length - 1];
    const prev = weekly[weekly.length - 2];
    if (prev.totalKm >= 80) {
      const jumpPct = ((curr.totalKm - prev.totalKm) / prev.totalKm) * 100;
      if (jumpPct > 10) {
        alerts.push({
          id: 'overload-volume-jump',
          category: 'sobrecarga',
          severity: jumpPct > 18 ? 'alta' : 'media',
          title: 'Salto brusco de kilometraje semanal (> 10%)',
          detail: `El volumen subió +${jumpPct.toFixed(1)}% (${prev.totalKm} km → ${curr.totalKm} km en ${curr.weekLabel}).`,
          recommendation:
            'Mantén el volumen estable la próxima semana sin incrementos adicionales para consolidar adaptación tendinosa y ósea.',
          metricBadge: `+${jumpPct.toFixed(1)}% vol`,
          date: curr.weekStart,
        });
      }
    }
  }

  // Desacople fisiológico en sesiones recientes (últimas 6 sesiones)
  const sortedSessions = [...sessions].sort((a, b) => b.date.localeCompare(a.date));
  const z2Zone = zones.find((z) => z.id === 'Z2');
  for (const s of sortedSessions.slice(0, 6)) {
    if (s.type === 'rodaje_suave' || s.type === 'aerobico') {
      const highRpe = (s.rpe ?? 0) >= 7;
      const highHr = z2Zone && (s.avgHr ?? 0) > z2Zone.hrMaxBpm + 5;
      const highLactate = (s.postLactateMmol ?? 0) > 2.2;
      if (highRpe || highHr || highLactate) {
        const reasons: string[] = [];
        if (highRpe) reasons.push(`PSE ${s.rpe}/10`);
        if (highHr) reasons.push(`FC ${s.avgHr} lpm (> ${z2Zone?.hrMaxBpm})`);
        if (highLactate) reasons.push(`Lactato ${s.postLactateMmol} mmol/L`);
        alerts.push({
          id: `decoupling-${s.id}`,
          category: 'sobrecarga',
          severity: highLactate || (highHr && highRpe) ? 'alta' : 'media',
          title: `Desacople fisiológico en ${s.title}`,
          detail: `En una sesión programada suave/aeróbica (${formatShortDate(s.date)}) se registró respuesta elevada: ${reasons.join(' · ')}.`,
          recommendation:
            'Evalúa fatiga acumulada, hidratación, calidad de sueño y considera adelantar control de CK/Urea antes del próximo bloque de calidad.',
          metricBadge: reasons[0],
          date: s.date,
        });
        break; // Mostramos el desacople más reciente para no saturar
      }
    }
  }

  // --------------------------------------------------------------------------
  // B. ALERTAS BIOQUÍMICAS (CONTROL SANGUÍNEO EN ALTITUD)
  // --------------------------------------------------------------------------
  const sortedLabs = [...biomarkers].sort((a, b) => a.date.localeCompare(b.date));
  if (sortedLabs.length > 0) {
    const latest = sortedLabs[sortedLabs.length - 1];
    const prior = sortedLabs.slice(0, -1);

    const avgPrior = (key: keyof BiomarkerPanel): number | null => {
      const vals = prior
        .map((p) => p[key])
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (vals.length === 0) return null;
      return vals.reduce((a, b) => a + b, 0) / vals.length;
    };

    // CK (Daño muscular)
    const ckBase = avgPrior('ck');
    if (
      typeof latest.ck === 'number' &&
      (latest.ck > profile.biomarkerRefs.ck.max || (ckBase && latest.ck > ckBase * 1.35))
    ) {
      alerts.push({
        id: `bio-ck-${latest.id}`,
        category: 'bioquimica',
        severity: latest.ck > profile.biomarkerRefs.ck.max * 1.25 ? 'alta' : 'media',
        title: 'Creatinquinasa (CK) elevada sobre línea base',
        detail: `CK en ${latest.ck} U/L (${formatShortDate(latest.date)}) frente a referencia ≤ ${profile.biomarkerRefs.ck.max} U/L${
          ckBase ? ` y media histórica de ${Math.round(ckBase)} U/L` : ''
        }.`,
        recommendation:
          'Indica daño muscular acumulado o asimilación incompleta. Prioriza descarga mecánica, proteína post-sesión y evita series excéntricas fuertes 48–72 h.',
        metricBadge: `CK ${latest.ck} U/L`,
        date: latest.date,
      });
    }

    // Urea (Catabolismo proteico)
    const ureaBase = avgPrior('urea');
    if (
      typeof latest.urea === 'number' &&
      (latest.urea > profile.biomarkerRefs.urea.max || (ureaBase && latest.urea > ureaBase * 1.2))
    ) {
      alerts.push({
        id: `bio-urea-${latest.id}`,
        category: 'bioquimica',
        severity: latest.urea > profile.biomarkerRefs.urea.max * 1.15 ? 'alta' : 'media',
        title: 'Urea elevada — estrés catabólico',
        detail: `Urea sérica en ${latest.urea} mg/dL (rango objetivo ${profile.biomarkerRefs.urea.min}–${profile.biomarkerRefs.urea.max} mg/dL).`,
        recommendation:
          'Aumenta disponibilidad energética de carbohidratos diarios, hidratación y revisa recuperación entre sesiones AM/PM.',
        metricBadge: `Urea ${latest.urea} mg/dL`,
        date: latest.date,
      });
    }

    // Ferritina / Hierro / Hemoglobina / Hematocrito en Altitud (Bogotá)
    const ferrBase = avgPrior('ferritin');
    if (
      typeof latest.ferritin === 'number' &&
      (latest.ferritin < profile.biomarkerRefs.ferritin.min ||
        (ferrBase && latest.ferritin < ferrBase * 0.78))
    ) {
      alerts.push({
        id: `bio-ferritin-${latest.id}`,
        category: 'bioquimica',
        severity: latest.ferritin < 40 ? 'alta' : 'media',
        title: 'Caída de Ferritina crítica para altitud (Bogotá)',
        detail: `Ferritina en ${latest.ferritin} ng/mL (mínimo recomendado en altura ≥ ${profile.biomarkerRefs.ferritin.min} ng/mL${
          ferrBase ? `, descenso desde ${Math.round(ferrBase)} ng/mL` : ''
        }).`,
        recommendation:
          'Consulta con medicina deportiva antes de incrementar carga en altura; reservas bajas limitan eritropoyesis y respuesta al VO2máx.',
        metricBadge: `Ferritina ${latest.ferritin} ng/mL`,
        date: latest.date,
      });
    }

    const hbBase = avgPrior('hb');
    const htoBase = avgPrior('hto');
    const hbDrop =
      typeof latest.hb === 'number' &&
      (latest.hb < profile.biomarkerRefs.hb.min || (hbBase && latest.hb < hbBase * 0.94));
    const htoDrop =
      typeof latest.hto === 'number' &&
      (latest.hto < profile.biomarkerRefs.hto.min || (htoBase && latest.hto < htoBase * 0.94));

    if (hbDrop || htoDrop) {
      alerts.push({
        id: `bio-hema-${latest.id}`,
        category: 'bioquimica',
        severity: 'alta',
        title: 'Descenso hematológico en altitud (Hb / Hto)',
        detail: `Hemoglobina ${latest.hb ?? '—'} g/dL y Hematocrito ${latest.hto ?? '—'}% por debajo de tu estándar en Bogotá (${profile.biomarkerRefs.hb.min}–${profile.biomarkerRefs.hb.max} g/dL).`,
        recommendation:
          'Revisa estado de hierro sérico, volumen plasmático y carga de altura con tu médico deportivo antes de subir intensidad.',
        metricBadge: `Hb ${latest.hb ?? '—'} g/dL`,
        date: latest.date,
      });
    }
  }

  // --------------------------------------------------------------------------
  // C. ALERTAS DE CARGA INEFICIENTE (MODELO PIRAMIDAL Y ZONA GRIS)
  // --------------------------------------------------------------------------
  const latestWeek = weekly[weekly.length - 1];
  if (latestWeek && latestWeek.totalKm >= 60) {
    // 1) Desviación del modelo piramidal (ref: 75-80% Z1-Z2, 15-20% Z3-Z4, 2-5% Z5)
    if (latestWeek.z1z2Pct < 73) {
      alerts.push({
        id: 'inefficient-pyramid-base',
        category: 'ineficiente',
        severity: latestWeek.z1z2Pct < 68 ? 'alta' : 'media',
        title: 'Desviación piramidal: déficit de base Z1–Z2',
        detail: `En ${latestWeek.weekLabel}, tu distribución Z1–Z2 fue ${latestWeek.z1z2Pct}% (meta 75–80%) con ${latestWeek.z3z4Pct}% en Z3–Z4 y ${latestWeek.z5Pct}% en Z5.`,
        recommendation:
          'Frena el ritmo de tus rodajes entre sesiones clave para proteger la recuperación y sostener 180–210 km/sem.',
        metricBadge: `Z1–Z2 ${latestWeek.z1z2Pct}%`,
        date: latestWeek.weekStart,
      });
    } else if (latestWeek.z5Pct > 6.5) {
      alerts.push({
        id: 'inefficient-pyramid-z5',
        category: 'ineficiente',
        severity: 'media',
        title: 'Exceso de volumen en Z5 respecto a la pirámide',
        detail: `Z5 representa ${latestWeek.z5Pct}% esta semana (referencia maratón: 2–5%).`,
        recommendation:
          'Redirige parte del trabajo anaeróbico a bloques específicos Z3 (ritmo maratón) y umbral Z4.',
        metricBadge: `Z5 ${latestWeek.z5Pct}%`,
        date: latestWeek.weekStart,
      });
    }

    // 2) Invasión de zona gris en rodajes suaves (última semana)
    const latestWeekSessions = sessions.filter((s) => getMondayOfWeek(s.date) === latestWeek.weekStart);
    const grayZoneSessions = latestWeekSessions.filter((s) => {
      if (s.type !== 'rodaje_suave') return false;
      const load = calculateSessionDualLoad(s, profile, zones);
      const z3PlusKm = load.zoneKm.Z3 + load.zoneKm.Z4 + load.zoneKm.Z5;
      return z3PlusKm / Math.max(0.1, s.totalDistanceKm) >= 0.25;
    });

    if (grayZoneSessions.length > 0) {
      alerts.push({
        id: 'inefficient-gray-zone',
        category: 'ineficiente',
        severity: 'media',
        title: 'Invasión de "zona gris" en rodajes regenerativos',
        detail: `${grayZoneSessions.length} rodaje(s) suave(s) en ${latestWeek.weekLabel} acumularon ≥ 25% del volumen en Z3+ (${grayZoneSessions[0].title}).`,
        recommendation:
          'Respeta el techo de ritmo Z1–Z2 en Bogotá para evitar fatiga parasimpática sin ganancia específica de maratón.',
        metricBadge: `${grayZoneSessions.length} sesión(es) Z3`,
        date: grayZoneSessions[0].date,
      });
    }
  }

  // --------------------------------------------------------------------------
  // D. ALERTAS NUTRICIONALES (TIRADAS LARGAS > 105 MIN / CHO 90 g/h)
  // --------------------------------------------------------------------------
  const longSessions = sortedSessions.filter(
    (s) => s.type === 'tirada_larga' || s.type === 'competicion' || s.totalDurationSec >= 6300
  );
  const recentLong = longSessions[0];
  if (recentLong) {
    const nut = calculateNutritionMetrics(
      recentLong.nutrition,
      recentLong.totalDurationSec,
      profile.targetChoPerHour
    );
    if (!nut || nut.rateGramsPerHour < profile.targetChoPerHour * 0.78) {
      const rate = nut ? nut.rateGramsPerHour : 0;
      alerts.push({
        id: `nut-cho-low-${recentLong.id}`,
        category: 'nutricional',
        severity: 'media',
        title: 'Ingesta de CHO insuficiente en tirada larga',
        detail: `En "${recentLong.title}" (${formatShortDate(recentLong.date)}) alcanzaste ${rate} g/h frente a la meta de ${profile.targetChoPerHour} g/h.`,
        recommendation:
          'Escala progresivamente +10 g/h cada 2 semanas (mezcla glucosa:fructosa 1:0.8) para consolidar 90 g/h antes de abril.',
        metricBadge: `${rate} / ${profile.targetChoPerHour} g/h`,
        date: recentLong.date,
      });
    } else if (nut.giTolerance && nut.giTolerance >= 4) {
      alerts.push({
        id: `nut-gi-${recentLong.id}`,
        category: 'nutricional',
        severity: 'alta',
        title: 'Deterioro de tolerancia gastrointestinal (GI)',
        detail: `En "${recentLong.title}" con ${nut.rateGramsPerHour} g/h reportaste malestar GI ${nut.giTolerance}/5.`,
        recommendation:
          'Estabiliza la dosis actual 1–2 semanas, fracciona tomas cada 15–20 min y acompaña cada gel con 150–200 ml de agua.',
        metricBadge: `GI ${nut.giTolerance}/5`,
        date: recentLong.date,
      });
    }
  }

  return alerts;
}

export const SESSION_TYPE_LABELS: Record<SessionType, string> = {
  rodaje_suave: 'Rodaje suave',
  aerobico: 'Aeróbico',
  tempo_umbral: 'Tempo / Umbral',
  intervalos_pista: 'Intervalos / Pista',
  tirada_larga: 'Tirada larga específica',
  competicion: 'Competición',
};
