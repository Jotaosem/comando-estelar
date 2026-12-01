-- Comando Estelar · Integración aditiva de WWP Gestor Documental (Nivel N3)
-- Coexiste con Notion (notion_seguimiento, N1): NO reemplaza ni borra proyectos de Notion.
-- Requiere: 20261117000000 → 20261117000500. Aditiva e idempotente.
--
-- Flujo:
--   1. n8n o scripts/sync-gestor.ts lee de solo lectura (Session Pooler) las tablas del Gestor
--      (projects, project_phases, project_tasks, blockers, profiles, sponsor_areas, reporting.sponsor_projects).
--   2. Inserta filas normalizadas en public.ingesta_cruda con fuente_codigo = 'gestor_wwp'.
--   3. Llama a public.procesar_ingesta_gestor(run_id, true) → upsert en modelo canónico + historial + sponsors.
--   4. Llama a public.recalcular_n3(proyectos_afectados) → calcula avance, fecha re-proyectada, desglose y semáforo N3.

-- ─────────────────────────────────────────────────────────────
-- 1. Ampliar catálogo de áreas y alias con sponsor_areas del Gestor
-- ─────────────────────────────────────────────────────────────
insert into public.area (codigo, nombre) values
  ('auditoria',  'Auditoría'),
  ('finanzas',   'Finanzas'),
  ('fraude',     'Fraude'),
  ('producto',   'Producto'),
  ('qa',         'QA'),
  ('rrhh',       'Recursos Humanos'),
  ('riesgo',     'Riesgo')
on conflict (codigo) do nothing;

insert into public.area_alias (alias_normalizado, area_id)
select public.normalizar_texto(a.alias), ar.id
from (values
  ('Auditoría',        'auditoria'),
  ('Auditoria',        'auditoria'),
  ('Finanzas',         'finanzas'),
  ('Fraude',           'fraude'),
  ('Producto',         'producto'),
  ('QA',               'qa'),
  ('Recursos Humanos', 'rrhh'),
  ('RRHH',             'rrhh'),
  ('Riesgo',           'riesgo'),
  ('Riesgos',          'riesgo'),
  ('Legales',          'legal')
) a(alias, codigo)
join public.area ar on ar.codigo = a.codigo
on conflict (alias_normalizado) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 2. Activar fuente gestor_wwp (mantiene notion_seguimiento activa)
-- ─────────────────────────────────────────────────────────────
update public.fuente
set activa         = true,
    nivel_detalle  = 'N3',
    prioridad      = 100,
    config         = jsonb_build_object(
                       'esquema', 'public',
                       'vista_sponsors', 'reporting.sponsor_projects',
                       'pooler', 'session',
                       'max_conexiones', 5,
                       'timeout_segundos', 30
                     ),
    actualizado_en = now()
where codigo = 'gestor_wwp';

-- Mapeo de motivos de bloqueo por área (incluye QA y Riesgo/Seguridad)
insert into public.mapeo_motivo (fuente_id, area_id, motivo)
select f.id, a.id, m.motivo
from (values
  ('qa',         'Aprobación QA'),
  ('seguridad',  'Seguridad'),
  ('tecnologia', 'Infraestructura')
) m(area, motivo)
join public.fuente f on f.codigo = 'gestor_wwp'
join public.area   a on a.codigo = m.area
on conflict (fuente_id, area_id) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 3. Helpers de calendario hábil (usados por recalcular_n3)
-- ─────────────────────────────────────────────────────────────
create or replace function public.es_dia_habil(d date) returns boolean
language sql stable set search_path = public as $$
  select d is not null
     and extract(isodow from d) < 6
     and not exists (select 1 from public.feriado f where f.fecha = d)
$$;

create or replace function public.siguiente_habil(d date) returns date
language plpgsql stable set search_path = public as $$
declare
  v_cur date := d;
begin
  if v_cur is null then return null; end if;
  while not public.es_dia_habil(v_cur) loop
    v_cur := v_cur + 1;
  end loop;
  return v_cur;
end $$;

create or replace function public.sumar_dias_habiles(d date, n int) returns date
language plpgsql stable set search_path = public as $$
declare
  v_cur date := d;
  v_rem int  := greatest(0, coalesce(n, 0));
begin
  if v_cur is null then return null; end if;
  while v_rem > 0 loop
    v_cur := v_cur + 1;
    if public.es_dia_habil(v_cur) then
      v_rem := v_rem - 1;
    end if;
  end loop;
  return v_cur;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 4. Procesamiento de ingesta N3 para WWP Gestor Documental
-- ─────────────────────────────────────────────────────────────
create or replace function public.procesar_ingesta_gestor(p_run_id text, p_completo boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_fuente        fuente%rowtype;
  v_sync          uuid;
  v_sin_area      uuid;
  r               record;

  -- Variables temporales
  v_area          uuid;
  v_area_nom      text;
  v_area_sp       uuid;
  v_persona       uuid;
  v_pers_nom      text;
  v_email         text;
  v_sponsor       uuid;
  v_sp_email      text;
  v_map           mapeo_estado%rowtype;
  v_old           proyecto%rowtype;
  v_new           proyecto%rowtype;
  v_proy          uuid;
  v_vinculado     uuid;
  v_ord_old       int;
  v_nombre        text;
  v_codigo        text;
  v_fcomp         date;
  v_etapa_id      uuid;
  v_etapa_old     etapa%rowtype;
  v_etapa_estado  etapa_estado;
  v_dur_dh        int;
  v_tarea_id      uuid;
  v_motivo        bloqueo_motivo;
  v_area_dest_id  uuid;
  v_rol_mapped    public.rol;

  -- Contadores
  v_leidos        int := 0;
  v_creados       int := 0;
  v_act           int := 0;
  v_elim          int := 0;
  v_errores       jsonb := '[]'::jsonb;
  v_afectados     uuid[] := '{}';
  v_ids_proy      text[] := '{}';
  v_ids_etapa     text[] := '{}';
  v_ids_tarea     text[] := '{}';
  v_ids_bloqueo   text[] := '{}';
begin
  select * into v_fuente from fuente where codigo = 'gestor_wwp' and activa;
  if not found then
    raise exception 'La fuente gestor_wwp no existe o está inactiva';
  end if;

  select id into v_sin_area from area where codigo = 'sin-clasificar';

  insert into sync_ejecucion (fuente_id, run_id) values (v_fuente.id, p_run_id)
  on conflict (fuente_id, run_id) do update set inicio = now(), fin = null, estado = 'en_curso'
  returning id into v_sync;

  -- ── A) Perfiles (entidad = 'perfil') ──────────────────────────
  for r in
    select * from ingesta_cruda
    where run_id = p_run_id and fuente_codigo = 'gestor_wwp' and entidad = 'perfil'
    order by id
  loop
    begin
      v_email := lower(nullif(trim(r.payload->>'email'), ''));
      if v_email is null then
        update ingesta_cruda set procesado_en = now() where id = r.id;
        continue;
      end if;

      v_area := null;
      select aa.area_id into v_area from area_alias aa
      where aa.alias_normalizado = normalizar_texto(r.payload->>'area');

      insert into persona (email, nombre, area_id)
      values (
        v_email,
        coalesce(nullif(trim(r.payload->>'nombre'), ''), initcap(replace(split_part(v_email, '@', 1), '.', ' '))),
        v_area
      )
      on conflict (email) do update set
        nombre         = coalesce(nullif(excluded.nombre, ''), persona.nombre),
        area_id        = coalesce(excluded.area_id, persona.area_id),
        actualizado_en = now();

      -- Solo crea fila en usuario_rol si es correo corporativo y aún no existe (no pisa roles asignados por Admin)
      if v_email ~ '^[^@\s]+@prontopaga\.com$' then
        v_rol_mapped := (case upper(coalesce(r.payload->>'rol_origen', ''))
          when 'ADMIN'         then 'Admin'
          when 'ADMINISTRADOR' then 'Admin'
          when 'GERENTE'       then 'Gerencia'
          when 'GERENCIA'      then 'Gerencia'
          when 'SPONSOR'       then 'Solicitante'
          else 'Ejecutor'
        end)::public.rol;

        insert into usuario_rol (email, nombre, rol, area, activo)
        values (
          v_email,
          coalesce(nullif(trim(r.payload->>'nombre'), ''), initcap(replace(split_part(v_email, '@', 1), '.', ' '))),
          v_rol_mapped,
          nullif(trim(r.payload->>'area'), ''),
          coalesce((r.payload->>'activo')::boolean, true)
        )
        on conflict (email) do nothing;

        if v_area is not null then
          insert into usuario_area (email, area_id)
          values (v_email, v_area)
          on conflict do nothing;
        end if;
      end if;

      update ingesta_cruda set procesado_en = now() where id = r.id;
    exception when others then
      v_errores := v_errores || jsonb_build_object('entidad', 'perfil', 'id_origen', r.id_origen, 'error', sqlerrm);
    end;
  end loop;

  -- ── B) Proyectos (entidad = 'proyecto') ───────────────────────
  for r in
    select * from ingesta_cruda
    where run_id = p_run_id and fuente_codigo = 'gestor_wwp' and entidad = 'proyecto'
    order by id
  loop
    begin
      v_leidos := v_leidos + 1;
      v_ids_proy := v_ids_proy || r.id_origen;
      v_nombre := coalesce(nullif(trim(r.payload->>'nombre'), ''), 'Sin nombre');
      v_codigo := nullif(trim(r.payload->>'codigo'), '');
      v_fcomp  := coalesce(
                    nullif(r.payload->>'fecha_comprometida', '')::date,
                    nullif(r.payload->>'fecha_objetivo_origen', '')::date
                  );

      -- Área solicitante y área sponsor por alias
      v_area := null;
      select aa.area_id into v_area from area_alias aa
      where aa.alias_normalizado = normalizar_texto(coalesce(nullif(r.payload->>'area_solicitante', ''), r.payload->>'area_sponsor', r.payload->>'area'));
      v_area := coalesce(v_area, v_fuente.area_defecto_id, v_sin_area);
      select nombre into v_area_nom from area where id = v_area;

      v_area_sp := null;
      if nullif(trim(r.payload->>'area_sponsor'), '') is not null then
        select aa.area_id into v_area_sp from area_alias aa
        where aa.alias_normalizado = normalizar_texto(r.payload->>'area_sponsor');
      end if;
      v_area_sp := coalesce(v_area_sp, v_area);

      -- Responsable / líder
      v_persona := null; v_pers_nom := null;
      v_email := lower(nullif(trim(r.payload->>'responsable_email'), ''));
      if v_email is not null then
        insert into persona (email, nombre, area_id)
        values (v_email, coalesce(nullif(trim(r.payload->>'responsable_nombre'), ''), initcap(replace(split_part(v_email, '@', 1), '.', ' '))), v_area)
        on conflict (email) do update set actualizado_en = now()
        returning id, nombre into v_persona, v_pers_nom;
      end if;

      -- Sponsor directo (si existe en proyecto)
      v_sponsor := null;
      v_sp_email := lower(nullif(trim(r.payload->>'sponsor_email'), ''));
      if v_sp_email is not null then
        insert into persona (email, nombre, area_id)
        values (v_sp_email, coalesce(nullif(trim(r.payload->>'sponsor_nombre'), ''), initcap(replace(split_part(v_sp_email, '@', 1), '.', ' '))), v_area_sp)
        on conflict (email) do update set actualizado_en = now()
        returning id into v_sponsor;
      end if;

      -- Estado → fase macro
      v_map := null;
      select * into v_map from mapeo_estado m
      where m.fuente_id = v_fuente.id and m.valor_normalizado = normalizar_texto(r.payload->>'estado');

      -- Buscar vínculo existente: primero por (fuente_id, id_origen), luego por código explícito
      v_old := null; v_vinculado := null;
      select p.* into v_old
      from proyecto p join proyecto_fuente pf on pf.proyecto_id = p.id
      where pf.fuente_id = v_fuente.id and pf.id_origen = r.id_origen;

      if v_old.id is null and v_codigo is not null then
        select pf.proyecto_id into v_vinculado
        from proyecto_fuente pf
        where pf.codigo_origen = v_codigo
        limit 1;

        if v_vinculado is null then
          select p.id into v_vinculado
          from proyecto p
          where p.codigo_visible = v_codigo and not coalesce(p.eliminado, false)
          limit 1;
        end if;

        if v_vinculado is not null then
          insert into proyecto_fuente (proyecto_id, fuente_id, id_origen, url_origen, codigo_origen, vinculado_por)
          values (v_vinculado, v_fuente.id, r.id_origen, nullif(r.payload->>'url', ''), v_codigo, 'auto_codigo')
          on conflict (fuente_id, id_origen) do update set
            codigo_origen = excluded.codigo_origen,
            url_origen    = excluded.url_origen;
          select * into v_old from proyecto where id = v_vinculado;
        end if;
      end if;

      if v_old.id is null then
        insert into proyecto (
          nombre, codigo_visible, area_solicitante, area_id, area_sponsor_id,
          fase_macro, estado_origen, descripcion, objetivo,
          responsable_id, responsable_comunicar_id, responsable_comunicar_email, responsable_comunicar_nombre,
          sponsor_id, fecha_inicio, fecha_comprometida, fecha_objetivo_origen, fecha_fin_real,
          nivel_detalle, fuente_principal_id, url_principal,
          actualizado_origen_en, sincronizado_en, eliminado
        ) values (
          v_nombre, v_codigo, v_area_nom, v_area, v_area_sp,
          coalesce(v_map.fase_macro, 'Ejecución'::public.fase_macro), r.payload->>'estado',
          nullif(r.payload->>'descripcion', ''), nullif(r.payload->>'objetivo', ''),
          v_persona, v_persona, v_email, v_pers_nom,
          v_sponsor,
          nullif(r.payload->>'fecha_inicio', '')::date,
          v_fcomp,
          nullif(r.payload->>'fecha_objetivo_origen', '')::date,
          nullif(r.payload->>'fecha_fin_real', '')::date,
          'N3', v_fuente.id, nullif(r.payload->>'url', ''),
          nullif(r.payload->>'actualizado_en', '')::timestamptz, now(), false
        )
        returning id into v_proy;

        insert into proyecto_fuente (proyecto_id, fuente_id, id_origen, url_origen, codigo_origen, vinculado_por)
        values (v_proy, v_fuente.id, r.id_origen, nullif(r.payload->>'url', ''), v_codigo, 'auto')
        on conflict (fuente_id, id_origen) do nothing;

        insert into evento_cambio (proyecto_id, entidad, entidad_id, campo, valor_anterior, valor_nuevo, tipo, fuente_id)
        values (v_proy, 'proyecto', v_proy, 'proyecto', null, to_jsonb(v_nombre), 'creado', v_fuente.id);

        v_creados := v_creados + 1;
      else
        v_proy := v_old.id;

        if v_map.fase_macro is not null and v_old.fase_macro is distinct from v_map.fase_macro then
          select min(orden) into v_ord_old from mapeo_estado
          where fuente_id = v_fuente.id and fase_macro = v_old.fase_macro;
          insert into evento_cambio (proyecto_id, entidad, entidad_id, campo, valor_anterior, valor_nuevo, tipo, fuente_id)
          values (
            v_proy, 'proyecto', v_proy, 'fase_macro',
            to_jsonb(v_old.fase_macro::text), to_jsonb(v_map.fase_macro::text),
            case when v_ord_old is not null and v_map.orden is not null and v_map.orden < v_ord_old
                 then 'retroceso' else 'actualizado' end,
            v_fuente.id
          );
        end if;

        if v_old.fecha_comprometida is distinct from v_fcomp then
          insert into evento_cambio (proyecto_id, entidad, entidad_id, campo, valor_anterior, valor_nuevo, tipo, fuente_id)
          values (v_proy, 'proyecto', v_proy, 'fecha_comprometida',
                  to_jsonb(v_old.fecha_comprometida), to_jsonb(v_fcomp), 'actualizado', v_fuente.id);
        end if;

        if v_old.nombre is distinct from v_nombre then
          insert into evento_cambio (proyecto_id, entidad, entidad_id, campo, valor_anterior, valor_nuevo, tipo, fuente_id)
          values (v_proy, 'proyecto', v_proy, 'nombre',
                  to_jsonb(v_old.nombre), to_jsonb(v_nombre), 'actualizado', v_fuente.id);
        end if;

        -- Gestor (prioridad 100) manda en estructura N3; preserva campos exclusivos de Notion (proximo_paso, decisiones, riesgos)
        update proyecto set
          nombre                       = v_nombre,
          codigo_visible               = coalesce(v_codigo, codigo_visible),
          area_id                      = v_area,
          area_solicitante             = v_area_nom,
          area_sponsor_id              = coalesce(v_area_sp, area_sponsor_id),
          fase_macro                   = coalesce(v_map.fase_macro, fase_macro),
          estado_origen                = r.payload->>'estado',
          descripcion                  = coalesce(nullif(r.payload->>'descripcion', ''), descripcion),
          objetivo                     = coalesce(nullif(r.payload->>'objetivo', ''), objetivo),
          responsable_id               = coalesce(v_persona, responsable_id),
          responsable_comunicar_id     = coalesce(responsable_comunicar_id, v_persona),
          responsable_comunicar_email  = coalesce(responsable_comunicar_email, v_email),
          responsable_comunicar_nombre = coalesce(responsable_comunicar_nombre, v_pers_nom),
          sponsor_id                   = coalesce(v_sponsor, sponsor_id),
          fecha_inicio                 = coalesce(nullif(r.payload->>'fecha_inicio', '')::date, fecha_inicio),
          fecha_comprometida           = v_fcomp,
          fecha_objetivo_origen        = nullif(r.payload->>'fecha_objetivo_origen', '')::date,
          fecha_fin_real               = nullif(r.payload->>'fecha_fin_real', '')::date,
          nivel_detalle                = 'N3',
          fuente_principal_id          = v_fuente.id,
          url_principal                = coalesce(nullif(r.payload->>'url', ''), url_principal),
          actualizado_origen_en        = nullif(r.payload->>'actualizado_en', '')::timestamptz,
          sincronizado_en              = now(),
          eliminado                    = false
        where id = v_proy;

        -- Si antes era N1 con etapas derivadas, retirarlas para dejar las fases reales N3
        update etapa set eliminado = true
        where proyecto_id = v_proy and origen = 'estado_derivado' and not eliminado;

        select * into v_new from proyecto where id = v_proy;
        if (to_jsonb(v_old) - 'sincronizado_en') is distinct from (to_jsonb(v_new) - 'sincronizado_en') then
          v_act := v_act + 1;
        end if;
      end if;

      v_afectados := v_afectados || v_proy;
      update ingesta_cruda set procesado_en = now() where id = r.id;
    exception when others then
      v_errores := v_errores || jsonb_build_object('entidad', 'proyecto', 'id_origen', r.id_origen, 'error', sqlerrm);
    end;
  end loop;

  -- ── C) Fases / Etapas (entidad = 'etapa') ─────────────────────
  for r in
    select * from ingesta_cruda
    where run_id = p_run_id and fuente_codigo = 'gestor_wwp' and entidad = 'etapa'
    order by id
  loop
    begin
      select pf.proyecto_id into v_proy
      from proyecto_fuente pf
      where pf.fuente_id = v_fuente.id and pf.id_origen = r.payload->>'proyecto_id_origen';

      if v_proy is null then
        update ingesta_cruda set procesado_en = now() where id = r.id;
        continue;
      end if;

      v_ids_etapa := v_ids_etapa || r.id_origen;
      v_etapa_estado := (case coalesce(r.payload->>'estado', 'Pendiente')
        when 'Completada' then 'Completada'
        when 'Bloqueada'  then 'Bloqueada'
        when 'En curso'   then 'En curso'
        else 'Pendiente'
      end)::etapa_estado;

      v_dur_dh := greatest(
        1,
        coalesce(
          nullif(r.payload->>'duracion_dh', '')::int,
          dias_habiles(nullif(r.payload->>'inicio_plan', '')::date, nullif(r.payload->>'fin_plan', '')::date)
        )
      );

      select * into v_etapa_old from etapa
      where fuente_id = v_fuente.id and id_origen = r.id_origen;

      if v_etapa_old.id is null then
        insert into etapa (
          proyecto_id, nombre, orden, estado,
          inicio_plan, fin_plan, inicio_real, fin_real, duracion_dh,
          fuente_id, id_origen, origen, gate_estado, eliminado
        ) values (
          v_proy,
          coalesce(nullif(trim(r.payload->>'nombre'), ''), 'Fase'),
          coalesce(nullif(r.payload->>'orden', '')::int, 1),
          v_etapa_estado,
          nullif(r.payload->>'inicio_plan', '')::date,
          nullif(r.payload->>'fin_plan', '')::date,
          nullif(r.payload->>'inicio_real', '')::date,
          nullif(r.payload->>'fin_real', '')::date,
          v_dur_dh,
          v_fuente.id, r.id_origen, 'fase', nullif(r.payload->>'gate_estado', ''), false
        );
      else
        if v_etapa_old.estado is distinct from v_etapa_estado then
          insert into evento_cambio (proyecto_id, entidad, entidad_id, campo, valor_anterior, valor_nuevo, tipo, fuente_id)
          values (
            v_proy, 'etapa', v_etapa_old.id, 'estado',
            to_jsonb(v_etapa_old.estado::text), to_jsonb(v_etapa_estado::text),
            case when v_etapa_old.estado = 'Completada' and v_etapa_estado <> 'Completada'
                 then 'retroceso' else 'actualizado' end,
            v_fuente.id
          );
        end if;

        update etapa set
          nombre      = coalesce(nullif(trim(r.payload->>'nombre'), ''), nombre),
          orden       = coalesce(nullif(r.payload->>'orden', '')::int, orden),
          estado      = v_etapa_estado,
          inicio_plan = nullif(r.payload->>'inicio_plan', '')::date,
          fin_plan    = nullif(r.payload->>'fin_plan', '')::date,
          inicio_real = coalesce(nullif(r.payload->>'inicio_real', '')::date, inicio_real),
          fin_real    = case when v_etapa_estado = 'Completada'
                             then coalesce(nullif(r.payload->>'fin_real', '')::date, fin_real)
                             else null end,
          duracion_dh = v_dur_dh,
          gate_estado = nullif(r.payload->>'gate_estado', ''),
          eliminado   = false
        where id = v_etapa_old.id;
      end if;

      update ingesta_cruda set procesado_en = now() where id = r.id;
    exception when others then
      v_errores := v_errores || jsonb_build_object('entidad', 'etapa', 'id_origen', r.id_origen, 'error', sqlerrm);
    end;
  end loop;

  -- ── D) Tareas (entidad = 'tarea') ─────────────────────────────
  for r in
    select * from ingesta_cruda
    where run_id = p_run_id and fuente_codigo = 'gestor_wwp' and entidad = 'tarea'
    order by id
  loop
    begin
      select pf.proyecto_id into v_proy
      from proyecto_fuente pf
      where pf.fuente_id = v_fuente.id and pf.id_origen = r.payload->>'proyecto_id_origen';

      select e.id into v_etapa_id
      from etapa e
      where e.fuente_id = v_fuente.id and e.id_origen = r.payload->>'etapa_id_origen';

      if v_proy is null or v_etapa_id is null then
        update ingesta_cruda set procesado_en = now() where id = r.id;
        continue;
      end if;

      v_ids_tarea := v_ids_tarea || r.id_origen;
      v_persona := null; v_pers_nom := null;
      v_email := lower(nullif(trim(r.payload->>'responsable_email'), ''));
      if v_email is not null then
        select id, nombre into v_persona, v_pers_nom from persona where email = v_email;
      end if;

      insert into tarea (
        proyecto_id, etapa_id, nombre, codigo, estado, prioridad,
        responsable_id, responsable_email, responsable_nombre,
        inicio_plan, fin_plan, inicio_real, fin_real,
        fuente_id, id_origen, eliminado
      ) values (
        v_proy, v_etapa_id,
        coalesce(nullif(trim(r.payload->>'nombre'), ''), 'Tarea'),
        nullif(r.payload->>'codigo', ''),
        coalesce(nullif(r.payload->>'estado', ''), 'PENDIENTE'),
        nullif(r.payload->>'prioridad', ''),
        v_persona, v_email, coalesce(v_pers_nom, nullif(r.payload->>'responsable_nombre', '')),
        nullif(r.payload->>'inicio_plan', '')::date,
        nullif(r.payload->>'fin_plan', '')::date,
        nullif(r.payload->>'inicio_real', '')::date,
        nullif(r.payload->>'fin_real', '')::date,
        v_fuente.id, r.id_origen, false
      )
      on conflict (fuente_id, id_origen) where id_origen is not null do update set
        etapa_id           = excluded.etapa_id,
        nombre             = excluded.nombre,
        codigo             = excluded.codigo,
        estado             = excluded.estado,
        prioridad          = excluded.prioridad,
        responsable_id     = excluded.responsable_id,
        responsable_email  = excluded.responsable_email,
        responsable_nombre = excluded.responsable_nombre,
        inicio_plan        = excluded.inicio_plan,
        fin_plan           = excluded.fin_plan,
        inicio_real        = excluded.inicio_real,
        fin_real           = excluded.fin_real,
        eliminado          = false;

      update ingesta_cruda set procesado_en = now() where id = r.id;
    exception when others then
      v_errores := v_errores || jsonb_build_object('entidad', 'tarea', 'id_origen', r.id_origen, 'error', sqlerrm);
    end;
  end loop;

  -- ── E) Bloqueos (entidad = 'bloqueo') ─────────────────────────
  for r in
    select * from ingesta_cruda
    where run_id = p_run_id and fuente_codigo = 'gestor_wwp' and entidad = 'bloqueo'
    order by id
  loop
    begin
      select pf.proyecto_id into v_proy
      from proyecto_fuente pf
      where pf.fuente_id = v_fuente.id and pf.id_origen = r.payload->>'proyecto_id_origen';

      if v_proy is null then
        update ingesta_cruda set procesado_en = now() where id = r.id;
        continue;
      end if;

      v_ids_bloqueo := v_ids_bloqueo || r.id_origen;

      select e.id into v_etapa_id
      from etapa e
      where e.fuente_id = v_fuente.id and e.id_origen = r.payload->>'etapa_id_origen';

      select t.id into v_tarea_id
      from tarea t
      where t.fuente_id = v_fuente.id and t.id_origen = r.payload->>'tarea_id_origen';

      -- Si bloqueo no tiene etapa directa, tomar la primera etapa activa del proyecto
      if v_etapa_id is null then
        select id into v_etapa_id from etapa
        where proyecto_id = v_proy and not eliminado
        order by case when estado <> 'Completada' then 0 else 1 end, orden
        limit 1;
      end if;

      if v_etapa_id is null then
        update ingesta_cruda set procesado_en = now() where id = r.id;
        continue;
      end if;

      v_area_dest_id := null;
      select aa.area_id into v_area_dest_id from area_alias aa
      where aa.alias_normalizado = normalizar_texto(r.payload->>'area_destraba');

      select mm.motivo::bloqueo_motivo into v_motivo
      from mapeo_motivo mm
      where mm.fuente_id = v_fuente.id and mm.area_id = v_area_dest_id;
      v_motivo := coalesce(v_motivo, 'Dependencia'::bloqueo_motivo);

      v_persona := null;
      v_email := lower(nullif(trim(r.payload->>'responsable_email'), ''));
      if v_email is not null then
        select id into v_persona from persona where email = v_email;
      end if;

      insert into bloqueo (
        proyecto_id, etapa_id, tarea_id, descripcion, motivo,
        area_destraba, area_destraba_id, responsable_id,
        fecha_apertura, fecha_cierre,
        fuente_id, id_origen, eliminado
      ) values (
        v_proy, v_etapa_id, v_tarea_id,
        coalesce(nullif(trim(r.payload->>'descripcion'), ''), 'Bloqueo operativo'),
        v_motivo,
        coalesce(nullif(trim(r.payload->>'area_destraba'), ''), 'Por definir'),
        v_area_dest_id, v_persona,
        coalesce(nullif(r.payload->>'fecha_apertura', '')::date, (now() at time zone 'America/Santiago')::date),
        nullif(r.payload->>'fecha_cierre', '')::date,
        v_fuente.id, r.id_origen, false
      )
      on conflict (fuente_id, id_origen) where id_origen is not null do update set
        etapa_id         = excluded.etapa_id,
        tarea_id         = excluded.tarea_id,
        descripcion      = excluded.descripcion,
        motivo           = excluded.motivo,
        area_destraba    = excluded.area_destraba,
        area_destraba_id = excluded.area_destraba_id,
        responsable_id   = excluded.responsable_id,
        fecha_cierre     = excluded.fecha_cierre,
        eliminado        = false;

      update ingesta_cruda set procesado_en = now() where id = r.id;
    exception when others then
      v_errores := v_errores || jsonb_build_object('entidad', 'bloqueo', 'id_origen', r.id_origen, 'error', sqlerrm);
    end;
  end loop;

  -- ── F) Sponsors por proyecto (reporting.sponsor_projects) ─────
  for r in
    select * from ingesta_cruda
    where run_id = p_run_id and fuente_codigo = 'gestor_wwp' and entidad = 'sponsor_proyecto'
    order by id
  loop
    begin
      v_sp_email := lower(nullif(trim(r.payload->>'sponsor_email'), ''));
      select pf.proyecto_id into v_proy
      from proyecto_fuente pf
      where pf.fuente_id = v_fuente.id and pf.id_origen = r.payload->>'proyecto_id_origen';

      if v_sp_email is not null and v_proy is not null then
        insert into persona (email, nombre)
        values (v_sp_email, coalesce(nullif(trim(r.payload->>'sponsor_nombre'), ''), initcap(replace(split_part(v_sp_email, '@', 1), '.', ' '))))
        on conflict (email) do update set actualizado_en = now()
        returning id into v_sponsor;

        update proyecto set sponsor_id = v_sponsor
        where id = v_proy and sponsor_id is null;

        -- Asociación explícita para RLS: cada sponsor ve exactamente sus proyectos
        insert into usuario_proyecto (email, proyecto_id)
        values (v_sp_email, v_proy)
        on conflict do nothing;

        if v_sp_email ~ '^[^@\s]+@prontopaga\.com$' then
          insert into usuario_rol (email, nombre, rol, activo)
          values (
            v_sp_email,
            coalesce(nullif(trim(r.payload->>'sponsor_nombre'), ''), initcap(replace(split_part(v_sp_email, '@', 1), '.', ' '))),
            'Solicitante'::public.rol,
            coalesce((r.payload->>'sponsor_active')::boolean, true)
          )
          on conflict (email) do nothing;
        end if;
      end if;

      update ingesta_cruda set procesado_en = now() where id = r.id;
    exception when others then
      v_errores := v_errores || jsonb_build_object('entidad', 'sponsor_proyecto', 'id_origen', r.id_origen, 'error', sqlerrm);
    end;
  end loop;

  -- ── G) Bajas seguras SOLO dentro de gestor_wwp (jamás toca Notion) ──
  if p_completo and v_leidos > 0 and jsonb_array_length(v_errores) = 0 then
    with borrados as (
      update proyecto p set eliminado = true, sincronizado_en = now()
      from proyecto_fuente pf
      where pf.proyecto_id = p.id
        and pf.fuente_id = v_fuente.id
        and p.fuente_principal_id = v_fuente.id
        and not (pf.id_origen = any (v_ids_proy))
        and coalesce(p.eliminado, false) = false
      returning p.id
    )
    insert into evento_cambio (proyecto_id, entidad, entidad_id, campo, valor_anterior, valor_nuevo, tipo, fuente_id)
    select id, 'proyecto', id, 'proyecto', null, null, 'eliminado', v_fuente.id from borrados;
    get diagnostics v_elim = row_count;

    if array_length(v_ids_etapa, 1) > 0 then
      update etapa set eliminado = true
      where fuente_id = v_fuente.id and id_origen is not null and not (id_origen = any (v_ids_etapa)) and not eliminado;
    end if;
    if array_length(v_ids_tarea, 1) > 0 then
      update tarea set eliminado = true
      where fuente_id = v_fuente.id and id_origen is not null and not (id_origen = any (v_ids_tarea)) and not eliminado;
    end if;
    if array_length(v_ids_bloqueo, 1) > 0 then
      update bloqueo set eliminado = true
      where fuente_id = v_fuente.id and id_origen is not null and not (id_origen = any (v_ids_bloqueo)) and not eliminado;
    end if;
  end if;

  update sync_ejecucion set
    fin          = now(),
    estado       = case when jsonb_array_length(v_errores) = 0 then 'ok'
                        when v_leidos > jsonb_array_length(v_errores) then 'parcial'
                        else 'error' end,
    leidos       = v_leidos,
    creados      = v_creados,
    actualizados = v_act,
    eliminados   = v_elim,
    errores      = v_errores
  where id = v_sync;

  return jsonb_build_object(
    'run_id', p_run_id,
    'fuente', 'gestor_wwp',
    'leidos', v_leidos,
    'creados', v_creados,
    'actualizados', v_act,
    'eliminados', v_elim,
    'errores', v_errores,
    'proyectos_afectados', to_jsonb(v_afectados)
  );
end $$;

-- ─────────────────────────────────────────────────────────────
-- 5. Cálculo completo N2/N3 (reglas de AGENTS.md sección 6)
-- ─────────────────────────────────────────────────────────────
create or replace function public.recalcular_n3(p_proyectos uuid[] default null) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_dias_bloq      int := coalesce((select (valor #>> '{}')::int from parametro where clave = 'dias_por_bloqueo'), 5);
  v_umbral_rojo    int := coalesce((select (valor #>> '{}')::int from parametro where clave = 'umbral_atraso_rojo_dh'), 5);
  v_umbral_bloq    int := coalesce((select (valor #>> '{}')::int from parametro where clave = 'umbral_bloqueo_rojo_dh'), 5);
  v_frescura       int := coalesce((select (valor #>> '{}')::int from parametro where clave = 'dias_frescura'), 7);
  v_dur_default    int := coalesce((select (valor #>> '{}')::int from parametro where clave = 'duracion_default_dh'), 5);
  v_hoy            date := (now() at time zone 'America/Santiago')::date;
  v_base           date := public.siguiente_habil(v_hoy);
  v_n              int := 0;

  p                record;
  e                record;
  b                record;
  v_total          int;
  v_comp           int;
  v_actual         uuid;
  v_cerrado        boolean;
  v_cancelado      boolean;
  v_avance         numeric;
  v_dur            int;
  v_transc         int;
  v_restante       int;
  v_sum_rest       int;
  v_bloq_count     int;
  v_bloq_max_dh    int;
  v_total_dh       int;
  v_fecha_reproy   date;
  v_atraso         int;
  v_sem            semaforo;
  v_motivos        text[];
  v_alertas        text[];
  v_etapas_json    jsonb;
  v_bloqueos_json  jsonb;
  v_ult            timestamptz;
begin
  for p in
    select pr.* from proyecto pr
    where not pr.eliminado
      and coalesce(pr.nivel_detalle, 'N1') in ('N2', 'N3')
      and (p_proyectos is null or pr.id = any (p_proyectos))
  loop
    v_total         := 0;
    v_comp          := 0;
    v_actual        := null;
    v_sum_rest      := 0;
    v_bloq_count    := 0;
    v_bloq_max_dh   := 0;
    v_motivos       := '{}';
    v_alertas       := '{}';
    v_etapas_json   := '[]'::jsonb;
    v_bloqueos_json := '[]'::jsonb;

    v_cancelado := (p.fase_macro = 'Cancelado');

    for e in
      select * from etapa
      where proyecto_id = p.id and not eliminado
      order by orden asc, id asc
    loop
      v_total := v_total + 1;
      if e.estado = 'Completada' then
        v_comp := v_comp + 1;
      elsif v_actual is null then
        v_actual := e.id;
      end if;

      v_dur := e.duracion_dh;
      if v_dur is null or v_dur <= 0 then
        if e.inicio_plan is not null and e.fin_plan is not null then
          v_dur := greatest(1, dias_habiles(e.inicio_plan, e.fin_plan));
        else
          v_dur := v_dur_default;
          v_alertas := v_alertas || ('Etapa "' || e.nombre || '" sin duración estimada');
        end if;
      end if;

      if e.estado = 'Completada' then
        v_restante := 0;
      elsif e.estado in ('En curso', 'Bloqueada') then
        v_transc := greatest(0, coalesce(dias_habiles(coalesce(e.inicio_real, e.inicio_plan, v_hoy), v_hoy), 0));
        v_restante := greatest(0, v_dur - v_transc);
      else
        v_restante := v_dur;
      end if;

      v_sum_rest := v_sum_rest + v_restante;
      v_etapas_json := v_etapas_json || jsonb_build_object(
        'nombre', e.nombre,
        'estado', e.estado::text,
        'dias', v_restante
      );
    end loop;

    v_cerrado := (p.fase_macro = 'Cerrado') or (v_total > 0 and v_comp = v_total);

    v_avance := case
      when p.fase_macro = 'Cerrado' then 100
      when v_total > 0 then round(v_comp * 100.0 / v_total)
      else 0
    end;

    -- Bloqueos abiertos en etapas no completadas
    if not v_cerrado and not v_cancelado then
      for b in
        select bl.* from bloqueo bl
        join etapa et on et.id = bl.etapa_id
        where bl.proyecto_id = p.id
          and bl.fecha_cierre is null
          and not bl.eliminado
          and not et.eliminado
          and et.estado <> 'Completada'
      loop
        v_bloq_count := v_bloq_count + 1;
        v_bloq_max_dh := greatest(v_bloq_max_dh, greatest(0, coalesce(dias_habiles(b.fecha_apertura, v_hoy), 0)));
        v_bloqueos_json := v_bloqueos_json || jsonb_build_object(
          'descripcion', b.descripcion,
          'motivo', b.motivo::text,
          'dias', v_dias_bloq
        );
      end loop;
    end if;

    if v_cerrado then
      select coalesce(max(fin_real), p.fecha_fin_real, p.fecha_comprometida)
        into v_fecha_reproy
      from etapa where proyecto_id = p.id and not eliminado;
      v_total_dh := 0;
    elsif v_cancelado then
      v_fecha_reproy := p.fecha_comprometida;
      v_total_dh := 0;
    else
      v_total_dh := v_sum_rest + (v_bloq_count * v_dias_bloq);
      v_fecha_reproy := public.sumar_dias_habiles(v_base, v_total_dh);
    end if;

    -- Atraso con signo (positivo = atrasado, negativo = adelantado)
    if p.fecha_comprometida is not null and v_fecha_reproy is not null and not v_cancelado then
      v_atraso := public.dias_habiles(p.fecha_comprometida, v_fecha_reproy);
    else
      v_atraso := null;
    end if;

    -- Alertas de gobierno
    if p.fecha_comprometida is null and not v_cerrado and not v_cancelado then
      v_alertas := v_alertas || 'sin_fecha'::text;
    end if;
    if p.responsable_id is null then
      v_alertas := v_alertas || 'sin_responsable'::text;
    end if;
    if p.area_id is null or p.area_id = (select id from area where codigo = 'sin-clasificar') then
      v_alertas := v_alertas || 'sin_area'::text;
    end if;

    -- Semáforo (orden estricto de AGENTS.md sección 6)
    if v_cancelado then
      v_sem := 'gris';
      v_motivos := array['Proyecto cancelado en Gestor'];
    elsif v_cerrado then
      v_sem := 'verde';
      v_motivos := array['Proyecto finalizado'];
    elsif p.fase_macro = 'Pausado' then
      v_sem := 'gris';
      v_motivos := array['Proyecto en pausa en Gestor'];
    elsif p.fecha_comprometida is null then
      v_sem := 'gris';
      v_motivos := array['Sin fecha comprometida en Gestor'];
    elsif coalesce(v_atraso, 0) > v_umbral_rojo or v_bloq_max_dh >= v_umbral_bloq then
      v_sem := 'rojo';
      if coalesce(v_atraso, 0) > v_umbral_rojo then
        v_motivos := v_motivos || ('Atraso proyectado de ' || v_atraso || ' días hábiles');
      end if;
      if v_bloq_max_dh >= v_umbral_bloq then
        v_motivos := v_motivos || ('Bloqueo abierto hace ' || v_bloq_max_dh || ' días hábiles');
      end if;
    elsif coalesce(v_atraso, 0) between 1 and v_umbral_rojo or v_bloq_count > 0 then
      v_sem := 'amarillo';
      if coalesce(v_atraso, 0) > 0 then
        v_motivos := v_motivos || ('Atraso proyectado de ' || v_atraso || ' días hábiles');
      end if;
      if v_bloq_count > 0 then
        v_motivos := v_motivos || (v_bloq_count || ' bloqueo(s) abierto(s)');
      end if;
    else
      v_sem := 'verde';
      v_motivos := array['En cronograma según fases del Gestor'];
    end if;

    select greatest(p.actualizado_origen_en, max(ev.detectado_en)) into v_ult
    from evento_cambio ev where ev.proyecto_id = p.id;

    insert into proyecto_calculo (
      proyecto_id, etapa_actual_id, avance_pct, etapas_completadas, etapas_total,
      fecha_reproyectada, atraso_dh, semaforo, motivos_semaforo, bloqueos_abiertos,
      ultima_actualizacion, sin_actualizar, alertas_gobierno, desglose, cerrado,
      calculado_en, nivel_detalle, regla_aplicada, confianza
    ) values (
      p.id, v_actual, v_avance, v_comp, v_total,
      v_fecha_reproy, v_atraso, v_sem, v_motivos, v_bloq_count,
      v_ult, v_ult is not null and v_ult < now() - make_interval(days => v_frescura),
      v_alertas,
      jsonb_build_object(
        'base', v_base,
        'etapas', v_etapas_json,
        'bloqueos', v_bloqueos_json,
        'total_dh', v_total_dh,
        'fecha', v_fecha_reproy
      ),
      v_cerrado or v_cancelado,
      now(), coalesce(p.nivel_detalle, 'N3'), 'completa', 'alta'
    )
    on conflict (proyecto_id) do update set
      etapa_actual_id      = excluded.etapa_actual_id,
      avance_pct           = excluded.avance_pct,
      etapas_completadas   = excluded.etapas_completadas,
      etapas_total         = excluded.etapas_total,
      fecha_reproyectada   = excluded.fecha_reproyectada,
      atraso_dh            = excluded.atraso_dh,
      semaforo             = excluded.semaforo,
      motivos_semaforo     = excluded.motivos_semaforo,
      bloqueos_abiertos    = excluded.bloqueos_abiertos,
      ultima_actualizacion = excluded.ultima_actualizacion,
      sin_actualizar       = excluded.sin_actualizar,
      alertas_gobierno     = excluded.alertas_gobierno,
      desglose             = excluded.desglose,
      cerrado              = excluded.cerrado,
      calculado_en         = excluded.calculado_en,
      nivel_detalle        = excluded.nivel_detalle,
      regla_aplicada       = excluded.regla_aplicada,
      confianza            = excluded.confianza;

    if v_fecha_reproy is not null then
      insert into proyeccion_snapshot (proyecto_id, fecha, fecha_reproyectada, atraso_dh, semaforo)
      values (p.id, v_hoy, v_fecha_reproy, coalesce(v_atraso, 0), v_sem)
      on conflict (proyecto_id, fecha) do update set
        fecha_reproyectada = excluded.fecha_reproyectada,
        atraso_dh          = excluded.atraso_dh,
        semaforo           = excluded.semaforo;
    end if;

    v_n := v_n + 1;
  end loop;

  return v_n;
end $$;

-- Permisos: solo service_role (n8n / script CLI)
revoke all on function public.procesar_ingesta_gestor(text, boolean) from public, anon, authenticated;
grant execute on function public.procesar_ingesta_gestor(text, boolean) to service_role;

revoke all on function public.recalcular_n3(uuid[]) from public, anon, authenticated;
grant execute on function public.recalcular_n3(uuid[]) to service_role;
