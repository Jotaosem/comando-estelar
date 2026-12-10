import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  FolderPlus,
  Info,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';

export type RolUsuarioAdmin =
  | 'Admin'
  | 'Gerencia'
  | 'Gerente de área'
  | 'Solicitante'
  | 'Ejecutor';

export interface UsuarioAdminItem {
  email: string;
  nombre: string;
  rol: RolUsuarioAdmin;
  area?: string | null;
  activo: boolean;
  areas: string[]; // area_ids en usuario_area
  proyectos: string[]; // proyecto_ids en usuario_proyecto
}

export interface AreaAdminOption {
  id: string;
  codigo: string;
  nombre: string;
  activa: boolean;
}

export interface ProyectoAdminOption {
  id: string;
  nombre: string;
  codigo_visible?: string;
  area_id?: string;
  area_nombre?: string;
}

export interface GuardarUsuarioInput {
  email: string;
  nombre: string;
  rol: RolUsuarioAdmin;
  activo: boolean;
  areaInicialId?: string;
  esEdicion: boolean;
}

interface AdminUsuariosPanelProps {
  usuarios: UsuarioAdminItem[];
  areas: AreaAdminOption[];
  proyectos: ProyectoAdminOption[];
  emailActual?: string;
  ocupadoEmail: string | null;
  guardandoFormulario: boolean;
  onGuardarUsuario: (input: GuardarUsuarioInput) => Promise<boolean>;
  onCambiarRol: (email: string, nuevoRol: RolUsuarioAdmin) => Promise<void>;
  onToggleActivo: (email: string, activoActual: boolean) => Promise<void>;
  onToggleArea: (email: string, areaId: string, asignada: boolean) => Promise<void>;
  onAsignarProyecto: (email: string, proyectoId: string) => Promise<void>;
  onQuitarProyecto: (email: string, proyectoId: string) => Promise<void>;
  onEliminarUsuario: (email: string) => Promise<void>;
}

const CORPORATE_EMAIL_RE = /^[^@\s]+@prontopaga\.com$/i;

const ROLES_OPCIONES: Array<{ value: RolUsuarioAdmin; label: string; resumen: string }> = [
  { value: 'Admin', label: 'Admin', resumen: 'Acceso total + panel de administración' },
  { value: 'Gerencia', label: 'Gerencia general', resumen: 'Ve todos los proyectos en modo lectura' },
  {
    value: 'Gerente de área',
    label: 'Gerente de área',
    resumen: 'Ve los proyectos de sus áreas y asignados',
  },
  {
    value: 'Solicitante',
    label: 'Solicitante',
    resumen: 'Ve los proyectos de sus áreas y asignados',
  },
  {
    value: 'Ejecutor',
    label: 'Ejecutor',
    resumen: 'Ve los proyectos donde participa o fue asignado',
  },
];

const ORDEN_ROL: Record<RolUsuarioAdmin, number> = {
  Admin: 1,
  Gerencia: 2,
  'Gerente de área': 3,
  Solicitante: 4,
  Ejecutor: 5,
};

export const AdminUsuariosPanel: React.FC<AdminUsuariosPanelProps> = ({
  usuarios,
  areas,
  proyectos,
  emailActual,
  ocupadoEmail,
  guardandoFormulario,
  onGuardarUsuario,
  onCambiarRol,
  onToggleActivo,
  onToggleArea,
  onAsignarProyecto,
  onQuitarProyecto,
  onEliminarUsuario,
}) => {
  const formRef = useRef<HTMLFormElement>(null);
  const emailActualNorm = emailActual?.trim().toLowerCase() || '';

  // Estado del formulario crear / editar
  const [editandoEmail, setEditandoEmail] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [nombreInput, setNombreInput] = useState('');
  const [rolInput, setRolInput] = useState<RolUsuarioAdmin>('Ejecutor');
  const [areaInicialId, setAreaInicialId] = useState('');
  const [activoInput, setActivoInput] = useState(true);
  const [errorForm, setErrorForm] = useState<string | null>(null);

  // Filtros de la tabla
  const [busqueda, setBusqueda] = useState('');
  const [filtroRol, setFiltroRol] = useState<'todos' | RolUsuarioAdmin>('todos');
  const [filtroEstado, setFiltroEstado] = useState<'todos' | 'activos' | 'inactivos'>('todos');

  // Selector de proyectos por fila y confirmación de eliminación
  const [proyectoPickerEmail, setProyectoPickerEmail] = useState<string | null>(null);
  const [busquedaProyecto, setBusquedaProyecto] = useState('');
  const [confirmandoEliminarEmail, setConfirmandoEliminarEmail] = useState<string | null>(null);

  const areasActivas = useMemo(
    () => areas.filter((a) => a.activa !== false),
    [areas]
  );

  const proyectosById = useMemo(() => {
    const map = new Map<string, ProyectoAdminOption>();
    for (const p of proyectos) map.set(p.id, p);
    return map;
  }, [proyectos]);

  const metricas = useMemo(() => {
    const activos = usuarios.filter((u) => u.activo).length;
    const inactivos = usuarios.length - activos;
    const adminsGerencia = usuarios.filter(
      (u) => u.activo && (u.rol === 'Admin' || u.rol === 'Gerencia')
    ).length;
    return { total: usuarios.length, activos, inactivos, adminsGerencia };
  }, [usuarios]);

  const usuariosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return [...usuarios]
      .filter((u) => {
        if (filtroRol !== 'todos' && u.rol !== filtroRol) return false;
        if (filtroEstado === 'activos' && !u.activo) return false;
        if (filtroEstado === 'inactivos' && u.activo) return false;
        if (!q) return true;
        return (
          (u.nombre || '').toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.rol.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.activo !== b.activo) return a.activo ? -1 : 1;
        const diffRol = (ORDEN_ROL[a.rol] || 99) - (ORDEN_ROL[b.rol] || 99);
        if (diffRol !== 0) return diffRol;
        return (a.nombre || a.email).localeCompare(b.nombre || b.email, 'es');
      });
  }, [usuarios, busqueda, filtroRol, filtroEstado]);

  const limpiarFormulario = () => {
    setEditandoEmail(null);
    setEmailInput('');
    setNombreInput('');
    setRolInput('Ejecutor');
    setAreaInicialId('');
    setActivoInput(true);
    setErrorForm(null);
  };

  const iniciarEdicion = (u: UsuarioAdminItem) => {
    setEditandoEmail(u.email);
    setEmailInput(u.email);
    setNombreInput(u.nombre || '');
    setRolInput(u.rol);
    setAreaInicialId('');
    setActivoInput(u.activo);
    setErrorForm(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorForm(null);

    const emailLimpio = emailInput.trim().toLowerCase();
    const nombreLimpio = nombreInput.trim();

    if (!CORPORATE_EMAIL_RE.test(emailLimpio)) {
      setErrorForm('Ingresa un correo corporativo válido terminado en @prontopaga.com.');
      return;
    }
    if (!nombreLimpio) {
      setErrorForm('Ingresa el nombre y apellido de la persona.');
      return;
    }
    if (emailLimpio === emailActualNorm && (!activoInput || rolInput !== 'Admin')) {
      setErrorForm('No puedes desactivar tu propia cuenta ni quitarte el rol Admin.');
      return;
    }

    const ok = await onGuardarUsuario({
      email: emailLimpio,
      nombre: nombreLimpio,
      rol: rolInput,
      activo: activoInput,
      areaInicialId: !editandoEmail && areaInicialId ? areaInicialId : undefined,
      esEdicion: Boolean(editandoEmail),
    });

    if (ok) {
      limpiarFormulario();
    }
  };

  const esEdicionPropia = Boolean(editandoEmail && editandoEmail.toLowerCase() === emailActualNorm);

  return (
    <div className="space-y-6" data-admin-usuarios-panel="true">
      {/* KPIs rápidos del directorio */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 bg-card border border-border rounded-2xl shadow-sm">
          <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground block">
            Perfiles totales
          </span>
          <span className="text-2xl font-display font-bold text-foreground mt-1 block">
            {metricas.total}
          </span>
        </div>
        <div className="p-4 bg-card border border-border rounded-2xl shadow-sm">
          <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground block">
            Con acceso activo
          </span>
          <span className="text-2xl font-display font-bold text-health-green mt-1 block">
            {metricas.activos}
          </span>
        </div>
        <div className="p-4 bg-card border border-border rounded-2xl shadow-sm">
          <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground block">
            Inactivos / revocados
          </span>
          <span
            className={`text-2xl font-display font-bold mt-1 block ${
              metricas.inactivos > 0 ? 'text-health-amber' : 'text-muted-foreground'
            }`}
          >
            {metricas.inactivos}
          </span>
        </div>
        <div className="p-4 bg-card border border-border rounded-2xl shadow-sm">
          <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground block">
            Admin y Gerencia
          </span>
          <span className="text-2xl font-display font-bold text-terracotta mt-1 block">
            {metricas.adminsGerencia}
          </span>
        </div>
      </div>

      {/* Formulario Crear / Editar Usuario */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        data-admin-usuario-form="true"
        className="p-5 bg-card border border-border rounded-2xl shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">
              {editandoEmail ? 'Editar perfil de usuario' : 'Agregar o actualizar usuario'}
            </h3>
            {editandoEmail && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-terracotta/15 text-terracotta-text border border-terracotta/30">
                {editandoEmail}
              </span>
            )}
          </div>
          {editandoEmail && (
            <button
              type="button"
              onClick={limpiarFormulario}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface border border-border text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Cancelar edición
            </button>
          )}
        </div>

        {errorForm && (
          <div className="p-3 rounded-xl bg-health-red-soft border border-health-red/30 text-health-red text-xs font-medium">
            {errorForm}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs">
          <div className="lg:col-span-3">
            <label className="block text-muted-foreground font-medium mb-1">
              Correo corporativo (@prontopaga.com)
            </label>
            <input
              type="email"
              required
              readOnly={Boolean(editandoEmail)}
              placeholder="nombre.apellido@prontopaga.com"
              value={emailInput}
              onChange={(e) => {
                setEmailInput(e.target.value);
                if (errorForm) setErrorForm(null);
              }}
              data-input-usuario-email="true"
              className={`w-full px-3 py-2 bg-background border border-border rounded-lg text-foreground focus:outline-none focus:border-terracotta font-mono text-xs ${
                editandoEmail ? 'opacity-70 cursor-not-allowed' : ''
              }`}
            />
          </div>

          <div className="lg:col-span-3">
            <label className="block text-muted-foreground font-medium mb-1">
              Nombre y Apellido
            </label>
            <input
              type="text"
              required
              placeholder="Ej. María González"
              value={nombreInput}
              onChange={(e) => setNombreInput(e.target.value)}
              data-input-usuario-nombre="true"
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-foreground focus:outline-none focus:border-terracotta text-xs"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-muted-foreground font-medium mb-1">Rol / Perfil</label>
            <select
              value={rolInput}
              disabled={esEdicionPropia}
              onChange={(e) => setRolInput(e.target.value as RolUsuarioAdmin)}
              data-input-usuario-rol="true"
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-foreground focus:outline-none focus:border-terracotta text-xs disabled:opacity-60"
            >
              {ROLES_OPCIONES.map((r) => (
                <option key={r.value} value={r.value} className="bg-card text-foreground">
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          {!editandoEmail ? (
            <div className="lg:col-span-2">
              <label className="block text-muted-foreground font-medium mb-1">
                Área inicial (opcional)
              </label>
              <select
                value={areaInicialId}
                onChange={(e) => setAreaInicialId(e.target.value)}
                data-input-usuario-area="true"
                className="w-full px-3 py-2 bg-background border border-border rounded-lg text-foreground focus:outline-none focus:border-terracotta text-xs"
              >
                <option value="" className="bg-card text-foreground">
                  Sin área inicial
                </option>
                {areasActivas.map((a) => (
                  <option key={a.id} value={a.id} className="bg-card text-foreground">
                    {a.nombre}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="lg:col-span-2 flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={activoInput}
                  disabled={esEdicionPropia}
                  onChange={(e) => setActivoInput(e.target.checked)}
                  className="rounded border-border accent-terracotta w-4 h-4"
                />
                <span>Acceso activo</span>
              </label>
            </div>
          )}

          <div className="lg:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={guardandoFormulario}
              data-btn-guardar-usuario="true"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-terracotta text-white font-semibold rounded-lg text-xs hover:opacity-95 shadow-cta transition-opacity disabled:opacity-60 cursor-pointer"
            >
              {editandoEmail ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {guardandoFormulario
                ? 'Guardando...'
                : editandoEmail
                ? 'Guardar cambios'
                : 'Guardar perfil'}
            </button>
          </div>
        </div>

        {/* Guía amigable de acceso SSO y permisos por rol */}
        <div className="pt-3 border-t border-border flex flex-col md:flex-row md:items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <div className="flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-terracotta shrink-0 mt-0.5" />
            <span>
              Al registrar un correo <strong className="text-foreground">@prontopaga.com</strong>,
              la persona entra directo con Cloudflare Access (sin clave manual) y recibe su rol al
              instante.
            </span>
          </div>
          <span className="font-mono text-[10px] shrink-0">
            {ROLES_OPCIONES.find((r) => r.value === rolInput)?.resumen}
          </span>
        </div>
      </form>

      {/* Directorio de usuarios con filtros */}
      <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-border flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">
              Directorio de Usuarios ({usuariosFiltrados.length}
              {usuariosFiltrados.length !== usuarios.length ? ` de ${usuarios.length}` : ''})
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Cambia roles al instante, asigna áreas o proyectos puntuales y controla el acceso.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar nombre o correo..."
                data-admin-usuarios-buscar="true"
                className="w-full pl-8 pr-3 py-1.5 bg-background border border-border rounded-lg text-xs text-foreground focus:outline-none focus:border-terracotta"
              />
            </div>

            <select
              value={filtroRol}
              onChange={(e) => setFiltroRol(e.target.value as 'todos' | RolUsuarioAdmin)}
              aria-label="Filtrar usuarios por rol"
              data-admin-usuarios-filtro-rol="true"
              className="px-2.5 py-1.5 bg-background border border-border rounded-lg text-xs text-foreground focus:outline-none focus:border-terracotta"
            >
              <option value="todos" className="bg-card text-foreground">
                Todos los roles
              </option>
              {ROLES_OPCIONES.map((r) => (
                <option key={r.value} value={r.value} className="bg-card text-foreground">
                  {r.label}
                </option>
              ))}
            </select>

            <select
              value={filtroEstado}
              onChange={(e) =>
                setFiltroEstado(e.target.value as 'todos' | 'activos' | 'inactivos')
              }
              aria-label="Filtrar usuarios por estado"
              data-admin-usuarios-filtro-estado="true"
              className="px-2.5 py-1.5 bg-background border border-border rounded-lg text-xs text-foreground focus:outline-none focus:border-terracotta"
            >
              <option value="todos" className="bg-card text-foreground">
                Todos los estados
              </option>
              <option value="activos" className="bg-card text-foreground">
                Solo activos
              </option>
              <option value="inactivos" className="bg-card text-foreground">
                Solo inactivos
              </option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-surface text-muted-foreground uppercase tracking-wider border-b border-border text-[11px]">
              <tr>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Rol</th>
                <th className="px-4 py-3">Áreas asignadas</th>
                <th className="px-4 py-3">Proyectos puntuales</th>
                <th className="px-4 py-3">Acceso</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {usuariosFiltrados.map((u) => {
                const esPropio = u.email.toLowerCase() === emailActualNorm;
                const ocupado = ocupadoEmail === u.email;
                const pickerAbierto = proyectoPickerEmail === u.email;
                const confirmandoEliminar = confirmandoEliminarEmail === u.email;
                const veTodo = u.rol === 'Admin' || u.rol === 'Gerencia';

                const proyectosDisponibles = pickerAbierto
                  ? proyectos
                      .filter((p) => !u.proyectos.includes(p.id))
                      .filter((p) => {
                        const q = busquedaProyecto.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          p.nombre.toLowerCase().includes(q) ||
                          (p.codigo_visible || '').toLowerCase().includes(q) ||
                          (p.area_nombre || '').toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 12)
                  : [];

                return (
                  <tr
                    key={u.email}
                    data-usuario-row={u.email}
                    className={`hover:bg-surface/60 transition-colors align-top ${
                      !u.activo ? 'opacity-65' : ''
                    }`}
                  >
                    {/* Usuario */}
                    <td className="px-4 py-3 min-w-[200px]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-foreground">
                          {u.nombre || u.email.split('@')[0]}
                        </span>
                        {esPropio && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-terracotta/15 text-terracotta-text border border-terracotta/30">
                            <ShieldCheck className="w-3 h-3" />
                            Tú
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground mt-0.5 break-all">
                        {u.email}
                      </div>
                    </td>

                    {/* Rol inline */}
                    <td className="px-4 py-3 min-w-[155px]">
                      <select
                        value={u.rol}
                        disabled={esPropio || ocupado}
                        onChange={(e) =>
                          onCambiarRol(u.email, e.target.value as RolUsuarioAdmin)
                        }
                        aria-label={`Rol de ${u.email}`}
                        title={
                          esPropio
                            ? 'No puedes cambiar tu propio rol de administrador'
                            : 'Cambiar rol del usuario'
                        }
                        className="w-full px-2.5 py-1.5 bg-background border border-border rounded-lg text-xs font-medium text-foreground focus:outline-none focus:border-terracotta disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {ROLES_OPCIONES.map((r) => (
                          <option key={r.value} value={r.value} className="bg-card text-foreground">
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Áreas asignadas */}
                    <td className="px-4 py-3 min-w-[230px]">
                      {veTodo && (
                        <span className="block text-[10px] font-mono text-muted-foreground mb-1.5">
                          Acceso global · marca su área de equipo (opcional)
                        </span>
                      )}
                      <div className="flex flex-wrap gap-1 items-center">
                        {areasActivas.map((a) => {
                          const asignada = u.areas.includes(a.id);
                          return (
                            <button
                              key={a.id}
                              type="button"
                              disabled={ocupado}
                              onClick={() => onToggleArea(u.email, a.id, asignada)}
                              className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors cursor-pointer disabled:opacity-50 ${
                                asignada
                                  ? 'bg-terracotta text-white border-terracotta font-semibold'
                                  : 'bg-surface text-muted-foreground border-border hover:border-terracotta/60 hover:text-foreground'
                              }`}
                              title={
                                asignada
                                  ? `Quitar área ${a.nombre}`
                                  : `Asignar área ${a.nombre}`
                              }
                            >
                              {a.nombre}
                            </button>
                          );
                        })}
                        {areasActivas.length === 0 && (
                          <span className="text-[11px] text-muted-foreground italic">
                            Sin áreas configuradas
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Proyectos puntuales (usuario_proyecto) */}
                    <td className="px-4 py-3 min-w-[230px]">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap gap-1 items-center">
                          {u.proyectos.map((pid) => {
                            const proy = proyectosById.get(pid);
                            return (
                              <span
                                key={pid}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-surface border border-border text-foreground max-w-[210px]"
                                title={proy ? `${proy.nombre} (${proy.area_nombre})` : pid}
                              >
                                <span className="truncate">
                                  {proy?.nombre || pid.slice(0, 8)}
                                </span>
                                <button
                                  type="button"
                                  disabled={ocupado}
                                  onClick={() => onQuitarProyecto(u.email, pid)}
                                  className="text-muted-foreground hover:text-health-red transition-colors cursor-pointer shrink-0"
                                  aria-label={`Quitar proyecto ${proy?.nombre || pid}`}
                                  title="Quitar acceso a este proyecto"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            );
                          })}

                          <button
                            type="button"
                            disabled={ocupado}
                            onClick={() => {
                              if (pickerAbierto) {
                                setProyectoPickerEmail(null);
                                setBusquedaProyecto('');
                              } else {
                                setProyectoPickerEmail(u.email);
                                setBusquedaProyecto('');
                              }
                            }}
                            data-btn-asignar-proyecto={u.email}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border border-dashed border-border-strong text-muted-foreground hover:text-foreground hover:border-terracotta transition-colors cursor-pointer"
                          >
                            <FolderPlus className="w-3 h-3 text-terracotta" />
                            <span>{pickerAbierto ? 'Cerrar' : 'Asignar'}</span>
                          </button>
                        </div>

                        {pickerAbierto && (
                          <div className="p-2.5 rounded-xl bg-background border border-border-strong shadow-panel space-y-2 max-w-[280px]">
                            <input
                              type="text"
                              autoFocus
                              value={busquedaProyecto}
                              onChange={(e) => setBusquedaProyecto(e.target.value)}
                              placeholder="Buscar proyecto por nombre o código..."
                              className="w-full px-2.5 py-1 bg-surface border border-border rounded-lg text-[11px] text-foreground focus:outline-none focus:border-terracotta"
                            />
                            <div className="max-h-36 overflow-y-auto divide-y divide-border/60">
                              {proyectosDisponibles.map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  disabled={ocupado}
                                  onClick={async () => {
                                    await onAsignarProyecto(u.email, p.id);
                                    setBusquedaProyecto('');
                                  }}
                                  className="w-full text-left py-1.5 px-1.5 hover:bg-surface rounded text-[11px] transition-colors cursor-pointer"
                                >
                                  <div className="font-medium text-foreground truncate">
                                    {p.nombre}
                                  </div>
                                  <div className="font-mono text-[10px] text-muted-foreground truncate">
                                    {p.area_nombre}
                                    {p.codigo_visible ? ` · ${p.codigo_visible}` : ''}
                                  </div>
                                </button>
                              ))}
                              {proyectosDisponibles.length === 0 && (
                                <p className="text-[11px] text-muted-foreground py-2 text-center">
                                  No hay más proyectos que coincidan.
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Estado Activo / Inactivo */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={esPropio || ocupado}
                        onClick={() => onToggleActivo(u.email, u.activo)}
                        data-btn-toggle-activo={u.email}
                        title={
                          esPropio
                            ? 'No puedes desactivar tu propia cuenta'
                            : u.activo
                            ? 'Clic para revocar acceso (desactivar)'
                            : 'Clic para restaurar acceso (activar)'
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                          u.activo
                            ? 'bg-health-green-soft text-health-green border-health-green/30 hover:opacity-85'
                            : 'bg-health-red-soft text-health-red border-health-red/30 hover:opacity-85'
                        }`}
                      >
                        {u.activo ? (
                          <UserCheck className="w-3.5 h-3.5" />
                        ) : (
                          <UserX className="w-3.5 h-3.5" />
                        )}
                        <span>{u.activo ? 'Activo' : 'Inactivo'}</span>
                      </button>
                    </td>

                    {/* Acciones */}
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {confirmandoEliminar ? (
                        <div className="inline-flex items-center gap-1.5 bg-health-red-soft border border-health-red/30 px-2 py-1 rounded-lg">
                          <span className="text-[11px] font-semibold text-health-red">
                            ¿Eliminar?
                          </span>
                          <button
                            type="button"
                            disabled={ocupado}
                            onClick={async () => {
                              await onEliminarUsuario(u.email);
                              setConfirmandoEliminarEmail(null);
                            }}
                            className="px-2 py-0.5 rounded bg-health-red text-white text-[10px] font-semibold hover:opacity-90 cursor-pointer"
                          >
                            Sí
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmandoEliminarEmail(null)}
                            className="px-2 py-0.5 rounded bg-surface border border-border text-foreground text-[10px] hover:bg-muted cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => iniciarEdicion(u)}
                            className="p-1.5 rounded-lg bg-surface border border-border text-muted-foreground hover:text-foreground hover:border-terracotta transition-colors cursor-pointer"
                            title="Editar nombre y perfil"
                            aria-label={`Editar ${u.email}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={esPropio || ocupado}
                            onClick={() => setConfirmandoEliminarEmail(u.email)}
                            className="p-1.5 rounded-lg bg-surface border border-border text-muted-foreground hover:text-health-red hover:border-health-red/50 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            title={
                              esPropio
                                ? 'No puedes eliminar tu propia cuenta'
                                : 'Eliminar perfil del directorio'
                            }
                            aria-label={`Eliminar ${u.email}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}

              {usuariosFiltrados.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-muted-foreground text-xs"
                  >
                    {usuarios.length === 0
                      ? 'No hay usuarios registrados aún. Agrega el primero arriba con su correo @prontopaga.com.'
                      : 'No hay usuarios que coincidan con los filtros actuales.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
