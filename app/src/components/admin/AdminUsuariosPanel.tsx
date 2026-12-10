import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Info,
  Layers,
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
const MAX_CHIPS_VISIBLES = 2;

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

interface FloatingPickerProps {
  anchorEl: HTMLElement | null;
  onClose: () => void;
  width?: number;
  children: React.ReactNode;
}

const FloatingPickerPopover: React.FC<FloatingPickerProps> = ({
  anchorEl,
  onClose,
  width = 290,
  children,
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!anchorEl) return;

    const recalcular = () => {
      const rect = anchorEl.getBoundingClientRect();
      const estimatedHeight = 290;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
      const top = openUpward
        ? Math.max(12, rect.top - estimatedHeight - 6)
        : Math.min(window.innerHeight - 120, rect.bottom + 6);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      setCoords({ top, left });
    };

    recalcular();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        !anchorEl.contains(target)
      ) {
        onClose();
      }
    };

    window.addEventListener('resize', recalcular);
    window.addEventListener('scroll', recalcular, true);
    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('resize', recalcular);
      window.removeEventListener('scroll', recalcular, true);
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [anchorEl, onClose, width]);

  if (!anchorEl || !coords || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={popoverRef}
      style={{
        position: 'fixed',
        top: coords.top,
        left: coords.left,
        width,
        zIndex: 90,
      }}
      className="bg-card border border-border-strong rounded-2xl shadow-panel p-3 space-y-2.5 text-xs font-sans text-foreground animate-in fade-in zoom-in-95 duration-100"
    >
      {children}
    </div>,
    document.body
  );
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

  // Filtros y paginación de la tabla
  const [busqueda, setBusqueda] = useState('');
  const [filtroRol, setFiltroRol] = useState<'todos' | RolUsuarioAdmin>('todos');
  const [filtroAreaId, setFiltroAreaId] = useState<string>('todas');
  const [filtroEstado, setFiltroEstado] = useState<'todos' | 'activos' | 'inactivos'>('todos');
  const [porPagina, setPorPagina] = useState<number>(10);
  const [paginaState, setPaginaState] = useState<number>(1);

  // Popover flotante de Áreas o Proyectos (solo uno abierto a la vez)
  const [pickerActivo, setPickerActivo] = useState<{
    tipo: 'areas' | 'proyectos';
    email: string;
    anchorEl: HTMLElement;
  } | null>(null);
  const [busquedaPicker, setBusquedaPicker] = useState('');

  // Confirmación inline de eliminación
  const [confirmandoEliminarEmail, setConfirmandoEliminarEmail] = useState<string | null>(null);

  const areasActivas = useMemo(
    () => areas.filter((a) => a.activa !== false).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [areas]
  );

  const areasById = useMemo(() => {
    const map = new Map<string, AreaAdminOption>();
    for (const a of areas) map.set(a.id, a);
    return map;
  }, [areas]);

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
        if (filtroAreaId !== 'todas' && !u.areas.includes(filtroAreaId)) return false;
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
  }, [usuarios, busqueda, filtroRol, filtroAreaId, filtroEstado]);

  // Paginación derivada (nunca fuera de rango)
  const totalPaginas = Math.max(1, Math.ceil(usuariosFiltrados.length / porPagina));
  const paginaActual = Math.min(Math.max(1, paginaState), totalPaginas);
  const indiceInicio = (paginaActual - 1) * porPagina;
  const indiceFin = Math.min(indiceInicio + porPagina, usuariosFiltrados.length);
  const usuariosPaginados = usuariosFiltrados.slice(indiceInicio, indiceFin);

  const paginasVisibles = useMemo(() => {
    const pages: number[] = [];
    const start = Math.max(1, paginaActual - 2);
    const end = Math.min(totalPaginas, paginaActual + 2);
    for (let i = start; i <= end; i += 1) pages.push(i);
    return pages;
  }, [paginaActual, totalPaginas]);

  const cerrarPicker = () => {
    setPickerActivo(null);
    setBusquedaPicker('');
  };

  const abrirPicker = (
    tipo: 'areas' | 'proyectos',
    email: string,
    anchorEl: HTMLElement
  ) => {
    if (pickerActivo && pickerActivo.tipo === tipo && pickerActivo.email === email) {
      cerrarPicker();
      return;
    }
    setBusquedaPicker('');
    setPickerActivo({ tipo, email, anchorEl });
  };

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
  const usuarioEnPicker = pickerActivo
    ? usuarios.find((u) => u.email === pickerActivo.email) || null
    : null;

  const areasFiltradasPicker = useMemo(() => {
    if (!pickerActivo || pickerActivo.tipo !== 'areas' || !usuarioEnPicker) return [];
    const q = busquedaPicker.trim().toLowerCase();
    return areasActivas
      .filter((a) => !q || a.nombre.toLowerCase().includes(q) || a.codigo.toLowerCase().includes(q))
      .sort((a, b) => {
        const aSel = usuarioEnPicker.areas.includes(a.id);
        const bSel = usuarioEnPicker.areas.includes(b.id);
        if (aSel !== bSel) return aSel ? -1 : 1;
        return a.nombre.localeCompare(b.nombre, 'es');
      });
  }, [pickerActivo, usuarioEnPicker, areasActivas, busquedaPicker]);

  const proyectosFiltradosPicker = useMemo(() => {
    if (!pickerActivo || pickerActivo.tipo !== 'proyectos' || !usuarioEnPicker) return [];
    const q = busquedaPicker.trim().toLowerCase();
    return proyectos
      .filter((p) => !usuarioEnPicker.proyectos.includes(p.id))
      .filter((p) => {
        if (!q) return true;
        return (
          p.nombre.toLowerCase().includes(q) ||
          (p.codigo_visible || '').toLowerCase().includes(q) ||
          (p.area_nombre || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 20);
  }, [pickerActivo, usuarioEnPicker, proyectos, busquedaPicker]);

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

      {/* Directorio de usuarios con filtros y paginación */}
      <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-border flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">
              Directorio de Usuarios ({usuariosFiltrados.length}
              {usuariosFiltrados.length !== usuarios.length ? ` de ${usuarios.length}` : ''})
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Cambia roles al instante, asigna áreas o proyectos desde sus selectores y controla el
              acceso.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value);
                  setPaginaState(1);
                }}
                placeholder="Buscar nombre o correo..."
                data-admin-usuarios-buscar="true"
                className="w-full pl-8 pr-3 py-1.5 bg-background border border-border rounded-lg text-xs text-foreground focus:outline-none focus:border-terracotta"
              />
            </div>

            <select
              value={filtroRol}
              onChange={(e) => {
                setFiltroRol(e.target.value as 'todos' | RolUsuarioAdmin);
                setPaginaState(1);
              }}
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
              value={filtroAreaId}
              onChange={(e) => {
                setFiltroAreaId(e.target.value);
                setPaginaState(1);
              }}
              aria-label="Filtrar usuarios por área"
              data-admin-usuarios-filtro-area="true"
              className="px-2.5 py-1.5 bg-background border border-border rounded-lg text-xs text-foreground focus:outline-none focus:border-terracotta max-w-[180px]"
            >
              <option value="todas" className="bg-card text-foreground">
                Todas las áreas
              </option>
              {areasActivas.map((a) => (
                <option key={a.id} value={a.id} className="bg-card text-foreground">
                  {a.nombre}
                </option>
              ))}
            </select>

            <select
              value={filtroEstado}
              onChange={(e) => {
                setFiltroEstado(e.target.value as 'todos' | 'activos' | 'inactivos');
                setPaginaState(1);
              }}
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
              {usuariosPaginados.map((u) => {
                const esPropio = u.email.toLowerCase() === emailActualNorm;
                const ocupado = ocupadoEmail === u.email;
                const confirmandoEliminar = confirmandoEliminarEmail === u.email;
                const veTodo = u.rol === 'Admin' || u.rol === 'Gerencia';

                const areasDelUsuario = u.areas
                  .map((id) => areasById.get(id))
                  .filter((a): a is AreaAdminOption => Boolean(a));
                const areasVisibles = areasDelUsuario.slice(0, MAX_CHIPS_VISIBLES);
                const areasRestantes = Math.max(0, areasDelUsuario.length - MAX_CHIPS_VISIBLES);

                const proyectosDelUsuario = u.proyectos
                  .map((pid) => ({ id: pid, proy: proyectosById.get(pid) }));
                const proyectosVisibles = proyectosDelUsuario.slice(0, MAX_CHIPS_VISIBLES);
                const proyectosRestantes = Math.max(
                  0,
                  proyectosDelUsuario.length - MAX_CHIPS_VISIBLES
                );

                const pickerAreasAbierto =
                  pickerActivo?.tipo === 'areas' && pickerActivo.email === u.email;
                const pickerProyectosAbierto =
                  pickerActivo?.tipo === 'proyectos' && pickerActivo.email === u.email;

                return (
                  <tr
                    key={u.email}
                    data-usuario-row={u.email}
                    className={`hover:bg-surface/60 transition-colors align-middle ${
                      !u.activo ? 'opacity-65' : ''
                    }`}
                  >
                    {/* Usuario */}
                    <td className="px-4 py-3 min-w-[235px]">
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
                      <div className="font-mono text-[11px] text-muted-foreground mt-0.5 truncate max-w-[250px]" title={u.email}>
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

                    {/* Áreas asignadas: solo chips seleccionados + selector desplegable buscable */}
                    <td className="px-4 py-3 min-w-[230px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {areasVisibles.map((a) => (
                          <span
                            key={a.id}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-terracotta/15 text-terracotta-text border border-terracotta/30 max-w-[160px]"
                            title={a.nombre}
                          >
                            <span className="truncate">{a.nombre}</span>
                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() => onToggleArea(u.email, a.id, true)}
                              className="text-terracotta-text/70 hover:text-health-red transition-colors cursor-pointer shrink-0"
                              aria-label={`Quitar área ${a.nombre} de ${u.email}`}
                              title={`Quitar ${a.nombre}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}

                        {areasRestantes > 0 && (
                          <button
                            type="button"
                            onClick={(e) => abrirPicker('areas', u.email, e.currentTarget)}
                            className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-surface border border-border text-muted-foreground hover:text-foreground hover:border-terracotta transition-colors cursor-pointer"
                            title={areasDelUsuario
                              .slice(MAX_CHIPS_VISIBLES)
                              .map((a) => a.nombre)
                              .join(', ')}
                          >
                            +{areasRestantes}
                          </button>
                        )}

                        {areasDelUsuario.length === 0 && veTodo && (
                          <span className="text-[11px] font-mono text-muted-foreground">
                            Todas
                          </span>
                        )}

                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={(e) => abrirPicker('areas', u.email, e.currentTarget)}
                          data-btn-gestionar-areas={u.email}
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] border transition-colors cursor-pointer disabled:opacity-50 ${
                            pickerAreasAbierto
                              ? 'bg-terracotta text-white border-terracotta font-semibold'
                              : 'border-dashed border-border-strong text-muted-foreground hover:text-foreground hover:border-terracotta'
                          }`}
                        >
                          <Layers className="w-3 h-3" />
                          <span>{areasDelUsuario.length > 0 ? 'Áreas' : 'Asignar área'}</span>
                        </button>
                      </div>
                    </td>

                    {/* Proyectos puntuales: solo chips asignados + selector desplegable buscable */}
                    <td className="px-4 py-3 min-w-[215px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {proyectosVisibles.map(({ id: pid, proy }) => (
                          <span
                            key={pid}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] bg-surface border border-border text-foreground max-w-[165px]"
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
                        ))}

                        {proyectosRestantes > 0 && (
                          <button
                            type="button"
                            onClick={(e) => abrirPicker('proyectos', u.email, e.currentTarget)}
                            className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-surface border border-border text-muted-foreground hover:text-foreground hover:border-terracotta transition-colors cursor-pointer"
                            title={proyectosDelUsuario
                              .slice(MAX_CHIPS_VISIBLES)
                              .map((item) => item.proy?.nombre || item.id)
                              .join(', ')}
                          >
                            +{proyectosRestantes}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={(e) => abrirPicker('proyectos', u.email, e.currentTarget)}
                          data-btn-asignar-proyecto={u.email}
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] border transition-colors cursor-pointer disabled:opacity-50 ${
                            pickerProyectosAbierto
                              ? 'bg-terracotta text-white border-terracotta font-semibold'
                              : 'border-dashed border-border-strong text-muted-foreground hover:text-foreground hover:border-terracotta'
                          }`}
                        >
                          <FolderPlus className="w-3 h-3" />
                          <span>Asignar</span>
                        </button>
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

              {usuariosPaginados.length === 0 && (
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

        {/* Barra de paginación */}
        {usuariosFiltrados.length > 0 && (
          <div
            data-admin-usuarios-paginacion="true"
            className="px-4 py-3 border-t border-border bg-surface/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-3 text-muted-foreground">
              <span>
                Mostrando{' '}
                <strong className="text-foreground font-mono">
                  {indiceInicio + 1}–{indiceFin}
                </strong>{' '}
                de <strong className="text-foreground font-mono">{usuariosFiltrados.length}</strong>{' '}
                usuarios
              </span>

              <div className="inline-flex items-center gap-1.5">
                <span className="hidden sm:inline">Por página:</span>
                <select
                  value={porPagina}
                  onChange={(e) => {
                    setPorPagina(Number(e.target.value));
                    setPaginaState(1);
                  }}
                  aria-label="Usuarios por página"
                  data-admin-usuarios-por-pagina="true"
                  className="px-2 py-1 bg-background border border-border rounded-lg text-xs font-mono text-foreground focus:outline-none focus:border-terracotta cursor-pointer"
                >
                  <option value={10} className="bg-card text-foreground">
                    10
                  </option>
                  <option value={20} className="bg-card text-foreground">
                    20
                  </option>
                  <option value={50} className="bg-card text-foreground">
                    50
                  </option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={paginaActual <= 1}
                onClick={() => setPaginaState((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-card border border-border text-foreground hover:border-terracotta disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                aria-label="Página anterior"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Anterior</span>
              </button>

              {paginasVisibles.map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setPaginaState(num)}
                  className={`min-w-[28px] h-7 px-2 rounded-lg font-mono text-xs border transition-colors cursor-pointer ${
                    num === paginaActual
                      ? 'bg-terracotta text-white border-terracotta font-semibold shadow-sm'
                      : 'bg-card border-border text-muted-foreground hover:text-foreground hover:border-terracotta'
                  }`}
                >
                  {num}
                </button>
              ))}

              <button
                type="button"
                disabled={paginaActual >= totalPaginas}
                onClick={() => setPaginaState((p) => Math.min(totalPaginas, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-card border border-border text-foreground hover:border-terracotta disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                aria-label="Página siguiente"
              >
                <span className="hidden sm:inline">Siguiente</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Popover flotante (Portal) para Áreas y Proyectos */}
      <FloatingPickerPopover
        anchorEl={pickerActivo?.anchorEl ?? null}
        onClose={cerrarPicker}
        width={300}
      >
        {pickerActivo?.tipo === 'areas' && usuarioEnPicker && (
          <div data-popover-areas="true" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-foreground truncate">
                  Áreas de {usuarioEnPicker.nombre || usuarioEnPicker.email}
                </div>
                <div className="text-[10px] font-mono text-muted-foreground">
                  {usuarioEnPicker.areas.length} seleccionada(s) de {areasActivas.length}
                </div>
              </div>
              <button
                type="button"
                onClick={cerrarPicker}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface cursor-pointer"
                aria-label="Cerrar selector de áreas"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={busquedaPicker}
                onChange={(e) => setBusquedaPicker(e.target.value)}
                placeholder="Buscar área..."
                className="w-full pl-8 pr-2.5 py-1.5 bg-background border border-border rounded-lg text-xs text-foreground focus:outline-none focus:border-terracotta"
              />
            </div>

            <div className="max-h-52 overflow-y-auto divide-y divide-border/50 pr-0.5">
              {areasFiltradasPicker.map((a) => {
                const asignada = usuarioEnPicker.areas.includes(a.id);
                const ocupado = ocupadoEmail === usuarioEnPicker.email;
                return (
                  <button
                    key={a.id}
                    type="button"
                    disabled={ocupado}
                    onClick={() => onToggleArea(usuarioEnPicker.email, a.id, asignada)}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer disabled:opacity-50 ${
                      asignada
                        ? 'bg-terracotta/10 text-foreground font-medium'
                        : 'text-muted-foreground hover:bg-surface hover:text-foreground'
                    }`}
                  >
                    <span className="truncate">{a.nombre}</span>
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                        asignada
                          ? 'bg-terracotta border-terracotta text-white'
                          : 'border-border-strong bg-background'
                      }`}
                    >
                      {asignada && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
              {areasFiltradasPicker.length === 0 && (
                <p className="py-4 text-center text-[11px] text-muted-foreground">
                  No hay áreas que coincidan.
                </p>
              )}
            </div>
          </div>
        )}

        {pickerActivo?.tipo === 'proyectos' && usuarioEnPicker && (
          <div data-popover-proyectos="true" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-foreground truncate">
                  Asignar proyecto puntual
                </div>
                <div className="text-[10px] font-mono text-muted-foreground truncate">
                  {usuarioEnPicker.email}
                </div>
              </div>
              <button
                type="button"
                onClick={cerrarPicker}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface cursor-pointer"
                aria-label="Cerrar selector de proyectos"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {usuarioEnPicker.proyectos.length > 0 && (
              <div className="flex flex-wrap gap-1 pb-1.5 border-b border-border">
                {usuarioEnPicker.proyectos.map((pid) => {
                  const p = proyectosById.get(pid);
                  return (
                    <span
                      key={pid}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-terracotta/15 text-terracotta-text border border-terracotta/30 max-w-[230px]"
                    >
                      <span className="truncate">{p?.nombre || pid.slice(0, 8)}</span>
                      <button
                        type="button"
                        onClick={() => onQuitarProyecto(usuarioEnPicker.email, pid)}
                        className="hover:text-health-red cursor-pointer shrink-0"
                        aria-label={`Quitar proyecto ${p?.nombre || pid}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={busquedaPicker}
                onChange={(e) => setBusquedaPicker(e.target.value)}
                placeholder="Buscar proyecto por nombre o código..."
                className="w-full pl-8 pr-2.5 py-1.5 bg-background border border-border rounded-lg text-xs text-foreground focus:outline-none focus:border-terracotta"
              />
            </div>

            <div className="max-h-52 overflow-y-auto divide-y divide-border/50 pr-0.5">
              {proyectosFiltradosPicker.map((p) => {
                const ocupado = ocupadoEmail === usuarioEnPicker.email;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={ocupado}
                    onClick={async () => {
                      await onAsignarProyecto(usuarioEnPicker.email, p.id);
                      setBusquedaPicker('');
                    }}
                    className="w-full text-left py-2 px-2 hover:bg-surface rounded-lg text-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <div className="font-medium text-foreground truncate">{p.nombre}</div>
                    <div className="font-mono text-[10px] text-muted-foreground truncate">
                      {p.area_nombre}
                      {p.codigo_visible ? ` · ${p.codigo_visible}` : ''}
                    </div>
                  </button>
                );
              })}
              {proyectosFiltradosPicker.length === 0 && (
                <p className="py-4 text-center text-[11px] text-muted-foreground">
                  No hay más proyectos que coincidan.
                </p>
              )}
            </div>
          </div>
        )}
      </FloatingPickerPopover>
    </div>
  );
};
