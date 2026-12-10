export type FuenteProyectoId = 'gestor_wwp' | 'notion';

export interface InfoFuenteProyecto {
  id: FuenteProyectoId;
  nombre: 'WWP Gestor' | 'Notion';
  etiquetaLink: 'Abrir en WWP Gestor' | 'Abrir en Notion';
  etiquetaCorta: 'Gestor' | 'Notion';
}

export function obtenerFuenteProyecto(proyecto?: {
  nivel_detalle?: string | null;
  url_origen?: string | null;
  codigo?: string | null;
} | null): InfoFuenteProyecto {
  const esGestor =
    proyecto?.nivel_detalle === 'N3' ||
    Boolean(proyecto?.url_origen?.includes('wwp-gestor-proyectos')) ||
    Boolean(proyecto?.codigo?.toUpperCase().startsWith('INN-'));

  if (esGestor) {
    return {
      id: 'gestor_wwp',
      nombre: 'WWP Gestor',
      etiquetaLink: 'Abrir en WWP Gestor',
      etiquetaCorta: 'Gestor',
    };
  }

  return {
    id: 'notion',
    nombre: 'Notion',
    etiquetaLink: 'Abrir en Notion',
    etiquetaCorta: 'Notion',
  };
}

export function obtenerAreaEjecutora(proyecto?: {
  nivel_detalle?: string | null;
  url_origen?: string | null;
  codigo?: string | null;
  area_nombre?: string | null;
  area_solicitante?: string | null;
} | null): string {
  if (obtenerFuenteProyecto(proyecto).id === 'gestor_wwp') {
    return 'Innovación';
  }
  return proyecto?.area_nombre || proyecto?.area_solicitante || 'Sin asignar';
}

export type EstadoTareaCanonico = 'Bloqueada' | 'En curso' | 'Pendiente' | 'Completada';

export interface EstadoTareaNormalizado {
  canonico: EstadoTareaCanonico;
  etiqueta: string;
  prioridad: number;
}

export function normalizarEstadoTarea(raw?: string | null): EstadoTareaNormalizado {
  const norm = String(raw || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s-]+/g, '_');

  if (
    norm === 'COMPLETADA' ||
    norm === 'COMPLETADO' ||
    norm === 'FINALIZADA' ||
    norm === 'FINALIZADO' ||
    norm === 'HECHA' ||
    norm === 'HECHO' ||
    norm === 'DONE' ||
    norm === 'CERRADA' ||
    norm === 'CERRADO' ||
    norm === 'TERMINADA' ||
    norm === 'TERMINADO'
  ) {
    return { canonico: 'Completada', etiqueta: 'Completada', prioridad: 4 };
  }

  if (
    norm === 'BLOQUEADA' ||
    norm === 'BLOQUEADO' ||
    norm === 'BLOCKED' ||
    norm === 'DETENIDA' ||
    norm === 'DETENIDO'
  ) {
    return { canonico: 'Bloqueada', etiqueta: 'Bloqueada', prioridad: 1 };
  }

  if (
    norm === 'EN_CURSO' ||
    norm === 'EN_PROGRESO' ||
    norm === 'IN_PROGRESS' ||
    norm === 'ACTIVA' ||
    norm === 'ACTIVO' ||
    norm === 'REVISION' ||
    norm === 'EN_REVISION'
  ) {
    return { canonico: 'En curso', etiqueta: 'En curso', prioridad: 2 };
  }

  return { canonico: 'Pendiente', etiqueta: 'Pendiente', prioridad: 3 };
}

export function formatearFechaHumana(valor?: string | null, fallback = 'Por definir'): string {
  if (!valor) return fallback;
  const s = String(valor).trim();
  if (!s) return fallback;

  const matchIsoDate = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (matchIsoDate) {
    return `${matchIsoDate[3]}/${matchIsoDate[2]}/${matchIsoDate[1]}`;
  }

  return s;
}

export function formatearFechaHoraHumana(valor?: string | null, fallback = 'Reciente'): string {
  if (!valor) return fallback;
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return formatearFechaHumana(valor, fallback);
  return d.toLocaleString('es-CL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface EtiquetaSync {
  prefijo: string;
  tiempo: string;
  esHoy: boolean;
}

export function formatearEtiquetaSync(dStr: string | null, ahora: Date = new Date()): EtiquetaSync {
  if (!dStr) {
    return { prefijo: 'Sincronizado hoy', tiempo: '09:00', esHoy: true };
  }
  try {
    const d = new Date(dStr);
    if (Number.isNaN(d.getTime())) {
      return { prefijo: 'Sincronizado hoy', tiempo: '09:00', esHoy: true };
    }

    const hora = d.toLocaleTimeString('es-CL', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const mismoDia =
      d.getFullYear() === ahora.getFullYear() &&
      d.getMonth() === ahora.getMonth() &&
      d.getDate() === ahora.getDate();

    if (mismoDia) {
      return { prefijo: 'Sincronizado hoy', tiempo: hora, esHoy: true };
    }

    const fecha = d.toLocaleDateString('es-CL', {
      day: '2-digit',
      month: '2-digit',
    });
    return { prefijo: 'Datos al', tiempo: `${fecha} ${hora}`, esHoy: false };
  } catch {
    return { prefijo: 'Sincronizado hoy', tiempo: '09:00', esHoy: true };
  }
}

export function obtenerNumeroEtapaHumano(etapa: { orden?: number | null }, etapas: Array<{ orden?: number | null }>, fallbackIdx = 0): number {
  const tieneCero = etapas.some((e) => Number(e?.orden) === 0);
  if (typeof etapa?.orden === 'number' && !Number.isNaN(etapa.orden)) {
    return tieneCero ? etapa.orden + 1 : etapa.orden;
  }
  return fallbackIdx + 1;
}

export function tieneValorReal(valor?: string | null | number): boolean {
  if (valor === null || valor === undefined) return false;
  const txt = String(valor).trim();
  if (!txt) return false;
  const lower = txt.toLowerCase();
  return lower !== 'null' && lower !== 'undefined' && lower !== 'n/a' && lower !== 'sin dato';
}

const ETIQUETAS_CAMPO: Record<string, string> = {
  estado: 'Estado',
  etapa: 'Etapa',
  fecha_comprometida: 'Fecha comprometida',
  fecha_estimada: 'Fecha estimada',
  avance_pct: 'Porcentaje de avance',
  responsable: 'Responsable',
  bloqueo: 'Bloqueo',
  tarea: 'Tarea',
  proyecto: 'Proyecto',
  inicio_real: 'Inicio real',
  fin_real: 'Término real',
};

export function formatearEventoHumano(
  ev: {
    tipo?: string | null;
    entidad?: string | null;
    campo?: string | null;
    descripcion?: string | null;
    valor_anterior?: unknown;
    valor_nuevo?: unknown;
  },
  fuenteNombre: string
): { etiquetaTipo: string; texto: string; esRetroceso: boolean } {
  const tipoRaw = String(ev.tipo || 'actualizado').toLowerCase();
  const esRetroceso = tipoRaw === 'retroceso';

  const etiquetaTipo =
    tipoRaw === 'creado'
      ? 'Incorporado'
      : tipoRaw === 'retroceso'
      ? 'Retroceso'
      : tipoRaw === 'eliminado'
      ? 'Archivado'
      : 'Actualización';

  if (ev.descripcion && ev.descripcion.trim()) {
    return { etiquetaTipo, texto: ev.descripcion.trim(), esRetroceso };
  }

  const entidad = String(ev.entidad || 'proyecto').toLowerCase();
  const campoRaw = String(ev.campo || '').toLowerCase();
  const campoLabel = ETIQUETAS_CAMPO[campoRaw] || (campoRaw ? campoRaw.replace(/_/g, ' ') : '');

  const fmtVal = (v: unknown): string => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') return v.replace(/^"|"$/g, '').trim();
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    try {
      return JSON.stringify(v).replace(/^"|"$/g, '');
    } catch {
      return String(v);
    }
  };

  const valNuevo = fmtVal(ev.valor_nuevo);
  const valAnterior = fmtVal(ev.valor_anterior);

  if (tipoRaw === 'creado' && entidad === 'proyecto') {
    return {
      etiquetaTipo,
      texto: valNuevo
        ? `Proyecto "${valNuevo}" sincronizado desde ${fuenteNombre}`
        : `Proyecto sincronizado desde ${fuenteNombre}`,
      esRetroceso: false,
    };
  }

  if (valAnterior && valNuevo && campoLabel) {
    return {
      etiquetaTipo,
      texto: `${campoLabel} cambió de "${valAnterior}" a "${valNuevo}"`,
      esRetroceso,
    };
  }

  if (valNuevo && campoLabel && campoLabel.toLowerCase() !== entidad) {
    return {
      etiquetaTipo,
      texto: `${campoLabel} actualizado a "${valNuevo}"`,
      esRetroceso,
    };
  }

  if (valNuevo) {
    return {
      etiquetaTipo,
      texto: `Actualización registrada: ${valNuevo}`,
      esRetroceso,
    };
  }

  return {
    etiquetaTipo,
    texto: `Cambio sincronizado desde ${fuenteNombre}`,
    esRetroceso,
  };
}
