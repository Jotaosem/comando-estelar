import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useRegistrarVista } from '../hooks/useRegistrarVista';
import { obtenerProyectosSeed } from '../lib/proyectosData';
import { mapProyecto, type ProyectoView } from '../data/proyectoView';
import { useAuth } from '../auth/AuthProvider';
import { useProyectos } from '../hooks/useProyectos';
import { useProyectoDetalleOperativo } from '../hooks/useProyectoDetalleOperativo';
import { GalaxySearchBar } from '../components/space/GalaxySearchBar';
import { EtapaDetalle } from '../components/EtapaDetalle';
import { MisionesErrorBoundary } from '../components/MisionesErrorBoundary';
import { useNavigationStore } from '../components/space/navigationStore';
import type { UsuarioPrueba } from '../components/DevUserSelector';
import {
  obtenerFuenteProyecto,
  obtenerAreaEjecutora,
  formatearFechaHumana,
  formatearFechaHoraHumana,
  obtenerNumeroEtapaHumano,
  formatearEventoHumano,
  tieneValorReal,
} from '../lib/proyectoFormato';
import {
  ArrowLeft,
  ShieldAlert,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  CheckCircle,
  Lock,
  ExternalLink,
  History,
  AlertTriangle,
  Info,
  Orbit,
  Calendar,
  User,
  Layers,
} from 'lucide-react';

interface DetallePageProps {
  usuarioActual?: UsuarioPrueba;
}

export const DetallePage: React.FC<DetallePageProps> = ({ usuarioActual }) => {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  useRegistrarVista('detalle', id);

  const { isDemo } = useAuth();
  const { data: proyectosCargados, isLoading, error } = useProyectos();
  const proyectos: ProyectoView[] = isDemo
    ? ((proyectosCargados || obtenerProyectosSeed(usuarioActual)) as any[]).map(mapProyecto)
    : (proyectosCargados || []);
  const proyectoBase: ProyectoView | undefined =
    proyectos.find((p) => p.id === id) || (isDemo && id === 'proy-1' ? proyectos[0] : undefined);
  const { data: detalleOperativo } = useProyectoDetalleOperativo(proyectoBase?.id);
  const proyecto: ProyectoView | undefined = React.useMemo(() => {
    if (!proyectoBase) return undefined;
    if (!detalleOperativo) return proyectoBase;
    return {
      ...proyectoBase,
      tareas: detalleOperativo.tareas.length > 0 ? detalleOperativo.tareas : proyectoBase.tareas,
      historial: detalleOperativo.historial.length > 0 ? detalleOperativo.historial : proyectoBase.historial,
    };
  }, [proyectoBase, detalleOperativo]);

  // Sincronización con URL (?etapa=<id>&tarea=<id>)
  const etapaParam = searchParams.get('etapa');
  const tareaParam = searchParams.get('tarea');
  const [mostrarCalculo, setMostrarCalculo] = useState<boolean>(false);
  const detallePanelRef = useRef<HTMLDivElement>(null);
  const seleccionarProyectoStore = useNavigationStore((s) => s.seleccionarProyecto);

  // Scroll inicial arriba al cambiar de proyecto, o al detalle de etapa si viene con ?etapa= / ?tarea=
  useEffect(() => {
    if (etapaParam || tareaParam) {
      const t = setTimeout(() => {
        detallePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
      return () => clearTimeout(t);
    }
    window.scrollTo(0, 0);
  }, [id, etapaParam, tareaParam]);

  const verEnGalaxia = () => {
    if (!proyecto) return;
    seleccionarProyectoStore(proyecto);
    try {
      localStorage.setItem('vista_proyectos', 'galaxia');
    } catch {
      // ignore
    }
    navigate(`/?vista=galaxia&proyecto=${encodeURIComponent(proyecto.id)}`);
  };

  // Determinar etapa seleccionada: etapa de URL o etapa actual por defecto
  const etapaSeleccionada = React.useMemo(() => {
    if (!proyecto) return null;
    if (etapaParam) {
      const encontrada = proyecto.etapas.find((e) => e.id === etapaParam);
      if (encontrada) return encontrada;
    }
    const actual = proyecto.etapas.find((e) => e.estado === 'En curso' || e.estado === 'Bloqueada');
    return actual || proyecto.etapas[0] || null;
  }, [proyecto, etapaParam]);

  const seleccionarEtapa = (etapa: any) => {
    const isFutura = etapa.estado === 'Pendiente' && etapa.nombre !== proyecto?.etapa_actual_nombre;
    if (isFutura) return;

    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('etapa', etapa.id);
    nextParams.delete('tarea');
    setSearchParams(nextParams, { replace: true });

    setTimeout(() => {
      detallePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  if (isLoading) {
    return (
      <div className="panel p-12 text-center max-w-lg mx-auto border border-border my-16 bg-card rounded-3xl text-sm shadow-panel">
        <div className="w-4 h-4 rounded-full bg-terracotta animate-pulse mx-auto mb-4" />
        <h2 className="text-base font-bold text-foreground">Cargando ficha del proyecto...</h2>
      </div>
    );
  }

  if (error) {
    return (
      <div className="panel p-10 text-center max-w-lg mx-auto border border-health-red/30 my-16 bg-card rounded-3xl shadow-panel space-y-4">
        <ShieldAlert className="w-14 h-14 text-health-red mx-auto" />
        <h2 className="text-xl font-bold text-foreground">No fue posible cargar el proyecto</h2>
        <p className="text-sm text-health-red">{(error as any)?.message}</p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-semibold px-5 py-2.5 bg-terracotta hover:opacity-90 text-white rounded-xl transition-all shadow-cta"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver al inicio</span>
        </Link>
      </div>
    );
  }

  if (!proyecto || proyecto.puede_ver_detalle === false) {
    return (
      <div className="panel p-10 text-center max-w-lg mx-auto border border-health-amber/30 my-16 bg-card rounded-3xl shadow-panel space-y-4">
        <ShieldAlert className="w-14 h-14 text-health-amber mx-auto" />
        <h2 className="text-xl font-bold text-foreground tracking-tight">
          Sin acceso al detalle. Pide acceso al administrador
        </h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Tu perfil actual ({usuarioActual?.rol}) no cuenta con permisos para ver el detalle operativo de este proyecto.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-semibold px-5 py-2.5 bg-terracotta hover:opacity-90 text-white rounded-xl transition-all shadow-cta"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver al inicio</span>
        </Link>
      </div>
    );
  }

  const fuente = obtenerFuenteProyecto(proyecto);
  const areaEjecutora = obtenerAreaEjecutora(proyecto);
  const avanceSeguro = Math.min(100, Math.max(0, proyecto.avance_pct || 0));
  const bloqueosAbiertos = (proyecto.bloqueos || []).filter((b: any) => !b.fecha_cierre);

  // Estilo de estado principal
  let badgeEstadoClass = 'bg-surface border-border text-foreground';
  if (proyecto.cancelado) {
    badgeEstadoClass = 'bg-muted border-border text-muted-foreground';
  } else if (proyecto.cerrado) {
    badgeEstadoClass = 'bg-health-green-soft border-health-green/40 text-health-green';
  } else if (proyecto.semaforo === 'rojo') {
    badgeEstadoClass = 'bg-health-red-soft border-health-red/40 text-health-red';
  } else if (proyecto.semaforo === 'amarillo') {
    badgeEstadoClass = 'bg-health-amber-soft border-health-amber/40 text-health-amber';
  } else if (proyecto.semaforo === 'verde') {
    badgeEstadoClass = 'bg-health-green-soft border-health-green/40 text-health-green';
  }

  // Solo mostrar campos de contexto adicional que realmente tienen información
  const objetivoTexto = tieneValorReal(proyecto.objetivo)
    ? proyecto.objetivo
    : tieneValorReal(proyecto.descripcion)
    ? proyecto.descripcion
    : null;

  const camposContextoCortos = [
    { label: 'Prioridad', value: proyecto.prioridad },
    { label: 'Impacto', value: proyecto.impacto },
    { label: 'Alcance', value: proyecto.alcance },
    { label: 'Salud declarada', value: proyecto.salud_declarada },
  ].filter((c) => tieneValorReal(c.value));

  const camposContextoLargos = [
    { label: 'Próximo paso', value: proyecto.proximo_paso, accent: 'text-terracotta-text' },
    { label: 'Decisiones pendientes', value: proyecto.decisiones_pendientes, accent: 'text-health-amber' },
    { label: 'Riesgos y bloqueos declarados', value: proyecto.riesgos_texto, accent: 'text-health-red' },
  ].filter((c) => tieneValorReal(c.value));

  const tieneContextoAdicional =
    Boolean(objetivoTexto) || camposContextoCortos.length > 0 || camposContextoLargos.length > 0;

  const etapasCompletadasCount = proyecto.etapas.filter((e: any) => e.estado === 'Completada').length;
  const atrasoTexto =
    proyecto.atraso_dh !== null
      ? proyecto.atraso_dh > 0
        ? `+${proyecto.atraso_dh} días hábiles de atraso`
        : proyecto.atraso_dh < 0
        ? `${Math.abs(proyecto.atraso_dh)} días hábiles adelantado`
        : 'Al día'
      : 'Sin fecha comprometida';

  const etapaSeleccionadaIdx = etapaSeleccionada
    ? proyecto.etapas.findIndex((e) => e.id === etapaSeleccionada.id)
    : -1;

  return (
    <MisionesErrorBoundary fallbackTitle="Error al cargar el detalle del proyecto">
      <div className="w-full space-y-6 pb-24 text-foreground font-sans">
        {/* 1. BARRA SUPERIOR DE NAVEGACIÓN Y BÚSQUEDA */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 sm:gap-4 pb-4 border-b border-border">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Link
              to={`/?proyecto=${encodeURIComponent(proyecto.id)}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface border border-border hover:bg-muted text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver a misiones</span>
            </Link>
            <button
              type="button"
              data-ver-en-galaxia="true"
              onClick={verEnGalaxia}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-card border border-terracotta/60 hover:border-terracotta text-sm font-semibold text-terracotta-text hover:bg-terracotta/10 transition-colors cursor-pointer shadow-sm"
              title="Ver este proyecto en la vista Galaxia 3D"
            >
              <Orbit className="w-4 h-4 text-terracotta" />
              <span>Ver en Galaxia</span>
            </button>
          </div>

          <div className="w-full lg:w-80">
            <GalaxySearchBar
              proyectos={proyectos}
              onSelectProyecto={(p) => navigate(`/proyectos/${p.id}`)}
              placeholder="Buscar otro proyecto…"
            />
          </div>
        </div>

        {/* 2. CABECERA EJECUTIVA (LECTURA EN 5 SEGUNDOS) */}
        <section className="panel p-5 sm:p-7 bg-card border border-border shadow-panel space-y-5">
          {/* Línea de contexto sobria + acción externa */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className={`px-3 py-1 rounded-full border text-xs font-semibold uppercase tracking-wide ${badgeEstadoClass}`}>
                {proyecto.estado_display}
              </span>
              <span className="px-3 py-1 rounded-full border border-border bg-surface text-xs font-semibold text-foreground">
                {proyecto.etapa_actual_nombre || proyecto.fase_macro}
              </span>
              <span className="text-border-strong hidden sm:inline">·</span>
              <span className="text-sm">
                Área <strong className="text-foreground font-semibold">{proyecto.area_nombre}</strong>
              </span>
              {areaEjecutora !== proyecto.area_nombre && (
                <>
                  <span className="text-border-strong">·</span>
                  <span className="text-sm">
                    Ejecuta <strong className="text-foreground font-semibold">{areaEjecutora}</strong>
                  </span>
                </>
              )}
              {proyecto.codigo && (
                <>
                  <span className="text-border-strong">·</span>
                  <span className="font-mono text-xs text-muted-foreground">{proyecto.codigo}</span>
                </>
              )}
            </div>

            {proyecto.url_origen && (
              <a
                href={proyecto.url_origen}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-terracotta hover:opacity-90 text-white text-sm font-semibold transition-all shadow-cta shrink-0"
              >
                <span>{fuente.etiquetaLink}</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>

          {/* Título + Motivo principal */}
          <div className="space-y-2">
            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-foreground leading-tight">
              {proyecto.nombre}
            </h1>
            {proyecto.motivos_semaforo && proyecto.motivos_semaforo.length > 0 && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Info className="w-4 h-4 text-terracotta shrink-0" />
                <span>{proyecto.motivos_semaforo.join(' · ')}</span>
              </p>
            )}
          </div>

          {/* Barra de avance visual */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Progreso general</span>
              <span className="font-mono font-semibold text-foreground">{avanceSeguro}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${avanceSeguro}%`, backgroundColor: 'var(--viz-average)' }}
              />
            </div>
          </div>

          {/* 4 KPIs ejecutivos claros y bien espaciados */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-1">
            <div className="p-4 rounded-2xl bg-surface border border-border space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Layers className="w-3.5 h-3.5 text-terracotta" />
                <span>Avance y etapas</span>
              </div>
              <div className="font-mono text-2xl font-bold text-foreground">{avanceSeguro}%</div>
              <div className="text-xs text-muted-foreground">
                {proyecto.etapas.length > 0
                  ? `${etapasCompletadasCount} de ${proyecto.etapas.length} etapas completadas`
                  : `Fase ${proyecto.fase_macro}`}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-surface border border-border space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Calendar className="w-3.5 h-3.5 text-terracotta" />
                <span>Fecha estimada</span>
              </div>
              <div className="font-mono text-xl font-bold text-foreground">
                {formatearFechaHumana(proyecto.fecha_estimada || proyecto.fecha_reproyectada)}
              </div>
              <div
                className={`text-xs font-medium ${
                  (proyecto.atraso_dh ?? 0) > 0
                    ? 'text-health-red'
                    : (proyecto.atraso_dh ?? 0) < 0
                    ? 'text-health-green'
                    : 'text-muted-foreground'
                }`}
              >
                {atrasoTexto}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-surface border border-border space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                <span>Fecha comprometida</span>
              </div>
              <div className="font-mono text-xl font-bold text-foreground">
                {formatearFechaHumana(proyecto.fecha_comprometida)}
              </div>
              <div className="text-xs text-muted-foreground">
                Fuente: {fuente.nombre}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-surface border border-border space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <User className="w-3.5 h-3.5 text-terracotta" />
                <span>Responsable</span>
              </div>
              <div className="text-base font-bold text-foreground truncate" title={proyecto.responsable_nombre}>
                {proyecto.responsable_nombre || 'Sin asignar'}
              </div>
              <div className="text-xs text-muted-foreground">
                Actualizado {formatearFechaHumana(proyecto.ultima_actualizacion, 'recientemente')}
              </div>
            </div>
          </div>

          {/* Alerta de datos incompletos si corresponde */}
          {proyecto.alertas_gobierno && proyecto.alertas_gobierno.length > 0 && (
            <div className="p-3.5 rounded-xl bg-health-amber-soft border border-health-amber/30 text-health-amber flex items-center gap-2.5 text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Datos incompletos en {fuente.nombre}: {proyecto.alertas_gobierno.join(' · ')}</span>
            </div>
          )}
        </section>

        {/* 3. BLOQUEOS ACTIVOS (ARRIBA SI EXISTEN, MÁXIMA VISIBILIDAD) */}
        {bloqueosAbiertos.length > 0 && (
          <section className="panel p-5 sm:p-6 bg-health-red-soft/40 border border-health-red/40 shadow-panel space-y-3">
            <div className="flex items-center gap-2 text-health-red">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h2 className="text-base sm:text-lg font-bold tracking-tight">
                Bloqueos activos ({bloqueosAbiertos.length})
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {bloqueosAbiertos.map((b: any, idx: number) => (
                <div
                  key={b.id || idx}
                  className="p-4 rounded-2xl bg-card border border-health-red/30 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-health-red">{b.motivo || 'Dependencia'}</span>
                    <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-health-red-soft text-health-red border border-health-red/30">
                      Destraba: {b.area_destraba || 'Por definir'}
                    </span>
                  </div>
                  {b.descripcion && <p className="text-sm text-foreground leading-relaxed">{b.descripcion}</p>}
                  <div className="text-xs text-muted-foreground font-mono">
                    Abierto desde {formatearFechaHumana(b.fecha_apertura, 'sin fecha')} · impacto +5 dh
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 4. AVANCE POR ETAPAS (STEPPER LIMPIO CON NUMERACIÓN 1..N) */}
        <section className="panel p-5 sm:p-6 bg-card border border-border shadow-panel space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg sm:text-xl font-bold text-foreground tracking-tight">
              Avance por etapas
            </h2>
            <span className="text-xs sm:text-sm text-muted-foreground">
              Selecciona una etapa para revisar sus fechas y tareas
            </span>
          </div>

          {proyecto.etapas.length === 0 ? (
            <div className="p-5 rounded-2xl bg-surface text-center text-sm text-muted-foreground border border-border">
              Este proyecto no tiene etapas desglosadas en {fuente.nombre}.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
              {proyecto.etapas.map((etapa, idx) => {
                const isSelected = etapaSeleccionada?.id === etapa.id;
                const isFutura = etapa.estado === 'Pendiente' && etapa.nombre !== proyecto.etapa_actual_nombre;
                const isCompletada = etapa.estado === 'Completada';
                const isBloqueada = etapa.estado === 'Bloqueada';
                const numHumano = obtenerNumeroEtapaHumano(etapa, proyecto.etapas, idx);

                return (
                  <button
                    key={etapa.id}
                    type="button"
                    onClick={() => seleccionarEtapa(etapa)}
                    disabled={isFutura}
                    title={
                      isFutura
                        ? `Etapa pendiente · inicio estimado ${formatearFechaHumana(etapa.inicio_plan)}`
                        : `${numHumano}. ${etapa.nombre} (${etapa.estado})`
                    }
                    className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2 ${
                      isFutura
                        ? 'opacity-50 cursor-not-allowed bg-surface border-border'
                        : isSelected
                        ? 'bg-card border-2 border-terracotta ring-2 ring-terracotta/25 shadow-sm cursor-pointer'
                        : 'bg-surface hover:bg-muted border-border cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-muted-foreground font-semibold">Etapa {numHumano}</span>
                      {isFutura ? (
                        <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                      ) : isCompletada ? (
                        <CheckCircle className="w-4 h-4 text-health-green" />
                      ) : isBloqueada ? (
                        <ShieldAlert className="w-4 h-4 text-health-red" />
                      ) : (
                        <span className="w-2.5 h-2.5 rounded-full bg-terracotta animate-pulse" />
                      )}
                    </div>
                    <div>
                      <div className="font-semibold text-sm text-foreground leading-snug line-clamp-2">
                        {etapa.nombre}
                      </div>
                      <div className="text-xs text-muted-foreground mt-1">
                        {isFutura ? `Est. ${formatearFechaHumana(etapa.inicio_plan, '—')}` : etapa.estado}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 5. DETALLE Y TAREAS DE LA ETAPA SELECCIONADA */}
        {etapaSeleccionada && (
          <div ref={detallePanelRef}>
            <EtapaDetalle
              etapa={etapaSeleccionada}
              etapaIndex={etapaSeleccionadaIdx >= 0 ? etapaSeleccionadaIdx : 0}
              proyecto={proyecto}
              tareaDestacadaId={tareaParam}
            />
          </div>
        )}

        {/* 6. CONTEXTO ADICIONAL (SOLO SI HAY DATOS REALES EN LA FUENTE) */}
        {tieneContextoAdicional && (
          <section className="panel p-5 sm:p-6 bg-card border border-border shadow-panel space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-foreground tracking-tight">
                Contexto del proyecto
              </h2>
              <span className="text-xs text-muted-foreground">Fuente: {fuente.nombre}</span>
            </div>

            {objetivoTexto && (
              <div className="p-4 rounded-2xl bg-surface border border-border space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block">
                  Objetivo / Descripción
                </span>
                <p className="text-sm sm:text-base text-foreground leading-relaxed">{objetivoTexto}</p>
              </div>
            )}

            {camposContextoCortos.length > 0 && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {camposContextoCortos.map((campo) => (
                  <div key={campo.label} className="p-3.5 rounded-2xl bg-surface border border-border space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block">
                      {campo.label}
                    </span>
                    <div className="text-sm font-semibold text-foreground">{String(campo.value)}</div>
                  </div>
                ))}
              </div>
            )}

            {camposContextoLargos.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {camposContextoLargos.map((campo) => (
                  <div key={campo.label} className="p-4 rounded-2xl bg-surface border border-border space-y-1">
                    <span className={`text-xs font-semibold uppercase tracking-wide block ${campo.accent}`}>
                      {campo.label}
                    </span>
                    <p className="text-sm text-foreground leading-relaxed">{String(campo.value)}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 7. CÓMO SE CALCULÓ LA FECHA ESTIMADA (DESPLEGABLE EN LENGUAJE CLARO) */}
        <section className="panel p-5 bg-card border border-border shadow-panel">
          <button
            type="button"
            onClick={() => setMostrarCalculo(!mostrarCalculo)}
            className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <HelpCircle className="w-5 h-5 text-terracotta shrink-0" />
              <span className="font-bold text-base text-foreground">
                ¿Cómo se calculó la fecha estimada?
              </span>
            </div>
            {mostrarCalculo ? (
              <ChevronUp className="w-5 h-5 text-muted-foreground shrink-0" />
            ) : (
              <ChevronDown className="w-5 h-5 text-muted-foreground shrink-0" />
            )}
          </button>

          {mostrarCalculo && (
            <div className="mt-4 pt-4 border-t border-border text-sm text-muted-foreground space-y-4">
              <p className="leading-relaxed">
                Partimos del siguiente día hábil oficial en Chile, sumamos los días hábiles pendientes de cada etapa activa o futura y agregamos 5 días hábiles por cada bloqueo abierto.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-foreground">
                <div className="p-3.5 rounded-xl bg-surface border border-border">
                  <span className="text-xs text-muted-foreground block">Fecha base</span>
                  <strong className="font-mono text-base">{formatearFechaHumana(proyecto.desglose?.base, 'Hoy')}</strong>
                </div>
                <div className="p-3.5 rounded-xl bg-surface border border-border">
                  <span className="text-xs text-muted-foreground block">Días restantes de etapas</span>
                  <strong className="font-mono text-base">
                    +{proyecto.desglose?.etapas?.reduce((a: number, e: any) => a + (e.dias || 0), 0) ?? 0} dh
                  </strong>
                </div>
                <div className="p-3.5 rounded-xl bg-surface border border-border">
                  <span className="text-xs text-muted-foreground block">Impacto por bloqueos</span>
                  <strong className="font-mono text-base text-health-red">
                    +{bloqueosAbiertos.length * 5} dh
                  </strong>
                </div>
                <div className="p-3.5 rounded-xl bg-surface border border-border">
                  <span className="text-xs text-muted-foreground block">Fecha estimada final</span>
                  <strong className="font-mono text-base text-health-green">
                    {formatearFechaHumana(proyecto.fecha_estimada || proyecto.fecha_reproyectada)}
                  </strong>
                </div>
              </div>

              {Array.isArray(proyecto.desglose?.etapas) && proyecto.desglose.etapas.length > 0 && (
                <div className="p-3.5 rounded-xl bg-surface border border-border space-y-1.5">
                  <span className="text-xs font-semibold text-foreground block">Desglose por etapa</span>
                  <div className="flex flex-wrap gap-2">
                    {proyecto.desglose.etapas
                      .filter((et: any) => (et.dias || 0) > 0)
                      .map((et: any, i: number) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-card border border-border text-xs text-foreground"
                        >
                          <span>{et.nombre}</span>
                          <strong className="font-mono text-terracotta-text">+{et.dias} dh</strong>
                        </span>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 8. HISTORIAL DE CAMBIOS (LEGIBLE, SIN JERGA DE BASE DE DATOS) */}
        <section className="panel p-5 sm:p-6 bg-card border border-border shadow-panel space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 className="text-lg font-bold text-foreground tracking-tight flex items-center gap-2">
              <History className="w-5 h-5 text-terracotta" />
              <span>Historial de cambios</span>
            </h2>
            <span className="text-xs sm:text-sm text-muted-foreground">
              {proyecto.historial.length}{' '}
              {proyecto.historial.length === 1 ? 'evento registrado' : 'eventos registrados'}
            </span>
          </div>

          {proyecto.historial.length === 0 ? (
            <div className="p-4 rounded-xl bg-surface text-center text-sm text-muted-foreground border border-border">
              Sin cambios recientes registrados desde {fuente.nombre}.
            </div>
          ) : (
            <div className="space-y-2.5">
              {proyecto.historial.map((ev: any, idx: number) => {
                const fecha = ev.detectado_en || ev.notion_editado_en || ev.fecha;
                const fechaFmt = formatearFechaHoraHumana(fecha);
                const infoEv = formatearEventoHumano(ev, fuente.nombre);

                return (
                  <div
                    key={ev.id || idx}
                    className={`p-3.5 rounded-xl border text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      infoEv.esRetroceso
                        ? 'bg-health-red-soft border-health-red/40 text-health-red'
                        : 'bg-surface border-border text-foreground'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                      <span
                        className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                          infoEv.esRetroceso
                            ? 'bg-card border-health-red/40 text-health-red'
                            : 'bg-card border-border text-muted-foreground'
                        }`}
                      >
                        {infoEv.etiquetaTipo}
                      </span>
                      <p className="text-sm text-foreground leading-snug">{infoEv.texto}</p>
                    </div>

                    <span className="font-mono text-xs text-muted-foreground shrink-0 sm:text-right">
                      {fechaFmt}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </MisionesErrorBoundary>
  );
};
