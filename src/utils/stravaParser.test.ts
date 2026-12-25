import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGpxContent, parseStravaCsvContent } from './stravaParser';

test('parses Strava GPX file with coordinates, timestamps, and HR extensions', () => {
  const sampleGpx = `<?xml version="1.0" encoding="UTF-8"?>
  <gpx version="1.1" creator="StravaGPX">
    <trk>
      <name>Rodaje Parque Simón Bolívar</name>
      <trkseg>
        <trkpt lat="4.6580" lon="-74.0930">
          <time>2026-12-23T11:00:00Z</time>
          <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>142</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
        </trkpt>
        <trkpt lat="4.6670" lon="-74.0930">
          <time>2026-12-23T11:03:35Z</time>
          <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>150</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
        </trkpt>
        <trkpt lat="4.6760" lon="-74.0930">
          <time>2026-12-23T11:07:10Z</time>
          <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>158</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
        </trkpt>
      </trkseg>
    </trk>
  </gpx>`;

  const parsed = parseGpxContent(sampleGpx, 'bolivar.gpx');
  assert.equal(parsed.date, '2026-12-23');
  assert.equal(parsed.title, 'Rodaje Parque Simón Bolívar');
  assert.ok(parsed.totalDistanceKm >= 1.9 && parsed.totalDistanceKm <= 2.1, `Expected ~2.0 km, got ${parsed.totalDistanceKm}`);
  assert.equal(parsed.totalDurationSec, 430);
  assert.equal(parsed.avgHr, 150);
  assert.equal(parsed.maxHr, 158);
  assert.ok(parsed.mainBlocks.length >= 1);
});

test('parses Strava CSV lap table accurately', () => {
  const sampleCsv = [
    'Date,Lap Name,Distance (km),Moving Time,Average Heart Rate,Max Heart Rate',
    '2026-12-22,Calentamiento,4.0,15:40,138,148',
    '2026-12-22,Bloque 1 Umbral,5.0,15:30,172,178',
    '2026-12-22,Bloque 2 Umbral,5.0,15:28,175,181',
  ].join('\n');

  const parsed = parseStravaCsvContent(sampleCsv, 'umbral.csv');
  assert.equal(parsed.date, '2026-12-22');
  assert.equal(parsed.totalDistanceKm, 14);
  assert.equal(parsed.totalDurationSec, 940 + 930 + 928);
  assert.equal(parsed.mainBlocks.length, 3);
  assert.equal(parsed.maxHr, 181);
});
