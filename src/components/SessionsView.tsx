import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Edit3,
  Instagram,
  PenLine,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AthleteProfile,
  SessionType,
  TrainingSession,
  TrainingZone,
} from '../types/training';
import type { SessionEntryMode } from './SessionFormModal';
import {
  calculateNutritionMetrics,
  calculateSessionDualLoad,
  formatDuration,
  formatPace,
  formatShortDate,
  SESSION_TYPE_LABELS,
} from '../utils/physiology';

interface SessionsViewProps {
  profile: AthleteProfile;
  sessions: TrainingSession[];
  zones: TrainingZone[];
  onOpenNewSession: (mode?: SessionEntryMode) => void;
  onEditSession: (session: TrainingSession) => void;
  onShareSession: (session: TrainingSession) => void;
  onShareWeekly: () => void;
  onDeleteSession: (id: string) => void;
}

export function SessionsView({
  profile,
  sessions,
  zones,
  onOpenNewSession,
  onEditSession,
  onShareSession,
  onShareWeekly,
  onDeleteSession,
}: SessionsViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<SessionType | 'todas'>('todas');
  const [turnFilter, setTurnFilter] = useState<'todos' | 'AM' | 'PM'>('todos');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const enriched = useMemo(() => {
    return [...sessions]
      .sort((a, b) => {
        const d = b.date.localeCompare(a.date);
        if (d !== 0) return d;
        return a.turn === 'PM' && b.turn === 'AM' ? -1 : 1;
      })
      .map((s) => ({
        session: s,
        load: calculateSessionDualLoad(s, profile, zones),
        nutrition: calculateNutritionMetrics(
          s.nutrition,
          s.totalDurationSec,
          profile.targetChoPerHour
        ),
      }));
  }, [sessions, profile, zones]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter(({ session }) => {
      if (typeFilter !== 'todas' && session.type !== typeFilter) return false;
      if (turnFilter !== 'todos' && session.turn !== turnFilter) return false;
      if (q) {
        const hay = `${session.title} ${session.notes ?? ''} ${session.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enriched, search, typeFilter, turnFilter]);

  const totalFilteredKm = filtered.reduce((acc, x) => acc + x.session.totalDistanceKm, 0);

  return (
    <div className="space-y-6">
      {/* Barra de filtros y búsqueda */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-[#1E2534] dark:bg-[#121722]">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative min-w-[220px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <label htmlFor="session-search" className="sr-only">
                Buscar sesiones
              </label>
              <input
                id="session-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por título, lugar, fecha o nota..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenNewSession('manual_quick')}
                className="btn-volt inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition-colors"
              >
                <PenLine className="h-4 w-4" />
                Subir sesión manual
              </button>

              <button
                type="button"
                onClick={() => onOpenNewSession('strava')}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#283247] dark:bg-[#0B0E14] dark:text-slate-200 dark:hover:bg-[#171E2E]"
              >
                <Upload className="h-4 w-4" />
                Importar Strava
              </button>

              <button
                type="button"
                onClick={() => {
                  if (filtered.length > 0) {
                    onShareSession(filtered[0].session);
                  } else {
                    onShareWeekly();
                  }
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#283247] dark:bg-[#0B0E14] dark:text-slate-200 dark:hover:bg-[#171E2E]"
              >
                <Instagram className="h-4 w-4" />
                Compartir IG
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor="session-type-filter" className="sr-only">
                Filtrar por tipo de sesión
              </label>
              <select
                id="session-type-filter"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as SessionType | 'todas')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="todas">Todos los tipos</option>
                {(Object.keys(SESSION_TYPE_LABELS) as SessionType[]).map((k) => (
                  <option key={k} value={k}>
                    {SESSION_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
                {(['todos', 'AM', 'PM'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTurnFilter(t)}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      turnFilter === t
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {t === 'todos' ? 'AM + PM' : t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Mostrando <strong className="font-mono text-slate-800 dark:text-slate-200">{filtered.length}</strong> sesiones
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Volumen filtrado:{' '}
                <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {totalFilteredKm.toFixed(1)} km
                </strong>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Tabla / Lista de Sesiones */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center dark:border-[#1E2534] dark:bg-[#121722]">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {sessions.length === 0
              ? 'Tu diario de entrenamientos empieza limpio'
              : 'No se encontraron sesiones con los filtros actuales'}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
            {sessions.length === 0
              ? 'Sube tus sesiones manualmente (rápido o por bloques con series y pausas) o importa archivos GPX / CSV / FIT desde Strava.'
              : 'Prueba cambiando el filtro de tipo o turno para ver tus entrenamientos.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenNewSession('manual_quick')}
              className="btn-volt inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
            >
              <PenLine className="h-4 w-4" />
              Subir sesión manual
            </button>
            <button
              type="button"
              onClick={() => onOpenNewSession('strava')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#283247] dark:bg-[#0B0E14] dark:text-slate-200 dark:hover:bg-[#171E2E]"
            >
              <Upload className="h-4 w-4" />
              Importar Strava
            </button>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-slate-200/80 rounded-2xl border border-slate-200/80 bg-white dark:divide-[#1E2534] dark:border-[#1E2534] dark:bg-[#121722]">
          {filtered.map(({ session, load, nutrition }) => {
            const isExpanded = expandedId === session.id;
            const impactColor =
              load.dailyImpactLabel === 'Máximo'
                ? 'text-rose-600 dark:text-rose-400'
                : load.dailyImpactLabel === 'Exigente'
                ? 'text-amber-600 dark:text-amber-400'
                : load.dailyImpactLabel === 'Moderado'
                ? 'text-cyan-700 dark:text-[#22D3EE]'
                : 'text-emerald-600 dark:text-[#B4F000]';

            return (
              <article key={session.id} className="p-4 sm:px-6">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  {/* Info principal */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                        {formatShortDate(session.date)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold">{session.turn}</span>
                      <span aria-hidden="true">·</span>
                      <span>{SESSION_TYPE_LABELS[session.type]}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {session.atAltitude
                          ? `Bogotá (+${profile.altitudeAdjustmentPct}%)`
                          : 'Nivel del mar'}
                      </span>
                      {session.source && session.source !== 'manual' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Strava ({session.source.replace('strava_', '').toUpperCase()})</span>
                        </>
                      )}
                    </div>

                    <h3 className="mt-1 truncate text-base font-semibold text-slate-900 dark:text-slate-50">
                      {session.title}
                    </h3>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      <span>
                        <strong>{session.totalDistanceKm.toFixed(1)}</strong> km
                      </span>
                      <span>{formatDuration(session.totalDurationSec)}</span>
                      <span>{formatPace(load.avgPaceSecPerKm)}/km</span>
                      {session.avgHr && <span>FC {session.avgHr} lpm</span>}
                      {session.rpe && <span>PSE {session.rpe}/10</span>}
                      {session.postLactateMmol && <span>Lac {session.postLactateMmol} mmol/L</span>}
                      {nutrition && (
                        <span className="text-emerald-700 dark:text-[#34D399]">
                          CHO {nutrition.rateGramsPerHour} g/h ({nutrition.compliancePct}%)
                          {nutrition.giTolerance ? ` · GI ${nutrition.giTolerance}/5` : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Carga Dual + Acciones */}
                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3 lg:border-t-0 lg:pt-0 dark:border-slate-800">
                    <div className="flex items-center gap-5 text-right">
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          rTSS / TRIMP
                        </div>
                        <div className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {load.physiologicalScore}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Impacto 0–100
                        </div>
                        <div className={`font-mono text-base font-bold tabular-nums ${impactColor}`}>
                          {load.dailyImpactIndex}
                          <span className="ml-1 font-sans text-xs font-medium">
                            {load.dailyImpactLabel}
                          </span>
                        </div>
                      </div>
                      <div className="hidden sm:block">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Precisión
                        </div>
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {load.precisionLevel} ({load.precisionPercent}%)
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : session.id)}
                        aria-expanded={isExpanded}
                        aria-label={`Ver bloques y detalles de ${session.title}`}
                        className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onShareSession(session)}
                        aria-label={`Compartir en Instagram ${session.title}`}
                        title="Compartir en Instagram"
                        className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-cyan-600 dark:hover:bg-white/[0.06] dark:hover:text-[#B4F000]"
                      >
                        <Instagram className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditSession(session)}
                        aria-label={`Editar sesión ${session.title}`}
                        className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-cyan-600 dark:hover:bg-white/[0.06] dark:hover:text-[#22D3EE]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSession(session.id)}
                        aria-label={`Eliminar sesión ${session.title}`}
                        className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Detalle expandido: Bloques/Laps, Distribución por zonas, Nutrición y Notas */}
                {isExpanded && (
                  <div className="mt-4 space-y-4 border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
                    {/* Bloques */}
                    <div>
                      <div className="mb-2 font-semibold text-slate-800 dark:text-slate-200">
                        Estructura de bloques y parciales
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left">
                          <thead>
                            <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-800">
                              <th className="py-1.5 pr-4">Fase / Bloque</th>
                              <th className="px-3 py-1.5 text-right">Volumen</th>
                              <th className="px-3 py-1.5 text-right">Tiempo</th>
                              <th className="px-3 py-1.5 text-right">Ritmo</th>
                              <th className="px-3 py-1.5 text-right">Pausa</th>
                              <th className="px-3 py-1.5 text-right">FC</th>
                              <th className="px-3 py-1.5 text-right">Lactato</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono tabular-nums dark:divide-slate-800/80">
                            {session.warmup && (
                              <tr>
                                <td className="py-1.5 pr-4 font-sans text-slate-700 dark:text-slate-300">
                                  Calentamiento
                                </td>
                                <td className="px-3 py-1.5 text-right">
                                  {session.warmup.distanceKm} km
                                </td>
                                <td className="px-3 py-1.5 text-right">
                                  {formatDuration(session.warmup.durationSec)}
                                </td>
                                <td className="px-3 py-1.5 text-right">
                                  {formatPace(session.warmup.durationSec / Math.max(0.1, session.warmup.distanceKm))}/km
                                </td>
                                <td className="px-3 py-1.5 text-right">—</td>
                                <td className="px-3 py-1.5 text-right">
                                  {session.warmup.avgHr ?? '—'}
                                </td>
                                <td className="px-3 py-1.5 text-right">—</td>
                              </tr>
                            )}
                            {session.mainBlocks.map((b) => (
                              <tr key={b.id}>
                                <td className="py-1.5 pr-4 font-sans font-medium text-slate-900 dark:text-slate-100">
                                  {b.repetitions > 1 ? `${b.repetitions} × ` : ''}
                                  {b.label}
                                </td>
                                <td className="px-3 py-1.5 text-right">
                                  {(b.distanceKm * b.repetitions).toFixed(2)} km
                                </td>
                                <td className="px-3 py-1.5 text-right">
                                  {formatDuration(b.durationSec)}
                                  {b.repetitions > 1 ? ' /rep' : ''}
                                </td>
                                <td className="px-3 py-1.5 text-right font-semibold text-cyan-700 dark:text-[#22D3EE]">
                                  {formatPace(b.durationSec / Math.max(0.05, b.distanceKm))}/km
                                </td>
                                <td className="px-3 py-1.5 text-right font-sans">
                                  {b.pauseType === 'ninguna'
                                    ? 'Continuo'
                                    : `${b.pauseType} ${
                                        b.pauseDurationSec ? formatDuration(b.pauseDurationSec) : ''
                                      }`}
                                </td>
                                <td className="px-3 py-1.5 text-right">{b.avgHr ?? '—'}</td>
                                <td className="px-3 py-1.5 text-right">
                                  {b.lactateMmol ? `${b.lactateMmol} mmol` : '—'}
                                </td>
                              </tr>
                            ))}
                            {session.cooldown && (
                              <tr>
                                <td className="py-1.5 pr-4 font-sans text-slate-700 dark:text-slate-300">
                                  Enfriamiento
                                </td>
                                <td className="px-3 py-1.5 text-right">
                                  {session.cooldown.distanceKm} km
                                </td>
                                <td className="px-3 py-1.5 text-right">
                                  {formatDuration(session.cooldown.durationSec)}
                                </td>
                                <td className="px-3 py-1.5 text-right">
                                  {formatPace(
                                    session.cooldown.durationSec /
                                      Math.max(0.1, session.cooldown.distanceKm)
                                  )}
                                  /km
                                </td>
                                <td className="px-3 py-1.5 text-right">—</td>
                                <td className="px-3 py-1.5 text-right">
                                  {session.cooldown.avgHr ?? '—'}
                                </td>
                                <td className="px-3 py-1.5 text-right">—</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Desglose por zonas + Nutrición */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          Distribución de volumen por zona
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {(['Z1', 'Z2', 'Z3', 'Z4', 'Z5'] as const).map((z) => (
                            <span key={z}>
                              {z}: <strong className="text-slate-900 dark:text-slate-100">{load.zoneKm[z]}k</strong>
                            </span>
                          ))}
                        </div>
                      </div>

                      {session.nutrition && nutrition && (
                        <div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            Protocolo Nutricional (CHO)
                          </div>
                          <div className="mt-1 space-y-1 text-slate-600 dark:text-slate-400">
                            {session.nutrition.preSessionGramsCho && (
                              <p>
                                Previo: <strong className="font-mono">{session.nutrition.preSessionGramsCho} g</strong>{' '}
                                {session.nutrition.preSessionDetails
                                  ? `— ${session.nutrition.preSessionDetails}`
                                  : ''}
                              </p>
                            )}
                            <p>
                              Durante:{' '}
                              <strong className="font-mono text-emerald-700 dark:text-[#34D399]">
                                {nutrition.totalDuringGrams} g ({nutrition.rateGramsPerHour} g/h ·{' '}
                                {nutrition.compliancePct}%)
                              </strong>
                              {nutrition.giTolerance ? ` · Tolerancia GI ${nutrition.giTolerance}/5` : ''}
                            </p>
                            {session.nutrition.intakes.length > 0 && (
                              <p className="text-[11px]">
                                Tomas:{' '}
                                {session.nutrition.intakes
                                  .map((i) => `${i.timing} (${i.product} ${i.gramsCho}g)`)
                                  .join(' · ')}
                              </p>
                            )}
                            {session.nutrition.notes && <p>{session.nutrition.notes}</p>}
                          </div>
                        </div>
                      )}
                    </div>

                    {session.notes && (
                      <p className="text-slate-600 dark:text-slate-400">
                        <strong className="text-slate-800 dark:text-slate-200">Notas: </strong>
                        {session.notes}
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
