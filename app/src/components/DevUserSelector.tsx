import React, { useState, useEffect, useRef } from 'react';
import { Shield, ChevronDown, Check, LogOut } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';

export interface UsuarioPrueba {
  email: string;
  nombre: string;
  rol: 'Admin' | 'Gerencia' | 'Gerente de área' | 'Solicitante' | 'Ejecutor' | 'Sin perfil';
  area?: string;
}

export function obtenerRolDisplay(rol?: string | null): string {
  if (!rol) return 'Sin perfil';
  if (rol === 'Gerencia') return 'Gerencia general';
  if (rol === 'Admin') return 'Admin';
  if (rol === 'Gerente de área') return 'Gerente de área';
  if (rol === 'Solicitante') return 'Solicitante';
  if (rol === 'Ejecutor') return 'Ejecutor';
  return rol;
}

export const USUARIOS_SEED: UsuarioPrueba[] = [
  {
    email: 'admin@prontopaga.com',
    nombre: 'Admin General',
    rol: 'Admin',
  },
  {
    email: 'gerencia@prontopaga.com',
    nombre: 'Valeria Castro (Gerencia General)',
    rol: 'Gerencia',
  },
  {
    email: 'gerente.area@prontopaga.com',
    nombre: 'Rodrigo Fuentes',
    rol: 'Gerente de área',
    area: 'Operaciones',
  },
  {
    email: 'solicitante.comercial@prontopaga.com',
    nombre: 'Mariana Duarte',
    rol: 'Solicitante',
    area: 'Comercial',
  },
  {
    email: 'ejecutor.lider@prontopaga.com',
    nombre: 'José Miguel (Ejecutor / Líder)',
    rol: 'Ejecutor',
  },
  {
    email: 'invitado.sinperfil@prontopaga.com',
    nombre: 'Consultor Externo',
    rol: 'Sin perfil',
  },
];

interface DevUserSelectorProps {
  usuarioActual: UsuarioPrueba;
  onCambiarUsuario: (u: UsuarioPrueba) => void;
}

export const DevUserSelector: React.FC<DevUserSelectorProps> = ({
  usuarioActual,
  onCambiarUsuario,
}) => {
  const [desplegado, setDesplegado] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { session, cerrarSesion } = useAuth();

  // En desarrollo local permitimos alternar perfiles con 1 clic
  const isDevAuth = !import.meta.env.PROD || import.meta.env.DEV || import.meta.env.VITE_DEV_AUTH === 'true';

  useEffect(() => {
    if (!desplegado) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDesplegado(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDesplegado(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [desplegado]);

  const mostrarCerrarSesion = Boolean(session || import.meta.env.PROD);

  return (
    <div ref={containerRef} className="relative z-50">
      <button
        type="button"
        onClick={() => setDesplegado((prev) => !prev)}
        className={`flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-card border border-border text-xs text-foreground hover:bg-surface cursor-pointer transition-all shadow-sm font-mono ${
          desplegado ? 'ring-2 ring-terracotta border-terracotta' : ''
        }`}
        aria-expanded={desplegado}
        aria-haspopup="menu"
        title={
          isDevAuth
            ? 'Clic para alternar perfil de usuario o cerrar sesión'
            : `${usuarioActual?.nombre || usuarioActual?.email} · ${obtenerRolDisplay(usuarioActual?.rol)}`
        }
      >
        <div className="w-5 h-5 rounded-full bg-surface border border-border flex items-center justify-center text-terracotta shrink-0">
          <Shield className="w-3 h-3" />
        </div>
        <div className="text-left hidden sm:block">
          <div className="font-semibold text-foreground leading-none truncate max-w-[160px]">
            {usuarioActual?.nombre || usuarioActual?.email || 'Usuario'}
          </div>
          <div className="text-[10px] text-terracotta font-medium leading-tight mt-0.5 truncate max-w-[160px]">
            {obtenerRolDisplay(usuarioActual?.rol)}
            {usuarioActual?.area ? ` · ${usuarioActual.area}` : ''}
          </div>
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${
            desplegado ? 'rotate-180' : ''
          }`}
        />
      </button>

      {desplegado && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-72 rounded-2xl bg-card border border-border shadow-panel backdrop-blur-xl py-2 font-mono text-xs animate-in fade-in slide-in-from-top-2 duration-150"
        >
          {/* Resumen de sesión actual */}
          <div className="px-3.5 py-2.5 border-b border-border space-y-0.5">
            <div className="font-sans font-bold text-sm text-foreground truncate">
              {usuarioActual?.nombre || 'Usuario'}
            </div>
            {usuarioActual?.email && (
              <div className="text-[11px] text-muted-foreground truncate">
                {usuarioActual.email}
              </div>
            )}
            <div className="text-[10px] text-terracotta font-semibold uppercase tracking-wider pt-0.5">
              {obtenerRolDisplay(usuarioActual?.rol)}
              {usuarioActual?.area ? ` · ${usuarioActual.area}` : ''}
            </div>
          </div>

          {/* Selector de perfiles solo en desarrollo local */}
          {isDevAuth && (
            <>
              <div className="px-3.5 py-1.5 border-b border-border text-[10px] text-muted-foreground uppercase tracking-wider bg-surface/50">
                Cambiar perfil de prueba (Dev)
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-border/50">
                {USUARIOS_SEED.map((u) => {
                  const isSelected = u.email === usuarioActual?.email || u.rol === usuarioActual?.rol;
                  return (
                    <button
                      key={u.email}
                      type="button"
                      onClick={() => {
                        onCambiarUsuario(u);
                        setDesplegado(false);
                      }}
                      className={`w-full text-left px-3.5 py-2 flex items-start justify-between gap-2 transition-colors hover:bg-surface ${
                        isSelected ? 'bg-surface/80' : ''
                      }`}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-foreground text-[11px] truncate">
                            {u.nombre}
                          </span>
                          <span className="text-[9px] text-terracotta uppercase shrink-0">
                            {obtenerRolDisplay(u.rol)}
                          </span>
                        </div>
                        <div className="text-[10px] text-muted-foreground truncate">
                          {u.email}
                          {u.area ? ` · ${u.area}` : ''}
                        </div>
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-terracotta shrink-0 mt-1" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Cerrar sesión dentro del menú de usuario */}
          {mostrarCerrarSesion && (
            <div className="pt-1.5 px-2 border-t border-border mt-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setDesplegado(false);
                  void cerrarSesion();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-xs font-semibold text-health-red hover:bg-health-red-soft transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
