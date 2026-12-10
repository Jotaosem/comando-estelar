import React, { useRef, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User,
  ShieldAlert,
  CheckCircle2,
  Clock,
  PlayCircle,
  AlertCircle,
  History,
  X,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  FileText,
  AlertTriangle,
} from 'lucide-react';
import { LaikaIcon } from './LaikaIcon';
import { useNavigationStore } from './space/navigationStore';
import {
  normalizarEstadoTarea,
  formatearFechaHumana,
  obtenerNumeroEtapaHumano,
  obtenerFuenteProyecto,
} from '../lib/proyectoFormato';

interface EtapaDetalleProps {
  etapa: any;
  etapaIndex?: number;
  proyecto: any;
  onClose?: () => void;
  isModal?: boolean;
  tareaDestacadaId?: string | null;
}

function esFechaVencida(fechaIso?: string | null): boolean {
  if (!fechaIso || !/^\d{4}-\d{2}-\d{2}/.test(fechaIso)) return false;
  const hoyIso = new Date().toISOString().slice(0, 10);
  return fechaIso.slice(0, 10) < hoyIso;
}

export const EtapaDetalle: React.FC<EtapaDetalleProps> = ({
  etapa,
  etapaIndex = 0,
  proyecto,
  onClose,
  isModal = false,
  tareaDestacadaId = null,
}) => {
  const navigate = useNavigate();
  const [etapaExpandidaId, setEtapaExpandidaId] = useState<string | null>(null);
  const etapaKey = etapa?.id ?? '__default__';

  const containerRef = useRef<HTMLDivElement>(null);
  const tareasSectionRef = useRef<HTMLDivElement>(null);
  const { abrirChatConProyecto, seleccionarProyecto } = useNavigationStore();

  useEffect(() => {
    if (containerRef.current && isModal) {
      containerRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [etapa?.id, isModal]);

  if (!etapa) return null;

  const fuente = obtenerFuenteProyecto(proyecto);
  const totalEtapas = proyecto.etapas?.length || 1;
  const numeroHumano = obtenerNumeroEtapaHumano(etapa, proyecto.etapas || [], etapaIndex);

  const bloqueosDeEtapa = (proyecto.bloqueos || []).filter(
    (b: any) => b.etapa_id === etapa.id || (!b.etapa_id && etapa.estado === 'Bloqueada')
  );

  const tareasDeEtapa = (proyecto.tareas || []).filter(
    (t: any) => !t.etapa_id || t.etapa_id === etapa.id
  );

  // Normalizar estado de tareas (WWP Gestor envía FINALIZADA / EN_CURSO / PENDIENTE en mayúsculas)
  const tareasEnriquecidas = tareasDeEtapa
    .map((t: any) => ({
      ...t,
      estadoInfo: normalizarEstadoTarea(t.estado),
    }))
    .sort((a: any, b: any) => a.estadoInfo.prioridad - b.estadoInfo.prioridad);

  const totalTareas = tareasEnriquecidas.length;
  const completadasTareas = tareasEnriquecidas.filter(
    (t: any) => t.estadoInfo.canonico === 'Completada'
  ).length;
  const pendientesTareas = totalTareas - completadasTareas;

  const tareaDestacadaIndex = tareaDestacadaId
    ? tareasEnriquecidas.findIndex((t: any) => String(t.id) === String(tareaDestacadaId))
    : -1;
  const mostrarTodasTareas =
    etapaExpandidaId === etapaKey ||
    (etapaExpandidaId !== `__collapsed__:${etapaKey}` && tareaDestacadaIndex >= 6);
  const tareasVisibles = mostrarTodasTareas ? tareasEnriquecidas : tareasEnriquecidas.slice(0, 6);

  const abrirFichaProyecto = (tareaId?: string) => {
    if (!proyecto?.id) return;
    seleccionarProyecto(proyecto);
    const params = new URLSearchParams();
    if (etapa?.id) params.set('etapa', String(etapa.id));
    if (tareaId) params.set('tarea', String(tareaId));
    const qs = params.toString();
    navigate(`/proyectos/${proyecto.id}${qs ? `?${qs}` : ''}`);
  };

  const toggleMostrarTodasTareas = () => {
    if (mostrarTodasTareas) {
      setEtapaExpandidaId(`__collapsed__:${etapaKey}`);
      setTimeout(() => {
        tareasSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 40);
    } else {
      setEtapaExpandidaId(etapaKey);
    }
  };

  const eventosDeEtapa = (proyecto.eventos_recientes || []).filter(
    (e: any) => !e.etapa_id || e.etapa_id === etapa.id
  );

  const isBloqueada = etapa.estado === 'Bloqueada' || bloqueosDeEtapa.length > 0;
  const isCompletada = etapa.estado === 'Completada';
  const isEnCurso = etapa.estado === 'En curso';
  const finPlanVencido = !isCompletada && esFechaVencida(etapa.fin_plan);
  const proyectoConAtraso = !isCompletada && (proyecto.atraso_dh ?? 0) > 0;

  let statusBadge = {
    bg: 'bg-taupe-soft',
    text: 'text-taupe',
    border: 'border-taupe/40',
    label: etapa.estado,
  };

  if (isBloqueada) {
    statusBadge = {
      bg: 'bg-health-red-soft',
      text: 'text-health-red',
      border: 'border-health-red/40',
      label: 'Bloqueada',
    };
  } else if (isCompletada) {
    statusBadge = {
      bg: 'bg-health-green-soft',
      text: 'text-health-green',
      border: 'border-health-green/40',
      label: 'Completada',
    };
  } else if (isEnCurso) {
    statusBadge = {
      bg: 'bg-terracotta/15',
      text: 'text-terracotta-text',
      border: 'border-terracotta/40',
      label: 'En curso',
    };
  }

  let fraseResumen = `Etapa en estado ${etapa.estado}`;
  let alertaResumen: 'rojo' | 'amarillo' | 'verde' | 'neutro' = 'neutro';

  if (bloqueosDeEtapa.length > 0) {
    const bloq = bloqueosDeEtapa[0];
    fraseResumen = `Bloqueada por ${bloq.motivo || 'dependencia'} (destraba: ${bloq.area_destraba || 'por definir'})`;
    alertaResumen = 'rojo';
  } else if (isCompletada) {
    fraseResumen = etapa.fin_real
      ? `Etapa completada el ${formatearFechaHumana(etapa.fin_real)}`
      : 'Etapa completada';
    alertaResumen = 'verde';
  } else if (etapa.reabiertaEn) {
    fraseResumen = `Etapa reabierta el ${formatearFechaHumana(etapa.reabiertaEn)}`;
    alertaResumen = 'amarillo';
  } else if (isEnCurso && finPlanVencido) {
    fraseResumen = `En curso con fecha planificada vencida (${formatearFechaHumana(etapa.fin_plan)})`;
    alertaResumen = 'amarillo';
  } else if (isEnCurso && proyectoConAtraso) {
    fraseResumen = `En curso · proyecto con atraso proyectado de +${proyecto.atraso_dh} días hábiles`;
    alertaResumen = 'amarillo';
  } else if (isEnCurso) {
    fraseResumen = 'En curso dentro del plazo planificado';
    alertaResumen = 'neutro';
  }

  const responsableEtapa =
    (etapa.responsable_nombre && etapa.responsable_nombre !== 'Sin asignar'
      ? etapa.responsable_nombre
      : null) ||
    proyecto.responsable_nombre ||
    proyecto.responsable_comunicar_nombre ||
    null;

  return (
    <div
      ref={containerRef}
      className={`bg-card text-foreground border border-border rounded-3xl shadow-panel space-y-5 transition-all font-sans ${
        isModal ? 'p-4 sm:p-5' : 'p-5 sm:p-6 w-full'
      }`}
    >
      {/* Cabecera de Etapa */}
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-border">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
            <span className="font-mono font-semibold uppercase">
              Etapa {numeroHumano} de {totalEtapas}
            </span>
            <span>·</span>
            <span
              className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${statusBadge.bg} ${statusBadge.border} ${statusBadge.text}`}
            >
              {statusBadge.label}
            </span>
            {etapa.reabiertaEn && (
              <span className="px-2.5 py-0.5 rounded-full bg-health-amber-soft border border-health-amber/40 text-health-amber text-xs font-semibold">
                Reabierta {formatearFechaHumana(etapa.reabiertaEn)}
              </span>
            )}
          </div>
          <h3 className={`font-display font-bold tracking-tight text-foreground ${isModal ? 'text-lg' : 'text-xl sm:text-2xl'}`}>
            {numeroHumano}. {etapa.nombre}
          </h3>
          {responsableEtapa && (
            <p className="text-xs sm:text-sm text-muted-foreground flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-terracotta shrink-0" />
              <span>
                Responsable: <strong className="text-foreground font-semibold">{responsableEtapa}</strong>
              </span>
            </p>
          )}
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-surface hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            title="Cerrar detalle"
            aria-label="Cerrar detalle de etapa"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Frase Resumen honesta según estado real */}
      <div
        className={`p-3.5 rounded-2xl text-xs sm:text-sm font-medium flex items-center gap-2.5 border ${
          alertaResumen === 'rojo'
            ? 'bg-health-red-soft border-health-red/30 text-health-red'
            : alertaResumen === 'amarillo'
            ? 'bg-health-amber-soft border-health-amber/30 text-health-amber'
            : alertaResumen === 'verde'
            ? 'bg-health-green-soft border-health-green/30 text-health-green'
            : 'bg-surface border-border text-foreground'
        }`}
      >
        {alertaResumen === 'rojo' ? (
          <ShieldAlert className="w-4 h-4 shrink-0" />
        ) : alertaResumen === 'amarillo' ? (
          <AlertTriangle className="w-4 h-4 shrink-0" />
        ) : (
          <CheckCircle2 className="w-4 h-4 shrink-0" />
        )}
        <span>{fraseResumen}</span>
      </div>

      {/* Fechas Plan vs Real */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div className="bg-surface p-3.5 rounded-2xl border border-border">
          <span className="text-xs text-muted-foreground block mb-1">Inicio planificado / real</span>
          <span className="font-mono font-semibold text-foreground">
            {formatearFechaHumana(etapa.inicio_plan, '—')} {' / '}
            <strong className="text-terracotta-text">
              {etapa.inicio_real ? formatearFechaHumana(etapa.inicio_real) : 'Por iniciar'}
            </strong>
          </span>
        </div>
        <div className="bg-surface p-3.5 rounded-2xl border border-border">
          <span className="text-xs text-muted-foreground block mb-1">Término planificado / real</span>
          <span className="font-mono font-semibold text-foreground">
            {formatearFechaHumana(etapa.fin_plan, '—')} {' / '}
            <strong className={etapa.fin_real ? 'text-health-green' : 'text-muted-foreground'}>
              {etapa.fin_real ? formatearFechaHumana(etapa.fin_real) : 'En espera'}
            </strong>
          </span>
        </div>
      </div>

      {/* Bloqueos de la Etapa */}
      {bloqueosDeEtapa.length > 0 && (
        <div className="space-y-2.5">
          <div className="text-xs uppercase tracking-wider font-bold text-health-red flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4" />
            <span>Bloqueos de esta etapa ({bloqueosDeEtapa.length})</span>
          </div>
          <div className="space-y-2">
            {bloqueosDeEtapa.map((b: any, bIdx: number) => {
              const bCerrado = !!b.fecha_cierre;
              return (
                <div
                  key={b.id || bIdx}
                  className={`p-3.5 rounded-2xl border text-sm space-y-1.5 ${
                    bCerrado
                      ? 'bg-surface border-border text-muted-foreground'
                      : 'bg-health-red-soft border-health-red/40 text-health-red'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span>{b.motivo || 'Dependencia'}</span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full border border-current">
                      {bCerrado ? 'Resuelto' : `Destraba: ${b.area_destraba || 'Por definir'}`}
                    </span>
                  </div>
                  <p className="text-sm text-foreground">{b.descripcion}</p>
                  <div className="font-mono text-xs text-muted-foreground">
                    Apertura: {formatearFechaHumana(b.fecha_apertura, '—')}{' '}
                    {b.fecha_cierre ? `· Cierre: ${formatearFechaHumana(b.fecha_cierre)}` : '· +5 dh en proyección'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tareas de la Etapa (con estados normalizados y conteo real) */}
      <div ref={tareasSectionRef} className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-terracotta shrink-0" />
            <h4 className="text-sm font-bold text-foreground truncate">
              Tareas{' '}
              <span className="font-normal text-muted-foreground">
                · {pendientesTareas} pendientes · {completadasTareas} completadas (de {totalTareas})
              </span>
            </h4>
          </div>
          {totalTareas > 6 && (
            <button
              type="button"
              onClick={toggleMostrarTodasTareas}
              className="text-xs text-terracotta-text hover:underline font-semibold shrink-0 cursor-pointer"
            >
              {mostrarTodasTareas ? 'Encoger' : `Ver ${totalTareas}`}
            </button>
          )}
        </div>

        {proyecto.nivel_detalle === 'N1' ? (
          <div className="p-4 rounded-2xl bg-surface text-muted-foreground text-sm border border-border">
            Detalle de tareas por etapa no disponible en {fuente.nombre}.
          </div>
        ) : totalTareas === 0 ? (
          <div className="p-4 rounded-2xl bg-surface text-muted-foreground text-sm border border-border">
            Sin tareas registradas en esta etapa.
          </div>
        ) : (
          <div className="space-y-2">
            {tareasVisibles.map((t: any) => {
              const canonico = t.estadoInfo.canonico;
              const isTaskCompletada = canonico === 'Completada';
              const isTaskBloqueada = canonico === 'Bloqueada';
              const isTaskEnCurso = canonico === 'En curso';
              const isDestacada =
                tareaDestacadaId !== null && String(t.id) === String(tareaDestacadaId);

              const icono = isTaskBloqueada ? (
                <AlertCircle className="w-4 h-4 text-health-red shrink-0 mt-0.5" />
              ) : isTaskEnCurso ? (
                <PlayCircle className="w-4 h-4 text-terracotta shrink-0 mt-0.5" />
              ) : isTaskCompletada ? (
                <CheckCircle2 className="w-4 h-4 text-health-green shrink-0 mt-0.5" />
              ) : (
                <Clock className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
              );

              const chipColor = isTaskBloqueada
                ? 'bg-health-red-soft text-health-red border-health-red/30'
                : isTaskEnCurso
                ? 'bg-terracotta/15 text-terracotta-text border-terracotta/30'
                : isTaskCompletada
                ? 'bg-health-green-soft text-health-green border-health-green/30'
                : 'bg-muted text-muted-foreground border-border';

              return (
                <div
                  key={t.id}
                  data-task-item="true"
                  role={isModal ? 'button' : undefined}
                  tabIndex={isModal ? 0 : undefined}
                  onClick={isModal ? () => abrirFichaProyecto(t.id) : undefined}
                  onKeyDown={
                    isModal
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            abrirFichaProyecto(t.id);
                          }
                        }
                      : undefined
                  }
                  title={isModal ? 'Abrir tarea en ficha completa del proyecto' : t.nombre}
                  className={`p-3 rounded-2xl border transition-all flex items-start gap-3 ${
                    isDestacada
                      ? 'border-terracotta ring-2 ring-terracotta/30 bg-terracotta/10'
                      : 'border-border bg-surface'
                  } ${
                    isModal ? 'cursor-pointer hover:border-terracotta/60 hover:bg-muted/50 group' : ''
                  } ${isTaskCompletada && !isDestacada ? 'opacity-80' : ''}`}
                >
                  {icono}
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-medium leading-snug line-clamp-2 ${
                        isTaskCompletada
                          ? 'text-muted-foreground line-through decoration-muted-foreground/50'
                          : 'text-foreground'
                      } ${isModal ? 'group-hover:text-terracotta-text transition-colors' : ''}`}
                    >
                      {t.nombre}
                    </div>
                    <div className="flex items-center gap-2 mt-1.5 text-xs text-muted-foreground flex-wrap">
                      <span className="truncate max-w-[200px]">
                        {t.responsable_nombre || 'Sin asignar'}
                      </span>
                      <span>·</span>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${chipColor}`}>
                        {t.estadoInfo.etiqueta}
                      </span>
                    </div>
                  </div>
                  {isModal && (
                    <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-terracotta shrink-0 mt-1 transition-colors" />
                  )}
                </div>
              );
            })}

            {totalTareas > 6 && (
              <button
                type="button"
                data-toggle-tareas="true"
                onClick={toggleMostrarTodasTareas}
                className="w-full py-2.5 px-4 rounded-xl border border-border bg-surface hover:bg-muted hover:border-terracotta/50 text-xs sm:text-sm font-semibold text-foreground flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {mostrarTodasTareas ? (
                  <>
                    <span>Mostrar menos tareas (ver 6 de {totalTareas})</span>
                    <ChevronUp className="w-4 h-4 text-terracotta" />
                  </>
                ) : (
                  <>
                    <span>Ver todas las tareas ({totalTareas})</span>
                    <ChevronDown className="w-4 h-4 text-terracotta" />
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Historial de la Etapa */}
      {eventosDeEtapa.length > 0 && (
        <div className="space-y-2 border-t border-border pt-4">
          <div className="text-xs uppercase tracking-wider font-bold text-muted-foreground flex items-center gap-1.5">
            <History className="w-4 h-4 text-terracotta" />
            <span>Historial de la etapa ({eventosDeEtapa.length})</span>
          </div>
          <div className="space-y-1.5">
            {eventosDeEtapa.map((ev: any, evIdx: number) => (
              <div
                key={ev.id || evIdx}
                className="text-xs sm:text-sm p-2.5 rounded-xl bg-surface border border-border flex items-center justify-between gap-2 text-muted-foreground"
              >
                <span className="text-foreground">{ev.descripcion || `Actualización en etapa`}</span>
                <span className="font-mono text-xs shrink-0">{ev.fecha || 'Reciente'}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Acciones: Ver ficha completa del proyecto + Consultar a LAIKA */}
      <div className="pt-3 border-t border-border flex flex-col sm:flex-row gap-2">
        {isModal && (
          <button
            type="button"
            onClick={() => abrirFichaProyecto()}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-terracotta hover:opacity-90 text-white font-sans text-xs sm:text-sm font-semibold transition-all shadow-cta cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Ver ficha completa</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => abrirChatConProyecto(proyecto.id)}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-surface hover:bg-muted border border-border text-foreground font-sans text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
        >
          <LaikaIcon className="w-4 h-4 text-terracotta" />
          <span>Consultar a LAIKA sobre esta etapa</span>
        </button>
      </div>
    </div>
  );
};
