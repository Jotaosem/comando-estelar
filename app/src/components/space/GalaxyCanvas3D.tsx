import React, { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import type { ProyectoView } from '../../data/proyectoView';
import { obtenerSectorSystems, calcularPosicionPlaneta, calcularGalaxiaBox, type SectorSystem } from './galaxyData';
import { SystemStar } from './SystemStar';
import { Planet } from './Planet';
import { OrbitStationsRing } from './OrbitStation';
import { SpaceBackground } from './SpaceBackground';
import { CameraDirector } from './CameraDirector';
import {
  Galaxy25DControls,
  type CameraViewportState,
  type PanToRequest,
} from './Galaxy25DControls';
import { TooltipProjector, type StageTooltipData } from './StageScreenTooltip';
import type { NivelNavegacion } from './navigationStore';

interface GalaxyCanvas3DProps {
  nivel: NivelNavegacion;
  proyectos: ProyectoView[];
  selectedProyecto: ProyectoView | null;
  selectedEtapa: any | null;
  cameraTargetPos: [number, number, number];
  onSelectProyecto: (p: ProyectoView) => void;
  onSelectEtapa: (e: any) => void;
  onOpenProyectoDetalle?: (p: ProyectoView) => void;
  reducedMotion?: boolean;
  onHoverStage: (data: StageTooltipData | null) => void;
  hoverStageData: StageTooltipData | null;
  panToRequest?: PanToRequest | null;
  matchingIds?: Set<string> | null;
  healthFilter?: string | null;
  onViewportUpdate?: (vp: CameraViewportState) => void;
  onSelectSystem?: (sys: SectorSystem) => void;
  activeSectorId?: string | null;
  esVistaCumulos?: boolean;
  targetFocusPos?: [number, number, number] | null;
  centrarTrigger?: number;
  zoomLevel?: number;
}

const GalaxyCanvas3D: React.FC<GalaxyCanvas3DProps> = ({
  nivel,
  proyectos,
  selectedProyecto,
  selectedEtapa,
  cameraTargetPos,
  onSelectProyecto,
  onSelectEtapa,
  onOpenProyectoDetalle,
  reducedMotion = false,
  onHoverStage,
  hoverStageData,
  panToRequest = null,
  matchingIds = null,
  healthFilter = null,
  onViewportUpdate,
  onSelectSystem,
  activeSectorId = null,
  esVistaCumulos = false,
  targetFocusPos = null,
  centrarTrigger = 0,
  zoomLevel = 1,
}) => {
  // 1. Áreas dinámicas basadas en los proyectos visibles
  const { systems, sectorCountMap } = useMemo(() => {
    const countMap = new Map<string, number>();
    proyectos.forEach((p) => {
      const area = p.area_nombre || p.area_solicitante || 'Sin clasificar';
      countMap.set(area, (countMap.get(area) || 0) + 1);
    });
    const areasUnicas = Array.from(countMap.keys());
    return {
      systems: obtenerSectorSystems(areasUnicas),
      sectorCountMap: countMap,
    };
  }, [proyectos]);

  // 2. Posiciones deterministas por área con separación mínima garantizada
  const proyectosConPosicion = useMemo(() => {
    const sectorCurrentIndexMap = new Map<string, number>();
    return proyectos.map((p, pIdx) => {
      const area = p.area_nombre || p.area_solicitante || 'Sin clasificar';
      const totalInSector = sectorCountMap.get(area) || 1;
      const curIndex = sectorCurrentIndexMap.get(area) || 0;
      sectorCurrentIndexMap.set(area, curIndex + 1);

      const pos = calcularPosicionPlaneta(area, curIndex, totalInSector, systems, p.id);
      return { proyecto: p, position: pos, projectIndex: pIdx };
    });
  }, [proyectos, systems, sectorCountMap]);

  // Bounding Box con 15% de margen
  const galaxyBox = useMemo(() => {
    return calcularGalaxiaBox(proyectosConPosicion, systems);
  }, [proyectosConPosicion, systems]);

  // Detección de colisión de chips de planetas en galaxia:
  const ocultarChipIds = useMemo(() => {
    const ocultos = new Set<string>();
    const riesgoScore: Record<string, number> = { rojo: 4, amarillo: 3, gris: 2, verde: 1 };

    for (let i = 0; i < proyectosConPosicion.length; i++) {
      for (let j = i + 1; j < proyectosConPosicion.length; j++) {
        const p1 = proyectosConPosicion[i];
        const p2 = proyectosConPosicion[j];
        const v1 = new THREE.Vector3(...p1.position);
        const v2 = new THREE.Vector3(...p2.position);
        if (v1.distanceTo(v2) < 5.0) {
          const r1 = riesgoScore[p1.proyecto.semaforo] || 1;
          const r2 = riesgoScore[p2.proyecto.semaforo] || 1;
          if (r1 >= r2) {
            ocultos.add(p2.proyecto.id);
          } else {
            ocultos.add(p1.proyecto.id);
          }
        }
      }
    }
    return ocultos;
  }, [proyectosConPosicion]);

  return (
    <Canvas
      camera={{ position: [0, 32, 45], fov: 45, near: 0.5, far: 1500 }}
      dpr={[1, 1.5]}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      className="w-full h-full"
    >
      <color attach="background" args={['#141312']} />

      {/* Iluminación global eficiente (reemplaza decenas de pointLights por planeta) */}
      <ambientLight intensity={0.65} />
      <hemisphereLight args={['#f6efe8', '#221d1a', 0.85]} />
      <directionalLight position={[40, 80, 50]} intensity={1.1} color="#fff7ed" />

      {/* Proyector 3D -> 2D para tooltip en capa DOM */}
      <TooltipProjector data={hoverStageData} />

      {/* Controles según nivel */}
      {nivel === 'galaxia' ? (
        <Galaxy25DControls
          enabled={true}
          galaxyBox={galaxyBox}
          panToRequest={panToRequest}
          onViewportChange={onViewportUpdate}
          targetFocusPos={targetFocusPos}
          centrarTrigger={centrarTrigger}
        />
      ) : (
        <CameraDirector
          nivel={nivel}
          targetPosition={cameraTargetPos}
          reducedMotion={reducedMotion}
          zoomLevel={zoomLevel}
        />
      )}

      <SpaceBackground />

      {/* Sistemas Estelares / Galaxias por Área */}
      {nivel === 'galaxia' &&
        systems.map((system) => (
          <group key={system.id}>
            <SystemStar
              system={system}
              onSelect={(sys) => onSelectSystem?.(sys)}
              active={
                activeSectorId
                  ? activeSectorId === system.id
                  : selectedProyecto?.area_solicitante === system.id
              }
              visible={true}
              esVistaCumulos={esVistaCumulos}
              projectCount={sectorCountMap.get(system.id) || 0}
            />
          </group>
        ))}

      {/* Planetas visibles */}
      {proyectosConPosicion.map(({ proyecto, position, projectIndex }) => {
        const isSelected = selectedProyecto?.id === proyecto.id;

        if (nivel !== 'galaxia' && !isSelected) {
          return null;
        }

        const isFilteredOutByHealth = healthFilter ? proyecto.semaforo !== healthFilter : false;
        const isFilteredOutBySearch = matchingIds && matchingIds.size > 0 ? !matchingIds.has(proyecto.id) : false;
        const isCerradoOCancelado = proyecto.cerrado || proyecto.cancelado;
        const isDimmed = isFilteredOutByHealth || isFilteredOutBySearch || isCerradoOCancelado;

        return (
          <group key={proyecto.id} scale={isDimmed ? 0.8 : 1}>
            <group position={isDimmed ? [position[0], position[1] - 2, position[2]] : position}>
              <Planet
                proyecto={proyecto}
                position={[0, 0, 0]}
                onSelect={onSelectProyecto}
                showOverlay={nivel === 'galaxia' && !esVistaCumulos}
                projectIndex={projectIndex}
                ocultarChipPorColision={ocultarChipIds.has(proyecto.id)}
                onOpenStage={onSelectEtapa}
                onOpenDetail={onOpenProyectoDetalle}
              />
            </group>

            {/* En Nivel Planeta o Etapa: Órbita con estaciones */}
            {nivel !== 'galaxia' && isSelected && (
              <group position={position}>
                <OrbitStationsRing
                  etapas={proyecto.etapas}
                  etapaActualIdx={
                    proyecto.etapas.findIndex(
                      (e: any) => e.nombre === proyecto.etapa_actual_nombre
                    ) !== -1
                      ? proyecto.etapas.findIndex(
                          (e: any) => e.nombre === proyecto.etapa_actual_nombre
                        )
                      : Math.max(0, proyecto.etapas.length - 1)
                  }
                  onSelectEtapa={onSelectEtapa}
                  selectedEtapaId={selectedEtapa?.id || null}
                  onHoverStage={onHoverStage}
                  worldPos={position}
                  radius={4.8}
                  planetRadius={1.42}
                  nivel={nivel}
                />
              </group>
            )}
          </group>
        );
      })}
    </Canvas>
  );
};

export default GalaxyCanvas3D;
