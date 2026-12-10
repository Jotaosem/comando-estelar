import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { EtapaDetalle } from '../EtapaDetalle';
import { Z_LAYERS, SAFE_ZONE_FAB } from '../../constants/zLayers';

interface StageGlassPanelProps {
  etapa: any;
  proyecto: any;
  onClose: () => void;
  isMobile?: boolean;
}

export const StageGlassPanel: React.FC<StageGlassPanelProps> = ({
  etapa,
  proyecto,
  onClose,
  isMobile = false,
}) => {
  if (!etapa) return null;

  return (
    <AnimatePresence>
      <motion.div
        id="stage-glass-panel-container"
        style={{
          zIndex: isMobile ? Z_LAYERS.COPILOTO_PANEL : Z_LAYERS.HUD,
          bottom: isMobile ? 0 : '56px', // Barra leyenda (40px) + margen (16px)
        }}
        initial={isMobile ? { y: '100%' } : { x: '100%', opacity: 0 }}
        animate={isMobile ? { y: 0 } : { x: 0, opacity: 1 }}
        exit={isMobile ? { y: '100%' } : { x: '100%', opacity: 0 }}
        transition={{ type: 'spring', damping: 25, stiffness: 220 }}
        className={`fixed text-foreground overflow-y-auto overscroll-contain ${
          isMobile
            ? 'left-0 right-0 max-h-[78dvh] rounded-t-3xl bg-card border-t border-border shadow-panel p-3 pb-24'
            : 'top-[168px] right-4 w-[min(390px,calc(100vw-384px))] min-w-[300px] max-w-[calc(100vw-32px)] rounded-2xl p-0.5'
        }`}
      >
        {isMobile && (
          <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mb-2.5 shrink-0" />
        )}
        <div style={isMobile ? undefined : { paddingBottom: `${Math.min(SAFE_ZONE_FAB, 84)}px` }}>
          <EtapaDetalle
            etapa={etapa}
            etapaIndex={Math.max(0, (proyecto?.etapas || []).findIndex((e: any) => e.id === etapa?.id))}
            proyecto={proyecto}
            onClose={onClose}
            isModal={true}
          />
        </div>
      </motion.div>
    </AnimatePresence>
  );
};
