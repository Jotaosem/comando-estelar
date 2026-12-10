import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Clock, AlertTriangle } from 'lucide-react';
import { formatearEtiquetaSync } from '../lib/proyectoFormato';

function evaluarDesfaseCritico(ultimaSync: string | null, ahora: Date = new Date()): boolean {
  if (!ultimaSync) return false;
  const d = new Date(ultimaSync);
  if (Number.isNaN(d.getTime())) return false;
  const diffHrs = (ahora.getTime() - d.getTime()) / (1000 * 60 * 60);

  // El cron oficial corre lun-vie a las 08:00, 13:00 y 18:00.
  // Evitar falsas alertas de madrugada o fin de semana cuando la última sync de las 18:00 fue correcta.
  const dia = ahora.getDay(); // 0=Dom, 6=Sab
  const hora = ahora.getHours();
  const esHorarioHabil = dia >= 1 && dia <= 5 && hora >= 9 && hora <= 19;

  if (esHorarioHabil) {
    return diffHrs > 6;
  }
  return diffHrs > 72;
}

interface DatosAlProps {
  esAdmin?: boolean;
}

export const DatosAl: React.FC<DatosAlProps> = ({ esAdmin = false }) => {
  const navigate = useNavigate();
  const [ultimaSync, setUltimaSync] = useState<string | null>(null);
  const [esDesfaseCritico, setEsDesfaseCritico] = useState<boolean>(false);

  const cargar = useCallback(() => {
    Promise.resolve(supabase.rpc('ultima_sincronizacion'))
      .then(({ data, error }) => {
        if (!error && data) {
          setUltimaSync(data);
          setEsDesfaseCritico(evaluarDesfaseCritico(data));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    cargar();
    const intervalId = window.setInterval(cargar, 5 * 60 * 1000);
    const onSyncUpdated = () => cargar();
    const onFocus = () => cargar();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') cargar();
    };

    window.addEventListener('comando-estelar:sync-updated', onSyncUpdated);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('comando-estelar:sync-updated', onSyncUpdated);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [cargar]);

  const etiqueta = formatearEtiquetaSync(ultimaSync);
  const tooltipCompleto = ultimaSync
    ? `Última sincronización: ${new Date(ultimaSync).toLocaleString('es-CL')}${esAdmin ? ' · Clic para ver historial en Fuentes' : ''}`
    : 'Última sincronización registrada';

  const contenido = (
    <>
      {esDesfaseCritico ? (
        <AlertTriangle className="w-3.5 h-3.5 text-health-amber shrink-0" />
      ) : (
        <Clock className="w-3.5 h-3.5 text-terracotta shrink-0" />
      )}
      <span className="font-sans">
        {etiqueta.prefijo}{' '}
        <strong className="font-mono font-semibold text-foreground">{etiqueta.tiempo}</strong>
      </span>
      {esDesfaseCritico && (
        <span className="text-[11px] font-sans text-health-amber font-semibold hidden lg:inline">
          (&gt;6h sin sync)
        </span>
      )}
    </>
  );

  if (esAdmin) {
    return (
      <button
        type="button"
        onClick={() => navigate('/admin?tab=fuentes')}
        title={tooltipCompleto}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-card border border-border hover:border-terracotta/60 text-xs text-muted-foreground hover:text-foreground transition-colors select-none cursor-pointer"
      >
        {contenido}
      </button>
    );
  }

  return (
    <div
      title={tooltipCompleto}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-card border border-border text-xs text-muted-foreground select-none"
    >
      {contenido}
    </div>
  );
};
