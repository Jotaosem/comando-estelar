/**
 * Script CLI: Sincronización aditiva WWP Gestor Documental -> Comando Estelar (N3)
 *
 * Lee de solo lectura por PostgreSQL Session Pooler (1 conexión secuencial, SSL require, timeout 25s)
 * las tablas autorizadas del Gestor:
 *   - public.projects, public.project_phases, public.project_tasks, public.blockers,
 *     public.profiles (columnas explícitas), public.sponsor_areas, reporting.sponsor_projects
 *
 * NO reemplaza ni elimina proyectos de Notion (notion_seguimiento); coexiste como fuente `gestor_wwp`.
 *
 * Uso:
 *   Solo lectura + validación (no escribe en Comando Estelar):
 *     deno run --node-modules-dir=none --allow-net --allow-read --allow-env scripts/sync-gestor.ts --dry-run
 *
 *   Sincronización completa hacia Comando Estelar:
 *     deno run --node-modules-dir=none --allow-net --allow-read --allow-env scripts/sync-gestor.ts
 */

import pg from 'npm:pg@8.13.1';
import {
  GESTOR_QUERIES,
  construirFilasIngestaGestor,
  type FilaIngestaCruda,
} from './adaptador-gestor.ts';

const { Client } = pg;

async function cargarDotEnv() {
  try {
    const content = await Deno.readTextFile('.env');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim();
      if (key && !Deno.env.get(key)) {
        Deno.env.set(key, val);
      }
    }
  } catch {
    // Sin archivo .env local; usar variables de entorno del sistema
  }
}

async function postSupabase(
  baseUrl: string,
  serviceKey: string,
  path: string,
  body: unknown,
  extraHeaders: Record<string, string> = {}
) {
  const res = await fetch(`${baseUrl.replace(/\/+$/, '')}${path}`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} en ${path}: ${text.slice(0, 400)}`);
  }
  return text ? JSON.parse(text) : null;
}

async function leerGestorSecuencial() {
  const host = Deno.env.get('GESTOR_DB_HOST');
  const port = Number(Deno.env.get('GESTOR_DB_PORT') || '5432');
  const database = Deno.env.get('GESTOR_DB_NAME') || 'postgres';
  const user = Deno.env.get('GESTOR_DB_USER');
  const password = Deno.env.get('GESTOR_DB_PASSWORD');

  if (!host || !user || !password) {
    throw new Error(
      'Faltan variables GESTOR_DB_HOST, GESTOR_DB_USER o GESTOR_DB_PASSWORD en .env o entorno.'
    );
  }

  // 1 sola conexión secuencial con timeout 25s (< límite 30s) y SSL obligatorio
  const client = new Client({
    host,
    port,
    database,
    user,
    password,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
    statement_timeout: 25000,
  });

  await client.connect();
  try {
    const projects = (await client.query(GESTOR_QUERIES.projects)).rows;
    const phases = (await client.query(GESTOR_QUERIES.phases)).rows;
    const tasks = (await client.query(GESTOR_QUERIES.tasks)).rows;
    const blockers = (await client.query(GESTOR_QUERIES.blockers)).rows;
    const profiles = (await client.query(GESTOR_QUERIES.profiles)).rows;
    const sponsorAreas = (await client.query(GESTOR_QUERIES.sponsorAreas)).rows;
    const sponsorProjects = (await client.query(GESTOR_QUERIES.sponsorProjects)).rows;

    return {
      projects,
      phases,
      tasks,
      blockers,
      profiles,
      sponsorAreas,
      sponsorProjects,
    };
  } finally {
    await client.end();
  }
}

async function main() {
  await cargarDotEnv();

  const isDryRun = Deno.args.includes('--dry-run');
  const runId = `gestor_wwp-cli-${new Date().toISOString()}`;

  console.log(`[sync-gestor] Iniciando lectura secuencial (run_id=${runId}, dry_run=${isDryRun})...`);

  const raw = await leerGestorSecuencial();
  const urlBaseGestor = Deno.env.get('GESTOR_URL_BASE') || undefined;
  const filas: FilaIngestaCruda[] = construirFilasIngestaGestor(raw, runId, urlBaseGestor);

  const resumen = {
    perfiles: filas.filter((f) => f.entidad === 'perfil').length,
    proyectos: filas.filter((f) => f.entidad === 'proyecto').length,
    etapas: filas.filter((f) => f.entidad === 'etapa').length,
    tareas: filas.filter((f) => f.entidad === 'tarea').length,
    bloqueos: filas.filter((f) => f.entidad === 'bloqueo').length,
    sponsors_proyecto: filas.filter((f) => f.entidad === 'sponsor_proyecto').length,
    total_filas: filas.length,
  };
  console.log('[sync-gestor] Lectura y normalización OK:', resumen);

  if (isDryRun) {
    console.log('[sync-gestor] Modo --dry-run: no se escribieron datos en Comando Estelar.');
    return;
  }

  const targetUrl = Deno.env.get('SUPABASE_URL') || Deno.env.get('VITE_SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!targetUrl || !serviceKey) {
    throw new Error(
      'Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY de Comando Estelar en .env para escribir en ingesta_cruda y ejecutar las RPCs.'
    );
  }

  // Insertar en lotes de 250 filas en ingesta_cruda (idempotente por run_id + fuente + entidad + id_origen)
  const BATCH_SIZE = 250;
  for (let i = 0; i < filas.length; i += BATCH_SIZE) {
    const chunk = filas.slice(i, i + BATCH_SIZE);
    await postSupabase(
      targetUrl,
      serviceKey,
      '/rest/v1/ingesta_cruda?on_conflict=run_id,fuente_codigo,entidad,id_origen',
      chunk,
      { Prefer: 'resolution=merge-duplicates,return=minimal' }
    );
  }
  console.log(`[sync-gestor] ${filas.length} filas cargadas en ingesta_cruda.`);

  // Procesar ingesta N3 (upsert en modelo canónico + perfiles + sponsors sin tocar Notion)
  const resultadoIngesta = await postSupabase(
    targetUrl,
    serviceKey,
    '/rest/v1/rpc/procesar_ingesta_gestor',
    { p_run_id: runId, p_completo: true }
  );
  console.log('[sync-gestor] Resultado procesar_ingesta_gestor:', resultadoIngesta);

  // Recalcular proyectos N3 afectados (regla completa con días hábiles, bloqueos y desglose)
  const proyectosAfectados = resultadoIngesta?.proyectos_afectados || null;
  const recalculados = await postSupabase(
    targetUrl,
    serviceKey,
    '/rest/v1/rpc/recalcular_n3',
    { p_proyectos: proyectosAfectados }
  );
  console.log(`[sync-gestor] Recalculados N3: ${recalculados} proyectos.`);
}

if (import.meta.main) {
  main().catch((err) => {
    console.error('[sync-gestor] ERROR:', err?.message || err);
    Deno.exit(1);
  });
}
