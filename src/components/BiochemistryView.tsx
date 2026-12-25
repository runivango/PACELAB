import { useEffect, useMemo, useState } from 'react';
import { FileText, Plus, Trash2 } from 'lucide-react';
import type {
  AthleteProfile,
  BiomarkerPanel,
  CyclePhase,
  ExtractedBiomarkerDraft,
} from '../types/training';
import { formatShortDate } from '../utils/physiology';

interface BiochemistryViewProps {
  profile: AthleteProfile;
  biomarkers: BiomarkerPanel[];
  draftFromDoc?: ExtractedBiomarkerDraft | null;
  onClearDraft: () => void;
  onAddPanel: (panel: BiomarkerPanel) => void;
  onDeletePanel: (id: string) => void;
  onGoToDocuments: () => void;
}

const PHASE_LABELS: Record<CyclePhase, string> = {
  base: 'Base',
  carga: 'Carga',
  descarga: 'Descarga',
  pre_competicion: 'Pre-competición',
};

export function BiochemistryView({
  profile,
  biomarkers,
  draftFromDoc,
  onClearDraft,
  onAddPanel,
  onDeletePanel,
  onGoToDocuments,
}: BiochemistryViewProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const defaultLabDate =
    todayIso >= profile.cycleStartDate && todayIso <= profile.goalDate
      ? todayIso
      : profile.cycleStartDate || '2027-01-01';

  const [date, setDate] = useState(defaultLabDate);
  const [phase, setPhase] = useState<CyclePhase>('carga');
  const [ck, setCk] = useState('');
  const [urea, setUrea] = useState('');
  const [hb, setHb] = useState('');
  const [hto, setHto] = useState('');
  const [iron, setIron] = useState('');
  const [ferritin, setFerritin] = useState('');
  const [cortisol, setCortisol] = useState('');
  const [testosterone, setTestosterone] = useState('');
  const [vitaminD, setVitaminD] = useState('');
  const [pcr, setPcr] = useState('');
  const [labNotes, setLabNotes] = useState('');
  const [formNotice, setFormNotice] = useState<string | null>(null);

  // Precargar automáticamente si el usuario importó valores desde un PDF/Excel en el Analizador de Documentos
  useEffect(() => {
    if (!draftFromDoc) return;
    if (draftFromDoc.date) setDate(draftFromDoc.date);
    if (draftFromDoc.ck !== undefined) setCk(String(draftFromDoc.ck));
    if (draftFromDoc.urea !== undefined) setUrea(String(draftFromDoc.urea));
    if (draftFromDoc.hb !== undefined) setHb(String(draftFromDoc.hb));
    if (draftFromDoc.hto !== undefined) setHto(String(draftFromDoc.hto));
    if (draftFromDoc.iron !== undefined) setIron(String(draftFromDoc.iron));
    if (draftFromDoc.ferritin !== undefined) setFerritin(String(draftFromDoc.ferritin));
    if (draftFromDoc.cortisol !== undefined) setCortisol(String(draftFromDoc.cortisol));
    if (draftFromDoc.testosterone !== undefined) setTestosterone(String(draftFromDoc.testosterone));
    if (draftFromDoc.vitaminD !== undefined) setVitaminD(String(draftFromDoc.vitaminD));
    if (draftFromDoc.pcr !== undefined) setPcr(String(draftFromDoc.pcr));
    if (draftFromDoc.labNotes) setLabNotes(draftFromDoc.labNotes);
    setFormNotice('Valores extraídos del documento cargados en el formulario. Revisa y guarda.');
    onClearDraft();
  }, [draftFromDoc, onClearDraft]);

  const sortedPanels = useMemo(
    () => [...biomarkers].sort((a, b) => b.date.localeCompare(a.date)),
    [biomarkers]
  );

  const latest = sortedPanels[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
    const panel: BiomarkerPanel = {
      id: `lab-${Date.now()}`,
      date,
      phase,
      ck: num(ck),
      urea: num(urea),
      hb: num(hb),
      hto: num(hto),
      iron: num(iron),
      ferritin: num(ferritin),
      cortisol: num(cortisol),
      testosterone: num(testosterone),
      vitaminD: num(vitaminD),
      pcr: num(pcr),
      labNotes: labNotes.trim() || undefined,
    };

    const hasAnyValue =
      panel.ck !== undefined ||
      panel.urea !== undefined ||
      panel.hb !== undefined ||
      panel.hto !== undefined ||
      panel.iron !== undefined ||
      panel.ferritin !== undefined ||
      panel.cortisol !== undefined ||
      panel.testosterone !== undefined ||
      panel.vitaminD !== undefined ||
      panel.pcr !== undefined;

    if (!hasAnyValue) {
      setFormNotice('Ingresa al menos un marcador sanguíneo antes de guardar.');
      return;
    }

    onAddPanel(panel);
    setCk('');
    setUrea('');
    setHb('');
    setHto('');
    setIron('');
    setFerritin('');
    setCortisol('');
    setTestosterone('');
    setVitaminD('');
    setPcr('');
    setLabNotes('');
    setFormNotice('Analítica sanguínea registrada y evaluada en el motor de alertas.');
    setTimeout(() => setFormNotice(null), 4000);
  };

  const renderStatus = (
    value: number | undefined,
    ref: { min: number; max: number }
  ): { text: string; cls: string } => {
    if (value === undefined) return { text: '—', cls: 'text-slate-400' };
    if (value > ref.max) return { text: '▲ Alto', cls: 'text-rose-600 dark:text-[#F43F5E]' };
    if (value < ref.min) return { text: '▼ Bajo', cls: 'text-amber-600 dark:text-[#F59E0B]' };
    return { text: '● Óptimo', cls: 'text-emerald-600 dark:text-[#34D399]' };
  };

  return (
    <div className="space-y-8">
      {/* Último panel resumen */}
      {latest && (
        <section className="rounded-2xl border border-slate-200/80 bg-white dark:border-[#1E2534] dark:bg-[#121722]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4 dark:border-[#1E2534]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Última Analítica ({formatShortDate(latest.date)} · Fase {PHASE_LABELS[latest.phase]})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Evaluado frente a valores de referencia propios en {profile.trainingLocation} (
                {profile.altitudeMeters} m s.n.m.)
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToDocuments}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-200 dark:hover:bg-[#1A2130]"
            >
              <FileText className="h-3.5 w-3.5 text-cyan-600 dark:text-[#22D3EE]" />
              Extraer desde PDF / Excel
            </button>
          </div>

          <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0 dark:divide-[#1E2534]">
            {(
              [
                ['ck', latest.ck],
                ['urea', latest.urea],
                ['hb', latest.hb],
                ['hto', latest.hto],
                ['iron', latest.iron],
                ['ferritin', latest.ferritin],
              ] as const
            ).map(([key, val]) => {
              const ref = profile.biomarkerRefs[key];
              const st = renderStatus(val, ref);
              return (
                <div key={key} className="p-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{ref.label}</div>
                  <div className="mt-1.5 flex items-baseline">
                    <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {val ?? '—'}
                    </span>
                    <span className="ml-1 font-mono text-[11px] text-slate-500">{ref.unit}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    <span className={`font-semibold ${st.cls}`}>{st.text}</span>
                    <span className="font-mono text-slate-400">
                      {ref.min}–{ref.max}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Formulario de nueva analítica */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-[#1E2534] dark:bg-[#121722]"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Registrar nueva analítica sanguínea
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Daño muscular (CK/Urea), hematología en altitud (Hb/Hto/Hierro/Ferritina) y panel
              hormonal/inflamatorio.
            </p>
          </div>
          {!latest && (
            <button
              type="button"
              onClick={onGoToDocuments}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-200 dark:hover:bg-[#1A2130]"
            >
              <FileText className="h-3.5 w-3.5 text-cyan-600 dark:text-[#22D3EE]" />
              Extraer desde PDF / Excel
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          <div className="col-span-2 sm:col-span-2">
            <label htmlFor="lab-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Fecha de toma
            </label>
            <input
              id="lab-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div className="col-span-2 sm:col-span-2">
            <label htmlFor="lab-phase" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Momento del ciclo
            </label>
            <select
              id="lab-phase"
              value={phase}
              onChange={(e) => setPhase(e.target.value as CyclePhase)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            >
              {(Object.keys(PHASE_LABELS) as CyclePhase[]).map((p) => (
                <option key={p} value={p}>
                  {PHASE_LABELS[p]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lab-ck" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              CK (U/L)
            </label>
            <input
              id="lab-ck"
              type="number"
              step="1"
              value={ck}
              onChange={(e) => setCk(e.target.value)}
              placeholder="280"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="lab-urea" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Urea (mg/dL)
            </label>
            <input
              id="lab-urea"
              type="number"
              step="0.5"
              value={urea}
              onChange={(e) => setUrea(e.target.value)}
              placeholder="36"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="lab-hb" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Hemoglobina (g/dL)
            </label>
            <input
              id="lab-hb"
              type="number"
              step="0.1"
              value={hb}
              onChange={(e) => setHb(e.target.value)}
              placeholder="16.5"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="lab-hto" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Hematocrito (%)
            </label>
            <input
              id="lab-hto"
              type="number"
              step="0.1"
              value={hto}
              onChange={(e) => setHto(e.target.value)}
              placeholder="48.8"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="lab-iron" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Hierro (µg/dL)
            </label>
            <input
              id="lab-iron"
              type="number"
              step="1"
              value={iron}
              onChange={(e) => setIron(e.target.value)}
              placeholder="105"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="lab-ferritin" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Ferritina (ng/mL)
            </label>
            <input
              id="lab-ferritin"
              type="number"
              step="1"
              value={ferritin}
              onChange={(e) => setFerritin(e.target.value)}
              placeholder="72"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="lab-cortisol" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Cortisol (µg/dL)
            </label>
            <input
              id="lab-cortisol"
              type="number"
              step="0.1"
              value={cortisol}
              onChange={(e) => setCortisol(e.target.value)}
              placeholder="14.5"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="lab-testo" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Testosterona (ng/dL)
            </label>
            <input
              id="lab-testo"
              type="number"
              step="1"
              value={testosterone}
              onChange={(e) => setTestosterone(e.target.value)}
              placeholder="630"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="lab-vitd" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Vitamina D (ng/mL)
            </label>
            <input
              id="lab-vitd"
              type="number"
              step="0.5"
              value={vitaminD}
              onChange={(e) => setVitaminD(e.target.value)}
              placeholder="48"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="lab-pcr" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              PCR (mg/L)
            </label>
            <input
              id="lab-pcr"
              type="number"
              step="0.1"
              value={pcr}
              onChange={(e) => setPcr(e.target.value)}
              placeholder="0.8"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          <div className="col-span-2 sm:col-span-4">
            <label htmlFor="lab-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Notas médicas / condiciones de la toma (ayunas, horas post-entreno)
            </label>
            <input
              id="lab-notes"
              type="text"
              value={labNotes}
              onChange={(e) => setLabNotes(e.target.value)}
              placeholder="Ej. Toma 7:00 AM en ayunas, 24 h después de rodaje suave."
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <button
            type="submit"
            className="btn-volt inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors"
          >
            <Plus className="h-4 w-4" />
            Guardar analítica
          </button>
          {formNotice && (
            <span className="text-xs font-medium text-emerald-700 dark:text-[#34D399]">
              {formNotice}
            </span>
          )}
        </div>
      </form>

      {/* Tabla histórica */}
      <section className="rounded-2xl border border-slate-200/80 bg-white dark:border-[#1E2534] dark:bg-[#121722]">
        <div className="border-b border-slate-200/80 px-6 py-4 dark:border-[#1E2534]">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
            Historial de Control Bioquímico ({sortedPanels.length} registros)
          </h3>
        </div>

        {sortedPanels.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Todavía no has registrado analíticas. Cuando tengas tu examen de laboratorio, ingresa
            los valores arriba o extráelos automáticamente desde un PDF en Documentos.
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-[#1E2534] dark:bg-[#0B0E14] dark:text-slate-300">
                <th className="px-5 py-3">Fecha / Fase</th>
                <th className="px-3 py-3 text-right">CK</th>
                <th className="px-3 py-3 text-right">Urea</th>
                <th className="px-3 py-3 text-right">Hb</th>
                <th className="px-3 py-3 text-right">Hto</th>
                <th className="px-3 py-3 text-right">Hierro</th>
                <th className="px-3 py-3 text-right">Ferritina</th>
                <th className="px-3 py-3 text-right">Ratio T/C</th>
                <th className="px-3 py-3 text-right">Vit D / PCR</th>
                <th className="px-4 py-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono tabular-nums dark:divide-[#1E2534]">
              {sortedPanels.map((p) => {
                const tcRatio =
                  p.testosterone && p.cortisol && p.cortisol > 0
                    ? (p.testosterone / p.cortisol).toFixed(1)
                    : '—';
                const ckAlert = p.ck !== undefined && p.ck > profile.biomarkerRefs.ck.max;
                const ureaAlert = p.urea !== undefined && p.urea > profile.biomarkerRefs.urea.max;
                const ferrAlert =
                  p.ferritin !== undefined && p.ferritin < profile.biomarkerRefs.ferritin.min;

                return (
                  <tr
                    key={p.id}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-[#171E2C]"
                  >
                    <td className="px-5 py-3.5 font-sans">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {formatShortDate(p.date)}
                      </div>
                      <div className="text-[11px] text-slate-500">{PHASE_LABELS[p.phase]}</div>
                      {p.labNotes && (
                        <div className="mt-1 max-w-xs text-[11px] text-slate-500 dark:text-slate-400">
                          {p.labNotes}
                        </div>
                      )}
                    </td>
                    <td
                      className={`px-3 py-3.5 text-right ${
                        ckAlert ? 'font-bold text-red-600 dark:text-red-400' : ''
                      }`}
                    >
                      {p.ck ?? '—'}
                    </td>
                    <td
                      className={`px-3 py-3.5 text-right ${
                        ureaAlert ? 'font-bold text-amber-600 dark:text-amber-400' : ''
                      }`}
                    >
                      {p.urea ?? '—'}
                    </td>
                    <td className="px-3 py-3.5 text-right">{p.hb ?? '—'}</td>
                    <td className="px-3 py-3.5 text-right">{p.hto ? `${p.hto}%` : '—'}</td>
                    <td className="px-3 py-3.5 text-right">{p.iron ?? '—'}</td>
                    <td
                      className={`px-3 py-3.5 text-right ${
                        ferrAlert ? 'font-bold text-red-600 dark:text-red-400' : ''
                      }`}
                    >
                      {p.ferritin ?? '—'}
                    </td>
                    <td className="px-3 py-3.5 text-right">{tcRatio}</td>
                    <td className="px-3 py-3.5 text-right">
                      {p.vitaminD ?? '—'} / {p.pcr ?? '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => onDeletePanel(p.id)}
                        aria-label={`Eliminar analítica del ${p.date}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </section>
    </div>
  );
}
