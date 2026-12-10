import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { SectorSystem } from './galaxyData';
import { Z_LAYERS } from '../../constants/zLayers';

interface SystemStarProps {
  system: SectorSystem;
  onSelect: (system: SectorSystem) => void;
  active: boolean;
  visible?: boolean;
  esVistaCumulos?: boolean;
  projectCount?: number;
}

export const SystemStar: React.FC<SystemStarProps> = ({
  system,
  onSelect,
  active,
  visible = true,
  esVistaCumulos = false,
  projectCount = 0,
}) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const glowRef = useRef<THREE.Mesh>(null);
  const swirlRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (meshRef.current) {
      meshRef.current.rotation.y += delta * 0.35;
    }
    if (glowRef.current) {
      glowRef.current.rotation.z -= delta * 0.18;
    }
    if (swirlRef.current) {
      swirlRef.current.rotation.y += delta * (esVistaCumulos ? 0.22 : 0.08);
    }
  });

  return (
    <group position={system.position}>
      {/* Halo Glow */}
      <mesh ref={glowRef}>
        <sphereGeometry args={[system.starSize * (esVistaCumulos ? 3.4 : 1.8), 16, 16]} />
        <meshBasicMaterial
          color={system.color}
          transparent
          opacity={esVistaCumulos ? 0.24 : active ? 0.25 : 0.12}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Disco galáctico / cúmulo (se intensifica al hacer zoom-out para ver galaxias por área) */}
      <group ref={swirlRef}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[system.starSize * 1.4, esVistaCumulos ? 14.5 : 9.2, 40]} />
          <meshBasicMaterial
            color={system.color}
            transparent
            opacity={esVistaCumulos ? 0.18 : 0.04}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        {esVistaCumulos && (
          <mesh rotation={[-Math.PI / 2, 0, Math.PI / 6]}>
            <ringGeometry args={[10.5, 17.5, 48]} />
            <meshBasicMaterial
              color={system.color}
              transparent
              opacity={0.11}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        )}
      </group>

      {/* Core Star */}
      <mesh
        ref={meshRef}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(system);
        }}
      >
        <sphereGeometry args={[system.starSize * (esVistaCumulos ? 1.45 : 1), 24, 24]} />
        <meshStandardMaterial
          color={system.color}
          emissive={system.color}
          emissiveIntensity={esVistaCumulos ? 2.6 : active ? 2.2 : 1.5}
          roughness={0.25}
          metalness={0.7}
        />
      </mesh>

      {/* Etiqueta 3D del Sector / Galaxia (siempre por encima de los chips de planetas y clickeable) */}
      {visible && (
        <Html
          position={[0, system.starSize * (esVistaCumulos ? 2.2 : 1.9) + 1.8, 0]}
          center
          zIndexRange={Z_LAYERS.SECTOR_LABELS_3D}
          style={{ pointerEvents: 'auto' }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(system);
            }}
            data-sector-label="true"
            className={`flex items-center gap-1.5 rounded-full bg-card/95 border backdrop-blur-md shadow-panel whitespace-nowrap transition-all cursor-pointer hover:scale-105 ${
              esVistaCumulos
                ? 'px-3.5 py-1.5 border-terracotta/60 hover:border-terracotta'
                : active
                ? 'px-3 py-1 border-terracotta ring-1 ring-terracotta/30'
                : 'px-3 py-1 border-border-strong hover:border-terracotta'
            }`}
            title={`Enfocar ${system.name}`}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: system.color }}
            />
            <span className="font-sans font-semibold text-[11px] uppercase tracking-wide text-foreground">
              {system.name}
            </span>
            {projectCount > 0 && (
              <span className="font-mono text-[10px] text-terracotta-text font-bold">
                · {projectCount}
              </span>
            )}
          </button>
        </Html>
      )}
    </group>
  );
};
