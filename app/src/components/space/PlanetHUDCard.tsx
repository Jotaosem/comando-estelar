import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ProyectoView } from '../../data/proyectoView';
import {
  User,
  Building2,
  ChevronUp,
  ChevronDown,
  ExternalLink,
  FileText,
  ArrowUpRight,
  ShieldAlert,
} from 'lucide-react';
import { LaikaIcon } from '../LaikaIcon';
import * as Popover from '@radix-ui/react-popover';
import { CompartirPopover } from '../CompartirPopover';
import { useNavigationStore } from './navigationStore';
import { Z_LAYERS } from '../../constants/zLayers';
import {
  obtenerFuenteProyecto,
  obtenerAreaEjecutora,
  formatearFechaHumana,
} from '../../lib/proyectoFormato';

interface PlanetHUDCardProps {
  proyecto: ProyectoView;
  isMobile?: boolean;
}

export const PlanetHUDCard: React.FC<PlanetHUDCardProps> = ({ proyecto, isMobile = false }) => {
  const navigate = useNavigate();
  const [expandidoMobile, setExpandidoMobile] = useState(false);
  const { abrirChatConProyecto, seleccionarProyecto } = useNavigationStore();

  const isCritico = proyecto.semaforo === 'rojo';
  const isAlerta = proyecto.semaforo === 'amarillo';
  const isPausado =
    proyecto.fase_macro === 'Pausado' ||
    proyecto.etapa_actual_nombre?.toLowerCase() === 'pausado';

  const estadoBadge = proyecto.cancelado
    ? { dot: 'bg-muted-foreground', text: 'text-muted-foreground', bg: 'bg-surface border-border', label: 'Cancelado' }
    : isPausado
    ? { dot: 'bg-health-amber', text: 'text-health-amber', bg: 'bg-health-amber-soft border-health-amber/40', label: 'Pausado' }
    : isCritico
    ? { dot: 'bg-health-red', text: 'text-health-red', bg: 'bg-health-red-soft border-health-red/40', label: 'Crítico' }
    : isAlerta
    ? { dot: 'bg-health-amber', text: 'text-health-amber', bg: 'bg-health-amber-soft border-health-amber/40', label: 'Alerta' }
    : proyecto.cerrado
    ? { dot: 'bg-taupe', text: 'text-foreground', bg: 'bg-surface border-border-strong', label: 'Cerrado' }
    : { dot: 'bg-health-green', text: 'text-health-green', bg: 'bg-health-green-soft border-health-green/40', label: 'Nominal' };

  const areaSolicitante = proyecto.area_nombre || proyecto.area_solicitante || 'Sin clasificar';
  const areaEjecutora = obtenerAreaEjecutora(proyecto);
  const fuente = obtenerFuenteProyecto(proyecto);

  const desglose = proyecto.desglose;
  const fechaDestino = formatearFechaHumana(desglose?.fecha || proyecto.fecha_reproyectada, '—');
  const avanceSeguro = Math.min(100, Math.max(0, proyecto.avance_pct || 0));

  const abrirFichaCompleta = () => {
    seleccionarProyecto(proyecto);
    navigate(`/proyectos/${proyecto.id}`);
  };

  return (
    <div
      id="planet-hud-card-container"
      style={{ zIndex: Z_LAYERS.HUD }}
      className={`pointer-events-auto select-none transition-all duration-300 ${
        isMobile
          ? 'fixed bottom-12 left-3 right-3 w-auto max-w-full'
          : 'relative w-[min(350px,calc(100vw-32px))]'
      }`}
    >
      <div
        className={`bg-card/95 rounded-3xl p-3.5 sm:p-4 border border-border-strong shadow-panel backdrop-blur-2xl space-y-3 font-sans text-foreground ${
          isMobile
            ? expandidoMobile
              ? 'max-h-[62dvh] overflow-y-auto'
              : ''
            : 'max-h-[calc(100dvh-205px)] overflow-y-auto'
        }`}
      >
        {/* EN MOBILE: barra superior compacta con toggle expandir/colapsar */}
        {isMobile && (
          <button
            type="button"
            onClick={() => setExpandidoMobile(!expandidoMobile)}
            className="w-full flex items-center justify-between text-[11px] font-mono font-semibold text-terracotta-text pb-1.5 border-b border-border cursor-pointer"
          >
            <span>{expandidoMobile ? 'COLAPSAR RESUMEN' : 'VER DETALLE DEL PROYECTO'}</span>
            {expandidoMobile ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        )}

        {/* CABECERA RESUMIDA CLICKEABLE -> ABRE FICHA COMPLETA */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-terracotta-text uppercase tracking-wider font-bold truncate">
              {areaSolicitante}
            </span>
            <span className="font-mono text-muted-foreground font-medium shrink-0">
              {proyecto.codigo ? `${proyecto.codigo} · ` : ''}
              <strong className="text-foreground font-bold">{avanceSeguro}%</strong>
            </span>
          </div>

          <button
            type="button"
            data-hud-open-detail="true"
            onClick={abrirFichaCompleta}
            className="w-full text-left group cursor-pointer rounded-xl -mx-1.5 px-1.5 py-1 hover:bg-surface/80 transition-colors"
            title="Abrir ficha completa del proyecto"
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-display font-bold text-base sm:text-lg text-foreground group-hover:text-terracotta-text transition-colors leading-snug line-clamp-2 tracking-tight">
                {proyecto.nombre}
              </h2>
              <ArrowUpRight className="w-4 h-4 text-muted-foreground group-hover:text-terracotta shrink-0 mt-1 transition-colors" />
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${avanceSeguro}%`,
                  backgroundColor: 'var(--viz-average)',
                }}
              />
            </div>
          </button>

          {/* Estado + Atraso en una sola lectura clara */}
          <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${estadoBadge.bg} ${estadoBadge.text}`}
            >
              <span className={`w-2 h-2 rounded-full ${estadoBadge.dot}`} />
              <span>{estadoBadge.label}</span>
            </span>

            <span
              className={`font-mono font-bold text-xs ${
                (proyecto.atraso_dh ?? 0) > 0
                  ? 'text-health-red'
                  : (proyecto.atraso_dh ?? 0) < 0
                  ? 'text-health-green'
                  : 'text-muted-foreground'
              }`}
            >
              {proyecto.atraso_dh !== null
                ? proyecto.atraso_dh > 0
                  ? `Atraso +${proyecto.atraso_dh} dh`
                  : proyecto.atraso_dh < 0
                  ? `${Math.abs(proyecto.atraso_dh)} dh adelantado`
                  : 'Al día'
                : 'Sin compromiso'}
            </span>
          </div>
        </div>

        {/* CONTENIDO COMPLETO (Desktop siempre visible; Mobile cuando está expandido) */}
        {(!isMobile || expandidoMobile) && (
          <div className="space-y-3 pt-1.5 border-t border-border">
            {/* Grilla 2x2 de información clave sin redundancia */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-surface p-2.5 rounded-xl border border-border min-w-0">
                <span className="text-[11px] text-muted-foreground block">Etapa actual</span>
                <span className="font-semibold text-sm text-foreground truncate block mt-0.5" title={proyecto.etapa_actual_nombre}>
                  {proyecto.etapa_actual_nombre || proyecto.fase_macro || '—'}
                </span>
              </div>
              <div className="bg-surface p-2.5 rounded-xl border border-border min-w-0">
                <span className="text-[11px] text-muted-foreground block">Ejecuta</span>
                <span className="font-semibold text-sm text-foreground truncate flex items-center gap-1 mt-0.5">
                  <Building2 className="w-3.5 h-3.5 text-terracotta shrink-0" />
                  <span className="truncate">{areaEjecutora}</span>
                </span>
              </div>
              <div className="bg-surface p-2.5 rounded-xl border border-border">
                <span className="text-[11px] text-muted-foreground block">Fecha estimada</span>
                <strong className="font-mono text-foreground text-sm block mt-0.5">
                  {formatearFechaHumana(proyecto.fecha_reproyectada, '—')}
                </strong>
              </div>
              <div className="bg-surface p-2.5 rounded-xl border border-border">
                <span className="text-[11px] text-muted-foreground block">Comprometida</span>
                <strong className="font-mono text-foreground text-sm block mt-0.5">
                  {formatearFechaHumana(proyecto.fecha_comprometida, '—')}
                </strong>
              </div>
            </div>

            {proyecto.bloqueos_abiertos > 0 && (
              <button
                type="button"
                onClick={abrirFichaCompleta}
                className="w-full px-2.5 py-1.5 rounded-xl bg-health-red-soft border border-health-red/40 text-health-red text-[11px] font-mono font-semibold flex items-center justify-between gap-2 cursor-pointer hover:opacity-90 transition-opacity"
              >
                <span className="flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {proyecto.bloqueos_abiertos} bloqueo{proyecto.bloqueos_abiertos > 1 ? 's' : ''} abierto{proyecto.bloqueos_abiertos > 1 ? 's' : ''}
                  </span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}

            {proyecto.descripcion && (
              <p
                className="text-xs text-muted-foreground line-clamp-2 leading-relaxed"
                title={proyecto.descripcion}
              >
                {proyecto.descripcion}
              </p>
            )}

            {/* RESPONSABLE + FÓRMULA + COMPARTIR */}
            <div className="border-t border-border pt-2 flex items-center justify-between gap-2 text-xs font-mono">
              <div className="flex items-center gap-1.5 text-muted-foreground min-w-0 flex-1">
                <User className="w-3.5 h-3.5 text-terracotta shrink-0" />
                <span className="truncate font-sans font-medium text-foreground">
                  {proyecto.responsable_comunicar_nombre || 'Sin responsable'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Popover.Root>
                  <Popover.Trigger asChild>
                    <button
                      type="button"
                      className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface hover:bg-muted border border-border text-foreground font-mono text-[11px] transition-colors cursor-pointer"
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
                      className="w-[min(290px,calc(100vw-32px))] p-3 rounded-2xl bg-card border border-border shadow-panel backdrop-blur-xl text-xs font-mono text-foreground animate-in fade-in zoom-in-95"
                    >
                      {desglose && Array.isArray(desglose.etapas) ? (
                        <div className="space-y-1 leading-relaxed">
                          <div className="text-muted-foreground">Base: {formatearFechaHumana(desglose.base, '—')}</div>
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
                          <div className="text-muted-foreground">Cálculo desde {fuente.nombre}</div>
                          <div className="text-foreground">
                            Fecha objetivo: <strong>{formatearFechaHumana(proyecto.fecha_comprometida, '—')}</strong>
                          </div>
                          {proyecto.motivos_semaforo?.length > 0 && (
                            <div className="text-xs text-muted-foreground pt-1 border-t border-border">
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

            {/* ACCIONES PRINCIPALES: FICHA COMPLETA + LAIKA + FUENTE */}
            <div className="pt-2 border-t border-border flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={abrirFichaCompleta}
                className="flex-1 min-w-[120px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-terracotta hover:opacity-90 text-white font-sans text-xs font-semibold transition-all shadow-cta cursor-pointer"
                title="Abrir ficha completa del proyecto"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>Ficha completa</span>
              </button>
              <button
                type="button"
                onClick={() => abrirChatConProyecto(proyecto.id)}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-surface hover:bg-muted border border-border text-foreground font-sans text-xs font-semibold transition-colors cursor-pointer"
                title="Consultar a LAIKA sobre este proyecto"
              >
                <LaikaIcon className="w-4 h-4 text-terracotta shrink-0" />
                <span>LAIKA</span>
              </button>
              {proyecto.url_origen && (
                <a
                  href={proyecto.url_origen}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1 py-2 px-2.5 rounded-xl bg-surface hover:bg-muted border border-border text-foreground font-sans text-xs font-semibold transition-colors shrink-0"
                  title={fuente.etiquetaLink}
                >
                  <span>{fuente.etiquetaCorta}</span>
                  <ExternalLink className="w-3 h-3 text-terracotta" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
