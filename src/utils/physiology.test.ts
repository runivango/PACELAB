import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAltitudeFactor,
  buildMacrocycleWeeklyProgress,
  calculateDailyLoadTimeline,
  calculateNutritionMetrics,
  calculateSeaLevelThresholdPace,
  calculateSessionDualLoad,
  calculateTrainingZones,
  classifyPaceZone,
  computeDurationFromPace,
  evaluateSmartAlerts,
  formatDuration,
  formatPace,
} from './physiology';
import {
  buildDefaultMacrocyclePlan,
  DEFAULT_ATHLETE_PROFILE,
  SEED_BIOMARKERS,
  SEED_SESSIONS,
} from './seedData';
import type { TrainingSession } from '../types/training';

test('calculates 5 physiological zones with +5% altitude adjustment from Sub-2:10 profile', () => {
  const ltPace = calculateSeaLevelThresholdPace(DEFAULT_ATHLETE_PROFILE);
  // PB HM 1:01:38 (~175.3 s/km) and PB Marathon 2:11:07 (~186.4 s/km) -> LT ~174-176 s/km
  assert.ok(ltPace >= 172 && ltPace <= 178, `Expected LT pace near 175 s/km, got ${ltPace}`);

  const zones = calculateTrainingZones(DEFAULT_ATHLETE_PROFILE);
  assert.equal(zones.length, 5);

  const z3 = zones.find((z) => z.id === 'Z3')!;
  // Goal marathon pace (~185 s/km sea level) must fall cleanly inside Z3
  assert.ok(
    185 >= z3.seaLevelMinSecPerKm && 185 <= z3.seaLevelMaxSecPerKm,
    `Goal marathon pace 3:05/km (185s) should fall in Z3 (${formatPace(z3.seaLevelMinSecPerKm)}-${formatPace(z3.seaLevelMaxSecPerKm)})`
  );

  // Altitude adjustment (+5%) must match applyAltitudeFactor within rounding tolerance
  const expectedAltMin = Math.round(applyAltitudeFactor(z3.seaLevelMinSecPerKm, 5));
  assert.equal(z3.altitudeMinSecPerKm, expectedAltMin);
});

test('dual load scoring elevates precision level from Básico -> Intermedio -> Alto as physiology signals are added', () => {
  const zones = calculateTrainingZones(DEFAULT_ATHLETE_PROFILE);

  const baseSession: TrainingSession = {
    id: 'test-1',
    date: '2026-12-23',
    turn: 'AM',
    title: 'Tempo 15 km',
    type: 'tempo_umbral',
    atAltitude: true,
    mainBlocks: [
      {
        id: 'b1',
        label: '15 km Z3',
        repetitions: 1,
        distanceKm: 15,
        durationSec: 2895, // 3:13/km Bogotá
        pauseType: 'ninguna',
      },
    ],
    totalDistanceKm: 15,
    totalDurationSec: 2895,
  };

  const basicLoad = calculateSessionDualLoad(baseSession, DEFAULT_ATHLETE_PROFILE, zones);
  assert.equal(basicLoad.precisionLevel, 'Básico');
  assert.ok(basicLoad.physiologicalScore > 60 && basicLoad.physiologicalScore < 130);
  assert.ok(basicLoad.dailyImpactIndex >= 35 && basicLoad.dailyImpactIndex <= 85);

  const midSession: TrainingSession = { ...baseSession, avgHr: 168, rpe: 7 };
  const midLoad = calculateSessionDualLoad(midSession, DEFAULT_ATHLETE_PROFILE, zones);
  assert.equal(midLoad.precisionLevel, 'Intermedio');
  assert.ok(typeof midLoad.trimp === 'number' && midLoad.trimp > 0);

  const highSession: TrainingSession = { ...midSession, postLactateMmol: 2.8 };
  const highLoad = calculateSessionDualLoad(highSession, DEFAULT_ATHLETE_PROFILE, zones);
  assert.equal(highLoad.precisionLevel, 'Alto');
  assert.ok(highLoad.precisionPercent >= 90);
});

test('calculates CHO g/h rate and 90 g/h compliance accurately from partial intakes', () => {
  const metrics = calculateNutritionMetrics(
    {
      preSessionGramsCho: 120,
      intakes: [
        { id: '1', timing: 'Min 25', product: 'Gel 45g', gramsCho: 45 },
        { id: '2', timing: 'Min 55', product: 'Bidón 45g', gramsCho: 45 },
        { id: '3', timing: 'Min 85', product: 'Gel 45g', gramsCho: 45 },
        { id: '4', timing: 'Min 110', product: 'Bidón 45g', gramsCho: 45 },
      ],
      giTolerance: 2,
    },
    7200, // exactly 2 hours
    90
  );

  assert.ok(metrics !== null);
  assert.equal(metrics.totalDuringGrams, 180);
  assert.equal(metrics.rateGramsPerHour, 90);
  assert.equal(metrics.compliancePct, 100);
  assert.equal(metrics.meetsTarget, true);
});

test('evaluates smart alerts across overload, biochemistry, pyramidal gray-zone, and CHO', () => {
  const zones = calculateTrainingZones(DEFAULT_ATHLETE_PROFILE);
  const alerts = evaluateSmartAlerts(
    SEED_SESSIONS,
    SEED_BIOMARKERS,
    DEFAULT_ATHLETE_PROFILE,
    zones
  );

  const categories = new Set(alerts.map((a) => a.category));
  assert.ok(categories.has('bioquimica'), 'Should detect CK/Urea/Ferritin altitude biochemistry alert in seed data');
  assert.ok(categories.has('sobrecarga'), 'Should detect physiological decoupling or overload in seed data');

  // Verify daily load timeline computes ACWR without NaN
  const timeline = calculateDailyLoadTimeline(SEED_SESSIONS, DEFAULT_ATHLETE_PROFILE, zones);
  assert.ok(timeline.length > 20);
  for (const pt of timeline) {
    assert.ok(Number.isFinite(pt.acwr));
    assert.ok(pt.dailyImpactIndex >= 0 && pt.dailyImpactIndex <= 100);
  }
});

test('classifies altitude vs sea level paces accurately into zones', () => {
  const zones = calculateTrainingZones(DEFAULT_ATHLETE_PROFILE);
  // 3:05/km (185 s/km) at sea level is Z3 (marathon pace)
  assert.equal(classifyPaceZone(185, false, zones), 'Z3');
  // 3:05/km (185 s/km) in Bogotá (+5%) is equivalent to ~2:56/km sea level -> Z4 (threshold)
  assert.equal(classifyPaceZone(185, true, zones), 'Z4');
});

test('builds 15-week approximate macrocycle plan from Jan 1 to Apr 12 and merges real logged km', () => {
  const plan = buildDefaultMacrocyclePlan('2027-01-01', '2027-04-12');
  assert.equal(plan.length, 15);
  assert.equal(plan[0].weekStart, '2027-01-01');
  assert.equal(plan[plan.length - 1].weekEnd, '2027-04-12');

  const zones = calculateTrainingZones(DEFAULT_ATHLETE_PROFILE);
  const emptyProgress = buildMacrocycleWeeklyProgress([], DEFAULT_ATHLETE_PROFILE, zones);
  assert.equal(emptyProgress.length, 15);
  assert.equal(emptyProgress[0].totalKm, 0);
  assert.equal(emptyProgress[0].plannedKm, 180);

  const sampleSession: TrainingSession = {
    id: 'jan-4-long',
    date: '2027-01-04',
    turn: 'AM',
    title: 'Fondo 32 km',
    type: 'tirada_larga',
    atAltitude: true,
    mainBlocks: [
      {
        id: 'b-1',
        label: 'Fondo',
        repetitions: 1,
        distanceKm: 32,
        durationSec: 6600,
        pauseType: 'ninguna',
      },
    ],
    totalDistanceKm: 32,
    totalDurationSec: 6600,
  };

  const withOne = buildMacrocycleWeeklyProgress([sampleSession], DEFAULT_ATHLETE_PROFILE, zones);
  assert.equal(withOne[0].totalKm, 32);
  assert.equal(withOne[1].totalKm, 0);
});

test('computeDurationFromPace calculates exact total duration for manual pace entry', () => {
  // 18 km @ 3:40/km (220 s/km) = 3960 s = 1:06:00
  const sec = computeDurationFromPace(18, '3:40');
  assert.equal(sec, 3960);
  assert.equal(formatDuration(sec), '1:06:00');
  // 0 or invalid inputs return 0 safely
  assert.equal(computeDurationFromPace(0, '3:40'), 0);
  assert.equal(computeDurationFromPace(15, ''), 0);
});
