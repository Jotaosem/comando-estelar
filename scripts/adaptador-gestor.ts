/**
 * Adaptador de Datos: WWP Gestor Documental (PostgreSQL Session Pooler) -> Comando Estelar (N3)
 *
 * Basado en el esquema real verificado en la BD de solo lectura del Gestor:
 * - public.projects
 * - public.project_phases (estado/fechas reales derivados desde project_tasks)
 * - public.project_tasks
 * - public.blockers (vinculado a phase_id via task_id)
 * - public.profiles (columnas explícitas; SELECT * está bloqueado por permisos)
 * - public.sponsor_areas
 * - reporting.sponsor_projects (asociación sponsor_email -> project_id para RLS)
 */

export const GESTOR_PROFILES_COLUMNS = [
  'id',
  'organization_id',
  'email',
  'full_name',
  'initials',
  'role',
  'title',
  'area',
  'capacity_hours',
  'active',
  'executive_evaluator',
  'created_at',
  'updated_at',
] as const;

export const GESTOR_QUERIES = {
  projects: `
    select id, organization_id, code, name, short_description, objective, area,
           leader_id, responsible_id, sponsor_id, requesting_area_id, sponsor_area_id,
           status::text as status, start_date, target_date, committed_target_date,
           actual_end, closure_approved_at, updated_at
    from public.projects
    order by code nulls last, id
  `,
  phases: `
    select id, project_id, code, name, objective, position,
           planned_start, planned_end, gate, gate_status, updated_at
    from public.project_phases
    order by project_id, position asc, id
  `,
  tasks: `
    select id, project_id, phase_id, code, name, owner_id,
           status::text as status, priority::text as priority,
           duration_days, position, planned_start, planned_end,
           actual_start, actual_end, completed_at, updated_at
    from public.project_tasks
    where status::text <> 'CANCELADA'
    order by project_id, phase_id, position asc, id
  `,
  blockers: `
    select id, project_id, task_id, description, owner_id,
           started_at, resolved_at, status::text as status, updated_at
    from public.blockers
    order by project_id, started_at asc
  `,
  profiles: `
    select ${GESTOR_PROFILES_COLUMNS.join(', ')}
    from public.profiles
    order by id
  `,
  sponsorAreas: `
    select id, name, code, active
    from public.sponsor_areas
    order by name
  `,
  sponsorProjects: `
    select sponsor_id, sponsor_email, sponsor_name, sponsor_role::text as sponsor_role,
           sponsor_active, project_id, project_code, project_name, project_status::text as project_status
    from reporting.sponsor_projects
    order by project_id, sponsor_email
  `,
} as const;

export interface GestorRawPayload {
  projects: any[];
  phases: any[];
  tasks: any[];
  blockers: any[];
  profiles: any[];
  sponsorAreas: any[];
  sponsorProjects: any[];
}

export interface FilaIngestaCruda {
  run_id: string;
  fuente_codigo: 'gestor_wwp';
  entidad: 'perfil' | 'proyecto' | 'etapa' | 'tarea' | 'bloqueo' | 'sponsor_proyecto';
  id_origen: string;
  payload: Record<string, unknown>;
}

function toIsoDate(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    return v.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  if (!s) return null;
  const m = s.match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : null;
}

function toIsoTimestamp(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? null : v.toISOString();
  }
  const s = String(v).trim();
  return s || null;
}

function derivarEstadoFase(tareasFase: any[]): {
  estado: 'Pendiente' | 'En curso' | 'Bloqueada' | 'Completada';
  inicio_real: string | null;
  fin_real: string | null;
} {
  const activas = tareasFase.filter((t) => String(t.status || '').toUpperCase() !== 'CANCELADA');
  if (activas.length === 0) {
    return { estado: 'Pendiente', inicio_real: null, fin_real: null };
  }

  const statuses = activas.map((t) => String(t.status || '').toUpperCase());
  const todasFinalizadas = statuses.every((s) => s === 'FINALIZADA');
  const hayBloqueada = statuses.some((s) => s === 'BLOQUEADA');
  const hayEnCurso = statuses.some((s) => s === 'EN_CURSO' || s === 'EN_REVISION' || s === 'FINALIZADA');

  const inicios = activas
    .map((t) => toIsoDate(t.actual_start))
    .filter((d): d is string => Boolean(d))
    .sort();
  const fines = activas
    .map((t) => toIsoDate(t.actual_end || t.completed_at))
    .filter((d): d is string => Boolean(d))
    .sort();

  const inicio_real = inicios.length > 0 ? inicios[0] : null;
  const fin_real = todasFinalizadas && fines.length > 0 ? fines[fines.length - 1] : null;

  if (todasFinalizadas) return { estado: 'Completada', inicio_real, fin_real };
  if (hayBloqueada) return { estado: 'Bloqueada', inicio_real, fin_real: null };
  if (hayEnCurso) return { estado: 'En curso', inicio_real, fin_real: null };
  return { estado: 'Pendiente', inicio_real, fin_real: null };
}

/**
 * Normaliza los registros crudos del Gestor Documental al formato de filas para `public.ingesta_cruda`.
 * Respeta co-existencia con Notion (fuente_codigo = 'gestor_wwp').
 */
export function construirFilasIngestaGestor(
  raw: GestorRawPayload,
  runId: string,
  urlBaseGestor = 'https://wwp-gestor-proyectos.innovaci-n-wwp.workers.dev'
): FilaIngestaCruda[] {
  const FUENTE = 'gestor_wwp' as const;
  const baseUrl = urlBaseGestor.replace(/\/+$/, '');

  const profilesById = new Map<string, any>();
  for (const p of raw.profiles || []) {
    if (p.id) profilesById.set(String(p.id), p);
  }

  const areasById = new Map<string, string>();
  for (const a of raw.sponsorAreas || []) {
    if (a.id && a.name) areasById.set(String(a.id), String(a.name).trim());
  }

  const tasksByPhase = new Map<string, any[]>();
  const taskPhaseById = new Map<string, string>();
  for (const t of raw.tasks || []) {
    const pid = t.phase_id ? String(t.phase_id) : '';
    if (pid) {
      const arr = tasksByPhase.get(pid) || [];
      arr.push(t);
      tasksByPhase.set(pid, arr);
      if (t.id) taskPhaseById.set(String(t.id), pid);
    }
  }

  const filas: FilaIngestaCruda[] = [];

  // 1. Perfiles
  for (const p of raw.profiles || []) {
    const email = String(p.email || '').trim().toLowerCase();
    if (!email) continue;
    filas.push({
      run_id: runId,
      fuente_codigo: FUENTE,
      entidad: 'perfil',
      id_origen: String(p.id || email),
      payload: {
        email,
        nombre: String(p.full_name || '').trim() || email.split('@')[0],
        rol_origen: String(p.role || '').trim(),
        titulo: p.title || null,
        area: p.area || null,
        activo: p.active !== false,
      },
    });
  }

  // 2. Proyectos
  for (const p of raw.projects || []) {
    const resp = profilesById.get(String(p.responsible_id || '')) || profilesById.get(String(p.leader_id || '')) || null;
    const sponsor = profilesById.get(String(p.sponsor_id || '')) || null;
    const areaSolicitante = areasById.get(String(p.requesting_area_id || '')) || null;
    const areaSponsor = areasById.get(String(p.sponsor_area_id || '')) || null;
    const codigo = p.code ? String(p.code).trim() : null;

    filas.push({
      run_id: runId,
      fuente_codigo: FUENTE,
      entidad: 'proyecto',
      id_origen: String(p.id),
      payload: {
        codigo,
        nombre: String(p.name || 'Sin título').trim(),
        descripcion: p.short_description || null,
        objetivo: p.objective || null,
        estado: String(p.status || 'ACTIVO').trim(),
        area_solicitante: areaSolicitante || areaSponsor || p.area || 'Innovación',
        area_sponsor: areaSponsor || areaSolicitante || p.area || null,
        area: p.area || null,
        responsable_nombre: resp?.full_name || null,
        responsable_email: resp?.email ? String(resp.email).trim().toLowerCase() : null,
        sponsor_nombre: sponsor?.full_name || null,
        sponsor_email: sponsor?.email ? String(sponsor.email).trim().toLowerCase() : null,
        fecha_inicio: toIsoDate(p.start_date),
        fecha_comprometida: toIsoDate(p.committed_target_date || p.target_date),
        fecha_objetivo_origen: toIsoDate(p.target_date),
        fecha_fin_real: toIsoDate(p.actual_end || p.closure_approved_at),
        url: baseUrl ? `${baseUrl}/proyectos/${p.id}` : null,
        actualizado_en: toIsoTimestamp(p.updated_at),
      },
    });
  }

  // 3. Etapas / Fases
  for (const f of raw.phases || []) {
    const tareasFase = tasksByPhase.get(String(f.id)) || [];
    const derivado = derivarEstadoFase(tareasFase);
    filas.push({
      run_id: runId,
      fuente_codigo: FUENTE,
      entidad: 'etapa',
      id_origen: String(f.id),
      payload: {
        proyecto_id_origen: String(f.project_id),
        codigo: f.code || null,
        nombre: String(f.name || 'Fase').trim(),
        orden: Number(f.position ?? 1),
        estado: derivado.estado,
        inicio_plan: toIsoDate(f.planned_start),
        fin_plan: toIsoDate(f.planned_end),
        inicio_real: derivado.inicio_real,
        fin_real: derivado.fin_real,
        gate_estado: f.gate_status || null,
        actualizado_en: toIsoTimestamp(f.updated_at),
      },
    });
  }

  // 4. Tareas
  for (const t of raw.tasks || []) {
    const owner = profilesById.get(String(t.owner_id || '')) || null;
    filas.push({
      run_id: runId,
      fuente_codigo: FUENTE,
      entidad: 'tarea',
      id_origen: String(t.id),
      payload: {
        proyecto_id_origen: String(t.project_id),
        etapa_id_origen: String(t.phase_id),
        codigo: t.code || null,
        nombre: String(t.name || 'Tarea').trim(),
        estado: String(t.status || 'PENDIENTE').trim(),
        prioridad: t.priority || null,
        responsable_nombre: owner?.full_name || null,
        responsable_email: owner?.email ? String(owner.email).trim().toLowerCase() : null,
        inicio_plan: toIsoDate(t.planned_start),
        fin_plan: toIsoDate(t.planned_end),
        inicio_real: toIsoDate(t.actual_start),
        fin_real: toIsoDate(t.actual_end || t.completed_at),
      },
    });
  }

  // 5. Bloqueos
  for (const b of raw.blockers || []) {
    const owner = profilesById.get(String(b.owner_id || '')) || null;
    const etapaIdOrigen = b.task_id ? taskPhaseById.get(String(b.task_id)) || null : null;
    filas.push({
      run_id: runId,
      fuente_codigo: FUENTE,
      entidad: 'bloqueo',
      id_origen: String(b.id),
      payload: {
        proyecto_id_origen: String(b.project_id),
        etapa_id_origen: etapaIdOrigen,
        tarea_id_origen: b.task_id ? String(b.task_id) : null,
        descripcion: String(b.description || 'Bloqueo operativo').trim(),
        area_destraba: owner?.area || null,
        responsable_nombre: owner?.full_name || null,
        responsable_email: owner?.email ? String(owner.email).trim().toLowerCase() : null,
        fecha_apertura: toIsoDate(b.started_at),
        fecha_cierre: toIsoDate(b.resolved_at),
        estado: String(b.status || 'ACTIVO').trim(),
      },
    });
  }

  // 6. Sponsors por proyecto (reporting.sponsor_projects)
  for (const sp of raw.sponsorProjects || []) {
    const email = String(sp.sponsor_email || '').trim().toLowerCase();
    if (!email || !sp.project_id) continue;
    filas.push({
      run_id: runId,
      fuente_codigo: FUENTE,
      entidad: 'sponsor_proyecto',
      id_origen: `${sp.project_id}:${email}`,
      payload: {
        proyecto_id_origen: String(sp.project_id),
        sponsor_email: email,
        sponsor_nombre: sp.sponsor_name || null,
        sponsor_role: sp.sponsor_role || null,
        sponsor_active: sp.sponsor_active !== false,
        project_code: sp.project_code || null,
      },
    });
  }

  return filas;
}
