-- =============================================================================
-- Migración: Visibilidad estricta por perfil (sin galaxia global para todos)
-- Fecha: 2026-12-01
-- Garantiza a nivel de BD (RLS + RPC) que:
--   1) app_rol() y usuario_rol_leer comparen email sin sensibilidad a mayúsculas.
--   2) proyecto_visible() considere tanto usuario_area como usuario_rol.area.
--   3) galaxia_resumen() devuelva 0 filas a usuarios sin perfil activo y SOLO
--      proyectos autorizados por proyecto_visible() a Ejecutor/Solicitante/Gerente de área.
-- =============================================================================

-- 1. Desactivar visibilidad global de la galaxia para todos los usuarios
insert into public.parametro (clave, valor)
values ('galaxia_resumen_global', 'false'::jsonb)
on conflict (clave) do update set valor = 'false'::jsonb;

-- 2. app_rol() y política usuario_rol_leer case-insensitive
create or replace function public.app_rol() returns public.rol
language sql stable security definer set search_path = public as $$
  select rol from public.usuario_rol
  where lower(email) = public.app_email() and activo = true
  limit 1
$$;

drop policy if exists usuario_rol_leer on public.usuario_rol;
create policy usuario_rol_leer on public.usuario_rol for select to authenticated
  using (lower(email) = public.app_email() or public.app_rol()::text = 'Admin');

-- 3. proyecto_visible() también respeta usuario_rol.area además de usuario_area
do $$
declare v_arg text;
begin
  select coalesce(p.proargnames[1], 'p_proyecto') into v_arg
  from pg_proc p
  where p.proname = 'proyecto_visible' and p.pronamespace = 'public'::regnamespace and p.pronargs = 1
  limit 1;
  v_arg := coalesce(v_arg, 'p_proyecto');

  execute format($f$
    create or replace function public.proyecto_visible(%I uuid) returns boolean
    language plpgsql stable security definer set search_path = public as $body$
    declare
      v_rol     text := public.app_rol()::text;
      v_email   text := lower(public.app_email());
      v_persona uuid;
      p         record;
    begin
      if v_rol is null or v_email is null then return false; end if;
      if v_rol in ('Admin', 'Gerencia') then return true; end if;

      select pr.id, pr.area_id, pr.area_sponsor_id, pr.responsable_id, pr.responsable_comunicar_id,
             pr.sponsor_id, pr.responsable_comunicar_email, pr.area_solicitante
        into p
      from proyecto pr where pr.id = $1;
      if not found then return false; end if;

      -- Asignación explícita (cualquier perfil)
      if exists (select 1 from usuario_proyecto up where up.proyecto_id = $1 and lower(up.email) = v_email) then
        return true;
      end if;

      -- Participa en el proyecto (cualquier perfil)
      select pe.id into v_persona from persona pe where lower(pe.email) = v_email limit 1;
      if v_persona is not null
         and (p.responsable_id = v_persona or p.responsable_comunicar_id = v_persona or p.sponsor_id = v_persona) then
        return true;
      end if;
      if lower(coalesce(p.responsable_comunicar_email, '')) = v_email then return true; end if;
      if exists (select 1 from etapa e where e.proyecto_id = $1 and coalesce(e.eliminado, false) = false
                 and (lower(coalesce(e.responsable_email, '')) = v_email or (v_persona is not null and e.responsable_id = v_persona))) then
        return true;
      end if;
      if exists (select 1 from tarea t where t.proyecto_id = $1 and coalesce(t.eliminado, false) = false
                 and (lower(coalesce(t.responsable_email, '')) = v_email or (v_persona is not null and t.responsable_id = v_persona))) then
        return true;
      end if;

      -- Gerente de área y Solicitante: sus áreas en usuario_area o en usuario_rol.area
      if v_rol in ('Gerente de área', 'Solicitante') then
        if exists (
          select 1 from usuario_area ua
          where lower(ua.email) = v_email and ua.area_id in (p.area_id, p.area_sponsor_id)
        ) then
          return true;
        end if;

        if exists (
          select 1
          from usuario_rol ur
          left join area a on a.id in (p.area_id, p.area_sponsor_id)
          where lower(ur.email) = v_email
            and ur.activo = true
            and nullif(trim(ur.area), '') is not null
            and (
              lower(trim(coalesce(a.nombre, ''))) = lower(trim(ur.area))
              or lower(trim(coalesce(p.area_solicitante, ''))) = lower(trim(ur.area))
            )
        ) then
          return true;
        end if;
      end if;

      return false;
    end $body$;
  $f$, v_arg);
end $$;

-- 4. galaxia_resumen(): devuelve únicamente proyectos autorizados por proyecto_visible()
--    (0 filas para usuarios sin fila activa en usuario_rol)
--    Incluye todas las columnas canónicas usadas por copiloto_contexto y el frontend.
drop function if exists public.galaxia_resumen();

create function public.galaxia_resumen()
returns table (
  id uuid,
  nombre text,
  area_nombre text,
  fase_macro text,
  semaforo text,
  avance_pct numeric,
  fecha_estimada date,
  nivel_detalle text,
  responsable_nombre text,
  puede_ver_detalle boolean,
  estado_origen text,
  codigo_visible text,
  codigo text,
  fecha_comprometida date,
  fecha_reproyectada date,
  atraso_dh integer,
  motivos_semaforo text[],
  bloqueos_abiertos integer,
  etapa_actual text,
  etapa_actual_nombre text,
  etapas_completadas integer,
  etapas_total integer,
  ultima_actualizacion timestamptz,
  sin_actualizar boolean,
  alertas_gobierno text[],
  cerrado boolean,
  cancelado boolean,
  objetivo text,
  prioridad text,
  impacto text,
  alcance text,
  salud_declarada text,
  proximo_paso text,
  decisiones_pendientes text,
  riesgos_texto text,
  url_principal text,
  url_origen text,
  regla_aplicada text,
  confianza text
)
language sql stable security definer set search_path = public as $$
  select
    p.id,
    p.nombre,
    a.nombre,
    p.fase_macro::text,
    c.semaforo::text,
    c.avance_pct::numeric,
    coalesce(c.fecha_reproyectada::date, p.fecha_comprometida),
    p.nivel_detalle::text,
    r.nombre,
    public.proyecto_visible(p.id),
    p.estado_origen::text,
    p.codigo_visible,
    p.codigo_visible,
    p.fecha_comprometida,
    c.fecha_reproyectada::date,
    c.atraso_dh::integer,
    c.motivos_semaforo,
    coalesce(c.bloqueos_abiertos, 0)::integer,
    e.nombre,
    e.nombre,
    coalesce(c.etapas_completadas, 0)::integer,
    coalesce(c.etapas_total, 0)::integer,
    coalesce(c.ultima_actualizacion, p.actualizado_origen_en, p.sincronizado_en),
    coalesce(c.sin_actualizar, false),
    c.alertas_gobierno,
    coalesce(c.cerrado, p.fase_macro::text = 'Cerrado', false),
    coalesce(p.fase_macro::text = 'Cancelado', false),
    p.objetivo,
    p.prioridad::text,
    p.impacto::text,
    p.alcance,
    p.salud_declarada::text,
    p.proximo_paso,
    p.decisiones_pendientes,
    p.riesgos_texto,
    coalesce(p.url_principal, p.notion_url),
    coalesce(p.url_principal, p.notion_url),
    c.regla_aplicada::text,
    c.confianza::text
  from proyecto p
  left join area a             on a.id = p.area_id
  left join proyecto_calculo c on c.proyecto_id = p.id
  left join etapa e            on e.id = c.etapa_actual_id
  left join persona r          on r.id = coalesce(p.responsable_comunicar_id, p.responsable_id)
  where coalesce(p.eliminado, false) = false
    and public.app_email() is not null
    and public.app_rol() is not null
    and public.proyecto_visible(p.id)
  order by p.nombre
$$;

revoke all on function public.galaxia_resumen() from public, anon;
grant execute on function public.galaxia_resumen() to authenticated, service_role;
grant execute on function public.app_rol() to authenticated, service_role;
grant execute on function public.app_email() to authenticated, service_role;

notify pgrst, 'reload schema';

-- Consulta opcional de auditoría para revisar los roles activos actuales:
-- select email, nombre, rol, area, activo from public.usuario_rol order by rol, email;
