import React, { useEffect, useState, useCallback } from 'react';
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

export const DatosAl: React.FC = () => {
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
    const onSyncUpdated = () => cargar();
    window.addEventListener('comando-estelar:sync-updated', onSyncUpdated);
    return () => window.removeEventListener('comando-estelar:sync-updated', onSyncUpdated);
  }, [cargar]);

  const esDesfaseCritico = desfaseHoras > 6;
  const tooltipCompleto = ultimaSync
    ? `Última sincronización: ${new Date(ultimaSync).toLocaleString('es-CL')}`
    : 'Última sincronización registrada';

  return (
    <div
      title={tooltipCompleto}
      className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-card border border-border text-[11px] font-mono text-muted-foreground select-none"
    >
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
    </div>
  );
};
