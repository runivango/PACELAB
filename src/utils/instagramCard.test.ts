import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionShareData, buildWeeklyShareData } from './instagramCard';
import { buildMacrocycleWeeklyProgress, calculateTrainingZones } from './physiology';
import { DEFAULT_ATHLETE_PROFILE } from './seedData';
import type { TrainingSession } from '../types/training';

const sampleLongRun: TrainingSession = {
  id: 'ig-test-1',
  date: '2027-01-04',
  turn: 'AM',
  title: 'Fondo 34 km Sabana',
  type: 'tirada_larga',
  atAltitude: true,
  mainBlocks: [
    {
      id: 'b1',
      label: 'Aeróbico progresivo',
      repetitions: 1,
      distanceKm: 20,
      durationSec: 4200, // 3:30/km
      pauseType: 'ninguna',
    },
    {
      id: 'b2',
      label: 'Bloque ritmo maratón',
      repetitions: 1,
      distanceKm: 14,
      durationSec: 2702, // 3:13/km
      pauseType: 'ninguna',
      avgHr: 168,
      lactateMmol: 2.4,
    },
  ],
  totalDistanceKm: 34,
  totalDurationSec: 6902,
  avgHr: 162,
  rpe: 7,
  postLactateMmol: 2.4,
  nutrition: {
    preSessionGramsCho: 120,
    duringTotalGramsCho: 165,
    intakes: [
      { id: 'i1', timing: 'Min 25', product: 'Gel 40g', gramsCho: 40 },
      { id: 'i2', timing: 'Min 50', product: 'Bidón 45g', gramsCho: 45 },
      { id: 'i3', timing: 'Min 75', product: 'Gel 40g', gramsCho: 40 },
      { id: 'i4', timing: 'Min 95', product: 'Gel 40g', gramsCho: 40 },
    ],
    giTolerance: 1,
  },
};

test('buildSessionShareData computes altitude-to-sea-level equivalent pace, CHO rate, blocks, and caption', () => {
  const zones = calculateTrainingZones(DEFAULT_ATHLETE_PROFILE);
  const data = buildSessionShareData(sampleLongRun, DEFAULT_ATHLETE_PROFILE, zones);

  assert.equal(data.kind, 'session');
  assert.equal(data.distanceKm, '34.0');
  assert.equal(data.blocks.length, 2);
  assert.ok(data.seaLevelEquivPaceLabel && data.seaLevelEquivPaceLabel.includes('nivel del mar'));
  assert.ok(data.choRateLabel && data.choRateLabel.includes('g/h'));
  assert.ok(data.caption.includes('Fondo 34 km Sabana'));
  assert.ok(data.caption.includes('#MaratonSub210'));
});

test('buildWeeklyShareData builds 7 daily bars, completion pct, and best CHO rate for the week', () => {
  const zones = calculateTrainingZones(DEFAULT_ATHLETE_PROFILE);
  const weeks = buildMacrocycleWeeklyProgress([sampleLongRun], DEFAULT_ATHLETE_PROFILE, zones);
  const week1 = weeks[0];

  const weekly = buildWeeklyShareData(week1, [sampleLongRun], DEFAULT_ATHLETE_PROFILE, zones);

  assert.equal(weekly.kind, 'weekly');
  assert.equal(weekly.totalKm, 34);
  assert.equal(weekly.plannedKm, 180);
  assert.equal(weekly.completionPct, 19);
  assert.equal(weekly.dailyBars.length, 7);

  const jan4Bar = weekly.dailyBars.find((d) => d.dateIso === '2027-01-04');
  assert.ok(jan4Bar && jan4Bar.km === 34);
  assert.ok(weekly.bestChoRateLabel && weekly.bestChoRateLabel.includes('g/h'));
  assert.ok(weekly.caption.includes('34.0 km'));
});
