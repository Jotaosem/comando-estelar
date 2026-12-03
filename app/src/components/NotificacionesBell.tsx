import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Info,
  Rocket,
  Lock,
  Unlock,
  ServerCrash,
  ArrowUpRight,
} from 'lucide-react';
import type { UsuarioPrueba } from './DevUserSelector';
import { useNotificaciones, type NotificacionItem } from '../hooks/useNotificaciones';

function tiempoRelativo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'ahora';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `hace ${min} min`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  const dias = Math.floor(hrs / 24);
  if (dias === 1) return 'ayer';
  if (dias < 7) return `hace ${dias} días`;
  return new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' });
}

function iconoNotificacion(n: NotificacionItem) {
  if (n.tipo === 'sync_error') {
    return <ServerCrash className="w-4 h-4 text-health-red shrink-0" />;
  }
  if (n.tipo === 'sync_atraso') {
    return <AlertTriangle className="w-4 h-4 text-health-amber shrink-0" />;
  }
  if (n.tipo === 'bloqueo_nuevo') {
    return <Lock className="w-4 h-4 text-health-amber shrink-0" />;
  }
  if (n.tipo === 'bloqueo_resuelto') {
    return <Unlock className="w-4 h-4 text-health-green shrink-0" />;
  }
  if (n.tipo === 'avance_etapa') {
    return <Rocket className="w-4 h-4 text-terracotta shrink-0" />;
  }
  if (n.severidad === 'error') {
    return <AlertCircle className="w-4 h-4 text-health-red shrink-0" />;
  }
  if (n.severidad === 'alerta') {
    return <AlertTriangle className="w-4 h-4 text-health-amber shrink-0" />;
  }
  if (n.severidad === 'exito') {
    return <CheckCircle2 className="w-4 h-4 text-health-green shrink-0" />;
  }
  return <Info className="w-4 h-4 text-terracotta shrink-0" />;
}

interface NotificacionesBellProps {
  usuarioActual: UsuarioPrueba;
}

export const NotificacionesBell: React.FC<NotificacionesBellProps> = ({ usuarioActual }) => {
  const navigate = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const [filtro, setFiltro] = useState<'todas' | 'sistema' | 'proyecto' | 'no_leidas'>('todas');
  const containerRef = useRef<HTMLDivElement>(null);

  const esSinPerfil = usuarioActual.rol === 'Sin perfil';
  const esAdmin = usuarioActual.rol === 'Admin';

  const { notificaciones, noLeidasCount, marcarLeida, marcarTodasLeidas, refetch } =
    useNotificaciones(usuarioActual);

  useEffect(() => {
    if (!abierto) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAbierto(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [abierto]);

  if (esSinPerfil) {
    return null;
  }

  const filtradas = notificaciones.filter((n) => {
    if (filtro === 'sistema') return n.categoria === 'sistema';
    if (filtro === 'proyecto') return n.categoria === 'proyecto';
    if (filtro === 'no_leidas') return !n.leida_en;
    return true;
  });

  const handleAbrirNotificacion = (item: NotificacionItem) => {
    if (!item.leida_en) {
      marcarLeida(item.id);
    }
    setAbierto(false);
    navigate(item.url_destino);
  };

  return (
    <div ref={containerRef} className="relative z-50">
      <button
        type="button"
        onClick={() => {
          const next = !abierto;
          setAbierto(next);
          if (next) void refetch();
        }}
        className={`relative w-9 h-9 rounded-full border bg-card flex items-center justify-center transition-colors cursor-pointer ${
          abierto
            ? 'border-terracotta text-terracotta ring-2 ring-terracotta/40'
            : noLeidasCount > 0
            ? 'border-terracotta/60 text-foreground hover:border-terracotta'
            : 'border-border text-muted-foreground hover:text-foreground hover:border-border-strong'
        }`}
        title={
          noLeidasCount > 0
            ? `Notificaciones (${noLeidasCount} sin leer)`
            : 'Notificaciones'
        }
        aria-label="Abrir notificaciones"
        aria-expanded={abierto}
      >
        <Bell className="w-4 h-4" />
        {noLeidasCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-terracotta text-white font-mono text-[10px] font-bold flex items-center justify-center shadow-sm">
            {noLeidasCount > 9 ? '9+' : noLeidasCount}
          </span>
        )}
      </button>

      {abierto && (
        <div
          role="dialog"
          aria-label="Centro de notificaciones"
          className="absolute right-0 mt-2 w-[360px] max-w-[92vw] rounded-2xl bg-card border border-border shadow-panel backdrop-blur-xl overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150"
        >
          {/* Cabecera */}
          <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 bg-surface/60">
            <div>
              <h3 className="text-xs font-bold text-foreground uppercase tracking-wider font-mono">
                Notificaciones
              </h3>
              <p className="text-[10px] text-muted-foreground font-mono">
                {noLeidasCount > 0
                  ? `${noLeidasCount} pendiente${noLeidasCount === 1 ? '' : 's'} de lectura`
                  : 'Todo al día'}
              </p>
            </div>
            {noLeidasCount > 0 && (
              <button
                type="button"
                onClick={marcarTodasLeidas}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-mono font-semibold text-terracotta hover:bg-terracotta/10 transition-colors cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Marcar leídas</span>
              </button>
            )}
          </div>

          {/* Filtros según rol */}
          <div className="px-3 py-2 border-b border-border flex items-center gap-1.5 font-mono text-[10px] bg-surface/30">
            <button
              type="button"
              onClick={() => setFiltro('todas')}
              className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                filtro === 'todas'
                  ? 'bg-terracotta text-white font-semibold'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              Todas ({notificaciones.length})
            </button>
            {esAdmin ? (
              <>
                <button
                  type="button"
                  onClick={() => setFiltro('sistema')}
                  className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                    filtro === 'sistema'
                      ? 'bg-terracotta text-white font-semibold'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                  }`}
                >
                  Sistema y Bots
                </button>
                <button
                  type="button"
                  onClick={() => setFiltro('proyecto')}
                  className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                    filtro === 'proyecto'
                      ? 'bg-terracotta text-white font-semibold'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                  }`}
                >
                  Proyectos
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setFiltro('no_leidas')}
                className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                  filtro === 'no_leidas'
                    ? 'bg-terracotta text-white font-semibold'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                Sin leer ({noLeidasCount})
              </button>
            )}
          </div>

          {/* Lista de notificaciones */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-border/60 overscroll-contain">
            {filtradas.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <Bell className="w-7 h-7 text-muted-foreground/40 mx-auto" />
                <p className="text-xs font-semibold text-foreground">Sin notificaciones nuevas</p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {esAdmin
                    ? 'Solo te avisaremos si falla una sincronización, hay atraso de datos o avanza un proyecto donde participas.'
                    : 'Te avisaremos cuando un proyecto asignado avance de etapa, cruce un hito o abra/resuelva un bloqueo.'}
                </p>
              </div>
            ) : (
              filtradas.map((item) => {
                const esNoLeida = !item.leida_en;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleAbrirNotificacion(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-surface/80 cursor-pointer group ${
                      esNoLeida ? 'bg-terracotta/[0.04]' : ''
                    }`}
                  >
                    <div className="mt-0.5 p-1.5 rounded-xl bg-surface border border-border">
                      {iconoNotificacion(item)}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`text-xs leading-snug ${
                            esNoLeida
                              ? 'font-bold text-foreground'
                              : 'font-medium text-foreground/85'
                          }`}
                        >
                          {item.titulo}
                        </span>
                        {esNoLeida && (
                          <span className="w-2 h-2 rounded-full bg-terracotta shrink-0 mt-1" />
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-2">
                        {item.cuerpo}
                      </p>
                      <div className="flex items-center justify-between pt-0.5 text-[10px] font-mono text-muted-foreground/80">
                        <span>{tiempoRelativo(item.creado_en)}</span>
                        <span className="inline-flex items-center gap-0.5 text-terracotta opacity-80 group-hover:opacity-100">
                          <span>{item.categoria === 'sistema' ? 'Ver ejecución' : 'Ver avance'}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Pie rápido para Admin */}
          {esAdmin && (
            <div className="px-4 py-2 border-t border-border bg-surface/40 flex items-center justify-between text-[10px] font-mono">
              <span className="text-muted-foreground">Seguimiento de bots n8n</span>
              <button
                type="button"
                onClick={() => {
                  setAbierto(false);
                  navigate('/admin?tab=fuentes');
                }}
                className="text-terracotta hover:underline font-semibold cursor-pointer"
              >
                Ir a Fuentes y Logs →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
