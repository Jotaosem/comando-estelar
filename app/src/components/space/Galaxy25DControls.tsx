import React, { useRef, useEffect } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { MapControls } from '@react-three/drei';
import * as THREE from 'three';
import type { MapControls as MapControlsImpl } from 'three-stdlib';

export interface CameraViewportState {
  targetX: number;
  targetZ: number;
  distance: number;
}

export interface PanToRequest {
  x: number;
  z: number;
  seq: number;
  zoomDistance?: number;
}

interface Galaxy25DControlsProps {
  enabled: boolean;
  galaxyBox: THREE.Box3;
  panToRequest?: PanToRequest | null;
  onViewportChange?: (vp: CameraViewportState) => void;
  targetFocusPos?: [number, number, number] | null;
  centrarTrigger?: number;
}

export const Galaxy25DControls: React.FC<Galaxy25DControlsProps> = ({
  enabled,
  galaxyBox,
  panToRequest = null,
  onViewportChange,
  targetFocusPos,
  centrarTrigger = 0,
}) => {
  const { camera, size } = useThree();
  const controlsRef = useRef<MapControlsImpl>(null);
  const lastReportedRef = useRef<CameraViewportState>({ targetX: NaN, targetZ: NaN, distance: NaN });
  const lastFramedKeyRef = useRef<string>('');

  const reportViewport = React.useCallback(
    (force = false) => {
      if (!onViewportChange || !controlsRef.current) return;
      const target = controlsRef.current.target;
      const distance = camera.position.distanceTo(target);
      const prev = lastReportedRef.current;

      if (
        force ||
        Number.isNaN(prev.targetX) ||
        Math.abs(target.x - prev.targetX) > 0.35 ||
        Math.abs(target.z - prev.targetZ) > 0.35 ||
        Math.abs(distance - prev.distance) > 0.8
      ) {
        const next: CameraViewportState = {
          targetX: target.x,
          targetZ: target.z,
          distance,
        };
        lastReportedRef.current = next;
        onViewportChange(next);
      }
    },
    [camera, onViewportChange]
  );

  const encuadrarGalaxia = React.useCallback(() => {
    if (!enabled) return;

    const center = new THREE.Vector3();
    const boxSize = new THREE.Vector3();
    galaxyBox.getCenter(center);
    galaxyBox.getSize(boxSize);

    const maxDim = Math.max(boxSize.x, boxSize.z, 35);
    const aspect = size.width / Math.max(1, size.height);
    const fov = (camera as THREE.PerspectiveCamera).fov * (Math.PI / 180);
    let cameraDist = (maxDim / 2 / Math.tan(fov / 2)) * 0.95;
    if (aspect < 1) cameraDist /= aspect;
    cameraDist = THREE.MathUtils.clamp(cameraDist, 32, 82);

    camera.position.set(center.x, cameraDist * 0.78, center.z + cameraDist * 0.62);
    camera.lookAt(center.x, 0, center.z);

    if (controlsRef.current) {
      controlsRef.current.target.set(center.x, 0, center.z);
      controlsRef.current.update();
    }
    reportViewport(true);
  }, [enabled, galaxyBox, size.width, size.height, camera, reportViewport]);

  // Encuadre inicial (solo cuando cambia realmente el tamaño de la galaxia o en resize)
  useEffect(() => {
    const boxKey = `${galaxyBox.min.x.toFixed(1)},${galaxyBox.max.x.toFixed(1)},${galaxyBox.min.z.toFixed(1)},${galaxyBox.max.z.toFixed(1)}`;
    if (lastFramedKeyRef.current !== boxKey) {
      lastFramedKeyRef.current = boxKey;
      encuadrarGalaxia();
    }

    let timeout: ReturnType<typeof setTimeout> | null = null;
    const debouncedEncuadrar = () => {
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(() => encuadrarGalaxia(), 150);
    };

    window.addEventListener('resize', debouncedEncuadrar);
    window.addEventListener('orientationchange', debouncedEncuadrar);

    return () => {
      if (timeout) clearTimeout(timeout);
      window.removeEventListener('resize', debouncedEncuadrar);
      window.removeEventListener('orientationchange', debouncedEncuadrar);
    };
  }, [encuadrarGalaxia, galaxyBox]);

  // Centrar explícito desde botón
  useEffect(() => {
    if (centrarTrigger > 0) {
      encuadrarGalaxia();
    }
  }, [centrarTrigger, encuadrarGalaxia]);

  // Pan suave desde Radar 2.5D o clic en Galaxia (preserva el zoom actual salvo que se pida zoomDistance)
  useEffect(() => {
    if (!panToRequest || !controlsRef.current) return;
    const target = controlsRef.current.target;
    const clampedX = THREE.MathUtils.clamp(panToRequest.x, galaxyBox.min.x, galaxyBox.max.x);
    const clampedZ = THREE.MathUtils.clamp(panToRequest.z, galaxyBox.min.z, galaxyBox.max.z);

    if (panToRequest.zoomDistance) {
      const d = panToRequest.zoomDistance;
      target.set(clampedX, 0, clampedZ);
      camera.position.set(clampedX, d * 0.75, clampedZ + d * 0.62);
    } else {
      const dx = clampedX - target.x;
      const dz = clampedZ - target.z;
      target.x = clampedX;
      target.z = clampedZ;
      camera.position.x += dx;
      camera.position.z += dz;
    }

    controlsRef.current.update();
    reportViewport(true);
  }, [panToRequest, galaxyBox, camera, reportViewport]);

  // Volar hacia un proyecto buscado
  useEffect(() => {
    if (targetFocusPos && controlsRef.current) {
      controlsRef.current.target.set(targetFocusPos[0], 0, targetFocusPos[2]);
      camera.position.set(targetFocusPos[0], 18, targetFocusPos[2] + 20);
      controlsRef.current.update();
      reportViewport(true);
    }
  }, [targetFocusPos, camera, reportViewport]);

  useFrame(() => {
    if (!enabled || !controlsRef.current) return;

    const pad = 20;
    const target = controlsRef.current.target;
    const clampedX = THREE.MathUtils.clamp(target.x, galaxyBox.min.x - pad, galaxyBox.max.x + pad);
    const clampedZ = THREE.MathUtils.clamp(target.z, galaxyBox.min.z - pad, galaxyBox.max.z + pad);
    if (clampedX !== target.x || clampedZ !== target.z) {
      const dx = clampedX - target.x;
      const dz = clampedZ - target.z;
      target.x = clampedX;
      target.z = clampedZ;
      camera.position.x += dx;
      camera.position.z += dz;
    }

    reportViewport(false);
  });

  if (!enabled) return null;

  return (
    <MapControls
      ref={controlsRef}
      enableRotate={true}
      enablePan={true}
      enableZoom={true}
      enableDamping={true}
      rotateSpeed={0.8}
      panSpeed={1.25}
      zoomSpeed={1.35}
      dampingFactor={0.08}
      minDistance={12} /* Acercarse a 1 planeta/sector */
      maxDistance={240} /* Alejarse hasta vista de Galaxias / Cúmulos */
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI / 2.15}
    />
  );
};
