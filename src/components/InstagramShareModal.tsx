import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Instagram, Plus, Share2, X } from 'lucide-react';
import type {
  AthleteProfile,
  TrainingSession,
  TrainingZone,
} from '../types/training';
import {
  buildMacrocycleWeeklyProgress,
  formatShortDate,
} from '../utils/physiology';
import {
  buildSessionShareData,
  buildWeeklyShareData,
  type InstagramCardPayload,
  type InstagramFormat,
  type InstagramTheme,
  renderInstagramCard,
} from '../utils/instagramCard';

interface InstagramShareModalProps {
  profile: AthleteProfile;
  sessions: TrainingSession[];
  zones: TrainingZone[];
  initialMode: 'session' | 'weekly';
  initialSessionId?: string;
  initialWeekStart?: string;
  onOpenNewSession: () => void;
  onClose: () => void;
}

export function InstagramShareModal({
  profile,
  sessions,
  zones,
  initialMode,
  initialSessionId,
  initialWeekStart,
  onOpenNewSession,
  onClose,
}: InstagramShareModalProps) {
  const macroWeeks = useMemo(
    () => buildMacrocycleWeeklyProgress(sessions, profile, zones),
    [sessions, profile, zones]
  );

  const sortedSessions = useMemo(
    () =>
      [...sessions].sort((a, b) => {
        const d = b.date.localeCompare(a.date);
        if (d !== 0) return d;
        return a.turn === 'PM' && b.turn === 'AM' ? -1 : 1;
      }),
    [sessions]
  );

  // Semana por defecto: la solicitada, o la última con km registrados, o Semana 1
  const defaultWeekStart = useMemo(() => {
    if (initialWeekStart && macroWeeks.some((w) => w.weekStart === initialWeekStart)) {
      return initialWeekStart;
    }
    const lastActive = [...macroWeeks].reverse().find((w) => w.totalKm > 0);
    return lastActive?.weekStart ?? macroWeeks[0]?.weekStart ?? '';
  }, [initialWeekStart, macroWeeks]);

  const [mode, setMode] = useState<'session' | 'weekly'>(initialMode);
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    initialSessionId && sessions.some((s) => s.id === initialSessionId)
      ? initialSessionId
      : sortedSessions[0]?.id ?? ''
  );
  const [selectedWeekStart, setSelectedWeekStart] = useState<string>(defaultWeekStart);

  const [format, setFormat] = useState<InstagramFormat>('story');
  const [theme, setTheme] = useState<InstagramTheme>('dark');
  const [showPhysiology, setShowPhysiology] = useState<boolean>(true);
  const [showCho, setShowCho] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeSession = useMemo(
    () => sortedSessions.find((s) => s.id === selectedSessionId) ?? sortedSessions[0] ?? null,
    [sortedSessions, selectedSessionId]
  );

  const activeWeek = useMemo(
    () => macroWeeks.find((w) => w.weekStart === selectedWeekStart) ?? macroWeeks[0] ?? null,
    [macroWeeks, selectedWeekStart]
  );

  const payload: InstagramCardPayload | null = useMemo(() => {
    if (mode === 'session') {
      if (!activeSession) return null;
      return buildSessionShareData(activeSession, profile, zones);
    }
    if (!activeWeek) return null;
    return buildWeeklyShareData(activeWeek, sessions, profile, zones);
  }, [mode, activeSession, activeWeek, sessions, profile, zones]);

  // Renderizado en vivo de la tarjeta en alta resolución (1080×1920 o 1080×1350)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !payload) return;

    const draw = () => {
      renderInstagramCard(canvas, payload, {
        format,
        theme,
        showPhysiology,
        showCho,
      });
    };

    draw();
    // Re-dibujar cuando las fuentes web terminen de cargar (por seguridad)
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(draw).catch(() => {});
    }
  }, [payload, format, theme, showPhysiology, showCho]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas || !payload) return;
    const suffix = format === 'story' ? 'historia_9x16' : 'post_4x5';
    const themeSuffix = theme === 'sticker' ? '_sticker' : '';
    const link = document.createElement('a');
    link.download = `${payload.fileName}_${suffix}${themeSuffix}.png`;
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShareFeedback('Imagen PNG descargada lista para subir a Instagram.');
    setTimeout(() => setShareFeedback(null), 4000);
  };

  const handleNativeShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !payload) return;

    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob) throw new Error('No se pudo generar la imagen.');

      const file = new File([blob], `${payload.fileName}.png`, { type: 'image/png' });
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };

      if (nav.share && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          title: payload.kind === 'session' ? payload.title : `Resumen ${payload.weekLabel}`,
          text: payload.caption,
          files: [file],
        });
        setShareFeedback('Compartido correctamente.');
      } else {
        handleDownloadPng();
        setShareFeedback(
          'Tu navegador de escritorio no abre Instagram directo: descargamos el PNG listo para publicar.'
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      handleDownloadPng();
    }
  };

  const handleCopyCaption = async () => {
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload.caption);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setShareFeedback('Selecciona el texto manualmente para copiarlo.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ig-share-title"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/65 p-3 sm:p-6"
    >
      <div className="my-4 w-full max-w-5xl rounded-2xl border border-slate-200/80 bg-white shadow-2xl dark:border-[#1E2534] dark:bg-[#121722]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/80 px-6 py-4 dark:border-[#1E2534]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-[#D4FF33] dark:bg-[#B4F000] dark:text-[#0B0E14]">
              <Instagram className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="ig-share-title"
                className="text-base font-bold text-slate-900 dark:text-slate-50"
              >
                Compartir en Instagram
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Genera tarjetas en alta definición (1080 px) o stickers PNG transparentes para tus
                Historias y Posts.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de compartir en Instagram"
            className="rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-[#1A2130] dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Contenido 2 columnas */}
        <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-12">
          {/* Izquierda: Vista previa real del Canvas */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-100 p-5 lg:col-span-6 dark:border-[#1E2534] dark:bg-[#0B0E14]">
            {payload ? (
              <>
                <div
                  className={`relative flex items-center justify-center overflow-hidden rounded-2xl shadow-lg ${
                    theme === 'sticker'
                      ? 'bg-[radial-gradient(#475569_1px,transparent_1px)] [background-size:14px_14px] bg-[#121722]'
                      : ''
                  }`}
                >
                  <canvas
                    ref={canvasRef}
                    data-testid="instagram-preview-canvas"
                    className={`block max-h-[520px] w-auto max-w-full rounded-xl ${
                      format === 'story' ? 'aspect-[9/16]' : 'aspect-[4/5]'
                    }`}
                  />
                </div>
                <p className="mt-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Resolución real: {format === 'story' ? '1080 × 1920 px (Historia 9:16)' : '1080 × 1350 px (Post 4:5)'}
                  {theme === 'sticker' ? ' · Fondo transparente' : ''}
                </p>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Aún no hay sesiones registradas
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                  Registra una sesión o cambia a <strong>Resumen semanal</strong> para generar tu
                  tarjeta de Instagram.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenNewSession();
                  }}
                  className="btn-volt mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
                >
                  <Plus className="h-4 w-4" />
                  Registrar sesión
                </button>
              </div>
            )}
          </div>

          {/* Derecha: Personalización, Copy y Descarga */}
          <div className="flex flex-col space-y-5 lg:col-span-6">
            {/* 1. Qué quieres compartir */}
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                1. Tipo de resumen
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#0B0E14]">
                <button
                  type="button"
                  onClick={() => setMode('weekly')}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    mode === 'weekly'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E2534] dark:text-[#B4F000]'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Resumen semanal
                </button>
                <button
                  type="button"
                  onClick={() => setMode('session')}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    mode === 'session'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E2534] dark:text-[#B4F000]'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Resumen de sesión ({sortedSessions.length})
                </button>
              </div>
            </div>

            {/* 2. Selector de semana o sesión */}
            <div>
              {mode === 'weekly' ? (
                <>
                  <label
                    htmlFor="ig-week-select"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    2. Elige la semana del ciclo (01 Ene – 12 Abr)
                  </label>
                  <select
                    id="ig-week-select"
                    value={activeWeek?.weekStart ?? ''}
                    onChange={(e) => setSelectedWeekStart(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
                  >
                    {macroWeeks.map((w) => (
                      <option key={w.weekStart} value={w.weekStart}>
                        {w.weekLabel} — {w.totalKm.toFixed(1)} km reales / {w.plannedKm ?? 0} km
                        aprox. ({w.sessionsCount} ses.)
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <>
                  <label
                    htmlFor="ig-session-select"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    2. Elige la sesión a compartir
                  </label>
                  <select
                    id="ig-session-select"
                    value={activeSession?.id ?? ''}
                    disabled={sortedSessions.length === 0}
                    onChange={(e) => setSelectedSessionId(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:opacity-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100"
                  >
                    {sortedSessions.length === 0 ? (
                      <option value="">Sin sesiones registradas todavía</option>
                    ) : (
                      sortedSessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {formatShortDate(s.date)} ({s.turn}) · {s.title} ({s.totalDistanceKm} km)
                        </option>
                      ))
                    )}
                  </select>
                </>
              )}
            </div>

            {/* 3. Formato y Estilo Visual */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  3. Formato
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#0B0E14]">
                  <button
                    type="button"
                    onClick={() => setFormat('story')}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      format === 'story'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E2534] dark:text-[#B4F000]'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Historia 9:16
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat('post')}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      format === 'post'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E2534] dark:text-[#B4F000]'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Post 4:5
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  4. Estilo
                </span>
                <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#0B0E14]">
                  {(
                    [
                      ['dark', 'Oscuro'],
                      ['light', 'Claro'],
                      ['sticker', 'Sticker'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTheme(id)}
                      className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
                        theme === id
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E2534] dark:text-[#B4F000]'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 4. Datos opcionales en la tarjeta */}
            <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700 dark:text-slate-300">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={showPhysiology}
                  onChange={(e) => setShowPhysiology(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-[#B4F000]"
                />
                <span>Incluir carga (rTSS / pulso)</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={showCho}
                  onChange={(e) => setShowCho(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-[#B4F000]"
                />
                <span>Incluir nutrición CHO</span>
              </label>
            </div>

            {/* 5. Texto listo para copiar en Instagram */}
            {payload && (
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="ig-caption-box"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Texto sugerido para tu publicación
                  </label>
                  <button
                    type="button"
                    onClick={handleCopyCaption}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:underline dark:text-[#22D3EE]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copiado' : 'Copiar texto'}
                  </button>
                </div>
                <textarea
                  id="ig-caption-box"
                  readOnly
                  rows={4}
                  value={payload.caption}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-300"
                />
              </div>
            )}

            {/* Botones de acción */}
            <div className="mt-auto space-y-2.5 pt-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={!payload}
                  onClick={handleDownloadPng}
                  className="btn-volt inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  Descargar PNG para Instagram
                </button>
                <button
                  type="button"
                  disabled={!payload}
                  onClick={handleNativeShare}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-[#242C3D] dark:bg-[#0B0E14] dark:text-slate-100 dark:hover:bg-[#1A2130]"
                >
                  <Share2 className="h-4 w-4" />
                  Compartir
                </button>
              </div>
              {shareFeedback && (
                <p className="text-xs font-medium text-emerald-700 dark:text-[#34D399]">
                  {shareFeedback}
                </p>
              )}
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Tip: el estilo <strong>Sticker</strong> descarga un PNG sin fondo para pegarlo
                encima de tus propias fotos en Historias de Instagram.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
