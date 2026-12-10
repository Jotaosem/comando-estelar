# Decisiones Arquitecturales y Técnicas

Documento de registro de decisiones de diseño e implementación del prototipo "Comunicación de Avances de Proyectos".

---

## D001: Instalación de Deno para ejecución de tests de reglas puras
- **Fecha**: 2026-10-20
- **Contexto**: `AGENTS.md` estipula que las reglas de cálculo en `_shared/fechas.ts` y `_shared/reglas.ts` deben ser testeables con `deno test`.
- **Decisión**: Se instaló Deno vía `winget` en el entorno local para permitir la ejecución autónoma de `deno test`.

## D002: Inicialización de Frontend Vite + React + TS en carpeta `app`
- **Fecha**: 2026-10-20
- **Contexto**: Fase 0 requiere app React (Vite) en `app/` con TypeScript, Tailwind CSS, Lucide React, TanStack Query y React Router.
- **Decisión**: Scaffolding directo con `npm create vite@latest app -- --template react-ts` y configuración de Tailwind CSS v3 con tokens para compatibilidad con componentes Shadcn.

## D003: Migraciones canónicas y legado
- **Fecha**: 2026-11-17
- **Contexto**: Las migraciones `20261117000000`→`20261117000400` se aplicaron a mano en Supabase. Dos archivos traían el sufijo " (1)" y la migración antigua `20261021000000_schema_inicial.sql` define el mismo modelo con otra forma (choca con `base_prototipo` en un `db reset`).
- **Decisión**: Se renombran los archivos sin cambiar su contenido y la migración antigua se mueve a `supabase/migrations_legacy/` (fuera de la cadena de la CLI). Se agrega `.gitignore` en la raíz para que `.env` nunca entre al repo.

## D004: Modo demo solo para desarrollo y pruebas E2E
- **Fecha**: 2026-11-17
- **Contexto**: La app pasa a leer Supabase con login por enlace mágico. Los E2E deben correr sin red ni cuentas reales.
- **Decisión**: `VITE_MODO_DEMO=true` activa datos ficticios y el selector de perfiles de prueba. Solo funciona si `import.meta.env.PROD` es falso; un build de producción lo ignora siempre. Playwright levanta su propio servidor en el puerto 5174 con ese modo.

## D005: Lectura de proyectos con `galaxia_resumen` + enriquecimiento con RLS (opción B)
- **Fecha**: 2026-11-17
- **Contexto**: `galaxia_resumen()` devuelve 10 columnas de resumen; la UI usa además código, fecha comprometida, atraso, etapa actual, motivos y etapas para la órbita.
- **Decisión**: Sin migración nueva. Se lee `rpc('galaxia_resumen')` para todos y, para los proyectos con `puede_ver_detalle`, se completan los datos con `v_proyecto_canonico`, `proyecto_calculo` y `etapa` (con el JWT del usuario y RLS). Los proyectos sin acceso muestran "—" y su órbita se deriva de `fase_macro` en el cliente. Los campos que no existen en el modelo canónico (sprints, palabras clave, solicitante) se muestran como "No disponible en la fuente".

## D006: Bloqueo de detalle por RLS y perfiles canónicos
- **Fecha**: 2026-11-17
- **Contexto**: En la integración multi-perfil, usuarios sin permiso para un proyecto ven el planeta en la galaxia (órbita derivada), pero no deben acceder a su desglose operativo.
- **Decisión**: En `DetallePage`, si `puede_ver_detalle === false`, se bloquea el acceso con el mensaje canónico "Sin acceso al detalle. Pide acceso al administrador". En proyectos N1 se oculta la lista de tareas operativas y se indica "Detalle por etapa no disponible en esta fuente", exponiendo en su lugar `proximo_paso`, `decisiones_pendientes` y `riesgos_texto`. En el header se agrega `Datos al hh:mm` desde `rpc('ultima_sincronizacion')` con alerta preventiva si transcurren >6h hábiles.

## D007: Deep linking y panel multi-pestaña de administración
- **Fecha**: 2026-11-17
- **Contexto**: Sistemas externos como el Gestor o Slack requieren deep-linking directo a proyectos (`/ir/:fuente/:id`), y el rol Admin necesita gestionar usuarios (`usuario_rol`, `usuario_area`), fuentes (`v_fuente_estado`), áreas canónicas (`area`, `area_alias`) y vinculación manual de duplicados (`proyecto_fuente`).
- **Decisión**: Se implementa la ruta `/ir/:fuente/:id` que resuelve de forma idempotente tanto por `proyecto_fuente.id_origen` como por `codigo_visible`, mostrando un estado vacío estándar si no existe. El panel `/admin` implementa pestañas (Métricas, Usuarios, Fuentes, Áreas, Duplicados) y restringe su acceso a usuarios sin rol Admin. La fuente `gestor_wwp` (N3) se deja declarada como interfaz con un TODO en `src/ingesta/adaptadores/gestor.ts` ya que permanece inactiva para el piloto.

## D008: Integración aditiva de WWP Gestor Documental (N3) vía Session Pooler
- **Fecha**: 2026-12-01
- **Contexto**: Se recibió acceso de solo lectura por PostgreSQL Session Pooler (`aws-0-us-east-1.pooler.supabase.com:5432`) a las tablas `public.projects`, `public.project_phases`, `public.project_tasks`, `public.blockers`, `public.profiles` (con columnas explícitas; `SELECT *` bloqueado por 2 columnas internas excluidas), `public.sponsor_areas` y `reporting.sponsor_projects`. Límite: máx. 5 conexiones simultáneas y 30 s por consulta.
- **Decisión**:
  - La fuente `gestor_wwp` (N3, prioridad 100) **coexiste** con `notion_seguimiento` (N1, prioridad 10); no reemplaza ni elimina proyectos exclusivos de Notion. Si un proyecto existe en ambas fuentes y comparte código (`codigo_visible`/`codigo_origen`), `gestor_wwp` lidera la estructura N3 mientras Notion mantiene sus campos propios (`proximo_paso`, `decisiones_pendientes`, `riesgos_texto`).
  - Se agrega migración aditiva `supabase/migrations/20261201000100_ingesta_gestor_n3.sql` con las áreas faltantes del Gestor, las RPCs `procesar_ingesta_gestor` (ingesta N3 + sponsors en `usuario_proyecto` sin pisar roles asignados por Admin) y `recalcular_n3` (reglas completas de `AGENTS.md` sección 6).
  - Tanto `scripts/sync-gestor.ts` (Deno CLI) como `n8n/wf_sync_gestor_documental.json` ejecutan las 7 consultas de forma **secuencial** (1 sola conexión simultánea, timeout 25 s) y con columnas explícitas en `public.profiles`.
  - Ninguna credencial se almacena en el repositorio; se usan `.env` local (ignorado por git) y credenciales por nombre en n8n.

## D009: SSO real vía Cloudflare Worker `/api/session` con sesiones oficiales ES256 de Supabase Auth
- **Fecha**: 2026-12-01
- **Contexto**: Comando Estelar corre en Cloudflare Workers con static assets (`app/wrangler.jsonc`), por lo que la Pages Function `app/functions/api/session.ts` no se ejecutaba en producción. Además, el proyecto Supabase (`vagczftkcjoaikuvirco`) emite JWTs con llaves asimétricas `ES256` (no legacy HS256), y el Copiloto en n8n valida la sesión real en Supabase Auth.
- **Decisión**:
  - Se configura `app/worker/index.ts` como `main` en `app/wrangler.jsonc` con `run_worker_first: ["/api/*"]`, atendiendo `/api/session` y delegando los demás paths a `env.ASSETS`.
  - `/api/session` verifica la firma criptográfica de Cloudflare Access (`Cf-Access-Jwt-Assertion` o cookie `CF_Authorization`) contra JWKS de `CF_TEAM_DOMAIN` y `CF_ACCESS_AUD`, valida el dominio `@prontopaga.com`, y genera una sesión oficial `ES256` (`access_token` + `refresh_token`) mediante Supabase Auth Admin (`POST /auth/v1/admin/generate_link` + `POST /auth/v1/verify`). Esto aprovisiona automáticamente al usuario en `auth.users` en su primer ingreso y garantiza RLS real por perfil en todas las vistas y en el Copiloto IA.
  - Se elimina el fallback automático de `admin@prontopaga.com` en producción (`AuthProvider.tsx` y `copiloto.ts`) para evitar escalamiento de privilegios.
  - Se actualiza `IrPage.tsx` (`/ir/:fuente/:id`) para resolver códigos visibles y vínculos en `proyecto_fuente` directamente bajo RLS para cualquier perfil (sin consultar `public.fuente`, que es solo Admin) y preservar la ruta solicitada tras autenticar.

## D010: Tipografía Inter para lectura ejecutiva y escalado automático en monitores grandes
- **Fecha**: 2026-12-09
- **Contexto**: Feedback de gerencia en monitor de 33" mostró que el uso extensivo de `IBM Plex Mono` (10–12px) y la condensación de `Inter Tight` dificultaban la lectura rápida en fichas de proyecto y HUDs.
- **Decisión**: Se adopta `Inter` como fuente principal de cuerpo (manteniendo `Inter Tight` en `font-display` para títulos de marca WWP y reservando `IBM Plex Mono` exclusivamente para cifras, porcentajes, fechas y códigos con `tabular-nums`), junto con escalado automático en `html` (`17px` desde `1920px`, `18px` desde `2400px`). Se elimina la jerga técnica de la UI y se adapta dinámicamente el nombre de fuente (`WWP Gestor` vs `Notion`).
