import React, { useRef } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export interface StageTooltipData {
  nombre: string;
  orden: number;
  estado: string;
  fechaTexto: string;
  isBloqueada: boolean;
  isCompletada: boolean;
  isActual: boolean;
  isFutura: boolean;
  pos3D: [number, number, number];
  /** Referencia viva al Object3D de la estación para seguir la rotación real de la órbita en cada frame */
  object3D?: THREE.Object3D | null;
}

interface StageScreenTooltipProps {
  data: StageTooltipData | null;
}

export const StageScreenTooltip: React.FC<StageScreenTooltipProps> = ({ data }) => {
  const tooltipRef = useRef<HTMLDivElement>(null);

  if (!data) return null;

  return (
    <div
      ref={tooltipRef}
      id="mission-stage-screen-tooltip"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        transform: 'translate(-50%, calc(-100% - 20px))',
        zIndex: 50,
        pointerEvents: 'none',
        visibility: 'hidden',
      }}
      className="animate-in fade-in zoom-in-95 duration-100"
    >
      <div className="px-3.5 py-2 rounded-2xl bg-card/95 border border-border shadow-panel backdrop-blur-2xl text-center whitespace-nowrap min-w-[210px] text-foreground">
        <div className="text-xs font-bold text-foreground flex items-center gap-2 justify-center">
          <span>{data.orden} · {data.nombre}</span>
          <span
            className={`text-[9px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${
              data.isBloqueada
                ? 'bg-health-red-soft text-health-red border-health-red/40'
                : data.isCompletada
                ? 'bg-health-green-soft text-health-green border-health-green/40'
                : data.isActual
                ? 'bg-terracotta text-white border-terracotta'
                : 'bg-surface text-muted-foreground border-border'
            }`}
          >
            {data.estado}
          </span>
        </div>
        <div className="text-[10px] font-mono text-muted-foreground mt-1">
          {data.fechaTexto}
        </div>
        {data.isBloqueada && (
          <div className="text-[9px] font-mono text-health-red font-bold mt-0.5">
            BLOQUEO ACTIVO · +5 DÍAS HÁBILES
          </div>
        )}
      </div>
    </div>
  );
};

export const TooltipProjector: React.FC<{ data: StageTooltipData | null }> = ({ data }) => {
  const { camera, gl } = useThree();
  const v = useRef(new THREE.Vector3());

  useFrame(() => {
    const el = document.getElementById('mission-stage-screen-tooltip');
    if (!el || !data) return;

    // Obtener la posición mundial REAL de la estación (incluye rotación dinámica de la órbita)
    if (data.object3D) {
      data.object3D.updateWorldMatrix(true, false);
      data.object3D.getWorldPosition(v.current);
    } else {
      v.current.set(...data.pos3D);
    }

    // Anclar justo sobre la parte superior de la estación 3D
    v.current.y += 0.65;
    v.current.project(camera);

    const isBehind = v.current.z > 1;
    if (isBehind) {
      el.style.visibility = 'hidden';
      return;
    }

    const canvasRect = gl.domElement.getBoundingClientRect();
    const parentEl = el.offsetParent as HTMLElement | null;
    const parentRect = parentEl ? parentEl.getBoundingClientRect() : canvasRect;
    const offsetX = canvasRect.left - parentRect.left;
    const offsetY = canvasRect.top - parentRect.top;

    const rawX = offsetX + ((v.current.x + 1) * canvasRect.width) / 2;
    const rawY = offsetY + ((-v.current.y + 1) * canvasRect.height) / 2;

    const halfW = (el.offsetWidth || 220) / 2;
    const tooltipH = el.offsetHeight || 68;
    const clampedX = Math.max(halfW + 12, Math.min(parentRect.width - halfW - 12, rawX));
    const clampedY = Math.max(tooltipH + 28, Math.min(parentRect.height - 24, rawY));

    el.style.left = `${clampedX}px`;
    el.style.top = `${clampedY}px`;
    el.style.visibility = 'visible';
  });

  return null;
};
