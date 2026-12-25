export type ZoneId = 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5';

export type SessionType =
  | 'rodaje_suave'
  | 'aerobico'
  | 'tempo_umbral'
  | 'intervalos_pista'
  | 'tirada_larga'
  | 'competicion';

export type SessionTurn = 'AM' | 'PM';

export type PauseType = 'activa' | 'estatica' | 'ninguna';

export type PrecisionLevel = 'Básico' | 'Intermedio' | 'Alto';

export type DailyImpactLabel = 'Regenerativo' | 'Moderado' | 'Exigente' | 'Máximo';

export type CyclePhase = 'base' | 'carga' | 'descarga' | 'pre_competicion';

export type AlertCategory = 'sobrecarga' | 'bioquimica' | 'ineficiente' | 'nutricional';

export type AlertSeverity = 'alta' | 'media' | 'informativa';

export interface BiomarkerReferenceRange {
  min: number;
  max: number;
  unit: string;
  label: string;
  altitudeNote: string;
}

export interface PlannedWeek {
  weekNumber: number;
  weekStart: string; // YYYY-MM-DD
  weekEnd: string; // YYYY-MM-DD
  label: string; // e.g. "S1 · 01 Ene"
  phase: CyclePhase;
  plannedKm: number;
}

export interface AthleteProfile {
  name: string;
  goalEvent: string;
  cycleStartDate: string; // 2027-01-01
  goalDate: string; // 2027-04-12
  goalMarathonSec: number; // < 2:10:00 -> 7799s (2:09:59)
  pbMarathonSec: number; // 2:11:07 -> 7867s
  pbHalfMarathonSec: number; // 1:01:38 -> 3698s
  trainingLocation: string;
  altitudeMeters: number; // 2600
  altitudeAdjustmentPct: number; // 5 (%)
  hrMax: number; // e.g. 192
  hrRest: number; // e.g. 42
  weeklyVolumeMinKm: number; // 180
  weeklyVolumeMaxKm: number; // 210
  targetChoPerHour: number; // 90 g/h
  weeklyVolumePlan: PlannedWeek[];
  biomarkerRefs: {
    ck: BiomarkerReferenceRange;
    urea: BiomarkerReferenceRange;
    hb: BiomarkerReferenceRange;
    hto: BiomarkerReferenceRange;
    iron: BiomarkerReferenceRange;
    ferritin: BiomarkerReferenceRange;
    cortisol: BiomarkerReferenceRange;
    testosterone: BiomarkerReferenceRange;
    vitaminD: BiomarkerReferenceRange;
    pcr: BiomarkerReferenceRange;
  };
}

export interface TrainingZone {
  id: ZoneId;
  name: string;
  shortName: string;
  description: string;
  seaLevelMinSecPerKm: number; // faster bound (lower sec/km)
  seaLevelMaxSecPerKm: number; // slower bound (higher sec/km)
  altitudeMinSecPerKm: number;
  altitudeMaxSecPerKm: number;
  hrMaxMinPct: number;
  hrMaxMaxPct: number;
  hrReserveMinPct: number;
  hrReserveMaxPct: number;
  hrMinBpm: number;
  hrMaxBpm: number;
  lactateMinMmol: number;
  lactateMaxMmol: number;
  pyramidalGroup: 'Z1-Z2' | 'Z3-Z4' | 'Z5';
}

export interface SimpleSegment {
  distanceKm: number;
  durationSec: number;
  avgHr?: number;
}

export interface MainBlockRep {
  id: string;
  label: string;
  repetitions: number;
  distanceKm: number; // per repetition
  durationSec: number; // per repetition
  targetPaceSecPerKm?: number;
  pauseType: PauseType;
  pauseDurationSec?: number;
  avgHr?: number;
  lactateMmol?: number;
}

export interface NutritionIntake {
  id: string;
  timing: string; // e.g. "Km 10" or "Min 35"
  product: string; // e.g. "Gel Maurten 100"
  gramsCho: number;
}

export interface NutritionData {
  preSessionGramsCho?: number;
  preSessionDetails?: string;
  duringTotalGramsCho?: number;
  intakes: NutritionIntake[];
  giTolerance?: 1 | 2 | 3 | 4 | 5;
  notes?: string;
}

export interface TrainingSession {
  id: string;
  date: string; // YYYY-MM-DD
  turn: SessionTurn;
  title: string;
  type: SessionType;
  atAltitude: boolean;
  warmup?: SimpleSegment;
  mainBlocks: MainBlockRep[];
  cooldown?: SimpleSegment;
  totalDistanceKm: number;
  totalDurationSec: number;
  avgHr?: number;
  maxHr?: number;
  rpe?: number; // 1-10
  postLactateMmol?: number;
  notes?: string;
  nutrition?: NutritionData;
  source?: 'manual' | 'strava_gpx' | 'strava_csv' | 'strava_fit';
}

export interface DualLoadScore {
  rTss: number;
  trimp?: number;
  physiologicalScore: number; // primary open-scale score (rTSS blended with TRIMP/lactate)
  dailyImpactIndex: number; // 0-100
  dailyImpactLabel: DailyImpactLabel;
  precisionLevel: PrecisionLevel;
  precisionPercent: number; // 40 | 72 | 96
  intensityFactor: number;
  avgPaceSecPerKm: number;
  zoneKm: Record<ZoneId, number>;
}

export interface NutritionMetrics {
  totalDuringGrams: number;
  durationHours: number;
  rateGramsPerHour: number;
  compliancePct: number;
  meetsTarget: boolean;
  giTolerance?: 1 | 2 | 3 | 4 | 5;
}

export interface BiomarkerPanel {
  id: string;
  date: string; // YYYY-MM-DD
  phase: CyclePhase;
  ck?: number; // U/L
  urea?: number; // mg/dL
  hb?: number; // g/dL
  hto?: number; // %
  iron?: number; // ug/dL
  ferritin?: number; // ng/mL
  cortisol?: number; // ug/dL
  testosterone?: number; // ng/dL
  vitaminD?: number; // ng/mL
  pcr?: number; // mg/L
  labNotes?: string;
}

export interface SmartAlert {
  id: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: string;
  detail: string;
  recommendation: string;
  metricBadge: string;
  date?: string;
}

export interface WeeklySummary {
  weekStart: string; // YYYY-MM-DD
  weekEnd?: string;
  weekNumber?: number;
  weekLabel: string; // e.g. "S1 · 01 Ene"
  phase?: CyclePhase;
  plannedKm?: number;
  totalKm: number;
  sessionsCount: number;
  totalDurationSec: number;
  totalPhysiologicalLoad: number;
  avgDailyImpact: number;
  zoneKm: Record<ZoneId, number>;
  z1z2Pct: number;
  z3z4Pct: number;
  z5Pct: number;
}

export interface DailyLoadPoint {
  date: string;
  label: string;
  physiologicalLoad: number;
  dailyImpactIndex: number;
  acuteLoad: number; // 7d EWMA / rolling avg
  chronicLoad: number; // 28d EWMA / rolling avg
  acwr: number;
  tsb: number; // chronic - acute (freshness/fatigue)
}

export interface ExtractedBiomarkerDraft {
  date?: string;
  ck?: number;
  urea?: number;
  hb?: number;
  hto?: number;
  iron?: number;
  ferritin?: number;
  cortisol?: number;
  testosterone?: number;
  vitaminD?: number;
  pcr?: number;
  labNotes?: string;
}

export interface DocumentAnalysisResult {
  fileName: string;
  mimeType: string;
  documentType: string;
  summary: string;
  keyPoints: string[];
  structuredMetrics: Array<{ label: string; value: string; context?: string }>;
  extractedBiomarkers?: ExtractedBiomarkerDraft;
  recommendations: string[];
}

export interface AppBackupPayload {
  version: number;
  exportedAt: string;
  profile: AthleteProfile;
  sessions: TrainingSession[];
  biomarkers: BiomarkerPanel[];
}
