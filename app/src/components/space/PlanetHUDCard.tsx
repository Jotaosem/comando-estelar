import React, { useState } from 'react';
import type { ProyectoView } from '../../data/proyectoView';
import { User, Building2, ChevronUp, ChevronDown, ExternalLink } from 'lucide-react';
import { LaikaIcon } from '../LaikaIcon';
import * as Popover from '@radix-ui/react-popover';
import { CompartirPopover } from '../CompartirPopover';
import { useNavigationStore } from './navigationStore';
import { Z_LAYERS } from '../../constants/zLayers';

interface PlanetHUDCardProps {
  proyecto: ProyectoView;
  isMobile?: boolean;
}

// Helper para formatear fecha a dd/mm/aaaa
function formatearFecha(fStr?: string | null): string {
  if (!fStr) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(fStr)) {
    const [yyyy, mm, dd] = fStr.split('-');
    return `${dd}/${mm}/${yyyy}`;
  }
  return fStr;
}

function obtenerAreaEjecutora(proyecto: ProyectoView): string {
  const esGestor =
    proyecto.nivel_detalle === 'N3' ||
    Boolean(proyecto.url_origen?.includes('wwp-gestor-proyectos')) ||
    Boolean(proyecto.codigo?.toUpperCase().startsWith('INN-'));
  if (esGestor) return 'Innovación';
  return proyecto.area_nombre || proyecto.area_solicitante || 'Sin asignar';
}

export const PlanetHUDCard: React.FC<PlanetHUDCardProps> = ({ proyecto, isMobile = false }) => {
  const [expandidoMobile, setExpandidoMobile] = useState(false);
  const { abrirChatConProyecto } = useNavigationStore();

  const isCritico = proyecto.semaforo === 'rojo';
  const isAlerta = proyecto.semaforo === 'amarillo';

  const estadoBadge = proyecto.cancelado
    ? { dot: 'bg-muted', text: 'text-muted-foreground', label: 'Cancelado' }
    : isCritico
    ? { dot: 'bg-health-red', text: 'text-health-red', label: 'Crítico' }
    : isAlerta
    ? { dot: 'bg-health-amber', text: 'text-health-amber', label: 'Alerta' }
    : proyecto.cerrado
    ? { dot: 'bg-sand', text: 'text-sand', label: 'Cerrado' }
    : { dot: 'bg-health-green', text: 'text-health-green', label: 'Nominal' };

  const areaSolicitante = proyecto.area_nombre || proyecto.area_solicitante || 'Sin clasificar';
  const areaEjecutora = obtenerAreaEjecutora(proyecto);
  const esGestor =
    proyecto.nivel_detalle === 'N3' ||
    Boolean(proyecto.url_origen?.includes('wwp-gestor-proyectos'));

  const desglose = proyecto.desglose;
  const fechaDestino = formatearFecha(desglose?.fecha || proyecto.fecha_reproyectada);

  return (
    <div
      id="planet-hud-card-container"
      style={{ zIndex: Z_LAYERS.HUD }}
      className={`pointer-events-auto select-none transition-all duration-300 ${
        isMobile
          ? 'fixed bottom-10 left-0 right-0 w-full max-w-full px-3'
          : 'relative w-[340px] max-w-[340px]'
      }`}
    >
      <div className="bg-card/95 rounded-3xl p-3.5 sm:p-4 border border-border shadow-panel backdrop-blur-2xl space-y-2.5 sm:space-y-3 font-sans text-foreground">
        {/* EN MOBILE: Toggle botón colapsar/expandir */}
        {isMobile && (
          <button
            onClick={() => setExpandidoMobile(!expandidoMobile)}
            className="w-full flex items-center justify-between text-[11px] font-mono text-terracotta py-0.5 border-b border-border"
          >
            <span>{expandidoMobile ? 'COLAPSAR DETALLES' : 'EXPANDIR DETALLES'}</span>
            {expandidoMobile ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        )}

        {/* CABECERA RESUMIDA (Visible siempre) */}
        <div>
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono mb-1">
            <span className="text-terracotta uppercase tracking-wider font-semibold truncate">
              {areaSolicitante}
            </span>
            <span className="text-muted-foreground font-semibold shrink-0">
              {proyecto.codigo ? `${proyecto.codigo} · ` : ''}({proyecto.avance_pct}%)
            </span>
          </div>

          <h2
            className="font-sans font-bold text-sm sm:text-base text-foreground truncate tracking-tight"
            title={proyecto.nombre}
          >
            {proyecto.nombre}
          </h2>

          {/* Área que ejecuta el proyecto (siempre visible al entrar al planeta) */}
          <div className="flex items-center gap-1.5 mt-1.5 text-[11px] font-mono text-muted-foreground">
            <Building2 className="w-3.5 h-3.5 text-terracotta shrink-0" />
            <span>
              Ejecuta: <strong className="text-foreground">{areaEjecutora}</strong>
            </span>
            {areaSolicitante !== areaEjecutora && (
              <>
                <span className="text-border-strong">·</span>
                <span className="truncate">
                  Área: <strong className="text-foreground">{areaSolicitante}</strong>
                </span>
              </>
            )}
          </div>

          {/* Fila: Estado, Atraso y Fecha estimada */}
          <div className="flex items-center justify-between text-xs font-mono mt-2 pt-1.5 border-t border-border">
            <div className="flex items-center gap-1.5 font-bold">
              <span className={`w-2 h-2 rounded-full ${estadoBadge.dot}`} />
              <span className={estadoBadge.text}>{estadoBadge.label}</span>
            </div>
            <span
              className={`font-semibold text-[11px] ${
                (proyecto.atraso_dh ?? 0) > 0
                  ? 'text-health-red'
                  : (proyecto.atraso_dh ?? 0) < 0
                  ? 'text-health-green'
                  : 'text-muted-foreground'
              }`}
            >
              Atraso {proyecto.atraso_dh !== null ? `${proyecto.atraso_dh > 0 ? '+' : ''}${proyecto.atraso_dh} dh` : '—'}
            </span>
            <span className="text-[11px] text-muted-foreground">
              Est: <strong className="text-foreground">{formatearFecha(proyecto.fecha_reproyectada)}</strong>
            </span>
          </div>
        </div>

        {/* CONTENIDO COMPLETO (Visible en Desktop o Mobile Expandido) */}
        {(!isMobile || expandidoMobile) && (
          <div className="space-y-2.5 sm:space-y-3 pt-1">
            <div
              className="text-xs text-muted-foreground line-clamp-2 leading-relaxed"
              title={proyecto.descripcion || 'Sin descripción'}
            >
              {proyecto.descripcion ? (
                <span>{proyecto.descripcion}</span>
              ) : (
                <span className="italic text-muted-foreground/60">Sin descripción</span>
              )}
            </div>

            {/* SEPARADOR FECHAS COMPLETAS */}
            <div className="border-t border-border pt-2 text-[11px] font-mono text-muted-foreground flex items-center justify-between gap-1 flex-wrap">
              <span>
                Estimada <strong className="text-foreground">{formatearFecha(proyecto.fecha_reproyectada)}</strong>
              </span>
              <span className="text-border-strong">·</span>
              <span>
                Comprometida <strong className="text-foreground">{formatearFecha(proyecto.fecha_comprometida)}</strong>
              </span>
            </div>

            {/* RESPONSABLE + BOTONES (Fórmula y Compartir) */}
            <div className="border-t border-border pt-2 flex items-center justify-between text-xs font-mono">
              <div className="flex items-center gap-1.5 text-muted-foreground truncate max-w-[130px]">
                <User className="w-3.5 h-3.5 text-terracotta shrink-0" />
                <span className="truncate font-sans font-medium text-foreground">
                  {proyecto.responsable_comunicar_nombre}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Popover Fórmula con desglose real auditable */}
                <Popover.Root>
                  <Popover.Trigger asChild>
                    <button
                      className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface hover:bg-muted border border-border text-foreground font-mono text-[11px] transition-colors"
                      title="Ver fórmula auditada"
                    >
                      <span>ƒ Fórmula</span>
                    </button>
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content
                      side={isMobile ? 'top' : 'right'}
                      align="start"
                      collisionPadding={16}
                      avoidCollisions={true}
                      style={{ zIndex: Z_LAYERS.POPOVER_DROPDOWN }}
                      className="w-[290px] max-w-[310px] p-3 rounded-2xl bg-card border border-border shadow-panel backdrop-blur-xl text-xs font-mono text-foreground animate-in fade-in zoom-in-95"
                    >
                      {desglose && Array.isArray(desglose.etapas) ? (
                        <div className="space-y-1 leading-relaxed">
                          <div className="text-muted-foreground">Base: {formatearFecha(desglose.base)}</div>
                          {desglose.etapas
                            .filter((et: any) => et.dias > 0)
                            .slice(0, 5)
                            .map((et: any, i: number) => (
                              <div key={i} className="text-foreground truncate">
                                + {et.dias} dh ({et.nombre})
                              </div>
                            ))}
                          {Array.isArray(desglose.bloqueos) && desglose.bloqueos.length > 0 && (
                            <div className="text-health-amber">
                              + {desglose.bloqueos.reduce((acc: number, b: any) => acc + (b.dias || 5), 0)} dh por{' '}
                              {desglose.bloqueos.length} bloqueo(s)
                            </div>
                          )}
                          <div className="border-t border-border my-1 pt-1 font-bold text-foreground">
                            = {desglose.total_dh ?? 0} días hábiles → {fechaDestino}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1 leading-relaxed">
                          <div className="text-muted-foreground">Regla provisoria (N1)</div>
                          <div className="text-foreground">
                            Fecha objetivo: <strong>{formatearFecha(proyecto.fecha_comprometida)}</strong>
                          </div>
                          {proyecto.motivos_semaforo?.length > 0 && (
                            <div className="text-[11px] text-muted-foreground pt-1 border-t border-border">
                              {proyecto.motivos_semaforo[0]}
                            </div>
                          )}
                        </div>
                      )}
                      <Popover.Arrow className="fill-card stroke-border" />
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>

                <CompartirPopover
                  proyecto={proyecto}
                  onToast={(msg) => {
                    const el = document.createElement('div');
                    el.innerText = msg;
                    el.className =
                      'fixed bottom-6 right-6 z-50 px-4 py-2 rounded-full bg-foreground text-background font-mono font-bold text-xs shadow-panel animate-in fade-in zoom-in-95';
                    document.body.appendChild(el);
                    setTimeout(() => el.remove(), 2200);
                  }}
                />
              </div>
            </div>

            {/* ACCIONES: LAIKA + ABRIR EN FUENTE */}
            <div className="pt-2 border-t border-border flex items-center gap-2">
              <button
                onClick={() => abrirChatConProyecto(proyecto.id)}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-surface hover:bg-muted border border-border text-foreground font-sans text-xs font-semibold transition-colors"
              >
                <LaikaIcon className="w-4 h-4 text-terracotta shrink-0" />
                <span>LAIKA</span>
              </button>
              {proyecto.url_origen && (
                <a
                  href={proyecto.url_origen}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1 py-2 px-3 rounded-xl bg-terracotta hover:opacity-90 text-white font-sans text-xs font-semibold transition-all shadow-cta shrink-0"
                  title={esGestor ? 'Abrir en WWP Gestor' : 'Abrir en Notion'}
                >
                  <span>{esGestor ? 'Gestor' : 'Notion'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
