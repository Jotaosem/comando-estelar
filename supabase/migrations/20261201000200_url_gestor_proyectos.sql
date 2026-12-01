-- Comando Estelar · URL de retorno directa hacia WWP Gestor de Proyectos
-- Formato oficial: https://wwp-gestor-proyectos.innovaci-n-wwp.workers.dev/proyectos/<uuid>
-- Aditiva e idempotente. Actualiza los 60 proyectos ya sincronizados sin requerir re-ingesta previa.

update public.fuente
set url_base       = 'https://wwp-gestor-proyectos.innovaci-n-wwp.workers.dev',
    actualizado_en = now()
where codigo = 'gestor_wwp';

update public.proyecto_fuente pf
set url_origen = 'https://wwp-gestor-proyectos.innovaci-n-wwp.workers.dev/proyectos/' || pf.id_origen
from public.fuente f
where pf.fuente_id = f.id
  and f.codigo = 'gestor_wwp'
  and pf.id_origen is not null;

update public.proyecto p
set url_principal = pf.url_origen
from public.proyecto_fuente pf
join public.fuente f on f.id = pf.fuente_id
where p.id = pf.proyecto_id
  and f.codigo = 'gestor_wwp'
  and p.fuente_principal_id = f.id
  and pf.url_origen is not null;
