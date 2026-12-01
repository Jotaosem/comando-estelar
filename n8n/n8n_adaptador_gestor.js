// n8n · Code node "Adaptador Gestor Documental → canónico (N3)"
// Modo: "Run Once for All Items".
// Entrada esperada: los 7 nodos PostgreSQL secuenciales previos en el workflow:
//   - Query Projects Gestor
//   - Query Phases Gestor
//   - Query Tasks Gestor
//   - Query Blockers Gestor
//   - Query Profiles Gestor (con columnas explícitas; sin SELECT *)
//   - Query Sponsor Areas Gestor
//   - Query Sponsor Projects Gestor (reporting.sponsor_projects)
// Salida: { run_id, fuente: 'gestor_wwp', resumen, lotes: [FilaIngestaCruda[]] }

const FUENTE = 'gestor_wwp';
const RUN_ID = `${FUENTE}-${$execution.id}-${new Date().toISOString()}`;
const URL_BASE_GESTOR = 'https://wwp-gestor-proyectos.innovaci-n-wwp.workers.dev';

const toIsoDate = (v) => {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const m = String(v).trim().match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : null;
};

const toIsoTs = (v) => {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  return String(v).trim() || null;
};

const safeAll = (nodeName) => {
  try {
    return $(nodeName).all().map((i) => i.json).filter((j) => j && Object.keys(j).length > 0);
  } catch {
    return [];
  }
};

const projects = safeAll('Query Projects Gestor');
const phases = safeAll('Query Phases Gestor');
const tasks = safeAll('Query Tasks Gestor');
const blockers = safeAll('Query Blockers Gestor');
const profiles = safeAll('Query Profiles Gestor');
const sponsorAreas = safeAll('Query Sponsor Areas Gestor');
const sponsorProjects = safeAll('Query Sponsor Projects Gestor');

const profilesById = new Map();
for (const p of profiles) {
  if (p.id) profilesById.set(String(p.id), p);
}

const areasById = new Map();
for (const a of sponsorAreas) {
  if (a.id && a.name) areasById.set(String(a.id), String(a.name).trim());
}

const tasksByPhase = new Map();
const taskPhaseById = new Map();
for (const t of tasks) {
  const pid = t.phase_id ? String(t.phase_id) : '';
  if (pid) {
    const arr = tasksByPhase.get(pid) || [];
    arr.push(t);
    tasksByPhase.set(pid, arr);
    if (t.id) taskPhaseById.set(String(t.id), pid);
  }
}

const derivarFase = (tareasFase) => {
  const activas = tareasFase.filter((t) => String(t.status || '').toUpperCase() !== 'CANCELADA');
  if (activas.length === 0) return { estado: 'Pendiente', inicio_real: null, fin_real: null };

  const statuses = activas.map((t) => String(t.status || '').toUpperCase());
  const todasFin = statuses.every((s) => s === 'FINALIZADA');
  const hayBloq = statuses.some((s) => s === 'BLOQUEADA');
  const hayCurso = statuses.some((s) => s === 'EN_CURSO' || s === 'EN_REVISION' || s === 'FINALIZADA');

  const inicios = activas.map((t) => toIsoDate(t.actual_start)).filter(Boolean).sort();
  const fines = activas.map((t) => toIsoDate(t.actual_end || t.completed_at)).filter(Boolean).sort();

  const inicio_real = inicios.length > 0 ? inicios[0] : null;
  const fin_real = todasFin && fines.length > 0 ? fines[fines.length - 1] : null;

  if (todasFin) return { estado: 'Completada', inicio_real, fin_real };
  if (hayBloq) return { estado: 'Bloqueada', inicio_real, fin_real: null };
  if (hayCurso) return { estado: 'En curso', inicio_real, fin_real: null };
  return { estado: 'Pendiente', inicio_real, fin_real: null };
};

const filas = [];

// 1. Perfiles
for (const p of profiles) {
  const email = String(p.email || '').trim().toLowerCase();
  if (!email) continue;
  filas.push({
    run_id: RUN_ID,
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
for (const p of projects) {
  const resp = profilesById.get(String(p.responsible_id || '')) || profilesById.get(String(p.leader_id || '')) || null;
  const sponsor = profilesById.get(String(p.sponsor_id || '')) || null;
  const areaSolicitante = areasById.get(String(p.requesting_area_id || '')) || null;
  const areaSponsor = areasById.get(String(p.sponsor_area_id || '')) || null;
  const codigo = p.code ? String(p.code).trim() : null;

  filas.push({
    run_id: RUN_ID,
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
      url: URL_BASE_GESTOR ? `${URL_BASE_GESTOR}/proyectos/${p.id}` : null,
      actualizado_en: toIsoTs(p.updated_at),
    },
  });
}

// 3. Fases / Etapas
for (const f of phases) {
  const der = derivarFase(tasksByPhase.get(String(f.id)) || []);
  filas.push({
    run_id: RUN_ID,
    fuente_codigo: FUENTE,
    entidad: 'etapa',
    id_origen: String(f.id),
    payload: {
      proyecto_id_origen: String(f.project_id),
      codigo: f.code || null,
      nombre: String(f.name || 'Fase').trim(),
      orden: Number(f.position ?? 1),
      estado: der.estado,
      inicio_plan: toIsoDate(f.planned_start),
      fin_plan: toIsoDate(f.planned_end),
      inicio_real: der.inicio_real,
      fin_real: der.fin_real,
      gate_estado: f.gate_status || null,
      actualizado_en: toIsoTs(f.updated_at),
    },
  });
}

// 4. Tareas
for (const t of tasks) {
  const owner = profilesById.get(String(t.owner_id || '')) || null;
  filas.push({
    run_id: RUN_ID,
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
for (const b of blockers) {
  const owner = profilesById.get(String(b.owner_id || '')) || null;
  const etapaIdOrigen = b.task_id ? taskPhaseById.get(String(b.task_id)) || null : null;
  filas.push({
    run_id: RUN_ID,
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
for (const sp of sponsorProjects) {
  const email = String(sp.sponsor_email || '').trim().toLowerCase();
  if (!email || !sp.project_id) continue;
  filas.push({
    run_id: RUN_ID,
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

// Dividir en lotes de 250 filas para inserción estable en PostgREST
const lotes = [];
const BATCH = 250;
for (let i = 0; i < filas.length; i += BATCH) {
  lotes.push({
    run_id: RUN_ID,
    fuente: FUENTE,
    lote_index: Math.floor(i / BATCH) + 1,
    filas: filas.slice(i, i + BATCH),
  });
}

return lotes.map((lote) => ({ json: lote }));
