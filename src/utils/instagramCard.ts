import type {
  AthleteProfile,
  TrainingSession,
  TrainingZone,
  WeeklySummary,
} from '../types/training';
import {
  calculateNutritionMetrics,
  calculateSessionDualLoad,
  formatDuration,
  formatPace,
  formatShortDate,
  normalizeAltitudePaceToSeaLevel,
  SESSION_TYPE_LABELS,
} from './physiology';

export type InstagramFormat = 'story' | 'post';
export type InstagramTheme = 'dark' | 'light' | 'sticker';

export interface InstagramRenderOptions {
  format: InstagramFormat;
  theme: InstagramTheme;
  showPhysiology: boolean;
  showCho: boolean;
}

export interface SessionShareData {
  kind: 'session';
  id: string;
  dateIso: string;
  dateLabel: string;
  turn: 'AM' | 'PM';
  title: string;
  typeLabel: string;
  locationLabel: string;
  distanceKm: string;
  durationLabel: string;
  paceLabel: string;
  seaLevelEquivPaceLabel: string | null;
  avgHrLabel: string | null;
  rpeLabel: string | null;
  lactateLabel: string | null;
  rTss: number;
  dailyImpactIndex: number;
  dailyImpactLabel: string;
  choRateLabel: string | null;
  choDetailLabel: string | null;
  blocks: Array<{ label: string; detail: string; pace: string }>;
  athleteName: string;
  goalLabel: string;
  caption: string;
  fileName: string;
}

export interface WeeklyDailyBar {
  dayLabel: string;
  dateIso: string;
  km: number;
}

export interface WeeklyShareData {
  kind: 'weekly';
  weekStart: string;
  weekEnd: string;
  weekLabel: string;
  dateRangeLabel: string;
  phaseLabel: string;
  totalKm: number;
  plannedKm: number;
  completionPct: number;
  sessionsCount: number;
  durationLabel: string;
  avgPaceLabel: string;
  totalRTss: number;
  avgDailyImpact: number;
  z1z2Pct: number;
  z3z4Pct: number;
  z5Pct: number;
  dailyBars: WeeklyDailyBar[];
  bestChoRateLabel: string | null;
  athleteName: string;
  locationLabel: string;
  goalLabel: string;
  caption: string;
  fileName: string;
}

export type InstagramCardPayload = SessionShareData | WeeklyShareData;

const PHASE_LABELS: Record<string, string> = {
  base: 'Fase Base',
  carga: 'Semana de Carga',
  descarga: 'Semana de Descarga',
  pre_competicion: 'Fase Pre-Competición',
};

const DAY_NAMES_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function buildSessionShareData(
  session: TrainingSession,
  profile: AthleteProfile,
  zones: TrainingZone[]
): SessionShareData {
  const load = calculateSessionDualLoad(session, profile, zones);
  const nutrition = calculateNutritionMetrics(
    session.nutrition,
    session.totalDurationSec,
    profile.targetChoPerHour
  );

  const seaLevelPace =
    session.atAltitude && load.avgPaceSecPerKm > 0
      ? normalizeAltitudePaceToSeaLevel(load.avgPaceSecPerKm, profile.altitudeAdjustmentPct)
      : null;

  const blocks = session.mainBlocks.slice(0, 4).map((b) => {
    const paceSec = b.distanceKm > 0 && b.durationSec > 0 ? b.durationSec / b.distanceKm : 0;
    const prefix = b.repetitions > 1 ? `${b.repetitions}×` : '';
    const detail = `${prefix}${b.distanceKm} km · ${formatDuration(b.durationSec)}`;
    return {
      label: b.label,
      detail,
      pace: paceSec > 0 ? `${formatPace(paceSec)}/km` : '—',
    };
  });

  const locationLabel = session.atAltitude
    ? `${profile.trainingLocation} · ${profile.altitudeMeters} m (+${profile.altitudeAdjustmentPct}%)`
    : 'Nivel del mar';

  const distanceStr = session.totalDistanceKm.toFixed(1);
  const durationLabel = formatDuration(session.totalDurationSec);
  const paceLabel = `${formatPace(load.avgPaceSecPerKm)} /km`;
  const seaLevelEquivPaceLabel = seaLevelPace ? `${formatPace(seaLevelPace)} /km nivel del mar` : null;

  const choRateLabel = nutrition ? `${nutrition.rateGramsPerHour.toFixed(1)} g/h` : null;
  const choDetailLabel = nutrition
    ? `${nutrition.totalDuringGrams} g totales (${nutrition.compliancePct}% meta)${
        nutrition.giTolerance ? ` · GI ${nutrition.giTolerance}/5` : ''
      }`
    : null;

  const captionLines = [
    `${session.title} — ${formatShortDate(session.date)} (${session.turn})`,
    `${distanceStr} km en ${durationLabel} · Ritmo ${paceLabel}${
      seaLevelEquivPaceLabel ? ` (eq. ${seaLevelEquivPaceLabel})` : ''
    }`,
  ];
  if (choRateLabel) {
    captionLines.push(`Nutrición CHO: ${choRateLabel} (${choDetailLabel})`);
  }
  captionLines.push(
    `Carga: ${load.physiologicalScore} rTSS · Impacto ${load.dailyImpactIndex}/100 (${load.dailyImpactLabel})`,
    `Rumbo a ${profile.goalEvent} · ${locationLabel}`,
    '#MaratonSub210 #PaceLab #RunningBogota #MarathonTraining'
  );

  return {
    kind: 'session',
    id: session.id,
    dateIso: session.date,
    dateLabel: formatShortDate(session.date),
    turn: session.turn,
    title: session.title,
    typeLabel: SESSION_TYPE_LABELS[session.type],
    locationLabel,
    distanceKm: distanceStr,
    durationLabel,
    paceLabel,
    seaLevelEquivPaceLabel,
    avgHrLabel: session.avgHr ? `${session.avgHr} lpm` : null,
    rpeLabel: session.rpe ? `PSE ${session.rpe}/10` : null,
    lactateLabel: session.postLactateMmol ? `${session.postLactateMmol} mmol/L` : null,
    rTss: load.physiologicalScore,
    dailyImpactIndex: load.dailyImpactIndex,
    dailyImpactLabel: load.dailyImpactLabel,
    choRateLabel,
    choDetailLabel,
    blocks,
    athleteName: profile.name,
    goalLabel: `${formatShortDate(profile.cycleStartDate)} – ${formatShortDate(profile.goalDate)} · Sub-2:10:00`,
    caption: captionLines.join('\n'),
    fileName: `pacelab_sesion_${session.date}`,
  };
}

export function buildWeeklyShareData(
  week: WeeklySummary,
  allSessions: TrainingSession[],
  profile: AthleteProfile,
  _zones: TrainingZone[]
): WeeklyShareData {
  const weekEnd = week.weekEnd ?? week.weekStart;
  const sessionsInWeek = allSessions.filter(
    (s) => s.date >= week.weekStart && s.date <= weekEnd
  );

  // Construimos las 7 barras diarias a partir de week.weekStart
  const dailyBars: WeeklyDailyBar[] = [];
  const startDt = new Date(`${week.weekStart}T00:00:00Z`);
  for (let i = 0; i < 7; i++) {
    const dt = new Date(startDt);
    dt.setUTCDate(startDt.getUTCDate() + i);
    const iso = dt.toISOString().slice(0, 10);
    if (iso > weekEnd && i > 0) break;
    const km = sessionsInWeek
      .filter((s) => s.date === iso)
      .reduce((acc, s) => acc + s.totalDistanceKm, 0);
    dailyBars.push({
      dayLabel: DAY_NAMES_SHORT[dt.getUTCDay()] ?? `D${i + 1}`,
      dateIso: iso,
      km: Math.round(km * 10) / 10,
    });
  }

  const plannedKm = week.plannedKm ?? profile.weeklyVolumeMinKm;
  const completionPct =
    plannedKm > 0 ? Math.round((week.totalKm / plannedKm) * 100) : 0;

  const avgPaceSec =
    week.totalKm > 0 && week.totalDurationSec > 0
      ? week.totalDurationSec / week.totalKm
      : 0;

  // Mejor registro CHO de la semana
  const choRates = sessionsInWeek
    .map((s) =>
      calculateNutritionMetrics(s.nutrition, s.totalDurationSec, profile.targetChoPerHour)
    )
    .filter((m): m is NonNullable<typeof m> => m !== null);
  const bestCho =
    choRates.length > 0
      ? Math.max(...choRates.map((m) => m.rateGramsPerHour))
      : null;

  const dateRangeLabel = `${formatShortDate(week.weekStart)} – ${formatShortDate(weekEnd)}`;
  const phaseLabel = week.phase ? PHASE_LABELS[week.phase] ?? 'Ciclo Maratón' : 'Ciclo Maratón';

  const captionLines = [
    `Resumen ${week.weekLabel} (${dateRangeLabel}) · ${phaseLabel}`,
    `Volumen: ${week.totalKm.toFixed(1)} km / ${plannedKm} km plan (${completionPct}%) · ${week.sessionsCount} sesiones`,
    `Tiempo total: ${formatDuration(week.totalDurationSec)} · Ritmo medio: ${
      avgPaceSec > 0 ? `${formatPace(avgPaceSec)}/km` : '—'
    }`,
    `Zonas: ${week.z1z2Pct}% Z1–Z2 · ${week.z3z4Pct}% Z3–Z4 · ${week.z5Pct}% Z5`,
  ];
  if (bestCho !== null) {
    captionLines.push(`Mejor tasa CHO en fondos: ${bestCho.toFixed(1)} g/h (meta ${profile.targetChoPerHour} g/h)`);
  }
  captionLines.push(
    `Carga semanal: ${week.totalPhysiologicalLoad} rTSS · ${profile.trainingLocation} (${profile.altitudeMeters} m)`,
    '#MaratonSub210 #PaceLab #ResumenSemanal #MarathonPrep'
  );

  return {
    kind: 'weekly',
    weekStart: week.weekStart,
    weekEnd,
    weekLabel: week.weekLabel,
    dateRangeLabel,
    phaseLabel,
    totalKm: week.totalKm,
    plannedKm,
    completionPct,
    sessionsCount: week.sessionsCount,
    durationLabel: formatDuration(week.totalDurationSec),
    avgPaceLabel: avgPaceSec > 0 ? `${formatPace(avgPaceSec)} /km` : '—',
    totalRTss: week.totalPhysiologicalLoad,
    avgDailyImpact: week.avgDailyImpact,
    z1z2Pct: week.z1z2Pct,
    z3z4Pct: week.z3z4Pct,
    z5Pct: week.z5Pct,
    dailyBars,
    bestChoRateLabel: bestCho !== null ? `${bestCho.toFixed(1)} g/h` : null,
    athleteName: profile.name,
    locationLabel: `${profile.trainingLocation} · ${profile.altitudeMeters} m (+${profile.altitudeAdjustmentPct}%)`,
    goalLabel: `${formatShortDate(profile.cycleStartDate)} – ${formatShortDate(profile.goalDate)} · Sub-2:10:00`,
    caption: captionLines.join('\n'),
    fileName: `pacelab_semana_S${week.weekNumber ?? week.weekStart}`,
  };
}

// ============================================================================
// RENDERIZADOR CANVAS ALTA RESOLUCIÓN PARA INSTAGRAM (1080×1920 y 1080×1350)
// ============================================================================

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  const truncateToFit = (str: string): string => {
    let trimmed = str;
    while (ctx.measureText(`${trimmed}…`).width > maxWidth && trimmed.length > 3) {
      trimmed = trimmed.slice(0, -1).trimEnd();
    }
    return `${trimmed}…`;
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else if (lines.length < maxLines - 1) {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(truncateToFit(word));
        current = '';
      }
    } else {
      const base = current || word;
      lines.push(truncateToFit(base));
      current = '';
      break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(ctx.measureText(current).width > maxWidth ? truncateToFit(current) : current);
  }
  return lines.slice(0, maxLines);
}

interface Palette {
  bgTop: string;
  bgBottom: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accentPrimary: string;
  accentCyan: string;
  accentEmerald: string;
  accentAmber: string;
  accentRed: string;
  contourStroke: string;
  divider: string;
  isSticker: boolean;
}

function getPalette(theme: InstagramTheme): Palette {
  if (theme === 'light') {
    return {
      bgTop: '#F8FAFC',
      bgBottom: '#EEF2F7',
      cardBg: '#FFFFFF',
      cardBorder: 'rgba(15, 23, 42, 0.10)',
      textPrimary: '#0F172A',
      textSecondary: '#334155',
      textMuted: '#64748B',
      accentPrimary: '#0F172A',
      accentCyan: '#0284C7',
      accentEmerald: '#059669',
      accentAmber: '#D97706',
      accentRed: '#E11D48',
      contourStroke: 'rgba(15, 23, 42, 0.06)',
      divider: 'rgba(15, 23, 42, 0.08)',
      isSticker: false,
    };
  }

  if (theme === 'sticker') {
    return {
      bgTop: 'transparent',
      bgBottom: 'transparent',
      cardBg: 'rgba(11, 14, 20, 0.68)',
      cardBorder: 'rgba(255, 255, 255, 0.22)',
      textPrimary: '#FFFFFF',
      textSecondary: '#E2E8F0',
      textMuted: '#CBD5E1',
      accentPrimary: '#B4F000',
      accentCyan: '#22D3EE',
      accentEmerald: '#34D399',
      accentAmber: '#FBBF24',
      accentRed: '#FB7185',
      contourStroke: 'transparent',
      divider: 'rgba(255, 255, 255, 0.18)',
      isSticker: true,
    };
  }

  // 'dark' (Telemetría Pro Nocturna — Carbono + Volt Deportivo + Cian)
  return {
    bgTop: '#0B0E14',
    bgBottom: '#121722',
    cardBg: 'rgba(255, 255, 255, 0.045)',
    cardBorder: 'rgba(255, 255, 255, 0.10)',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    accentPrimary: '#B4F000',
    accentCyan: '#22D3EE',
    accentEmerald: '#34D399',
    accentAmber: '#F59E0B',
    accentRed: '#F43F5E',
    contourStroke: 'rgba(180, 240, 0, 0.08)',
    divider: 'rgba(255, 255, 255, 0.10)',
    isSticker: false,
  };
}

function drawTopographicContours(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  strokeColor: string
) {
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    const baseY = H * 0.14 + i * 62;
    ctx.moveTo(-40, baseY);
    for (let x = 0; x <= W + 40; x += 90) {
      const wave =
        Math.sin((x / W) * Math.PI * 2 + i * 0.55) * 32 +
        Math.cos((x / W) * Math.PI * 3 - i * 0.4) * 14;
      ctx.lineTo(x, baseY + wave);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function renderInstagramCard(
  canvas: HTMLCanvasElement,
  payload: InstagramCardPayload,
  options: InstagramRenderOptions
): void {
  const W = 1080;
  const H = options.format === 'story' ? 1920 : 1350;
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const p = getPalette(options.theme);
  const displayFont = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const monoFont = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

  ctx.clearRect(0, 0, W, H);

  // Fondo (salvo en modo Sticker transparente)
  if (!p.isSticker) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, p.bgTop);
    grad.addColorStop(1, p.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Sutil resplandor radial superior (estilo Telemetría Nocturna)
    const radial = ctx.createRadialGradient(W * 0.82, H * 0.12, 40, W * 0.82, H * 0.12, 640);
    radial.addColorStop(
      0,
      options.theme === 'light' ? 'rgba(2, 132, 199, 0.10)' : 'rgba(180, 240, 0, 0.15)'
    );
    radial.addColorStop(
      1,
      options.theme === 'light' ? 'rgba(2, 132, 199, 0)' : 'rgba(180, 240, 0, 0)'
    );
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, W, H);

    drawTopographicContours(ctx, W, H, p.contourStroke);
  }

  const padX = 76;
  const contentW = W - padX * 2;
  const isStory = options.format === 'story';
  let y = isStory ? 132 : 84;

  // Sombra sutil de texto si es Sticker transparente
  const setStickerShadow = (enabled: boolean) => {
    if (p.isSticker && enabled) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 3;
    } else {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    }
  };

  // ── Encabezado de marca + Ubicación ────────────────────────────────────────
  setStickerShadow(true);
  ctx.fillStyle = p.accentPrimary;
  ctx.font = `800 28px ${displayFont}`;
  ctx.fillText('PACE LAB', padX, y);

  ctx.fillStyle = p.textMuted;
  ctx.font = `500 24px ${monoFont}`;
  const rightMeta = payload.kind === 'session' ? `${payload.dateLabel} · ${payload.turn}` : payload.dateRangeLabel;
  const metaW = ctx.measureText(rightMeta).width;
  ctx.fillText(rightMeta, W - padX - metaW, y);

  y += 28;
  ctx.fillStyle = p.divider;
  setStickerShadow(false);
  ctx.fillRect(padX, y, contentW, 2);

  y += isStory ? 74 : 52;

  if (payload.kind === 'session') {
    // ── SESIÓN INDIVIDUAL ────────────────────────────────────────────────────
    setStickerShadow(true);
    ctx.fillStyle = p.accentEmerald;
    ctx.font = `700 24px ${displayFont}`;
    ctx.fillText(payload.typeLabel, padX, y);

    y += 56;
    ctx.fillStyle = p.textPrimary;
    ctx.font = `800 ${isStory ? 54 : 46}px ${displayFont}`;
    const titleLines = wrapText(ctx, payload.title, contentW, 2);
    for (const line of titleLines) {
      ctx.fillText(line, padX, y);
      y += isStory ? 66 : 56;
    }

    ctx.fillStyle = p.textMuted;
    ctx.font = `500 24px ${displayFont}`;
    ctx.fillText(payload.locationLabel, padX, y);
    y += isStory ? 74 : 46;

    // 3 Métricas Hero (Distancia, Ritmo, Tiempo)
    setStickerShadow(false);
    const heroH = isStory ? 260 : 215;
    drawRoundedRect(ctx, padX, y, contentW, heroH, 32);
    ctx.fillStyle = p.cardBg;
    ctx.fill();
    ctx.strokeStyle = p.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    const colW = contentW / 3;
    const heroItems = [
      { label: 'Distancia', val: payload.distanceKm, unit: 'km', accent: p.accentPrimary },
      { label: 'Ritmo medio', val: payload.paceLabel.replace(' /km', ''), unit: '/km', accent: p.accentCyan },
      { label: 'Duración', val: payload.durationLabel, unit: '', accent: p.textPrimary },
    ];

    heroItems.forEach((item, idx) => {
      const cx = padX + colW * idx + 36;
      if (idx > 0) {
        ctx.fillStyle = p.divider;
        ctx.fillRect(padX + colW * idx, y + 36, 2, heroH - 72);
      }
      ctx.fillStyle = p.textMuted;
      ctx.font = `600 22px ${displayFont}`;
      ctx.fillText(item.label, cx, y + 66);

      ctx.fillStyle = item.accent;
      let valSize = isStory ? 62 : 52;
      ctx.font = `700 ${valSize}px ${monoFont}`;
      const maxValW = colW - 60;
      while (valSize > 34 && ctx.measureText(item.val).width > maxValW) {
        valSize -= 2;
        ctx.font = `700 ${valSize}px ${monoFont}`;
      }
      ctx.fillText(item.val, cx, y + (isStory ? 155 : 138));

      if (item.unit) {
        ctx.fillStyle = p.textMuted;
        ctx.font = `600 24px ${monoFont}`;
        ctx.fillText(item.unit, cx, y + (isStory ? 202 : 178));
      }
    });

    y += heroH + (isStory ? 26 : 18);

    // Equivalencia Nivel del Mar (si fue en Bogotá)
    if (payload.seaLevelEquivPaceLabel) {
      setStickerShadow(true);
      ctx.fillStyle = p.accentCyan;
      ctx.font = `600 24px ${monoFont}`;
      ctx.fillText(`Equivalente nivel del mar: ${payload.seaLevelEquivPaceLabel}`, padX + 8, y + 24);
      y += isStory ? 64 : 46;
      setStickerShadow(false);
    }

    // Bloques principales (si existen)
    if (payload.blocks.length > 0) {
      const visibleBlocks = payload.blocks.slice(0, isStory ? 4 : 3);
      const rowH = 66;
      const boxH = 76 + visibleBlocks.length * rowH;

      drawRoundedRect(ctx, padX, y, contentW, boxH, 28);
      ctx.fillStyle = p.cardBg;
      ctx.fill();
      ctx.strokeStyle = p.cardBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = p.textMuted;
      ctx.font = `700 22px ${displayFont}`;
      ctx.fillText('Bloques principales', padX + 36, y + 48);

      visibleBlocks.forEach((b, i) => {
        const ry = y + 84 + i * rowH;
        if (i > 0) {
          ctx.fillStyle = p.divider;
          ctx.fillRect(padX + 36, ry - 20, contentW - 72, 1.5);
        }
        ctx.fillStyle = p.textPrimary;
        ctx.font = `600 25px ${displayFont}`;
        const labelTrim = b.label.length > 26 ? `${b.label.slice(0, 25)}…` : b.label;
        ctx.fillText(labelTrim, padX + 36, ry + 18);

        ctx.fillStyle = p.textMuted;
        ctx.font = `500 22px ${monoFont}`;
        ctx.fillText(b.detail, padX + 430, ry + 18);

        ctx.fillStyle = p.accentCyan;
        ctx.font = `700 26px ${monoFont}`;
        const pw = ctx.measureText(b.pace).width;
        ctx.fillText(b.pace, padX + contentW - 36 - pw, ry + 18);
      });

      y += boxH + (isStory ? 34 : 22);
    }

    // Fila inferior: Fisiología / Carga Dual + CHO (opcionales)
    const bottomCards: Array<{ title: string; big: string; sub: string; color: string }> = [];

    if (options.showPhysiology) {
      const physDetails = [payload.avgHrLabel, payload.rpeLabel, payload.lactateLabel]
        .filter(Boolean)
        .join(' · ');
      bottomCards.push({
        title: 'Carga Dual',
        big: `${payload.rTss} rTSS · ${payload.dailyImpactIndex}/100`,
        sub: physDetails || `Impacto ${payload.dailyImpactLabel}`,
        color: p.accentCyan,
      });
    }

    if (options.showCho && payload.choRateLabel) {
      bottomCards.push({
        title: 'Nutrición CHO',
        big: payload.choRateLabel,
        sub: payload.choDetailLabel ?? '',
        color: p.accentEmerald,
      });
    }

    if (bottomCards.length > 0) {
      const cardGap = 24;
      const cardW =
        bottomCards.length === 2 ? (contentW - cardGap) / 2 : contentW;
      const cardH = 162;

      bottomCards.forEach((c, idx) => {
        const cx = padX + idx * (cardW + cardGap);
        drawRoundedRect(ctx, cx, y, cardW, cardH, 26);
        ctx.fillStyle = p.cardBg;
        ctx.fill();
        ctx.strokeStyle = p.cardBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = p.textMuted;
        ctx.font = `600 22px ${displayFont}`;
        ctx.fillText(c.title, cx + 32, y + 48);

        ctx.fillStyle = c.color;
        let bigSize = 36;
        ctx.font = `700 ${bigSize}px ${monoFont}`;
        while (bigSize > 24 && ctx.measureText(c.big).width > cardW - 64) {
          bigSize -= 2;
          ctx.font = `700 ${bigSize}px ${monoFont}`;
        }
        ctx.fillText(c.big, cx + 32, y + 102);

        ctx.fillStyle = p.textSecondary;
        ctx.font = `500 20px ${displayFont}`;
        const subTrim = c.sub.length > 36 ? `${c.sub.slice(0, 35)}…` : c.sub;
        ctx.fillText(subTrim, cx + 32, y + 138);
      });
    }
  } else {
    // ── RESUMEN SEMANAL ──────────────────────────────────────────────────────
    setStickerShadow(true);
    ctx.fillStyle = p.accentEmerald;
    ctx.font = `700 24px ${displayFont}`;
    ctx.fillText(`${payload.phaseLabel} · ${payload.weekLabel}`, padX, y);

    y += 58;
    ctx.fillStyle = p.textPrimary;
    ctx.font = `800 ${isStory ? 54 : 46}px ${displayFont}`;
    ctx.fillText('Resumen Semanal', padX, y);

    y += 42;
    ctx.fillStyle = p.textMuted;
    ctx.font = `500 24px ${displayFont}`;
    ctx.fillText(payload.locationLabel, padX, y);
    y += isStory ? 60 : 40;

    // Bloque Hero de Volumen Semanal Real vs Plan
    setStickerShadow(false);
    const volH = isStory ? 275 : 225;
    drawRoundedRect(ctx, padX, y, contentW, volH, 32);
    ctx.fillStyle = p.cardBg;
    ctx.fill();
    ctx.strokeStyle = p.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = p.textMuted;
    ctx.font = `600 23px ${displayFont}`;
    ctx.fillText('Kilometraje acumulado', padX + 40, y + 58);

    ctx.fillStyle = p.textPrimary;
    ctx.font = `800 ${isStory ? 96 : 80}px ${monoFont}`;
    const kmText = payload.totalKm.toFixed(1);
    ctx.fillText(kmText, padX + 40, y + (isStory ? 162 : 140));
    const kmWidth = ctx.measureText(kmText).width;

    ctx.fillStyle = p.accentPrimary;
    ctx.font = `700 34px ${monoFont}`;
    ctx.fillText('km', padX + 54 + kmWidth, y + (isStory ? 162 : 140));

    // Meta derecha dentro del hero
    const planLabel = `Plan aprox. ${payload.plannedKm} km (${payload.completionPct}%)`;
    ctx.fillStyle = p.textSecondary;
    ctx.font = `600 24px ${monoFont}`;
    const plW = ctx.measureText(planLabel).width;
    ctx.fillText(planLabel, padX + contentW - 40 - plW, y + 58);

    const sessionsLabel = `${payload.sessionsCount} sesiones · ${payload.durationLabel} · ${payload.avgPaceLabel}`;
    ctx.fillStyle = p.textMuted;
    ctx.font = `500 22px ${monoFont}`;
    const sesW = ctx.measureText(sessionsLabel).width;
    ctx.fillText(sessionsLabel, padX + contentW - 40 - sesW, y + (isStory ? 156 : 136));

    // Barra de progreso hacia el plan semanal
    const barX = padX + 40;
    const barY = y + volH - 54;
    const barW = contentW - 80;
    drawRoundedRect(ctx, barX, barY, barW, 18, 9);
    ctx.fillStyle = p.divider;
    ctx.fill();

    const fillW = Math.max(18, (Math.min(100, payload.completionPct) / 100) * barW);
    if (payload.totalKm > 0) {
      drawRoundedRect(ctx, barX, barY, fillW, 18, 9);
      ctx.fillStyle = p.accentPrimary;
      ctx.fill();
    }

    y += volH + (isStory ? 34 : 22);

    // Gráfica de barras diarias (7 días)
    const chartH = isStory ? 350 : 275;
    drawRoundedRect(ctx, padX, y, contentW, chartH, 30);
    ctx.fillStyle = p.cardBg;
    ctx.fill();
    ctx.strokeStyle = p.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = p.textMuted;
    ctx.font = `700 22px ${displayFont}`;
    ctx.fillText('Volumen día a día (km)', padX + 40, y + 48);

    const maxDayKm = Math.max(25, ...payload.dailyBars.map((d) => d.km));
    const plotTop = y + 92;
    const plotBottom = y + chartH - 64;
    const plotH = plotBottom - plotTop;
    const slotW = (contentW - 80) / Math.max(1, payload.dailyBars.length);

    payload.dailyBars.forEach((d, idx) => {
      const centerX = padX + 40 + slotW * idx + slotW / 2;
      const bw = Math.min(62, slotW * 0.56);
      const bh = d.km > 0 ? Math.max(14, (d.km / maxDayKm) * plotH) : 8;
      const bx = centerX - bw / 2;
      const by = plotBottom - bh;

      drawRoundedRect(ctx, bx, by, bw, bh, 10);
      ctx.fillStyle = d.km > 0 ? p.accentPrimary : p.divider;
      ctx.fill();

      if (d.km > 0) {
        ctx.fillStyle = p.textPrimary;
        ctx.font = `700 20px ${monoFont}`;
        const vTxt = d.km.toFixed(0);
        const vw = ctx.measureText(vTxt).width;
        ctx.fillText(vTxt, centerX - vw / 2, by - 12);
      }

      ctx.fillStyle = p.textMuted;
      ctx.font = `600 21px ${displayFont}`;
      const dw = ctx.measureText(d.dayLabel).width;
      ctx.fillText(d.dayLabel, centerX - dw / 2, plotBottom + 36);
    });

    y += chartH + (isStory ? 34 : 22);

    // Reparto Piramidal por Zonas
    const zoneH = isStory ? 210 : 172;
    drawRoundedRect(ctx, padX, y, contentW, zoneH, 28);
    ctx.fillStyle = p.cardBg;
    ctx.fill();
    ctx.strokeStyle = p.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = p.textMuted;
    ctx.font = `700 22px ${displayFont}`;
    ctx.fillText('Distribución Piramidal por Zonas', padX + 40, y + 48);

    const zBarX = padX + 40;
    const zBarY = y + 76;
    const zBarW = contentW - 80;
    const zBarH = 28;
    const hasZoneData = payload.totalKm > 0;
    const seg1 = hasZoneData ? (payload.z1z2Pct / 100) * zBarW : zBarW * 0.78;
    const seg2 = hasZoneData ? (payload.z3z4Pct / 100) * zBarW : zBarW * 0.18;
    const seg3 = Math.max(0, zBarW - seg1 - seg2);

    ctx.save();
    drawRoundedRect(ctx, zBarX, zBarY, zBarW, zBarH, 14);
    ctx.clip();
    ctx.fillStyle = hasZoneData ? p.accentCyan : p.divider;
    ctx.fillRect(zBarX, zBarY, seg1, zBarH);
    ctx.fillStyle = hasZoneData ? p.accentAmber : 'rgba(148,163,184,0.35)';
    ctx.fillRect(zBarX + seg1, zBarY, seg2, zBarH);
    ctx.fillStyle = hasZoneData ? p.accentRed : 'rgba(148,163,184,0.22)';
    ctx.fillRect(zBarX + seg1 + seg2, zBarY, seg3, zBarH);
    ctx.restore();

    const zLegendY = zBarY + (isStory ? 76 : 62);
    const zItems = [
      { label: 'Z1–Z2 Base', val: `${payload.z1z2Pct}%`, color: p.accentCyan },
      { label: 'Z3–Z4 Específico', val: `${payload.z3z4Pct}%`, color: p.accentAmber },
      { label: 'Z5 VO2máx', val: `${payload.z5Pct}%`, color: p.accentRed },
    ];
    zItems.forEach((zi, idx) => {
      const lx = padX + 40 + idx * (zBarW / 3);
      ctx.fillStyle = zi.color;
      ctx.fillRect(lx, zLegendY - 16, 16, 16);
      ctx.fillStyle = p.textPrimary;
      ctx.font = `700 22px ${monoFont}`;
      ctx.fillText(zi.val, lx + 24, zLegendY);
      const valW = ctx.measureText(zi.val).width;
      ctx.fillStyle = p.textMuted;
      ctx.font = `500 19px ${displayFont}`;
      ctx.fillText(zi.label, lx + 24 + valW + 10, zLegendY);
    });

    y += zoneH + (isStory ? 34 : 22);

    // Fila inferior opcional: Carga Dual + Mejor CHO (en Story siempre cabe; en Post cabe compacto)
    if (isStory && (options.showPhysiology || (options.showCho && payload.bestChoRateLabel))) {
      const cards: Array<{ title: string; big: string; color: string }> = [];
      if (options.showPhysiology) {
        cards.push({
          title: 'Carga semanal (rTSS)',
          big: `${payload.totalRTss} rTSS · ${payload.avgDailyImpact}/100`,
          color: p.accentCyan,
        });
      }
      if (options.showCho && payload.bestChoRateLabel) {
        cards.push({
          title: 'Mejor tasa CHO',
          big: payload.bestChoRateLabel,
          color: p.accentEmerald,
        });
      }
      if (cards.length > 0) {
        const gap = 24;
        const cw = cards.length === 2 ? (contentW - gap) / 2 : contentW;
        cards.forEach((c, idx) => {
          const cx = padX + idx * (cw + gap);
          drawRoundedRect(ctx, cx, y, cw, 134, 24);
          ctx.fillStyle = p.cardBg;
          ctx.fill();
          ctx.strokeStyle = p.cardBorder;
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = p.textMuted;
          ctx.font = `600 21px ${displayFont}`;
          ctx.fillText(c.title, cx + 32, y + 46);

          ctx.fillStyle = c.color;
          let bigSize = 36;
          ctx.font = `700 ${bigSize}px ${monoFont}`;
          while (bigSize > 24 && ctx.measureText(c.big).width > cw - 64) {
            bigSize -= 2;
            ctx.font = `700 ${bigSize}px ${monoFont}`;
          }
          ctx.fillText(c.big, cx + 32, y + 98);
        });
      }
    }
  }

  // ── Pie de tarjeta ─────────────────────────────────────────────────────────
  const footerY = H - (isStory ? 96 : 56);
  setStickerShadow(false);
  ctx.fillStyle = p.divider;
  ctx.fillRect(padX, footerY - 38, contentW, 2);

  setStickerShadow(true);
  ctx.fillStyle = p.textSecondary;
  ctx.font = `600 23px ${displayFont}`;
  ctx.fillText(payload.athleteName, padX, footerY);

  ctx.fillStyle = p.textMuted;
  ctx.font = `500 22px ${monoFont}`;
  const goalW = ctx.measureText(payload.goalLabel).width;
  ctx.fillText(payload.goalLabel, W - padX - goalW, footerY);
  setStickerShadow(false);
}
