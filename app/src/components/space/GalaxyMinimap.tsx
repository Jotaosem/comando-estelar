import React, { useRef } from 'react';
import * as THREE from 'three';
import type { SectorSystem } from './galaxyData';
import type { ProyectoView } from '../../data/proyectoView';
import type { CameraViewportState } from './Galaxy25DControls';

interface GalaxyMinimapProps {
  galaxyBox: THREE.Box3;
  viewport: CameraViewportState | null;
  onPanTo: (x: number, z: number) => void;
  visible: boolean;
  systems?: SectorSystem[];
  proyectosConPosicion?: { proyecto: ProyectoView; position: [number, number, number] }[];
}

export const GalaxyMinimap: React.FC<GalaxyMinimapProps> = ({
  galaxyBox,
  viewport,
  onPanTo,
  visible,
  systems = [],
  proyectosConPosicion = [],
}) => {
  const draggingRef = useRef(false);
  if (!visible) return null;

  const mapWidth = 160;
  const mapHeight = 100;

  const minX = galaxyBox.min.x;
  const maxX = galaxyBox.max.x;
  const minZ = galaxyBox.min.z;
  const maxZ = galaxyBox.max.z;

  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);

  const toMapCoords = (x: number, z: number) => {
    const mx = ((x - minX) / spanX) * mapWidth;
    const my = ((z - minZ) / spanZ) * mapHeight;
    return {
      x: Math.max(4, Math.min(mapWidth - 4, mx)),
      y: Math.max(4, Math.min(mapHeight - 4, my)),
    };
  };

  const panFromPointerEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const clickY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));

    const target3DX = minX + (clickX / rect.width) * spanX;
    const target3DZ = minZ + (clickY / rect.height) * spanZ;
    onPanTo(target3DX, target3DZ);
  };

  const center = new THREE.Vector3();
  galaxyBox.getCenter(center);

  const targetX = viewport ? viewport.targetX : center.x;
  const targetZ = viewport ? viewport.targetZ : center.z;
  const distance = viewport ? viewport.distance : 55;

  const camCoords = toMapCoords(targetX, targetZ);

  // Tamaño del recuadro del viewport proporcional al nivel de zoom actual
  const visibleWorldW = distance * 1.35;
  const visibleWorldH = distance * 0.85;
  const boxW = Math.max(18, Math.min(mapWidth - 8, (visibleWorldW / spanX) * mapWidth));
  const boxH = Math.max(14, Math.min(mapHeight - 8, (visibleWorldH / spanZ) * mapHeight));

  const getDotColor = (p: ProyectoView) => {
    if (p.cancelado || p.cerrado) return 'var(--muted-foreground)';
    if (p.semaforo === 'rojo') return 'var(--health-red)';
    if (p.semaforo === 'amarillo') return 'var(--health-amber)';
    if (p.semaforo === 'verde') return 'var(--health-green)';
    return 'var(--taupe)';
  };

  return (
    <div
      onPointerDown={(e) => {
        e.stopPropagation();
        draggingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        panFromPointerEvent(e);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return;
        e.stopPropagation();
        panFromPointerEvent(e);
      }}
      onPointerUp={(e) => {
        draggingRef.current = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      className="hidden md:block absolute bottom-[56px] left-4 w-40 h-[100px] rounded-2xl border border-border bg-card/90 backdrop-blur-xl p-1 shadow-panel cursor-crosshair z-30 pointer-events-auto overflow-hidden animate-in fade-in select-none"
      title="Minimapa Galáctico (Radar 2.5D): haz clic o arrastra para moverte por la galaxia"
    >
      <div className="relative w-full h-full">
        {/* Sistemas Estelares (sectores por área) */}
        {systems.map((sys) => {
          const pt = toMapCoords(sys.position[0], sys.position[2]);
          return (
            <div
              key={sys.id}
              style={{ left: `${pt.x}px`, top: `${pt.y}px` }}
              className="absolute w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none opacity-45"
            >
              <span
                className="w-full h-full block rounded-full"
                style={{ backgroundColor: sys.color }}
              />
            </div>
          );
        })}

        {/* Puntos de cada Planeta visible */}
        {proyectosConPosicion.map((item) => {
          const pt = toMapCoords(item.position[0], item.position[2]);
          const dotColor = getDotColor(item.proyecto);
          const isAtenuado = item.proyecto.cerrado || item.proyecto.cancelado;

          return (
            <div
              key={item.proyecto.id}
              style={{ left: `${pt.x}px`, top: `${pt.y}px` }}
              className={`absolute w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none shadow-sm ${
                isAtenuado ? 'opacity-40' : 'opacity-100'
              }`}
            >
              <span
                className="w-full h-full block rounded-full"
                style={{ backgroundColor: dotColor }}
              />
            </div>
          );
        })}

        {/* Recuadro real del área visible de la cámara (centrado en controls.target XZ) */}
        <div
          style={{
            left: `${camCoords.x}px`,
            top: `${camCoords.y}px`,
            width: `${boxW}px`,
            height: `${boxH}px`,
          }}
          className="absolute -translate-x-1/2 -translate-y-1/2 border-2 border-terracotta bg-terracotta/20 rounded pointer-events-none shadow-sm transition-all duration-75"
        />

        <div className="absolute top-1 left-1.5 text-[8px] font-mono text-terracotta font-bold tracking-widest uppercase pointer-events-none">
          RADAR 2.5D ({proyectosConPosicion.length})
        </div>
      </div>
    </div>
  );
};
