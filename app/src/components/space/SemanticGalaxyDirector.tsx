import React, { useState, useEffect, useMemo, Suspense, lazy, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronRight,
  ArrowLeft,
  PauseCircle,
  Info,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import type { ProyectoView } from '../../data/proyectoView';
import { obtenerSectorSystems, calcularPosicionPlaneta, calcularGalaxiaBox, type SectorSystem } from './galaxyData';
import { PlanetHUDCard } from './PlanetHUDCard';
import { StageGlassPanel } from './StageGlassPanel';
import { GalaxyMinimap } from './GalaxyMinimap';
import { StageScreenTooltip, type StageTooltipData } from './StageScreenTooltip';
import { useNavigationStore } from './navigationStore';
import { useHideLabelsUnderHud } from '../../hooks/useHideLabelsUnderHud';
import { useProyectoDetalleOperativo } from '../../hooks/useProyectoDetalleOperativo';
import type { CameraViewportState, PanToRequest } from './Galaxy25DControls';
import { Z_LAYERS } from '../../constants/zLayers';
import { LaikaIcon } from '../LaikaIcon';
import { obtenerFuenteProyecto } from '../../lib/proyectoFormato';

const GalaxyCanvas3D = lazy(() => import('./GalaxyCanvas3D'));

interface SemanticGalaxyDirectorProps {
  proyectos: ProyectoView[];
  matchingIds?: Set<string> | null;
}

export const SemanticGalaxyDirector: React.FC<SemanticGalaxyDirectorProps> = ({
  proyectos,
  matchingIds = null,
}) => {
  const {
    nivel,
    proyecto: selectedProyecto,
    etapa: selectedEtapa,
    irAGalaxia,
    seleccionarProyecto,
    seleccionarEtapa,
    volverUnNivel,
    centrarTrigger,
    resetInicioTrigger,
  } = useNavigationStore();

  const navigate = useNavigate();
  const [, setSearchParams] = useSearchParams();
  const abrirChatConProyecto = useNavigationStore((s) => s.abrirChatConProyecto);
  const lastResetInicioRef = useRef<number>(resetInicioTrigger);

  const limpiarProyectoDeUrl = useCallback(() => {
    setSearchParams(
      (prev) => {
        if (!prev.has('proyecto')) return prev;
        const next = new URLSearchParams(prev);
        next.delete('proyecto');
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const handleIrAGalaxia = useCallback(() => {
    irAGalaxia();
    limpiarProyectoDeUrl();
  }, [irAGalaxia, limpiarProyectoDeUrl]);

  const handleVolverUnNivel = useCallback(() => {
    const nivelAntes = useNavigationStore.getState().nivel;
    volverUnNivel();
    if (nivelAntes === 'planeta') {
      limpiarProyectoDeUrl();
    }
  }, [volverUnNivel, limpiarProyectoDeUrl]);

  const [hoverStageData, setHoverStageData] = useState<StageTooltipData | null>(null);
  const tooltipTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panSeqRef = useRef(0);

  const [panToRequest, setPanToRequest] = useState<PanToRequest | null>(null);
  const [viewport, setViewport] = useState<CameraViewportState | null>(null);
  const [targetFocusPos, setTargetFocusPos] = useState<[number, number, number] | null>(null);

  const [healthFilter, setHealthFilter] = useState<string | null>(null);

  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [isMobile, setIsMobile] = useState<boolean>(false);
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  // Al volver al inicio desde el logo, limpiar filtros locales, pan y hover
  useEffect(() => {
    if (resetInicioTrigger !== lastResetInicioRef.current) {
      lastResetInicioRef.current = resetInicioTrigger;
      setHealthFilter(null);
      setTargetFocusPos(null);
      setPanToRequest(null);
      setHoverStageData(null);
      setZoomLevel(1);
    }
  }, [resetInicioTrigger]);

  // Cargar tareas e historial bajo demanda solo para el proyecto seleccionado (acelera la carga inicial)
  const { data: detalleOperativo } = useProyectoDetalleOperativo(
    nivel !== 'galaxia' ? selectedProyecto?.id : null
  );

  const selectedProyectoEnriquecido = useMemo<ProyectoView | null>(() => {
    if (!selectedProyecto) return null;
    if (!detalleOperativo) return selectedProyecto;
    return {
      ...selectedProyecto,
      tareas: detalleOperativo.tareas.length > 0 ? detalleOperativo.tareas : selectedProyecto.tareas,
      historial: detalleOperativo.historial.length > 0 ? detalleOperativo.historial : selectedProyecto.historial,
    };
  }, [selectedProyecto, detalleOperativo]);

  const esVistaCumulos = nivel === 'galaxia' && (viewport?.distance ?? 45) > 110;

  // Soporte rueda de mouse para zoom en nivel planeta sin bloquear el scroll del Copiloto IA ni paneles HUD
  useEffect(() => {
    if (nivel !== 'planeta') return;

    const handleWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        target.closest(
          '#planet-hud-card-container, #stage-glass-panel-container, #copiloto-panel-container, [role="dialog"], .hud-glass, button'
        )
      ) {
        return;
      }

      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.12 : -0.12;
      setZoomLevel((prev) => Math.max(0.65, Math.min(2.0, prev + delta)));
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleWheel);
  }, [nivel]);

  // Hook para ocultar labels 3D debajo de cualquier panel HUD visible
  useHideLabelsUnderHud(['planet-hud-card-container', 'stage-glass-panel-container'], nivel);

  useEffect(() => {
    const mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mqMotion.matches);
    const motionHandler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mqMotion.addEventListener('change', motionHandler);

    const handleResize = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    handleResize();
    window.addEventListener('resize', handleResize);

    return () => {
      mqMotion.removeEventListener('change', motionHandler);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  const handleHoverStage = (data: StageTooltipData | null) => {
    if (tooltipTimeout.current) clearTimeout(tooltipTimeout.current);
    if (!data) {
      tooltipTimeout.current = setTimeout(() => {
        setHoverStageData(null);
      }, 100);
    } else {
      setHoverStageData(data);
    }
  };

  const handlePanFromRadar = useCallback((x: number, z: number) => {
    panSeqRef.current += 1;
    setTargetFocusPos(null);
    setPanToRequest({ x, z, seq: panSeqRef.current });
  }, []);

  const handleSelectSystem = useCallback((sys: SectorSystem) => {
    panSeqRef.current += 1;
    setTargetFocusPos(null);
    setPanToRequest({
      x: sys.position[0],
      z: sys.position[2],
      seq: panSeqRef.current,
      zoomDistance: 46,
    });
  }, []);

  const { systems, sectorCountMap } = useMemo(() => {
    const countMap = new Map<string, number>();
    proyectos.forEach((p) => {
      const area = p.area_nombre || p.area_solicitante || 'Sin clasificar';
      countMap.set(area, (countMap.get(area) || 0) + 1);
    });
    const areas = Array.from(countMap.keys());
    return {
      systems: obtenerSectorSystems(areas),
      sectorCountMap: countMap,
    };
  }, [proyectos]);

  // Sector más cercano al punto actual de la cámara (se mantiene visible incluso al hacer zoom-in)
  const sectorCercano = useMemo<SectorSystem | null>(() => {
    if (nivel !== 'galaxia' || systems.length === 0) return null;
    if (!viewport) return systems[0] || null;
    let best: SectorSystem | null = null;
    let bestDistSq = Infinity;
    for (const sys of systems) {
      const dx = sys.position[0] - viewport.targetX;
      const dz = sys.position[2] - viewport.targetZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = sys;
      }
    }
    return best;
  }, [nivel, systems, viewport]);

  const proyectosConPosicion = useMemo(() => {
    const sectorCountMap = new Map<string, number>();
    proyectos.forEach((p) => {
      const area = p.area_nombre || p.area_solicitante || 'Sin clasificar';
      sectorCountMap.set(area, (sectorCountMap.get(area) || 0) + 1);
    });
    const sectorIndices = new Map<string, number>();
    return proyectos.map((p) => {
      const area = p.area_nombre || p.area_solicitante || 'Sin clasificar';
      const total = sectorCountMap.get(area) || 1;
      const idx = sectorIndices.get(area) || 0;
      sectorIndices.set(area, idx + 1);
      return {
        proyecto: p,
        position: calcularPosicionPlaneta(area, idx, total, systems, p.id),
      };
    });
  }, [proyectos, systems]);

  const cameraTargetPos = useMemo<[number, number, number]>(() => {
    if (nivel === 'galaxia' || !selectedProyecto) {
      return [0, 0, 0];
    }
    const found = proyectosConPosicion.find((item) => item.proyecto.id === selectedProyecto.id);
    return found ? found.position : [0, 0, 0];
  }, [nivel, selectedProyecto, proyectosConPosicion]);

  const galaxyBox = useMemo(() => {
    return calcularGalaxiaBox(proyectosConPosicion, systems);
  }, [proyectosConPosicion, systems]);

  return (
    <div className="w-full h-full relative flex flex-col flex-1 min-h-0 overflow-hidden bg-background select-none">
      {/* 1. Breadcrumb Táctico (responsivo con scroll horizontal suave en móvil) */}
      {nivel !== 'galaxia' && selectedProyectoEnriquecido && (
        <div className="h-10 min-h-[40px] px-3 sm:px-4 bg-surface/90 border-b border-border flex items-center gap-1.5 sm:gap-2 text-xs font-mono text-muted-foreground shrink-0 z-20 overflow-x-auto">
          <button
            type="button"
            onClick={handleIrAGalaxia}
            className="hover:text-foreground text-terracotta-text transition-colors flex items-center gap-1 font-semibold shrink-0 cursor-pointer"
          >
            <span>MISIONES</span>
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-border-strong shrink-0" />
          <span className="uppercase text-muted-foreground shrink-0 hidden sm:inline">
            {selectedProyectoEnriquecido.area_nombre || selectedProyectoEnriquecido.area_solicitante}
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-border-strong shrink-0 hidden sm:inline" />
          <span className="text-foreground font-semibold truncate max-w-[140px] sm:max-w-[220px]">
            {selectedProyectoEnriquecido.callsign || selectedProyectoEnriquecido.nombre.split('(')[0].trim()}
          </span>

          {nivel === 'etapa' && selectedEtapa && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-border-strong shrink-0" />
              <span className="text-terracotta-text font-semibold truncate max-w-[130px] sm:max-w-[200px]">
                {selectedEtapa.orden}. {selectedEtapa.nombre}
              </span>
            </>
          )}

          <div className="ml-auto shrink-0 pl-2">
            <button
              type="button"
              onClick={handleVolverUnNivel}
              className="px-2.5 py-1 rounded-full bg-card border border-border hover:border-terracotta text-foreground text-[10px] font-mono transition-all flex items-center gap-1 shadow-sm cursor-pointer whitespace-nowrap"
              title="Volver (Esc)"
            >
              <ArrowLeft className="w-3 h-3" />
              <span className="hidden xs:inline">VOLVER (ESC)</span>
              <span className="xs:hidden">VOLVER</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. Capa ambiental sutil */}
      <div className="absolute inset-0 bg-black/10 pointer-events-none z-10" />

      {/* 3. Escena 3D WebGL con Controles 2.5D y Zoom-Out Galaxias */}
      <div
        style={{ zIndex: Z_LAYERS.CANVAS }}
        onContextMenu={(e) => e.preventDefault()}
        className="flex-1 w-full h-full relative cursor-grab active:cursor-grabbing min-h-0"
      >
        <Suspense
          fallback={
            <div className="w-full h-full flex flex-col items-center justify-center gap-4 bg-background">
              <div className="w-10 h-10 rounded-full border-2 border-terracotta border-t-transparent animate-spin" />
              <span className="font-mono text-xs text-terracotta uppercase tracking-widest animate-pulse">
                INICIALIZANDO ESCENA...
              </span>
            </div>
          }
        >
          <GalaxyCanvas3D
            nivel={nivel}
            proyectos={proyectos}
            selectedProyecto={selectedProyectoEnriquecido}
            selectedEtapa={selectedEtapa}
            cameraTargetPos={cameraTargetPos}
            onSelectProyecto={seleccionarProyecto}
            onSelectEtapa={seleccionarEtapa}
            onOpenProyectoDetalle={(p) => {
              seleccionarProyecto(p);
              navigate(`/proyectos/${p.id}`);
            }}
            reducedMotion={reducedMotion}
            onHoverStage={handleHoverStage}
            hoverStageData={hoverStageData}
            panToRequest={panToRequest}
            matchingIds={matchingIds}
            healthFilter={healthFilter}
            onViewportUpdate={setViewport}
            onSelectSystem={handleSelectSystem}
            activeSectorId={sectorCercano?.id ?? null}
            esVistaCumulos={esVistaCumulos}
            targetFocusPos={targetFocusPos}
            centrarTrigger={centrarTrigger}
            zoomLevel={zoomLevel}
          />
        </Suspense>
      </div>

      {/* 4. Contenedor Overlay Hermano del Canvas para los HUDs */}
      <div
        style={{ zIndex: Z_LAYERS.HUD }}
        className="absolute inset-0 pointer-events-none"
      >
        {/* Barra flotante de Sectores en vista Galaxia: siempre visible incluso al hacer zoom-in */}
        {nivel === 'galaxia' && systems.length > 0 && (
          <div
            data-sector-hud-bar="true"
            className="absolute top-3 left-3 right-3 flex items-center justify-center pointer-events-none"
          >
            <div className="pointer-events-auto flex items-center gap-1.5 max-w-full overflow-x-auto px-2 py-1.5 rounded-full bg-surface/90 border border-border backdrop-blur-md shadow-panel">
              <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground pl-1.5 pr-1 shrink-0 hidden sm:inline">
                Sectores:
              </span>
              {systems.map((sys) => {
                const isCercano = sectorCercano?.id === sys.id && !esVistaCumulos;
                const count = sectorCountMap.get(sys.id) || 0;
                return (
                  <button
                    key={sys.id}
                    type="button"
                    onClick={() => handleSelectSystem(sys)}
                    data-sector-chip={sys.id}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-sans font-semibold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                      isCercano
                        ? 'bg-card border-terracotta text-foreground shadow-sm ring-1 ring-terracotta/30'
                        : 'bg-card/85 border-border text-muted-foreground hover:text-foreground hover:border-terracotta/60'
                    }`}
                    title={`Ir a ${sys.name} (${count} proyectos)`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: sys.color }}
                    />
                    <span>{sys.name}</span>
                    {count > 0 && (
                      <span className="font-mono text-[10px] text-terracotta-text font-bold">
                        · {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* HUD compacto de 340px a la izquierda en desktop, bottom sheet en mobile/tablet */}
        {nivel !== 'galaxia' && selectedProyectoEnriquecido && (
          <div className="absolute top-12 left-4 pointer-events-auto animate-in fade-in slide-in-from-left-2">
            <PlanetHUDCard proyecto={selectedProyectoEnriquecido} isMobile={isMobile} />
          </div>
        )}

        {/* Tarjeta amigable a la derecha cuando el planeta está Pausado, Cancelado o sin etapas */}
        {nivel === 'planeta' &&
          !isMobile &&
          selectedProyectoEnriquecido &&
          (selectedProyectoEnriquecido.fase_macro === 'Pausado' ||
            selectedProyectoEnriquecido.etapa_actual_nombre?.toLowerCase() === 'pausado' ||
            selectedProyectoEnriquecido.cancelado ||
            selectedProyectoEnriquecido.etapas.length === 0) && (() => {
            const p = selectedProyectoEnriquecido;
            const esPausa =
              p.fase_macro === 'Pausado' || p.etapa_actual_nombre?.toLowerCase() === 'pausado';
            const esCerradoSinEtapas = p.cerrado && p.etapas.length === 0;
            const fuente = obtenerFuenteProyecto(p);
            const tituloEstado = esPausa
              ? 'Proyecto en pausa'
              : p.cancelado
              ? 'Proyecto cancelado'
              : esCerradoSinEtapas
              ? 'Proyecto finalizado'
              : 'Sin etapas detalladas aún';
            const textoGuia = esPausa
              ? 'Este proyecto está detenido temporalmente, por eso no muestra etapas activas en órbita.'
              : p.cancelado
              ? 'Este proyecto fue cancelado y permanece disponible solo como referencia histórica.'
              : esCerradoSinEtapas
              ? 'Este proyecto ya concluyó. Puedes revisar su resumen y fechas en la ficha completa.'
              : `Aún no hay etapas cargadas en ${fuente.nombre} para este proyecto.`;

            return (
              <div
                data-planet-friendly-card="true"
                className="absolute top-12 right-4 w-[min(330px,calc(100vw-396px))] pointer-events-auto animate-in fade-in slide-in-from-right-2"
              >
                <div className="bg-card/95 border border-border-strong rounded-3xl p-4 shadow-panel backdrop-blur-2xl space-y-3 font-sans text-foreground">
                  <div className="flex items-center gap-2.5">
                    {esPausa ? (
                      <div className="w-9 h-9 rounded-2xl bg-health-amber-soft border border-health-amber/30 flex items-center justify-center text-health-amber shrink-0">
                        <PauseCircle className="w-5 h-5" />
                      </div>
                    ) : esCerradoSinEtapas ? (
                      <div className="w-9 h-9 rounded-2xl bg-health-green-soft border border-health-green/30 flex items-center justify-center text-health-green shrink-0">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                    ) : (
                      <div className="w-9 h-9 rounded-2xl bg-surface border border-border flex items-center justify-center text-terracotta shrink-0">
                        <Info className="w-5 h-5" />
                      </div>
                    )}
                    <div>
                      <h3 className="font-display font-bold text-base text-foreground leading-tight">
                        {tituloEstado}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Fuente: {fuente.nombre}
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-muted-foreground leading-relaxed">{textoGuia}</p>

                  {p.descripcion && (
                    <div className="p-3 rounded-2xl bg-surface border border-border space-y-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground block">
                        Contexto registrado
                      </span>
                      <p className="text-sm text-foreground leading-relaxed">{p.descripcion}</p>
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => navigate(`/proyectos/${p.id}`)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-terracotta hover:opacity-90 text-white text-xs font-semibold shadow-cta transition-all cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Ver ficha completa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => abrirChatConProyecto(p.id)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-surface hover:bg-muted border border-border text-foreground text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <LaikaIcon className="w-4 h-4 text-terracotta" />
                      <span>LAIKA</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

        {/* Panel Lateral de 390px (Solo en nivel etapa) con EtapaDetalle unificado */}
        {nivel === 'etapa' && selectedEtapa && selectedProyectoEnriquecido && (
          <div className="pointer-events-auto">
            <StageGlassPanel
              etapa={selectedEtapa}
              proyecto={selectedProyectoEnriquecido}
              onClose={() => {
                seleccionarProyecto(selectedProyectoEnriquecido);
              }}
              isMobile={isMobile}
            />
          </div>
        )}
      </div>

      {/* 5. Tooltip en capa DOM proyectado */}
      <StageScreenTooltip data={hoverStageData} />

      {/* Botones de zoom [+] [-] [⟳ Encuadrar] en nivel planeta (centrados bajo el planeta, sin superponerse al HUD) */}
      {nivel === 'planeta' && !isMobile && (
        <div
          data-planet-zoom-controls="true"
          style={{ zIndex: Z_LAYERS.HUD }}
          className="absolute bottom-12 left-1/2 -translate-x-1/2 flex items-center gap-1.5 p-1 rounded-full bg-card/95 border border-border-strong backdrop-blur-md shadow-panel text-xs font-sans select-none"
        >
          <button
            type="button"
            onClick={() => setZoomLevel((prev) => Math.min(2.0, prev + 0.2))}
            className="w-7 h-7 rounded-full bg-surface hover:bg-muted border border-border text-foreground font-bold flex items-center justify-center transition-colors cursor-pointer"
            title="Acercar (+)"
            aria-label="Acercar zoom"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setZoomLevel((prev) => Math.max(0.65, prev - 0.2))}
            className="w-7 h-7 rounded-full bg-surface hover:bg-muted border border-border text-foreground font-bold flex items-center justify-center transition-colors cursor-pointer"
            title="Alejar (-)"
            aria-label="Alejar zoom"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => setZoomLevel(1)}
            className="px-3 h-7 rounded-full bg-surface hover:bg-muted border border-border text-foreground font-medium flex items-center gap-1 transition-colors cursor-pointer"
            title="Restablecer encuadre"
            aria-label="Restablecer encuadre"
          >
            <span>⟳</span>
            <span className="text-xs">Encuadrar</span>
          </button>
        </div>
      )}

      {/* 6. Radar 2.5D sincronizado con target XZ real y escala de zoom */}
      {!isMobile && (
        <GalaxyMinimap
          galaxyBox={galaxyBox}
          viewport={viewport}
          onPanTo={handlePanFromRadar}
          visible={nivel === 'galaxia'}
          systems={systems}
          proyectosConPosicion={proyectosConPosicion}
        />
      )}

      {/* 7. Barra Leyenda inferior (40px, responsive con scroll horizontal en pantallas angostas) */}
      <div className="h-10 min-h-[40px] z-30 px-3 sm:px-4 bg-surface/95 backdrop-blur-md border-t border-border flex items-center justify-between gap-2 text-[11px] font-mono text-muted-foreground pointer-events-auto shrink-0 select-none overflow-x-auto">
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="text-[10px] uppercase text-muted-foreground hidden sm:inline">Filtro:</span>

          <button
            onClick={() => setHealthFilter(healthFilter === 'rojo' ? null : 'rojo')}
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full border transition-all ${
              healthFilter === 'rojo'
                ? 'bg-health-red-soft border-health-red text-health-red font-semibold'
                : 'border-transparent hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-health-red" />
            <span>Crítico</span>
          </button>

          <button
            onClick={() => setHealthFilter(healthFilter === 'amarillo' ? null : 'amarillo')}
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full border transition-all ${
              healthFilter === 'amarillo'
                ? 'bg-health-amber-soft border-health-amber text-health-amber font-semibold'
                : 'border-transparent hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-health-amber" />
            <span>Alerta</span>
          </button>

          <button
            onClick={() => setHealthFilter(healthFilter === 'verde' ? null : 'verde')}
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full border transition-all ${
              healthFilter === 'verde'
                ? 'bg-health-green-soft border-health-green text-health-green font-semibold'
                : 'border-transparent hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-health-green" />
            <span>Nominal</span>
          </button>

          <button
            onClick={() => setHealthFilter(healthFilter === 'gris' ? null : 'gris')}
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full border transition-all ${
              healthFilter === 'gris'
                ? 'bg-muted border-border-strong text-foreground font-semibold'
                : 'border-transparent hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-sand border border-border-strong" />
            <span>Cerrado</span>
          </button>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 text-muted-foreground text-[10px] truncate">
          <span className="hidden lg:inline">Clic der. / Shift: girar</span>
          <span className="hidden lg:inline">·</span>
          <span className="hidden md:inline">Fuente auditable: Notion vía sync · WWP Gestor</span>
          <span className="hidden md:inline">·</span>
          <span>
            NIVEL:{' '}
            <strong className="text-terracotta uppercase">
              {esVistaCumulos ? 'GALAXIAS' : nivel}
            </strong>
          </span>
          <span>·</span>
          <span className="hidden sm:inline">ESC: VOLVER</span>
        </div>
      </div>
    </div>
  );
};
