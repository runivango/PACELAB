import type {
  AppBackupPayload,
  AthleteProfile,
  BiomarkerPanel,
  TrainingSession,
} from '../types/training';
import { DEFAULT_ATHLETE_PROFILE } from './seedData';

const STORAGE_KEYS = {
  profile: 'altiplano210_profile_v2',
  sessions: 'altiplano210_sessions_v2',
  biomarkers: 'altiplano210_biomarkers_v2',
  theme: 'altiplano210_theme_v2',
} as const;

export function loadProfile(): AthleteProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.profile);
    if (!raw) return DEFAULT_ATHLETE_PROFILE;
    const parsed = JSON.parse(raw) as Partial<AthleteProfile>;
    return {
      ...DEFAULT_ATHLETE_PROFILE,
      ...parsed,
      weeklyVolumePlan:
        Array.isArray(parsed.weeklyVolumePlan) && parsed.weeklyVolumePlan.length > 0
          ? parsed.weeklyVolumePlan
          : DEFAULT_ATHLETE_PROFILE.weeklyVolumePlan,
      biomarkerRefs: {
        ...DEFAULT_ATHLETE_PROFILE.biomarkerRefs,
        ...(parsed.biomarkerRefs ?? {}),
      },
    };
  } catch {
    return DEFAULT_ATHLETE_PROFILE;
  }
}

export function saveProfile(profile: AthleteProfile): void {
  localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
}

export function loadSessions(): TrainingSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.sessions);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TrainingSession[]) : [];
  } catch {
    return [];
  }
}

export function saveSessions(sessions: TrainingSession[]): void {
  localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(sessions));
}

export function loadBiomarkers(): BiomarkerPanel[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.biomarkers);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BiomarkerPanel[]) : [];
  } catch {
    return [];
  }
}

export function saveBiomarkers(panels: BiomarkerPanel[]): void {
  localStorage.setItem(STORAGE_KEYS.biomarkers, JSON.stringify(panels));
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    if (saved === 'dark' || saved === 'light') return saved;
    return 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  localStorage.setItem(STORAGE_KEYS.theme, theme);
}

export function buildBackupPayload(
  profile: AthleteProfile,
  sessions: TrainingSession[],
  biomarkers: BiomarkerPanel[]
): AppBackupPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile,
    sessions,
    biomarkers,
  };
}

export function validateBackupPayload(raw: unknown): AppBackupPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('El archivo JSON no tiene una estructura de respaldo válida.');
  }
  const obj = raw as Record<string, unknown>;
  if (!obj.profile || typeof obj.profile !== 'object') {
    throw new Error('Falta el bloque "profile" en el archivo de respaldo.');
  }
  if (!Array.isArray(obj.sessions)) {
    throw new Error('Falta el arreglo "sessions" en el archivo de respaldo.');
  }
  if (!Array.isArray(obj.biomarkers)) {
    throw new Error('Falta el arreglo "biomarkers" en el archivo de respaldo.');
  }
  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    profile: {
      ...DEFAULT_ATHLETE_PROFILE,
      ...(obj.profile as Partial<AthleteProfile>),
      biomarkerRefs: {
        ...DEFAULT_ATHLETE_PROFILE.biomarkerRefs,
        ...((obj.profile as Partial<AthleteProfile>).biomarkerRefs ?? {}),
      },
    },
    sessions: obj.sessions as TrainingSession[],
    biomarkers: obj.biomarkers as BiomarkerPanel[],
  };
}

function escapeCsvCell(value: string | number | boolean | undefined): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function sessionsToCsv(sessions: TrainingSession[]): string {
  const headers = [
    'fecha',
    'turno',
    'titulo',
    'tipo',
    'altitud',
    'distancia_km',
    'duracion_seg',
    'fc_media',
    'fc_max',
    'pse_rpe',
    'lactato_post_mmol',
    'cho_previo_g',
    'cho_durante_g',
    'tolerancia_gi',
    'notas',
  ];
  const rows = sessions.map((s) => {
    const duringCho =
      (s.nutrition?.intakes?.reduce((acc, i) => acc + i.gramsCho, 0) || 0) ||
      s.nutrition?.duringTotalGramsCho ||
      '';
    return [
      s.date,
      s.turn,
      s.title,
      s.type,
      s.atAltitude ? 'Bogota' : 'NivelDelMar',
      s.totalDistanceKm,
      s.totalDurationSec,
      s.avgHr,
      s.maxHr,
      s.rpe,
      s.postLactateMmol,
      s.nutrition?.preSessionGramsCho,
      duringCho,
      s.nutrition?.giTolerance,
      s.notes,
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return [headers.join(','), ...rows].join('\n');
}

export function biomarkersToCsv(panels: BiomarkerPanel[]): string {
  const headers = [
    'fecha',
    'fase_ciclo',
    'ck_UL',
    'urea_mgdL',
    'hb_gdL',
    'hto_pct',
    'hierro_ugdL',
    'ferritina_ngmL',
    'cortisol_ugdL',
    'testosterona_ngdL',
    'vitaminaD_ngmL',
    'pcr_mgL',
    'notas',
  ];
  const rows = panels.map((p) =>
    [
      p.date,
      p.phase,
      p.ck,
      p.urea,
      p.hb,
      p.hto,
      p.iron,
      p.ferritin,
      p.cortisol,
      p.testosterone,
      p.vitaminD,
      p.pcr,
      p.labNotes,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
