import type { MainBlockRep, SessionType, TrainingSession } from '../types/training';

export interface ParsedStravaActivity {
  date: string;
  title: string;
  totalDistanceKm: number;
  totalDurationSec: number;
  avgHr?: number;
  maxHr?: number;
  mainBlocks: MainBlockRep[];
  source: 'strava_gpx' | 'strava_csv' | 'strava_fit';
  notes: string;
  suggestedType: SessionType;
}

/** Distancia Haversine en kilómetros entre dos coordenadas WGS84. */
function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function inferSessionType(distanceKm: number, durationSec: number): SessionType {
  if (distanceKm >= 28 || durationSec >= 5400) return 'tirada_larga';
  const pace = distanceKm > 0 ? durationSec / distanceKm : 240;
  if (pace <= 192) return 'intervalos_pista';
  if (pace <= 206) return 'tempo_umbral';
  if (distanceKm >= 16) return 'aerobico';
  return 'rodaje_suave';
}

/**
 * Parsea un archivo GPX exportado desde Strava / Garmin / Coros.
 * Extrae fecha, distancia total (Haversine), duración, FC media/máxima y laps automáticos.
 */
export function parseGpxContent(xmlText: string, fileName = 'sesion.gpx'): ParsedStravaActivity {
  const nameMatch = xmlText.match(/<name[^>]*>([\s\S]*?)<\/name>/i);
  const title = nameMatch ? nameMatch[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : fileName.replace(/\.gpx$/i, '');

  const trkptRegex = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi;
  interface TrackPoint {
    lat: number;
    lon: number;
    timeMs?: number;
    hr?: number;
  }
  const points: TrackPoint[] = [];
  let match: RegExpExecArray | null;

  while ((match = trkptRegex.exec(xmlText)) !== null) {
    const attrs = match[1];
    const body = match[2];
    const latM = attrs.match(/lat=["']([^"']+)["']/i);
    const lonM = attrs.match(/lon=["']([^"']+)["']/i);
    if (!latM || !lonM) continue;
    const lat = Number(latM[1]);
    const lon = Number(lonM[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const timeM = body.match(/<time>([^<]+)<\/time>/i);
    const hrM = body.match(/<(?:[\w-]+:)?hr>(\d+)<\/(?:[\w-]+:)?hr>/i);

    points.push({
      lat,
      lon,
      timeMs: timeM ? Date.parse(timeM[1]) : undefined,
      hr: hrM ? Number(hrM[1]) : undefined,
    });
  }

  if (points.length < 2) {
    throw new Error('El archivo GPX no contiene suficientes puntos de recorrido (<trkpt>).');
  }

  let totalDistanceKm = 0;
  let hrSum = 0;
  let hrCount = 0;
  let maxHr = 0;

  // Generamos laps automáticos cada 5 km (o bloque único si es corto) para facilitar edición
  const lapSizeKm = 5;
  const laps: MainBlockRep[] = [];
  let lapStartIdx = 0;
  let lapDistKm = 0;
  let lapHrSum = 0;
  let lapHrCount = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.hr && p.hr > 40) {
      hrSum += p.hr;
      hrCount += 1;
      lapHrSum += p.hr;
      lapHrCount += 1;
      if (p.hr > maxHr) maxHr = p.hr;
    }

    if (i > 0) {
      const seg = haversineKm(points[i - 1].lat, points[i - 1].lon, p.lat, p.lon);
      if (seg < 1.5) {
        // Filtrar saltos GPS anómalos > 1.5 km entre puntos consecutivos
        totalDistanceKm += seg;
        lapDistKm += seg;
      }
    }

    if (lapDistKm >= lapSizeKm || i === points.length - 1) {
      const startTime = points[lapStartIdx].timeMs;
      const endTime = p.timeMs;
      const lapDurSec =
        startTime && endTime && endTime > startTime
          ? Math.round((endTime - startTime) / 1000)
          : Math.round(lapDistKm * 215);

      if (lapDistKm >= 0.2) {
        laps.push({
          id: `gpx-lap-${laps.length + 1}`,
          label: `Parcial ${laps.length + 1} (${lapDistKm.toFixed(2)} km)`,
          repetitions: 1,
          distanceKm: Math.round(lapDistKm * 100) / 100,
          durationSec: Math.max(30, lapDurSec),
          pauseType: 'ninguna',
          avgHr: lapHrCount > 0 ? Math.round(lapHrSum / lapHrCount) : undefined,
        });
      }

      lapStartIdx = i;
      lapDistKm = 0;
      lapHrSum = 0;
      lapHrCount = 0;
    }
  }

  const firstTime = points.find((p) => p.timeMs)?.timeMs;
  const lastTime = [...points].reverse().find((p) => p.timeMs)?.timeMs;
  const totalDurationSec =
    firstTime && lastTime && lastTime > firstTime
      ? Math.round((lastTime - firstTime) / 1000)
      : Math.round(totalDistanceKm * 215);

  const date = firstTime
    ? new Date(firstTime).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const roundedDist = Math.round(totalDistanceKm * 100) / 100;

  return {
    date,
    title: title || 'Sesión importada GPX',
    totalDistanceKm: roundedDist,
    totalDurationSec,
    avgHr: hrCount > 0 ? Math.round(hrSum / hrCount) : undefined,
    maxHr: maxHr > 0 ? maxHr : undefined,
    mainBlocks:
      laps.length > 0
        ? laps
        : [
            {
              id: 'gpx-lap-1',
              label: 'Bloque principal GPX',
              repetitions: 1,
              distanceKm: roundedDist,
              durationSec: totalDurationSec,
              pauseType: 'ninguna',
              avgHr: hrCount > 0 ? Math.round(hrSum / hrCount) : undefined,
            },
          ],
    source: 'strava_gpx',
    notes: `Importado desde ${fileName} (${points.length} puntos GPS).`,
    suggestedType: inferSessionType(roundedDist, totalDurationSec),
  };
}

function splitCsvRow(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if ((ch === ',' || ch === ';') && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseFlexibleDuration(val: string): number {
  const cleaned = val.trim();
  if (!cleaned) return 0;
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':').map(Number);
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
  }
  const num = Number(cleaned.replace(',', '.'));
  return Number.isFinite(num) ? Math.round(num) : 0;
}

function parseFlexibleDate(val: string): string {
  const isoMatch = val.match(/\d{4}-\d{2}-\d{2}/);
  if (isoMatch) return isoMatch[0];
  const parsed = Date.parse(val);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

/**
 * Parsea un CSV de Strava (tanto exportaciones de actividad individual con laps
 * como el archivo activities.csv estándar de Strava).
 */
export function parseStravaCsvContent(csvText: string, fileName = 'strava.csv'): ParsedStravaActivity {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('El archivo CSV debe incluir encabezados y al menos una fila de datos.');
  }

  const headers = splitCsvRow(lines[0]).map((h) => h.toLowerCase());
  const findCol = (keywords: string[]) =>
    headers.findIndex((h) => keywords.some((k) => h.includes(k)));

  const dateCol = findCol(['date', 'fecha', 'start']);
  const nameCol = findCol(['name', 'nombre', 'title', 'lap', 'parcial']);
  const distCol = findCol(['distance', 'distancia', 'km']);
  const timeCol = findCol(['moving time', 'elapsed time', 'tiempo', 'duration', 'time']);
  const hrAvgCol = findCol(['average heart rate', 'avg hr', 'fc media', 'heart rate', 'hr']);
  const hrMaxCol = findCol(['max heart rate', 'max hr', 'fc max', 'fc máx']);

  const rows = lines.slice(1).map(splitCsvRow);
  const laps: MainBlockRep[] = [];

  let totalDistanceKm = 0;
  let totalDurationSec = 0;
  let hrWeightedSum = 0;
  let hrWeightedDur = 0;
  let maxHr = 0;
  let detectedDate = new Date().toISOString().slice(0, 10);
  let detectedTitle = fileName.replace(/\.csv$/i, '');

  // Si es un CSV multi-fila de laps, construimos cada fila como bloque/lap
  // Si es activities.csv con muchas actividades, tomamos la fila más reciente (o hasta 20 laps si es tabla de laps)
  const isLapTable =
    headers.some((h) => h.includes('lap') || h.includes('parcial')) || rows.length <= 25;
  const targetRows = isLapTable ? rows : [rows[rows.length - 1]];

  targetRows.forEach((cols, idx) => {
    if (idx === 0 && dateCol >= 0 && cols[dateCol]) {
      detectedDate = parseFlexibleDate(cols[dateCol]);
    }
    if (idx === 0 && nameCol >= 0 && cols[nameCol] && !isLapTable) {
      detectedTitle = cols[nameCol];
    }

    const rawDist = distCol >= 0 ? Number((cols[distCol] || '').replace(',', '.')) : 0;
    // Strava activities.csv a veces exporta distancia en metros si > 100
    const distKm =
      Number.isFinite(rawDist) && rawDist > 0 ? (rawDist > 100 ? rawDist / 1000 : rawDist) : 0;
    const durSec = timeCol >= 0 ? parseFlexibleDuration(cols[timeCol] || '') : 0;
    const avgHr = hrAvgCol >= 0 ? Number((cols[hrAvgCol] || '').replace(',', '.')) : undefined;
    const rowMaxHr = hrMaxCol >= 0 ? Number((cols[hrMaxCol] || '').replace(',', '.')) : undefined;

    if (distKm <= 0 && durSec <= 0) return;

    totalDistanceKm += distKm;
    totalDurationSec += durSec;
    if (avgHr && Number.isFinite(avgHr) && avgHr > 40) {
      hrWeightedSum += avgHr * Math.max(1, durSec);
      hrWeightedDur += Math.max(1, durSec);
    }
    if (rowMaxHr && Number.isFinite(rowMaxHr) && rowMaxHr > maxHr) {
      maxHr = Math.round(rowMaxHr);
    }

    laps.push({
      id: `csv-lap-${idx + 1}`,
      label:
        nameCol >= 0 && cols[nameCol]
          ? cols[nameCol]
          : `Lap ${idx + 1}`,
      repetitions: 1,
      distanceKm: Math.round(distKm * 100) / 100,
      durationSec: durSec > 0 ? durSec : Math.round(distKm * 210),
      pauseType: 'ninguna',
      avgHr: avgHr && Number.isFinite(avgHr) ? Math.round(avgHr) : undefined,
    });
  });

  if (totalDistanceKm <= 0) {
    throw new Error('No se encontraron columnas válidas de distancia/tiempo en el CSV.');
  }

  const roundedDist = Math.round(totalDistanceKm * 100) / 100;
  const computedAvgHr = hrWeightedDur > 0 ? Math.round(hrWeightedSum / hrWeightedDur) : undefined;

  return {
    date: detectedDate,
    title: detectedTitle,
    totalDistanceKm: roundedDist,
    totalDurationSec: totalDurationSec > 0 ? totalDurationSec : Math.round(roundedDist * 210),
    avgHr: computedAvgHr,
    maxHr: maxHr > 0 ? maxHr : undefined,
    mainBlocks: laps,
    source: 'strava_csv',
    notes: `Importado desde Strava CSV (${fileName}, ${laps.length} parciales).`,
    suggestedType: inferSessionType(roundedDist, totalDurationSec),
  };
}

/**
 * Lector ligero binario para archivos FIT (.fit de Garmin/Coros/Strava).
 * Valida la firma ".FIT" en la cabecera y extrae métricas de sesión (mensaje 18) y laps (mensaje 19).
 */
export function parseFitArrayBuffer(buffer: ArrayBuffer, fileName = 'actividad.fit'): ParsedStravaActivity {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 14) {
    throw new Error('El archivo FIT es demasiado pequeño o está dañado.');
  }

  const signature = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (signature !== '.FIT') {
    throw new Error('Cabecera inválida: el archivo no corresponde al formato estándar .FIT.');
  }

  const view = new DataView(buffer);
  const headerSize = bytes[0];
  const dataSize = view.getUint32(4, true);
  const endOffset = Math.min(bytes.length, headerSize + dataSize);

  interface FieldDef {
    num: number;
    size: number;
    baseType: number;
  }
  interface MsgDef {
    globalMsgNum: number;
    arch: number; // 0 = little-endian, 1 = big-endian
    fields: FieldDef[];
  }

  const localDefs = new Map<number, MsgDef>();
  const FIT_EPOCH_MS = Date.UTC(1989, 11, 31, 0, 0, 0);

  let sessionDistKm = 0;
  let sessionDurSec = 0;
  let sessionAvgHr: number | undefined;
  let sessionMaxHr: number | undefined;
  let sessionDate = new Date().toISOString().slice(0, 10);
  const laps: MainBlockRep[] = [];

  let offset = headerSize;

  const readVal = (pos: number, size: number, baseType: number, littleEndian: boolean): number => {
    if (pos + size > bytes.length) return 0;
    if (size === 1) return view.getUint8(pos);
    if (size === 2) return view.getUint16(pos, littleEndian);
    if (size === 4) return view.getUint32(pos, littleEndian);
    return 0;
  };

  while (offset < endOffset) {
    const recordHeader = bytes[offset++];
    const isCompressed = (recordHeader & 0x80) !== 0;

    if (isCompressed) {
      const localNum = (recordHeader >> 5) & 0x03;
      const def = localDefs.get(localNum);
      if (!def) break;
      const msgSize = def.fields.reduce((s, f) => s + f.size, 0);
      offset += msgSize;
      continue;
    }

    const isDefinition = (recordHeader & 0x40) !== 0;
    const hasDevFields = (recordHeader & 0x20) !== 0;
    const localNum = recordHeader & 0x0f;

    if (isDefinition) {
      if (offset + 5 > endOffset) break;
      offset += 1; // reserved
      const arch = bytes[offset++];
      const littleEndian = arch === 0;
      const globalMsgNum = view.getUint16(offset, littleEndian);
      offset += 2;
      const numFields = bytes[offset++];
      const fields: FieldDef[] = [];
      for (let i = 0; i < numFields && offset + 3 <= endOffset; i++) {
        fields.push({
          num: bytes[offset++],
          size: bytes[offset++],
          baseType: bytes[offset++],
        });
      }
      if (hasDevFields && offset < endOffset) {
        const numDev = bytes[offset++];
        offset += numDev * 3;
      }
      localDefs.set(localNum, { globalMsgNum, arch, fields });
    } else {
      const def = localDefs.get(localNum);
      if (!def) break;
      const littleEndian = def.arch === 0;
      const values = new Map<number, number>();

      for (const f of def.fields) {
        values.set(f.num, readVal(offset, f.size, f.baseType, littleEndian));
        offset += f.size;
      }

      // Global Message 18 = Session
      if (def.globalMsgNum === 18) {
        const startTs = values.get(2);
        const timerTime = values.get(8) || values.get(7); // ms * 1000
        const totalDist = values.get(9); // m * 100
        const avgHr = values.get(16);
        const maxHr = values.get(17);

        if (startTs && startTs < 0xffffffff) {
          sessionDate = new Date(FIT_EPOCH_MS + startTs * 1000).toISOString().slice(0, 10);
        }
        if (timerTime && timerTime < 0xffffffff) {
          sessionDurSec = Math.round(timerTime / 1000);
        }
        if (totalDist && totalDist < 0xffffffff) {
          sessionDistKm = Math.round((totalDist / 100000) * 100) / 100;
        }
        if (avgHr && avgHr < 255) sessionAvgHr = avgHr;
        if (maxHr && maxHr < 255) sessionMaxHr = maxHr;
      }

      // Global Message 19 = Lap
      if (def.globalMsgNum === 19) {
        const timerTime = values.get(8) || values.get(7);
        const totalDist = values.get(9);
        const avgHr = values.get(15);
        const distKm = totalDist && totalDist < 0xffffffff ? Math.round((totalDist / 100000) * 100) / 100 : 0;
        const durSec = timerTime && timerTime < 0xffffffff ? Math.round(timerTime / 1000) : 0;
        if (distKm > 0 || durSec > 0) {
          laps.push({
            id: `fit-lap-${laps.length + 1}`,
            label: `Lap FIT ${laps.length + 1}`,
            repetitions: 1,
            distanceKm: distKm,
            durationSec: durSec,
            pauseType: 'ninguna',
            avgHr: avgHr && avgHr < 255 ? avgHr : undefined,
          });
        }
      }
    }
  }

  if (sessionDistKm <= 0 && laps.length > 0) {
    sessionDistKm = Math.round(laps.reduce((s, l) => s + l.distanceKm, 0) * 100) / 100;
    sessionDurSec = laps.reduce((s, l) => s + l.durationSec, 0);
  }

  if (sessionDistKm <= 0) {
    throw new Error(
      'El archivo .FIT es válido pero no contiene registros de distancia de sesión o laps legibles.'
    );
  }

  return {
    date: sessionDate,
    title: fileName.replace(/\.fit$/i, ''),
    totalDistanceKm: sessionDistKm,
    totalDurationSec: sessionDurSec || Math.round(sessionDistKm * 210),
    avgHr: sessionAvgHr,
    maxHr: sessionMaxHr,
    mainBlocks:
      laps.length > 0
        ? laps
        : [
            {
              id: 'fit-lap-1',
              label: 'Sesión completa FIT',
              repetitions: 1,
              distanceKm: sessionDistKm,
              durationSec: sessionDurSec || Math.round(sessionDistKm * 210),
              pauseType: 'ninguna',
              avgHr: sessionAvgHr,
            },
          ],
    source: 'strava_fit',
    notes: `Importado desde archivo binario FIT (${fileName}).`,
    suggestedType: inferSessionType(sessionDistKm, sessionDurSec),
  };
}

/** Convierte una actividad parseada en borrador listo para el formulario de sesión. */
export function stravaActivityToSessionDraft(parsed: ParsedStravaActivity): Partial<TrainingSession> {
  return {
    date: parsed.date,
    title: parsed.title,
    type: parsed.suggestedType,
    totalDistanceKm: parsed.totalDistanceKm,
    totalDurationSec: parsed.totalDurationSec,
    avgHr: parsed.avgHr,
    maxHr: parsed.maxHr,
    mainBlocks: parsed.mainBlocks,
    notes: parsed.notes,
    source: parsed.source,
    atAltitude: true,
  };
}
