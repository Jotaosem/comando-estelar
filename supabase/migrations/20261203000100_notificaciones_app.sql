-- =============================================================================
-- Migración: Sistema de Notificaciones in-app (100% aditivo)
-- Fecha: 2026-12-03
-- NO modifica galaxia_resumen(), copiloto_contexto(), proyecto_visible() ni
-- las firmas/respuestas de procesar_ingesta_gestor() o recalcular_n3().
--
-- Reglas:
--   - Admin: recibe alertas de sistema SOLO ante fallo de sincronización/bot
--     o atraso (>6h hábiles sin sync OK en fuentes con cron activo).
--   - Usuarios (y Admin/Gerencia SOLO en proyectos donde participan directamente):
--     avance de etapa, hitos de progreso (50%, 75%, 90%, 100%), bloqueos nuevos
--     y bloqueos resueltos.
--   - Todos los triggers capturan excepciones para no afectar jamás una ingesta.
-- =============================================================================

-- 1. Tabla principal de notificaciones
create table if not exists public.notificacion (
  id                uuid primary key default gen_random_uuid(),
  destinatario_email text not null,
  categoria         text not null check (categoria in ('sistema', 'proyecto')),
  tipo              text not null,
  severidad         text not null default 'info' check (severidad in ('info', 'exito', 'alerta', 'error')),
  titulo            text not null,
  cuerpo            text not null,
  proyecto_id       uuid references public.proyecto(id) on delete cascade,
  etapa_id          uuid references public.etapa(id) on delete set null,
  sync_ejecucion_id uuid references public.sync_ejecucion(id) on delete cascade,
  url_destino       text not null,
  clave_dedup       text not null,
  meta              jsonb not null default '{}'::jsonb,
  leida_en          timestamptz,
  creado_en         timestamptz not null default now()
);

create unique index if not exists notificacion_dedup_uidx
  on public.notificacion (lower(destinatario_email), clave_dedup);

create index if not exists notificacion_destinatario_idx
  on public.notificacion (lower(destinatario_email), leida_en, creado_en desc);

-- 2. RLS estricto: cada usuario solo lee y marca como leídas sus propias notificaciones
alter table public.notificacion enable row level security;

revoke all on public.notificacion from anon;
revoke insert, delete, update on public.notificacion from authenticated;
grant select on public.notificacion to authenticated;
grant update (leida_en) on public.notificacion to authenticated;

drop policy if exists notificacion_leer on public.notificacion;
create policy notificacion_leer on public.notificacion
  for select to authenticated
  using (
    public.app_rol() is not null
    and lower(destinatario_email) = public.app_email()
  );

drop policy if exists notificacion_marcar_leida on public.notificacion;
create policy notificacion_marcar_leida on public.notificacion
  for update to authenticated
  using (
    public.app_rol() is not null
    and lower(destinatario_email) = public.app_email()
  )
  with check (
    public.app_rol() is not null
    and lower(destinatario_email) = public.app_email()
  );

-- 3. Helper: destinatarios relevantes de un proyecto (evita saturar a Gerencia/Admin con los 65+ proyectos)
--    - Participantes directos (cualquier rol activo): responsable, responsable_comunicar, sponsor,
--      solicitante_email, líder de etapa/tarea, o asignación explícita en usuario_proyecto.
--    - Dueños de área SOLO para roles Solicitante y Gerente de área (usuario_area o usuario_rol.area).
create or replace function public.notificacion_destinatarios_proyecto(p_proyecto_id uuid)
returns table (email text)
language sql stable security definer set search_path = public as $$
  with pr as (
    select id, area_id, area_sponsor_id, area_solicitante,
           responsable_id, responsable_comunicar_id, sponsor_id,
           responsable_comunicar_email, solicitante_email
    from public.proyecto
    where id = p_proyecto_id and coalesce(eliminado, false) = false
  ),
  candidatos as (
    -- Asignación explícita en usuario_proyecto
    select lower(up.email) as email
    from public.usuario_proyecto up
    join pr on pr.id = up.proyecto_id

    union
    -- Responsable / Responsable de comunicar / Sponsor vía persona
    select lower(pe.email)
    from pr
    join public.persona pe on pe.id in (pr.responsable_id, pr.responsable_comunicar_id, pr.sponsor_id)

    union
    -- Correos directos en proyecto
    select lower(pr.responsable_comunicar_email) from pr where nullif(trim(pr.responsable_comunicar_email), '') is not null
    union
    select lower(pr.solicitante_email) from pr where nullif(trim(pr.solicitante_email), '') is not null

    union
    -- Responsables de etapas activas del proyecto
    select lower(coalesce(pe.email, e.responsable_email))
    from public.etapa e
    left join public.persona pe on pe.id = e.responsable_id
    where e.proyecto_id = p_proyecto_id
      and coalesce(e.eliminado, false) = false
      and nullif(trim(coalesce(pe.email, e.responsable_email)), '') is not null

    union
    -- Responsables de tareas activas del proyecto
    select lower(coalesce(pe.email, t.responsable_email))
    from public.tarea t
    left join public.persona pe on pe.id = t.responsable_id
    where t.proyecto_id = p_proyecto_id
      and coalesce(t.eliminado, false) = false
      and nullif(trim(coalesce(pe.email, t.responsable_email)), '') is not null

    union
    -- Solicitantes y Gerentes de área vinculados al área del proyecto (usuario_area)
    select lower(ua.email)
    from pr
    join public.usuario_area ua on ua.area_id in (pr.area_id, pr.area_sponsor_id)
    join public.usuario_rol ur on lower(ur.email) = lower(ua.email)
      and ur.activo = true
      and ur.rol::text in ('Solicitante', 'Gerente de área')

    union
    -- Solicitantes y Gerentes de área vinculados por nombre de área (usuario_rol.area)
    select lower(ur.email)
    from pr
    left join public.area a on a.id in (pr.area_id, pr.area_sponsor_id)
    join public.usuario_rol ur on ur.activo = true
      and ur.rol::text in ('Solicitante', 'Gerente de área')
      and nullif(trim(ur.area), '') is not null
      and (
        lower(trim(coalesce(a.nombre, ''))) = lower(trim(ur.area))
        or lower(trim(coalesce(pr.area_solicitante, ''))) = lower(trim(ur.area))
      )
  )
  select distinct lower(ur.email) as email
  from candidatos c
  join public.usuario_rol ur
    on lower(ur.email) = c.email
   and ur.activo = true
  where lower(ur.email) ~ '^[^@\s]+@prontopaga\.com$'
    and lower(ur.email) <> 'admin@prontopaga.com'
$$;

-- 4. Trigger A: Fallos en sincronización / bots (solo para Admin activos, nunca en corridas OK sin errores)
create or replace function public.trg_notif_sync_ejecucion_fn()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_fuente_nombre text;
  v_num_errores   int;
  v_primer_error  text;
  v_titulo        text;
  v_cuerpo        text;
  v_severidad     text;
  v_admin         record;
begin
  v_num_errores := case
    when jsonb_typeof(coalesce(new.errores, '[]'::jsonb)) = 'array'
      then jsonb_array_length(coalesce(new.errores, '[]'::jsonb))
    else 0
  end;

  -- Solo notificar si la ejecución falló o terminó parcial con errores
  if coalesce(new.estado, '') not in ('error', 'parcial') and v_num_errores = 0 then
    return new;
  end if;

  select coalesce(f.nombre, f.codigo, 'Fuente') into v_fuente_nombre
  from public.fuente f where f.id = new.fuente_id;
  v_fuente_nombre := coalesce(v_fuente_nombre, 'Sincronización');

  v_primer_error := coalesce(
    new.errores -> 0 ->> 'error',
    new.errores -> 0 ->> 'mensaje',
    left(coalesce(new.errores -> 0 #>> '{}', ''), 160),
    'Revisa el detalle de la ejecución para identificar el fallo.'
  );

  if new.estado = 'error' then
    v_severidad := 'error';
    v_titulo := 'Error en sincronización · ' || v_fuente_nombre;
  else
    v_severidad := 'alerta';
    v_titulo := 'Sincronización con errores · ' || v_fuente_nombre;
  end if;

  v_cuerpo := format(
    'Ejecución %s finalizó con estado "%s"%s. %s',
    coalesce(new.run_id, left(new.id::text, 8)),
    coalesce(new.estado, 'error'),
    case when v_num_errores > 0 then format(' (%s error%s)', v_num_errores, case when v_num_errores = 1 then '' else 'es' end) else '' end,
    left(v_primer_error, 180)
  );

  for v_admin in
    select lower(email) as email
    from public.usuario_rol
    where activo = true
      and rol::text = 'Admin'
      and lower(email) ~ '^[^@\s]+@prontopaga\.com$'
      and lower(email) <> 'admin@prontopaga.com'
  loop
    insert into public.notificacion (
      destinatario_email, categoria, tipo, severidad, titulo, cuerpo,
      sync_ejecucion_id, url_destino, clave_dedup, meta
    ) values (
      v_admin.email,
      'sistema',
      'sync_error',
      v_severidad,
      v_titulo,
      v_cuerpo,
      new.id,
      '/admin?tab=fuentes&run=' || new.id::text,
      'sync_error:' || new.id::text,
      jsonb_build_object('run_id', new.run_id, 'estado', new.estado, 'errores_count', v_num_errores)
    )
    on conflict (lower(destinatario_email), clave_dedup) do update set
      severidad = excluded.severidad,
      titulo    = excluded.titulo,
      cuerpo    = excluded.cuerpo,
      meta      = excluded.meta;
  end loop;

  return new;
exception when others then
  return new;
end $$;

drop trigger if exists trg_notif_sync_ejecucion on public.sync_ejecucion;
create trigger trg_notif_sync_ejecucion
  after insert or update of estado, errores on public.sync_ejecucion
  for each row execute function public.trg_notif_sync_ejecucion_fn();

-- 5. Trigger B: Avance de etapa (evento_cambio)
create or replace function public.trg_notif_avance_etapa_fn()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_nuevo         text := trim(both '"' from coalesce(new.valor_nuevo::text, ''));
  v_anterior      text := trim(both '"' from coalesce(new.valor_anterior::text, ''));
  v_proy_nombre   text;
  v_etapa_nombre  text;
  v_comp          int := 0;
  v_total         int := 0;
  v_titulo        text;
  v_cuerpo        text;
  v_url           text;
  v_dedup         text;
  v_dest          record;
begin
  if new.tipo = 'retroceso' then
    return new;
  end if;

  if new.entidad = 'etapa' and new.campo = 'estado' and v_nuevo in ('Completada', 'En curso') and v_nuevo <> v_anterior then
    select p.nombre into v_proy_nombre from public.proyecto p where p.id = new.proyecto_id and coalesce(p.eliminado, false) = false;
    if v_proy_nombre is null then return new; end if;

    select e.nombre into v_etapa_nombre from public.etapa e where e.id = new.entidad_id;
    select coalesce(c.etapas_completadas, 0), coalesce(c.etapas_total, 0)
      into v_comp, v_total
    from public.proyecto_calculo c where c.proyecto_id = new.proyecto_id;

    if v_nuevo = 'Completada' then
      v_titulo := '¡' || v_proy_nombre || ' completó ' || coalesce(v_etapa_nombre, 'una etapa') || '!';
    else
      v_titulo := '¡' || v_proy_nombre || ' avanzó a ' || coalesce(v_etapa_nombre, 'la siguiente etapa') || '!';
    end if;

    v_cuerpo := case
      when v_total > 0 then format('Lleva %s de %s etapas completadas. Abre para ver el avance y lo pendiente.', v_comp, v_total)
      else 'Revisa el avance de la etapa actual y lo que falta para el objetivo.'
    end;
    v_url := '/proyectos/' || new.proyecto_id::text || case when new.entidad_id is not null then '?etapa=' || new.entidad_id::text else '' end;
    v_dedup := format('etapa:%s:%s:%s:%s', new.proyecto_id, coalesce(new.entidad_id::text, '0'), v_nuevo, to_char(now() at time zone 'America/Santiago', 'YYYY-MM-DD'));

    for v_dest in select email from public.notificacion_destinatarios_proyecto(new.proyecto_id) loop
      insert into public.notificacion (
        destinatario_email, categoria, tipo, severidad, titulo, cuerpo,
        proyecto_id, etapa_id, url_destino, clave_dedup
      ) values (
        v_dest.email, 'proyecto', 'avance_etapa', 'exito', v_titulo, v_cuerpo,
        new.proyecto_id, new.entidad_id, v_url, v_dedup
      )
      on conflict (lower(destinatario_email), clave_dedup) do nothing;
    end loop;
  end if;

  return new;
exception when others then
  return new;
end $$;

drop trigger if exists trg_notif_avance_etapa on public.evento_cambio;
create trigger trg_notif_avance_etapa
  after insert on public.evento_cambio
  for each row execute function public.trg_notif_avance_etapa_fn();

-- 6. Trigger C: Hitos de progreso (50%, 75%, 90%, 100%) en proyecto_calculo
create or replace function public.trg_notif_hito_progreso_fn()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old_pct     numeric := coalesce(old.avance_pct, 0);
  v_new_pct     numeric := coalesce(new.avance_pct, 0);
  v_hito        int := null;
  v_proy_nombre text;
  v_etapa_nom   text;
  v_restantes   int;
  v_tipo        text;
  v_titulo      text;
  v_cuerpo      text;
  v_dest        record;
begin
  if v_new_pct <= v_old_pct then
    return new;
  end if;

  -- Tomar solo el hito más alto cruzado en esta actualización (anti-ruido)
  if v_old_pct < 100 and v_new_pct >= 100 then
    v_hito := 100;
  elsif v_old_pct < 90 and v_new_pct >= 90 then
    v_hito := 90;
  elsif v_old_pct < 75 and v_new_pct >= 75 then
    v_hito := 75;
  elsif v_old_pct < 50 and v_new_pct >= 50 then
    v_hito := 50;
  end if;

  if v_hito is null then
    return new;
  end if;

  select p.nombre into v_proy_nombre
  from public.proyecto p
  where p.id = new.proyecto_id and coalesce(p.eliminado, false) = false;
  if v_proy_nombre is null then return new; end if;

  select e.nombre into v_etapa_nom from public.etapa e where e.id = new.etapa_actual_id;
  v_restantes := greatest(0, coalesce(new.etapas_total, 0) - coalesce(new.etapas_completadas, 0));

  if v_hito = 100 then
    v_tipo := 'objetivo_cumplido';
    v_titulo := '¡' || v_proy_nombre || ' alcanzó 100% de avance!';
    v_cuerpo := 'Se completaron todas las etapas planificadas del proyecto.';
  else
    v_tipo := 'hito_progreso';
    v_titulo := v_proy_nombre || ' alcanzó ' || v_hito || '% hacia su objetivo';
    v_cuerpo := format(
      'Etapa actual: %s · %s etapa%s restante%s para el cierre.',
      coalesce(v_etapa_nom, 'En curso'),
      v_restantes,
      case when v_restantes = 1 then '' else 's' end,
      case when v_restantes = 1 then '' else 's' end
    );
  end if;

  for v_dest in select email from public.notificacion_destinatarios_proyecto(new.proyecto_id) loop
    insert into public.notificacion (
      destinatario_email, categoria, tipo, severidad, titulo, cuerpo,
      proyecto_id, etapa_id, url_destino, clave_dedup, meta
    ) values (
      v_dest.email,
      'proyecto',
      v_tipo,
      'exito',
      v_titulo,
      v_cuerpo,
      new.proyecto_id,
      new.etapa_actual_id,
      '/proyectos/' || new.proyecto_id::text,
      'hito:' || new.proyecto_id::text || ':' || v_hito::text,
      jsonb_build_object('hito_pct', v_hito, 'avance_pct', v_new_pct)
    )
    on conflict (lower(destinatario_email), clave_dedup) do nothing;
  end loop;

  return new;
exception when others then
  return new;
end $$;

drop trigger if exists trg_notif_hito_progreso on public.proyecto_calculo;
create trigger trg_notif_hito_progreso
  after update of avance_pct on public.proyecto_calculo
  for each row execute function public.trg_notif_hito_progreso_fn();

-- 7. Trigger D: Bloqueos nuevos y bloqueos resueltos
create or replace function public.trg_notif_bloqueo_fn()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_proy_nombre text;
  v_tipo        text;
  v_severidad   text;
  v_titulo      text;
  v_cuerpo      text;
  v_dedup       text;
  v_url         text;
  v_dest        record;
begin
  if coalesce(new.eliminado, false) = true then
    return new;
  end if;

  if tg_op = 'INSERT' and new.fecha_cierre is null then
    v_tipo := 'bloqueo_nuevo';
    v_severidad := 'alerta';
    v_dedup := 'bloqueo_nuevo:' || new.id::text;
  elsif tg_op = 'UPDATE' and old.fecha_cierre is null and new.fecha_cierre is not null then
    v_tipo := 'bloqueo_resuelto';
    v_severidad := 'exito';
    v_dedup := 'bloqueo_resuelto:' || new.id::text;
  else
    return new;
  end if;

  select p.nombre into v_proy_nombre
  from public.proyecto p
  where p.id = new.proyecto_id and coalesce(p.eliminado, false) = false;
  if v_proy_nombre is null then return new; end if;

  if v_tipo = 'bloqueo_nuevo' then
    v_titulo := 'Nuevo bloqueo en ' || v_proy_nombre;
    v_cuerpo := format('%s: %s', coalesce(new.motivo::text, 'Bloqueo'), left(coalesce(new.descripcion, 'Sin detalle'), 150));
  else
    v_titulo := 'Bloqueo resuelto en ' || v_proy_nombre;
    v_cuerpo := format('Se destrabó: %s', left(coalesce(new.descripcion, 'Bloqueo cerrado'), 150));
  end if;

  v_url := '/proyectos/' || new.proyecto_id::text || case when new.etapa_id is not null then '?etapa=' || new.etapa_id::text else '' end;

  for v_dest in select email from public.notificacion_destinatarios_proyecto(new.proyecto_id) loop
    insert into public.notificacion (
      destinatario_email, categoria, tipo, severidad, titulo, cuerpo,
      proyecto_id, etapa_id, url_destino, clave_dedup
    ) values (
      v_dest.email, 'proyecto', v_tipo, v_severidad, v_titulo, v_cuerpo,
      new.proyecto_id, new.etapa_id, v_url, v_dedup
    )
    on conflict (lower(destinatario_email), clave_dedup) do nothing;
  end loop;

  return new;
exception when others then
  return new;
end $$;

drop trigger if exists trg_notif_bloqueo on public.bloqueo;
create trigger trg_notif_bloqueo
  after insert or update of fecha_cierre on public.bloqueo
  for each row execute function public.trg_notif_bloqueo_fn();

-- 8. RPC para Admin: verificar atraso de sincronización (>6h hábiles L-V 08:00-19:00 Chile)
--    Monitorea fuentes activas que hayan tenido al menos una corrida en los últimos 14 días (ej. gestor_wwp)
create or replace function public.verificar_salud_sync_admin()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ahora_cl     timestamp := now() at time zone 'America/Santiago';
  v_dow          int := extract(isodow from v_ahora_cl)::int; -- 1=Lun .. 7=Dom
  v_hora         int := extract(hour from v_ahora_cl)::int;
  v_en_horario   boolean := (v_dow between 1 and 5) and (v_hora between 9 and 19);
  v_fuente       record;
  v_ultima_ok    timestamptz;
  v_ultimo_run   record;
  v_horas        numeric;
  v_atrasada     boolean;
  v_resumen      jsonb := '[]'::jsonb;
  v_admin        record;
begin
  if public.app_rol()::text <> 'Admin' then
    return '[]'::jsonb;
  end if;

  for v_fuente in
    select f.id, f.codigo, f.nombre, f.activa
    from public.fuente f
    where f.activa = true
    order by f.prioridad asc, f.nombre asc
  loop
    select max(se.fin) into v_ultima_ok
    from public.sync_ejecucion se
    where se.fuente_id = v_fuente.id and se.estado = 'ok';

    select se.id, se.run_id, se.inicio, se.fin, se.estado, se.leidos, se.creados, se.actualizados, se.errores
      into v_ultimo_run
    from public.sync_ejecucion se
    where se.fuente_id = v_fuente.id
    order by se.inicio desc
    limit 1;

    v_horas := case
      when v_ultima_ok is null then null
      else round((extract(epoch from (now() - v_ultima_ok)) / 3600.0)::numeric, 1)
    end;

    -- Solo marcar atraso operativo en fuentes con cron activo reciente (ej. gestor_wwp) durante horario hábil
    v_atrasada := (
      v_en_horario
      and v_fuente.codigo = 'gestor_wwp'
      and (v_ultima_ok is null or extract(epoch from (now() - v_ultima_ok)) > 6 * 3600)
    );

    if v_atrasada then
      for v_admin in
        select lower(email) as email
        from public.usuario_rol
        where activo = true
          and rol::text = 'Admin'
          and lower(email) ~ '^[^@\s]+@prontopaga\.com$'
          and lower(email) <> 'admin@prontopaga.com'
      loop
        insert into public.notificacion (
          destinatario_email, categoria, tipo, severidad, titulo, cuerpo,
          sync_ejecucion_id, url_destino, clave_dedup, meta
        ) values (
          v_admin.email,
          'sistema',
          'sync_atraso',
          'alerta',
          'Datos sin sincronizar · ' || v_fuente.nombre,
          format(
            'Han pasado %s h sin una sincronización exitosa (última OK: %s). Revisa el bot de n8n o dispara una sync manual.',
            coalesce(v_horas::text, '>24'),
            coalesce(to_char(v_ultima_ok at time zone 'America/Santiago', 'DD/MM HH24:MI'), 'sin registro')
          ),
          v_ultimo_run.id,
          '/admin?tab=fuentes' || case when v_ultimo_run.id is not null then '&run=' || v_ultimo_run.id::text else '' end,
          'sync_atraso:' || v_fuente.codigo || ':' || to_char(v_ahora_cl, 'YYYY-MM-DD'),
          jsonb_build_object('fuente', v_fuente.codigo, 'horas_sin_sync', v_horas)
        )
        on conflict (lower(destinatario_email), clave_dedup) do nothing;
      end loop;
    end if;

    v_resumen := v_resumen || jsonb_build_object(
      'fuente_id', v_fuente.id,
      'codigo', v_fuente.codigo,
      'nombre', v_fuente.nombre,
      'ultima_ok', v_ultima_ok,
      'horas_sin_sync', v_horas,
      'atrasada', v_atrasada,
      'ultimo_estado', v_ultimo_run.estado,
      'ultimo_run_id', v_ultimo_run.id,
      'ultimo_leidos', v_ultimo_run.leidos
    );
  end loop;

  return v_resumen;
end $$;

revoke all on function public.verificar_salud_sync_admin() from public, anon;
grant execute on function public.verificar_salud_sync_admin() to authenticated, service_role;

notify pgrst, 'reload schema';
