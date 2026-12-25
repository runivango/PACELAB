import { useState } from 'react';
import { ArrowRight, FileSpreadsheet, FileText, Loader2, Send, Upload } from 'lucide-react';
import type { DocumentAnalysisResult, ExtractedBiomarkerDraft } from '../types/training';

interface DocumentAnalyzerViewProps {
  onImportBiomarkers: (draft: ExtractedBiomarkerDraft) => void;
}

interface QaMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const ACCEPTED_EXTENSIONS = '.pdf,.docx,.xlsx,.pptx';

const PRESET_PROMPTS = [
  {
    label: 'Analítica sanguínea (CK, Urea, Hb, Ferritina)',
    prompt:
      'Extrae todos los biomarcadores sanguíneos (CK, Urea, Hemoglobina, Hematocrito, Hierro, Ferritina, Cortisol, Testosterona, Vitamina D, PCR), señala cualquier valor fuera de rango para un maratonista en Bogotá (2,600 m) y resume recomendaciones clínicas.',
  },
  {
    label: 'Plan / Macrociclo de entrenamiento (Excel / Word)',
    prompt:
      'Resume el volumen semanal, la distribución por zonas, las sesiones clave y cualquier riesgo de sobrecarga o salto brusco de kilometraje en este plan hacia maratón sub-2:10.',
  },
  {
    label: 'Informe fisiológico / estrategia de carrera (PDF / PPTX)',
    prompt:
      'Resume los puntos clave, umbrales de lactato, estrategia de hidratación/CHO (meta 90 g/h) y parciales recomendados presentes en el documento.',
  },
];

export function DocumentAnalyzerView({ onImportBiomarkers }: DocumentAnalyzerViewProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [customPrompt, setCustomPrompt] = useState(PRESET_PROMPTS[0].prompt);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [documentId, setDocumentId] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<DocumentAnalysisResult | null>(null);

  const [qaMessages, setQaMessages] = useState<QaMessage[]>([]);
  const [questionInput, setQuestionInput] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setErrorMsg(null);
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg('Selecciona primero un archivo PDF, Word (.docx), Excel (.xlsx) o PowerPoint (.pptx).');
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);
    setQaError(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('prompt', customPrompt);

      const res = await fetch('/api/documents/analyze', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Error del servidor (${res.status}).`);
      }

      setDocumentId(data.documentId);
      setAnalysis(data.analysis as DocumentAnalysisResult);
      setQaMessages([]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo analizar el documento en este momento.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!documentId || !questionInput.trim()) return;

    const qText = questionInput.trim();
    const userMsg: QaMessage = { id: `u-${Date.now()}`, role: 'user', text: qText };
    const nextHistory = [...qaMessages, userMsg];
    setQaMessages(nextHistory);
    setQuestionInput('');
    setIsAsking(true);
    setQaError(null);

    try {
      const res = await fetch('/api/documents/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId,
          question: qText,
          history: qaMessages.map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Error al consultar el documento (${res.status}).`);
      }

      setQaMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: data.answer },
      ]);
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'Error al procesar la pregunta.');
    } finally {
      setIsAsking(false);
    }
  };

  const hasExtractedBiomarkers = Boolean(
    analysis?.extractedBiomarkers &&
      Object.entries(analysis.extractedBiomarkers).some(
        ([k, v]) => k !== 'date' && k !== 'labNotes' && typeof v === 'number'
      )
  );

  return (
    <div className="space-y-8">
      {/* Zona de carga y análisis */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-[#1E2534] dark:bg-[#121722]">
        <div className="border-b border-slate-200 pb-4 dark:border-[#1E2534]">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Análisis de Reportes Clínicos y Documentos de Entrenamiento
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sube archivos <span className="font-mono font-medium">PDF (.pdf)</span>,{' '}
            <span className="font-mono font-medium">Word (.docx)</span>,{' '}
            <span className="font-mono font-medium">Excel (.xlsx)</span> o{' '}
            <span className="font-mono font-medium">PowerPoint (.pptx)</span> para extraer puntos
            clave, métricas estructuradas, biomarcadores sanguíneos y hacer preguntas fundamentadas
            en el archivo.
          </p>
        </div>

        <form onSubmit={handleAnalyze} className="mt-5 space-y-5">
          {/* Selector de archivo */}
          <div className="flex flex-col gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-[#242C3D] dark:bg-[#0B0E14]">
            <div className="flex items-start gap-3">
              <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-cyan-700 dark:text-[#22D3EE]" />
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {selectedFile ? selectedFile.name : 'Selecciona un documento para analizar'}
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {selectedFile
                    ? `${(selectedFile.size / 1024).toFixed(1)} KB · Listo para extraer datos`
                    : 'Soporta analíticas de laboratorio en PDF, planes en Excel/Word o presentaciones PPTX (máx. 20 MB).'}
                </p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-[#242C3D] dark:bg-[#121722] dark:text-slate-100 dark:hover:bg-[#1A2130]">
              <Upload className="h-4 w-4" />
              <span>Elegir archivo</span>
              <input
                type="file"
                accept={ACCEPTED_EXTENSIONS}
                onChange={handleFilePick}
                className="hidden"
              />
            </label>
          </div>

          {/* Enfoques rápidos */}
          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Enfoque de extracción
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {PRESET_PROMPTS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setCustomPrompt(preset.prompt)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    customPrompt === preset.prompt
                      ? 'border-slate-900 bg-slate-900 text-[#D4FF33] dark:border-[#B4F000]/50 dark:bg-[#B4F000]/10 dark:text-[#B4F000]'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-300 dark:hover:bg-[#1A2130]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="doc-prompt" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Instrucción específica (opcional)
            </label>
            <textarea
              id="doc-prompt"
              rows={2}
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={isAnalyzing}
              className="btn-volt inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition-colors disabled:opacity-60"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analizando documento...
                </>
              ) : (
                <>
                  <FileText className="h-4 w-4" />
                  Analizar y extraer datos
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Resultados estructurados + Q&A fundamentado */}
      {analysis && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Columna izquierda: Resumen, Métricas y Biomarcadores */}
          <section className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-7 dark:border-[#1E2534] dark:bg-[#121722]">
            <div className="border-b border-slate-200 pb-4 dark:border-[#1E2534]">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-cyan-700 dark:text-[#22D3EE]">
                  {analysis.documentType}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{analysis.fileName}</span>
              </div>
              <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-50">
                Resumen ejecutivo
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {analysis.summary}
              </p>
            </div>

            {/* Puntos clave */}
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Puntos clave extraídos
              </h4>
              <ul className="mt-2 space-y-2 text-sm text-slate-700 dark:text-slate-300">
                {analysis.keyPoints.map((pt, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="font-mono text-xs text-cyan-700 dark:text-[#22D3EE]">
                      {String(i + 1).padStart(2, '0')}.
                    </span>
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Métricas estructuradas */}
            {analysis.structuredMetrics.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Datos estructurados detectados
                </h4>
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#1E2534]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-[#1E2534] dark:bg-[#0B0E14] dark:text-slate-300">
                        <th className="px-4 py-2">Parámetro</th>
                        <th className="px-4 py-2 text-right">Valor</th>
                        <th className="px-4 py-2">Contexto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#1E2534]">
                      {analysis.structuredMetrics.map((m, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2 font-medium text-slate-800 dark:text-slate-200">
                            {m.label}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {m.value}
                          </td>
                          <td className="px-4 py-2 text-slate-500 dark:text-slate-400">
                            {m.context ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Importación directa a Control Bioquímico */}
            {hasExtractedBiomarkers && analysis.extractedBiomarkers && (
              <div className="rounded-xl border border-cyan-200 bg-cyan-50/60 p-4 dark:border-[#22D3EE]/30 dark:bg-[#22D3EE]/10">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Biomarcadores sanguíneos detectados
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Puedes enviar estos valores directamente al formulario de Control Bioquímico.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onImportBiomarkers(analysis.extractedBiomarkers!)}
                    className="btn-volt inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold"
                  >
                    <span>Importar a Bioquímica</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Recomendaciones */}
            {analysis.recommendations.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Recomendaciones aplicadas (Bogotá 2,600 m)
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {analysis.recommendations.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Columna derecha: Preguntas fundamentadas en el archivo */}
          <section className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-5 dark:border-[#1E2534] dark:bg-[#121722]">
            <div className="border-b border-slate-200 pb-3 dark:border-[#1E2534]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Consultas sobre el documento
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Haz preguntas específicas; las respuestas se fundamentan únicamente en{' '}
                <span className="font-mono">{analysis.fileName}</span>.
              </p>
            </div>

            <div className="my-4 flex-1 space-y-3 overflow-y-auto max-h-96 pr-1">
              {qaMessages.length === 0 ? (
                <div className="space-y-2 py-4 text-xs text-slate-500 dark:text-slate-400">
                  <p>Ejemplos de consulta:</p>
                  <button
                    type="button"
                    onClick={() =>
                      setQuestionInput('¿Qué valores están fuera de referencia y qué implican para mi volumen semanal?')
                    }
                    className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-left text-slate-700 hover:bg-slate-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-300 dark:hover:bg-[#1A2130]"
                  >
                    ¿Qué valores están fuera de referencia y qué implican para mi volumen semanal?
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQuestionInput('¿Qué métricas o parciales clave aparecen en las tablas del archivo?')
                    }
                    className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-left text-slate-700 hover:bg-slate-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-300 dark:hover:bg-[#1A2130]"
                  >
                    ¿Qué métricas o parciales clave aparecen en las tablas del archivo?
                  </button>
                </div>
              ) : (
                qaMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl border p-3 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'border-cyan-200 bg-cyan-50/70 text-slate-900 dark:border-[#22D3EE]/30 dark:bg-[#22D3EE]/10 dark:text-slate-100'
                        : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-[#1E2534] dark:bg-[#0B0E14] dark:text-slate-200'
                    }`}
                  >
                    <div className="mb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {msg.role === 'user' ? 'Tu pregunta' : 'Respuesta del archivo'}
                    </div>
                    <div className="whitespace-pre-wrap">{msg.text}</div>
                  </div>
                ))
              )}
              {isAsking && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Consultando documento...
                </div>
              )}
            </div>

            {qaError && (
              <p className="mb-2 text-xs font-medium text-rose-600 dark:text-rose-400">{qaError}</p>
            )}

            <form onSubmit={handleAskQuestion} className="mt-auto flex gap-2 border-t border-slate-200 pt-3 dark:border-[#1E2534]">
              <label htmlFor="doc-qa-input" className="sr-only">
                Pregunta sobre el documento
              </label>
              <input
                id="doc-qa-input"
                type="text"
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                placeholder="Pregunta sobre cifras, fechas o hallazgos..."
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={isAsking || !questionInput.trim()}
                aria-label="Enviar pregunta"
                className="btn-volt inline-flex items-center justify-center rounded-xl px-3 py-2 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
