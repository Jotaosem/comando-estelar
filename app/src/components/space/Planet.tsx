import React, { useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { ProyectoView } from '../../data/proyectoView';
import { EarthPlanetMesh } from './EarthPlanetMesh';
import { useNavigationStore } from './navigationStore';
import { Z_LAYERS } from '../../constants/zLayers';
import { obtenerNumeroEtapaHumano, obtenerFuenteProyecto } from '../../lib/proyectoFormato';

interface PlanetProps {
  proyecto: ProyectoView;
  position: [number, number, number];
  onSelect: (p: ProyectoView) => void;
  showOverlay?: boolean;
  projectIndex?: number;
  ocultarChipPorColision?: boolean;
  onOpenStage?: (etapa: any) => void;
  onOpenDetail?: (p: ProyectoView) => void;
}

export const Planet: React.FC<PlanetProps> = ({
  proyecto,
  position,
  onSelect,
  showOverlay = true,
  projectIndex = 0,
  ocultarChipPorColision = false,
  onOpenStage,
  onOpenDetail,
}) => {
  const meshRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const { isSearchDropdownOpen, nivel } = useNavigationStore();

  const isCritico = proyecto.semaforo === 'rojo';
  const isAlerta = proyecto.semaforo === 'amarillo';
  const isCerrado = proyecto.cerrado;
  const isCancelado = proyecto.cancelado;
  const isPausado =
    proyecto.fase_macro === 'Pausado' ||
    proyecto.etapa_actual_nombre?.toLowerCase() === 'pausado';
  const isAtenuado = isCerrado || isCancelado;
  const sinEtapas = !proyecto.etapas || proyecto.etapas.length === 0;
  const fuente = obtenerFuenteProyecto(proyecto);

  // Etapa actual o última si está cerrado
  const etapaActual =
    proyecto.etapas.find((e: any) => e.nombre === proyecto.etapa_actual_nombre) ||
    (isCerrado ? proyecto.etapas[proyecto.etapas.length - 1] : proyecto.etapas[0]);

  // Colores WWP de marca
  const baseColor = isCritico
    ? '#ee8f88' // dark --health-red
    : isAlerta
    ? '#e3b25f' // dark --health-amber
    : isCancelado
    ? '#8c827a' // gris
    : isCerrado
    ? '#d9d0c0' // --sand
    : '#6fbf98'; // dark --health-green

  // Color de avance según marca WWP: viz-* (adaptado a claro y oscuro)
  const vizRingColor = 'var(--viz-average)';

  const planetRadius = 1.42;

  // Si colisiona, se oculta salvo que tenga hover
  const chipVisible = showOverlay && (!ocultarChipPorColision || hovered);

  const handleClickPlaneta = (e: any) => {
    e.stopPropagation();
    if (nivel === 'planeta') {
      if (onOpenStage && etapaActual && !isPausado && !isCancelado) {
        onOpenStage(etapaActual);
      } else if (onOpenDetail) {
        onOpenDetail(proyecto);
      }
    } else {
      onSelect(proyecto);
    }
  };

  // Nombre (máx. 24 caracteres con "…", completo en el HUD/tooltip)
  const nombreDisplay =
    proyecto.nombre.length > 24 ? proyecto.nombre.slice(0, 23) + '…' : proyecto.nombre;

  const semaforoBadgeClass =
    proyecto.estado_display === 'Crítico'
      ? 'bg-health-red-soft text-health-red border-health-red/40'
      : proyecto.estado_display === 'Alerta'
      ? 'bg-health-amber-soft text-health-amber border-health-amber/40'
      : proyecto.estado_display === 'Nominal'
      ? 'bg-health-green-soft text-health-green border-health-green/40'
      : proyecto.estado_display === 'Cancelado'
      ? 'bg-surface text-muted-foreground border-border'
      : proyecto.estado_display === 'Cerrado'
      ? 'bg-surface text-foreground/85 border-border-strong'
      : 'bg-surface text-muted-foreground border-border';

  return (
    <group position={position}>
      {/* Contenedor interactivo del planeta */}
      <group
        ref={meshRef}
        onClick={handleClickPlaneta}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          if (nivel === 'planeta') {
            document.body.style.cursor = 'pointer';
          }
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = 'auto';
        }}
        scale={isAtenuado ? 0.88 : 1}
      >
        <EarthPlanetMesh
          area={proyecto.area_solicitante}
          projectIndex={projectIndex}
          healthColor={baseColor}
          isCritico={isCritico}
        />
      </group>

      {/* Tooltip en nivel planeta al hacer hover sobre el planeta (cuando tiene etapas activas) */}
      {nivel === 'planeta' && hovered && etapaActual && !isPausado && !isCancelado && (
        <Html
          position={[0, planetRadius + 1.2, 0]}
          center
          zIndexRange={Z_LAYERS.LABELS_3D}
          style={{ pointerEvents: 'none', userSelect: 'none' }}
        >
          <div className="px-3.5 py-1.5 rounded-full bg-card/95 border border-border text-foreground text-xs font-sans font-semibold shadow-panel whitespace-nowrap">
            Ver etapa actual: {obtenerNumeroEtapaHumano(etapaActual, proyecto.etapas || [])} · {etapaActual.nombre}
          </div>
        </Html>
      )}

      {/* Aviso amigable y clickeable bajo el planeta cuando está Pausado, Cancelado o sin etapas */}
      {nivel === 'planeta' && (isPausado || isCancelado || sinEtapas) && (
        <Html
          position={[0, -(planetRadius + 1.15), 0]}
          center
          zIndexRange={Z_LAYERS.LABELS_3D}
          style={{ pointerEvents: 'auto', userSelect: 'none' }}
        >
          <button
            type="button"
            data-planet-status-pill="true"
            onClick={(e) => {
              e.stopPropagation();
              if (onOpenDetail) onOpenDetail(proyecto);
            }}
            className="px-4 py-2 rounded-full bg-card/95 border border-terracotta/50 hover:border-terracotta text-foreground text-xs font-sans font-semibold shadow-panel whitespace-nowrap transition-all hover:scale-105 cursor-pointer flex items-center gap-2"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isPausado
                  ? 'bg-health-amber'
                  : isCancelado
                  ? 'bg-muted-foreground'
                  : isCerrado
                  ? 'bg-health-green'
                  : 'bg-terracotta'
              }`}
            />
            <span>
              {isPausado
                ? 'Proyecto en pausa · Clic para ver la ficha completa'
                : isCancelado
                ? 'Proyecto cancelado · Clic para ver el historial'
                : isCerrado
                ? 'Proyecto finalizado · Clic para ver la ficha completa'
                : `Aún sin etapas en ${fuente.nombre} · Clic para ver ficha`}
            </span>
          </button>
        </Html>
      )}

      {/* Etiqueta del planeta: nombre (máx. 24 caracteres con "…") y debajo la fase + chip del semáforo */}
      {chipVisible && (
        <Html
          position={[0, planetRadius + 1.25, 0]}
          center
          zIndexRange={Z_LAYERS.LABELS_3D}
          style={{
            pointerEvents: isSearchDropdownOpen ? 'none' : 'auto',
            userSelect: 'none',
          }}
        >
          <div
            data-planet-chip="true"
            onClick={(e) => {
              if (isSearchDropdownOpen) return;
              e.stopPropagation();
              onSelect(proyecto);
            }}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => {
              setHovered(false);
            }}
            className={`cursor-pointer transition-transform duration-150 hover:scale-105 ${
              isAtenuado ? 'opacity-70 hover:opacity-100' : 'opacity-100'
            }`}
            style={{ pointerEvents: isSearchDropdownOpen ? 'none' : 'auto' }}
          >
            <div className="relative px-3 py-2 rounded-2xl bg-card/95 border border-border-strong backdrop-blur-md shadow-panel min-w-[170px] max-w-[240px]">
              <div className="flex items-center gap-2.5">
                {/* Anillo de avance con token viz */}
                <div className="relative w-7 h-7 flex items-center justify-center shrink-0">
                  <svg className="w-full h-full -rotate-90">
                    <circle
                      cx="14"
                      cy="14"
                      r="10.5"
                      stroke="var(--muted)"
                      strokeWidth="2.5"
                      fill="transparent"
                    />
                    <circle
                      cx="14"
                      cy="14"
                      r="10.5"
                      stroke={vizRingColor}
                      strokeWidth="2.5"
                      strokeDasharray={66}
                      strokeDashoffset={66 - (66 * (proyecto.avance_pct || 0)) / 100}
                      strokeLinecap="round"
                      fill="transparent"
                    />
                  </svg>
                  <span className="absolute font-mono text-[9px] font-bold text-foreground">
                    {proyecto.avance_pct}%
                  </span>
                </div>

                {/* Nombre y debajo Fase + Chip Semáforo (tipografía más clara en monitores grandes) */}
                <div className="flex-1 min-w-0">
                  <div
                    className="font-sans font-bold text-[13px] text-foreground truncate tracking-tight"
                    title={proyecto.nombre}
                  >
                    {nombreDisplay}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    <span className="font-sans text-[11px] text-muted-foreground truncate max-w-[100px]">
                      {proyecto.fase_macro}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold border ${semaforoBadgeClass}`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current" />
                      <span>{proyecto.estado_display}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Hover Tooltip con fechas completas */}
            {hovered && (
              <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1 px-3 py-1.5 rounded-xl bg-card/95 border border-border shadow-panel text-center whitespace-nowrap z-50 font-mono text-[10px] space-y-0.5">
                <div className="text-foreground font-bold">{proyecto.nombre}</div>
                <div className="text-muted-foreground">
                  Est: <span className="text-foreground">{proyecto.fecha_estimada || '—'}</span> · Comp: <span className="text-foreground">{proyecto.fecha_comprometida || '—'}</span>
                </div>
              </div>
            )}
          </div>
        </Html>
      )}
    </group>
  );
};
