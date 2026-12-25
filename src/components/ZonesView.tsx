import { useState } from 'react';
import type { AthleteProfile, TrainingZone } from '../types/training';
import {
  applyAltitudeFactor,
  calculateSeaLevelThresholdPace,
  formatDuration,
  formatPace,
  normalizeAltitudePaceToSeaLevel,
  parseTimeToSeconds,
} from '../utils/physiology';

interface ZonesViewProps {
  profile: AthleteProfile;
  zones: TrainingZone[];
  onUpdateProfile: (next: AthleteProfile) => void;
}

export function ZonesView({ profile, zones, onUpdateProfile }: ZonesViewProps) {
  const [marPbText, setMarPbText] = useState(formatDuration(profile.pbMarathonSec, true));
  const [hmPbText, setHmPbText] = useState(formatDuration(profile.pbHalfMarathonSec, true));
  const [goalText, setGoalText] = useState(formatDuration(profile.goalMarathonSec, true));
  const [altPct, setAltPct] = useState(profile.altitudeAdjustmentPct);
  const [hrMax, setHrMax] = useState(profile.hrMax);
  const [hrRest, setHrRest] = useState(profile.hrRest);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Conversor rápido Nivel del Mar <-> Bogotá
  const [converterInput, setConverterInput] = useState('3:05');
  const [converterDir, setConverterDir] = useState<'sl_to_alt' | 'alt_to_sl'>('sl_to_alt');

  const inputPaceSec = parseTimeToSeconds(converterInput);
  const convertedPaceSec =
    inputPaceSec > 0
      ? converterDir === 'sl_to_alt'
        ? applyAltitudeFactor(inputPaceSec, profile.altitudeAdjustmentPct)
        : normalizeAltitudePaceToSeaLevel(inputPaceSec, profile.altitudeAdjustmentPct)
      : 0;

  const ltPaceSl = calculateSeaLevelThresholdPace(profile);
  const ltPaceAlt = applyAltitudeFactor(ltPaceSl, profile.altitudeAdjustmentPct);
  const goalPaceSl = profile.goalMarathonSec / 42.195;
  const goalPaceAlt = applyAltitudeFactor(goalPaceSl, profile.altitudeAdjustmentPct);

  const handleApplyCalibration = (e: React.FormEvent) => {
    e.preventDefault();
    const pbMar = parseTimeToSeconds(marPbText);
    const pbHm = parseTimeToSeconds(hmPbText);
    const goalMar = parseTimeToSeconds(goalText);
    if (pbMar < 7000 || pbHm < 3200 || goalMar < 7000) {
      setSavedNotice('Verifica el formato H:MM:SS de las marcas antes de aplicar.');
      return;
    }
    onUpdateProfile({
      ...profile,
      pbMarathonSec: pbMar,
      pbHalfMarathonSec: pbHm,
      goalMarathonSec: goalMar,
      altitudeAdjustmentPct: Math.max(0, Math.min(15, Number(altPct) || 0)),
      hrMax: Math.max(140, Math.min(220, Number(hrMax) || 192)),
      hrRest: Math.max(30, Math.min(90, Number(hrRest) || 42)),
    });
    setSavedNotice('Zonas y equivalencias de altitud actualizadas.');
    setTimeout(() => setSavedNotice(null), 3500);
  };

  return (
    <div className="space-y-8">
      {/* Resumen Fisiológico Base */}
      <section className="grid grid-cols-1 divide-y divide-slate-200/80 rounded-2xl border border-slate-200/80 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x dark:divide-[#1E2534] dark:border-[#1E2534] dark:bg-[#121722]">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Ritmo Meta Maratón (&lt; 2:10:00)
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {formatPace(goalPaceSl)}
            <span className="ml-1 text-xs font-normal text-slate-500">min/km SL</span>
          </div>
          <div className="mt-1 font-mono text-xs tabular-nums text-cyan-700 dark:text-[#22D3EE]">
            Bogotá (+{profile.altitudeAdjustmentPct}%): {formatPace(goalPaceAlt)} min/km
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Umbral Funcional Estimado (LT2)
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {formatPace(ltPaceSl)}
            <span className="ml-1 text-xs font-normal text-slate-500">min/km SL</span>
          </div>
          <div className="mt-1 font-mono text-xs tabular-nums text-cyan-700 dark:text-[#22D3EE]">
            Bogotá (+{profile.altitudeAdjustmentPct}%): {formatPace(ltPaceAlt)} min/km
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Marcas Personales Base (PB)
          </div>
          <div className="mt-2 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
            M {formatDuration(profile.pbMarathonSec, true)} · MM{' '}
            {formatDuration(profile.pbHalfMarathonSec, true)}
          </div>
          <div className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {formatPace(profile.pbMarathonSec / 42.195)}/km ·{' '}
            {formatPace(profile.pbHalfMarathonSec / 21.0975)}/km
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Perfil Cardíaco y Altitud
          </div>
          <div className="mt-2 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {profile.hrMax} / {profile.hrRest}
            <span className="ml-1 text-xs font-normal text-slate-500">lpm máx/rep</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {profile.trainingLocation} ({profile.altitudeMeters} m) · +{profile.altitudeAdjustmentPct}%
          </div>
        </div>
      </section>

      {/* Tabla Comparativa de 5 Zonas Fisiológicas */}
      <section className="rounded-2xl border border-slate-200/80 bg-white dark:border-[#1E2534] dark:bg-[#121722]">
        <div className="border-b border-slate-200 px-6 py-4 dark:border-[#1E2534]">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Tabla Comparativa de Zonas Fisiológicas (Nivel del Mar vs. Bogotá +{profile.altitudeAdjustmentPct}%)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Calculadas dinámicamente desde PB Maratón ({formatDuration(profile.pbMarathonSec, true)})
            y Media Maratón ({formatDuration(profile.pbHalfMarathonSec, true)}) con ajuste de altitud
            y reserva cardíaca Karvonen.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-[#1E2534] dark:bg-[#0B0E14] dark:text-slate-300">
                <th className="px-6 py-3">Zona Fisiológica</th>
                <th className="px-4 py-3 text-right">Nivel del Mar (min/km)</th>
                <th className="px-4 py-3 text-right">Bogotá +{profile.altitudeAdjustmentPct}% (min/km)</th>
                <th className="px-4 py-3 text-right">% FCmáx</th>
                <th className="px-4 py-3 text-right">% FC Reserva (lpm)</th>
                <th className="px-4 py-3 text-right">Lactato (mmol/L)</th>
                <th className="px-4 py-3 text-right">Pirámide</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2534]">
              {zones.map((z) => {
                const dotColor =
                  z.id === 'Z1'
                    ? 'bg-sky-400'
                    : z.id === 'Z2'
                      ? 'bg-[#22D3EE]'
                      : z.id === 'Z3'
                        ? 'bg-[#B4F000]'
                        : z.id === 'Z4'
                          ? 'bg-amber-500'
                          : 'bg-rose-500';
                return (
                <tr
                  key={z.id}
                  className="transition-colors hover:bg-slate-50/80 dark:hover:bg-[#171E2C]"
                >
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotColor}`} aria-hidden="true" />
                      <span>{z.name}</span>
                    </div>
                    <div className="mt-0.5 max-w-md pl-4.5 text-xs text-slate-500 dark:text-slate-400">
                      {z.description}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-right font-mono text-sm font-medium tabular-nums text-slate-800 dark:text-slate-200">
                    {formatPace(z.seaLevelMinSecPerKm)} – {formatPace(z.seaLevelMaxSecPerKm)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-right font-mono text-sm font-semibold tabular-nums text-cyan-700 dark:text-[#22D3EE]">
                    {formatPace(z.altitudeMinSecPerKm)} – {formatPace(z.altitudeMaxSecPerKm)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {z.hrMaxMinPct}–{z.hrMaxMaxPct}%
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {z.hrReserveMinPct}–{z.hrReserveMaxPct}%{' '}
                    <span className="text-slate-500 dark:text-slate-400">
                      ({z.hrMinBpm}–{z.hrMaxBpm})
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {z.lactateMinMmol.toFixed(1)}–{z.lactateMaxMmol.toFixed(1)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-right font-mono text-xs font-medium text-slate-600 dark:text-slate-400">
                    {z.pyramidalGroup}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fila Inferior: Calibración rápida + Conversor de Ritmos */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleApplyCalibration}
          className="rounded-2xl border border-slate-200/80 bg-white p-6 lg:col-span-7 dark:border-[#1E2534] dark:bg-[#121722]"
        >
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Calibración Rápida de Marcas y Factor de Altitud
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Modifica tus PB o el ajuste por altura para recalcular zonas y umbrales de carga.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="pb-marathon"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                PB Maratón (H:MM:SS)
              </label>
              <input
                id="pb-marathon"
                type="text"
                value={marPbText}
                onChange={(e) => setMarPbText(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="pb-hm"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                PB Media Maratón
              </label>
              <input
                id="pb-hm"
                type="text"
                value={hmPbText}
                onChange={(e) => setHmPbText(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="goal-marathon"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Meta Maratón
              </label>
              <input
                id="goal-marathon"
                type="text"
                value={goalText}
                onChange={(e) => setGoalText(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="alt-pct"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Ajuste Altitud (%)
              </label>
              <input
                id="alt-pct"
                type="number"
                step="0.5"
                min="0"
                max="15"
                value={altPct}
                onChange={(e) => setAltPct(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="hr-max-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                FC Máxima (lpm)
              </label>
              <input
                id="hr-max-input"
                type="number"
                value={hrMax}
                onChange={(e) => setHrMax(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="hr-rest-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                FC Reposo (lpm)
              </label>
              <input
                id="hr-rest-input"
                type="number"
                value={hrRest}
                onChange={(e) => setHrRest(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              className="btn-volt rounded-xl px-4 py-2 text-xs font-bold transition-colors"
            >
              Recalcular zonas
            </button>
            {savedNotice && (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {savedNotice}
              </span>
            )}
          </div>
        </form>

        {/* Conversor instantáneo de ritmos */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 lg:col-span-5 dark:border-[#1E2534] dark:bg-[#121722]">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Conversor Nivel del Mar ↔ Bogotá
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Convierte cualquier ritmo usando tu factor actual de +{profile.altitudeAdjustmentPct}%.
          </p>

          <div className="mt-4 flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#0B0E14]">
            <button
              type="button"
              onClick={() => setConverterDir('sl_to_alt')}
              className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                converterDir === 'sl_to_alt'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E2534] dark:text-[#B4F000]'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Nivel del Mar → Bogotá
            </button>
            <button
              type="button"
              onClick={() => setConverterDir('alt_to_sl')}
              className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                converterDir === 'alt_to_sl'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E2534] dark:text-[#B4F000]'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Bogotá → Nivel del Mar
            </button>
          </div>

          <div className="mt-4">
            <label
              htmlFor="pace-converter-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Ritmo origen (M:SS /km)
            </label>
            <input
              id="pace-converter-input"
              type="text"
              value={converterInput}
              onChange={(e) => setConverterInput(e.target.value)}
              placeholder="3:05"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-base text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-[#1E2534]">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {converterDir === 'sl_to_alt'
                ? `Ritmo equivalente en Bogotá (+${profile.altitudeAdjustmentPct}%)`
                : 'Ritmo equivalente a Nivel del Mar'}
            </div>
            <div className="mt-1 font-mono text-3xl font-bold tabular-nums text-cyan-700 dark:text-[#B4F000]">
              {convertedPaceSec > 0 ? formatPace(convertedPaceSec) : '--:--'}
              <span className="ml-1.5 text-xs font-normal text-slate-500">min/km</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
