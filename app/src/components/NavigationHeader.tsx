import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { DevUserSelector, type UsuarioPrueba } from './DevUserSelector';
import { DatosAl } from './DatosAl';
import { NotificacionesBell } from './NotificacionesBell';
import { useNavigationStore } from './space/navigationStore';
import {
  Radio,
  ClipboardList,
  Shield,
  Activity,
  Sun,
  Moon,
  Menu,
  X,
} from 'lucide-react';

export const NavigationHeader: React.FC<{
  usuarioActual: UsuarioPrueba;
  onCambiarUsuario: (u: UsuarioPrueba) => void;
}> = ({ usuarioActual, onCambiarUsuario }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const volverAlInicio = useNavigationStore((s) => s.volverAlInicio);
  const irAGalaxia = useNavigationStore((s) => s.irAGalaxia);
  const triggerCentrar = useNavigationStore((s) => s.triggerCentrar);
  const puedeVerAvisos = usuarioActual.rol === 'Admin' || usuarioActual.rol === 'Ejecutor';
  const esAdmin = usuarioActual.rol === 'Admin';

  const [menuMobileAbierto, setMenuMobileAbierto] = useState(false);

  const handleVolverInicio = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setMenuMobileAbierto(false);
    volverAlInicio();
    navigate('/', { replace: location.pathname === '/' && !location.search });
  };

  const handleIrMisiones = (e: React.MouseEvent<HTMLAnchorElement>) => {
    setMenuMobileAbierto(false);
    if (location.pathname === '/') {
      e.preventDefault();
      irAGalaxia();
      triggerCentrar();
    } else {
      irAGalaxia();
    }
  };

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('wwp-brand-theme');
      if (saved) return saved === 'dark';
    } catch {
      // fallback
    }
    return true; // Default dark mode per WWP brand spec
  });

  useEffect(() => {
    try {
      if (isDark) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('wwp-brand-theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('wwp-brand-theme', 'light');
      }
    } catch {
      // ignore localStorage errors
    }
  }, [isDark]);

  const toggleTheme = () => setIsDark((prev) => !prev);

  return (
    <header className="sticky top-0 z-30 bg-surface/90 border-b border-border backdrop-blur-xl shrink-0 text-foreground">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 lg:gap-8 min-w-0">
          <Link
            to="/"
            onClick={handleVolverInicio}
            aria-label="Volver al inicio de Comando Estelar"
            title="Volver al inicio"
            className="flex items-center gap-2.5 sm:gap-3 group cursor-pointer min-w-0"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-card border border-border flex items-center justify-center p-1.5 shadow-sm group-hover:border-terracotta transition-colors shrink-0">
              <img src="/wwp-mark.svg" alt="WWP Mark" className="w-6 h-6 sm:w-7 sm:h-7 object-contain" />
            </div>
            <div className="min-w-0">
              <span className="font-sans font-bold text-sm sm:text-base text-foreground tracking-tight block leading-none truncate group-hover:text-terracotta-text transition-colors">
                Comando Estelar
              </span>
              <span className="hidden xs:block text-[10px] sm:text-[11px] font-mono text-muted-foreground tracking-normal truncate">
                Seguimiento de proyectos
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-2 font-mono text-xs">
            <Link
              to="/"
              onClick={handleIrMisiones}
              className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-2 ${
                location.pathname === '/' || location.pathname.startsWith('/proyectos')
                  ? 'bg-terracotta text-white font-medium shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Misiones</span>
            </Link>

            {puedeVerAvisos && (
              <Link
                to="/avisos"
                className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-2 ${
                  location.pathname === '/avisos'
                    ? 'bg-terracotta text-white font-medium shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Avisos</span>
              </Link>
            )}

            <Link
              to="/encuesta"
              className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-2 ${
                location.pathname === '/encuesta'
                  ? 'bg-terracotta text-white font-medium shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Encuesta</span>
            </Link>

            {esAdmin && (
              <Link
                to="/admin"
                className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-2 ${
                  location.pathname === '/admin'
                    ? 'bg-terracotta text-white font-medium shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Administración</span>
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <div className="hidden sm:block">
            <DatosAl esAdmin={esAdmin} />
          </div>
          <NotificacionesBell usuarioActual={usuarioActual} />
          <button
            type="button"
            onClick={toggleTheme}
            className="w-9 h-9 rounded-full border border-border bg-card flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-border-strong transition-colors cursor-pointer"
            title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            aria-label="Toggle tema"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <DevUserSelector usuarioActual={usuarioActual} onCambiarUsuario={onCambiarUsuario} />
          <button
            type="button"
            onClick={() => setMenuMobileAbierto((prev) => !prev)}
            className="md:hidden w-9 h-9 rounded-full border border-border bg-card flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            aria-label={menuMobileAbierto ? 'Cerrar menú' : 'Abrir menú de navegación'}
            title="Menú de navegación"
          >
            {menuMobileAbierto ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Menú móvil responsivo (< md) */}
      {menuMobileAbierto && (
        <div className="md:hidden border-t border-border bg-card/95 backdrop-blur-xl px-4 py-3 space-y-2 font-mono text-xs animate-in fade-in slide-in-from-top-1">
          <div className="flex flex-wrap gap-2">
            <Link
              to="/"
              onClick={handleIrMisiones}
              className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-2 ${
                location.pathname === '/' || location.pathname.startsWith('/proyectos')
                  ? 'bg-terracotta text-white font-medium shadow-sm'
                  : 'bg-surface text-foreground border border-border'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Misiones</span>
            </Link>

            {puedeVerAvisos && (
              <Link
                to="/avisos"
                onClick={() => setMenuMobileAbierto(false)}
                className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-2 ${
                  location.pathname === '/avisos'
                    ? 'bg-terracotta text-white font-medium shadow-sm'
                    : 'bg-surface text-foreground border border-border'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Avisos</span>
              </Link>
            )}

            <Link
              to="/encuesta"
              onClick={() => setMenuMobileAbierto(false)}
              className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-2 ${
                location.pathname === '/encuesta'
                  ? 'bg-terracotta text-white font-medium shadow-sm'
                  : 'bg-surface text-foreground border border-border'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Encuesta</span>
            </Link>

            {esAdmin && (
              <Link
                to="/admin"
                onClick={() => setMenuMobileAbierto(false)}
                className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-2 ${
                  location.pathname === '/admin'
                    ? 'bg-terracotta text-white font-medium shadow-sm'
                    : 'bg-surface text-foreground border border-border'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Administración</span>
              </Link>
            )}
          </div>
          <div className="sm:hidden pt-1 border-t border-border">
            <DatosAl esAdmin={esAdmin} />
          </div>
        </div>
      )}
    </header>
  );
};
