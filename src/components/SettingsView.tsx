import { useState } from 'react';
import { Download, Sparkles, Trash2, Upload } from 'lucide-react';
import type {
  AppBackupPayload,
  AthleteProfile,
  BiomarkerPanel,
  TrainingSession,
} from '../types/training';
import { formatDuration, parseTimeToSeconds } from '../utils/physiology';
import { buildDefaultMacrocyclePlan } from '../utils/seedData';
import {
  biomarkersToCsv,
  buildBackupPayload,
  sessionsToCsv,
  triggerFileDownload,
  validateBackupPayload,
} from '../utils/storage';

interface SettingsViewProps {
  profile: AthleteProfile;
  sessions: TrainingSession[];
  biomarkers: BiomarkerPanel[];
  onUpdateProfile: (next: AthleteProfile) => void;
  onImportBackup: (payload: AppBackupPayload) => void;
  onClearAll: () => void;
  onLoadDemo: () => void;
}

export function SettingsView({
  profile,
  sessions,
  biomarkers,
  onUpdateProfile,
  onImportBackup,
  onClearAll,
  onLoadDemo,
}: SettingsViewProps) {
  const [name, setName] = useState(profile.name);
  const [goalEvent, setGoalEvent] = useState(profile.goalEvent);
  const [cycleStartDate, setCycleStartDate] = useState(profile.cycleStartDate || '2027-01-01');
  const [goalDate, setGoalDate] = useState(profile.goalDate || '2027-04-12');
  const [goalTime, setGoalTime] = useState(formatDuration(profile.goalMarathonSec, true));
  const [pbMar, setPbMar] = useState(formatDuration(profile.pbMarathonSec, true));
  const [pbHm, setPbHm] = useState(formatDuration(profile.pbHalfMarathonSec, true));
  const [location, setLocation] = useState(profile.trainingLocation);
  const [altitudeMeters, setAltitudeMeters] = useState(profile.altitudeMeters);
  const [altitudeAdj, setAltitudeAdj] = useState(profile.altitudeAdjustmentPct);
  const [hrMax, setHrMax] = useState(profile.hrMax);
  const [hrRest, setHrRest] = useState(profile.hrRest);
  const [volMin, setVolMin] = useState(profile.weeklyVolumeMinKm);
  const [volMax, setVolMax] = useState(profile.weeklyVolumeMaxKm);
  const [targetCho, setTargetCho] = useState(profile.targetChoPerHour);
  const [refs, setRefs] = useState(profile.biomarkerRefs);

  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const goalSec = parseTimeToSeconds(goalTime);
    const pbMarSec = parseTimeToSeconds(pbMar);
    const pbHmSec = parseTimeToSeconds(pbHm);
    if (goalSec <= 0 || pbMarSec <= 0 || pbHmSec <= 0) {
      setNotice({ kind: 'err', text: 'Revisa los tiempos en formato H:MM:SS.' });
      return;
    }

    const datesChanged =
      cycleStartDate !== profile.cycleStartDate || goalDate !== profile.goalDate;

    onUpdateProfile({
      ...profile,
      name: name.trim() || profile.name,
      goalEvent: goalEvent.trim() || profile.goalEvent,
      cycleStartDate,
      goalDate,
      goalMarathonSec: goalSec,
      pbMarathonSec: pbMarSec,
      pbHalfMarathonSec: pbHmSec,
      trainingLocation: location.trim() || 'Bogotá, Colombia',
      altitudeMeters: Number(altitudeMeters) || 2600,
      altitudeAdjustmentPct: Math.max(0, Math.min(15, Number(altitudeAdj) || 0)),
      hrMax: Number(hrMax) || 192,
      hrRest: Number(hrRest) || 42,
      weeklyVolumeMinKm: Number(volMin) || 180,
      weeklyVolumeMaxKm: Number(volMax) || 210,
      targetChoPerHour: Number(targetCho) || 90,
      weeklyVolumePlan: datesChanged
        ? buildDefaultMacrocyclePlan(cycleStartDate, goalDate)
        : profile.weeklyVolumePlan,
      biomarkerRefs: refs,
    });
    setNotice({ kind: 'ok', text: 'Configuración guardada en este dispositivo.' });
    setTimeout(() => setNotice(null), 3500);
  };

  const handleExportJson = () => {
    const payload = buildBackupPayload(profile, sessions, biomarkers);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      JSON.stringify(payload, null, 2),
      `pacelab_respaldo_${stamp}.json`,
      'application/json'
    );
    setNotice({ kind: 'ok', text: 'Respaldo completo JSON descargado.' });
  };

  const handleExportSessionsCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      sessionsToCsv(sessions),
      `pacelab_sesiones_${stamp}.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handleExportBiomarkersCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      biomarkersToCsv(biomarkers),
      `pacelab_bioquimica_${stamp}.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const valid = validateBackupPayload(parsed);
      onImportBackup(valid);
      setNotice({
        kind: 'ok',
        text: `Respaldo importado: ${valid.sessions.length} sesiones y ${valid.biomarkers.length} analíticas restauradas.`,
      });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'El archivo JSON no es válido.',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-8">
      {/* Respaldo y Exportación JSON / CSV */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-[#1E2534] dark:bg-[#121722]">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
          Respaldos y Exportación de Datos (JSON / CSV)
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Tus registros se guardan automáticamente en este navegador ({sessions.length} sesiones ·{' '}
          {biomarkers.length} analíticas). Descarga una copia JSON cuando quieras respaldar tu
          ciclo.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="btn-volt inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors"
          >
            <Download className="h-4 w-4" />
            Exportar respaldo (JSON)
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-200 dark:hover:bg-[#1A2130]">
            <Upload className="h-4 w-4" />
            <span>Importar respaldo (JSON)</span>
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>

          <button
            type="button"
            onClick={handleExportSessionsCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-200 dark:hover:bg-[#1A2130]"
          >
            <Download className="h-4 w-4" />
            Sesiones + CHO (CSV)
          </button>

          <button
            type="button"
            onClick={handleExportBiomarkersCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-200 dark:hover:bg-[#1A2130]"
          >
            <Download className="h-4 w-4" />
            Biomarcadores (CSV)
          </button>

          <button
            type="button"
            onClick={() => {
              onClearAll();
              setNotice({ kind: 'ok', text: 'Diario limpiado: 0 sesiones y 0 analíticas.' });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-[#F43F5E] dark:hover:bg-rose-950/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Vaciar todos los datos
          </button>

          <button
            type="button"
            onClick={() => {
              onLoadDemo();
              setNotice({ kind: 'ok', text: 'Datos de ejemplo cargados para explorar las gráficas.' });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-400 dark:hover:bg-[#1A2130]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Cargar ejemplo (opcional)
          </button>
        </div>

        {notice && (
          <p
            className={`mt-3 text-xs font-medium ${
              notice.kind === 'ok'
                ? 'text-emerald-700 dark:text-[#34D399]'
                : 'text-rose-600 dark:text-[#F43F5E]'
            }`}
          >
            {notice.text}
          </p>
        )}
      </section>

      {/* Perfil Base + Parámetros del Motor */}
      <form
        onSubmit={handleSaveProfile}
        className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-[#1E2534] dark:bg-[#121722]"
      >
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
            Perfil del Atleta, Fechas del Ciclo y Metas
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Define tus fechas de preparación (01 Ene – 12 Abr), marcas personales, ajuste de altitud
            y rangos de laboratorio.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="cfg-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Nombre / Perfil
            </label>
            <input
              id="cfg-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="cfg-event" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Objetivo Principal
            </label>
            <input
              id="cfg-event"
              type="text"
              value={goalEvent}
              onChange={(e) => setGoalEvent(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="cfg-start-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Inicio del ciclo
              </label>
              <input
                id="cfg-start-date"
                type="date"
                value={cycleStartDate}
                onChange={(e) => setCycleStartDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="cfg-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Fin / Maratón
              </label>
              <input
                id="cfg-date"
                type="date"
                value={goalDate}
                onChange={(e) => setGoalDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cfg-goal" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Meta Maratón (H:MM:SS)
            </label>
            <input
              id="cfg-goal"
              type="text"
              value={goalTime}
              onChange={(e) => setGoalTime(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="cfg-pbmar" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              PB Maratón (42.195 km)
            </label>
            <input
              id="cfg-pbmar"
              type="text"
              value={pbMar}
              onChange={(e) => setPbMar(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="cfg-pbhm" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              PB Media Maratón (21.097 km)
            </label>
            <input
              id="cfg-pbhm"
              type="text"
              value={pbHm}
              onChange={(e) => setPbHm(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="cfg-loc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Ubicación habitual
            </label>
            <input
              id="cfg-loc"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="cfg-altm" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Altitud (m s.n.m.)
            </label>
            <input
              id="cfg-altm"
              type="number"
              value={altitudeMeters}
              onChange={(e) => setAltitudeMeters(Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="cfg-altpct" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Ajuste de ritmo en altitud (%)
            </label>
            <input
              id="cfg-altpct"
              type="number"
              step="0.5"
              value={altitudeAdj}
              onChange={(e) => setAltitudeAdj(Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="cfg-hrmax" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              FC Máxima / Reposo (lpm)
            </label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input
                id="cfg-hrmax"
                type="number"
                aria-label="FC máxima"
                value={hrMax}
                onChange={(e) => setHrMax(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
              <input
                type="number"
                aria-label="FC reposo"
                value={hrRest}
                onChange={(e) => setHrRest(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cfg-volmin" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Banda Volumen Semanal (km)
            </label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input
                id="cfg-volmin"
                type="number"
                aria-label="Volumen semanal mínimo"
                value={volMin}
                onChange={(e) => setVolMin(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
              <input
                type="number"
                aria-label="Volumen semanal máximo"
                value={volMax}
                onChange={(e) => setVolMax(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cfg-cho" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Meta Nutricional CHO (g/h)
            </label>
            <input
              id="cfg-cho"
              type="number"
              value={targetCho}
              onChange={(e) => setTargetCho(Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>
        </div>

        {/* Rangos de referencia bioquímicos editables */}
        <div className="border-t border-slate-200 pt-5 dark:border-[#1E2534]">
          <h4 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Rangos de Referencia Bioquímicos en Altitud
          </h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(
              ['ck', 'urea', 'hb', 'hto', 'iron', 'ferritin'] as const
            ).map((key) => {
              const r = refs[key];
              return (
                <div
                  key={key}
                  className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2534] dark:bg-[#0B0E14]/60"
                >
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {r.label} ({r.unit})
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500">Mínimo</label>
                      <input
                        type="number"
                        step="0.1"
                        value={r.min}
                        onChange={(e) =>
                          setRefs((prev) => ({
                            ...prev,
                            [key]: { ...prev[key], min: Number(e.target.value) },
                          }))
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Máximo</label>
                      <input
                        type="number"
                        step="0.1"
                        value={r.max}
                        onChange={(e) =>
                          setRefs((prev) => ({
                            ...prev,
                            [key]: { ...prev[key], max: Number(e.target.value) },
                          }))
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-[#1E2534]">
          <button
            type="submit"
            className="btn-volt rounded-xl px-5 py-2 text-xs font-bold transition-colors"
          >
            Guardar configuración
          </button>
        </div>
      </form>
    </div>
  );
}
