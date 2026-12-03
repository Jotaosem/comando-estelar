import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Clock, AlertTriangle } from 'lucide-react';

function esMismoDia(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function formatearDatosAl(dStr: string | null, ahora: Date = new Date()): string {
  if (!dStr) return '09:00';
  try {
    const d = new Date(dStr);
    if (Number.isNaN(d.getTime())) return '09:00';

    const hora = d.toLocaleTimeString('es-CL', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    if (esMismoDia(d, ahora)) {
      return hora;
    }

    const fecha = d.toLocaleDateString('es-CL', {
      day: '2-digit',
      month: '2-digit',
    });
    return `${fecha} ${hora}`;
  } catch {
    return '09:00';
  }
}

interface DatosAlProps {
  esAdmin?: boolean;
}

export const DatosAl: React.FC<DatosAlProps> = ({ esAdmin = false }) => {
  const navigate = useNavigate();
  const [ultimaSync, setUltimaSync] = useState<string | null>(null);
  const [desfaseHoras, setDesfaseHoras] = useState<number>(0);

  const cargar = useCallback(() => {
    Promise.resolve(supabase.rpc('ultima_sincronizacion'))
      .then(({ data, error }) => {
        if (!error && data) {
          setUltimaSync(data);
          const diffMs = Date.now() - new Date(data).getTime();
          const diffHrs = diffMs / (1000 * 60 * 60);
          setDesfaseHoras(diffHrs);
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

  const esDesfaseCritico = desfaseHoras > 6;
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
      <span>Datos al {formatearDatosAl(ultimaSync)}</span>
      {esDesfaseCritico && (
        <span className="text-[10px] text-health-amber font-semibold hidden lg:inline">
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
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-card border border-border hover:border-terracotta/60 text-[11px] font-mono text-muted-foreground hover:text-foreground transition-colors select-none cursor-pointer"
      >
        {contenido}
      </button>
    );
  }

  return (
    <div
      title={tooltipCompleto}
      className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-card border border-border text-[11px] font-mono text-muted-foreground select-none"
    >
      {contenido}
    </div>
  );
};
