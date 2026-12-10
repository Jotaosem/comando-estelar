import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useRegistrarVista } from '../hooks/useRegistrarVista';
import { obtenerProyectosSeed } from '../lib/proyectosData';
import { mapProyecto, type ProyectoView } from '../data/proyectoView';
import { useAuth } from '../auth/AuthProvider';
import { useProyectos } from '../hooks/useProyectos';
import type { UsuarioPrueba } from '../components/DevUserSelector';
import { SemanticGalaxyDirector } from '../components/space/SemanticGalaxyDirector';
import { GalaxySearchBar } from '../components/space/GalaxySearchBar';
import { useNavigationStore } from '../components/space/navigationStore';
import { SceneLayout } from '../layouts/SceneLayout';
import { PageLayout } from '../layouts/PageLayout';
import { ProyectosTabla } from '../components/ProyectosTabla';
import { MisionesErrorBoundary } from '../components/MisionesErrorBoundary';
import { isEditableElement } from '../lib/keyboardUtils';
import {
  ShieldAlert,
  User,
  Filter,
  ChevronRight,
  Crosshair,
  Layers,
  LayoutGrid,
  Table,
  Orbit,
  FileText,
  X,
} from 'lucide-react';

interface ResumenPageProps {
  usuarioActual?: UsuarioPrueba;
  onCambiarUsuario?: (u: UsuarioPrueba) => void;
  vistaInicialLista?: boolean;
}

export const ResumenPage: React.FC<ResumenPageProps> = ({
  usuarioActual,
  onCambiarUsuario,
  vistaInicialLista = false,
}) => {
  useRegistrarVista('resumen');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const triggerCentrar = useNavigationStore((s) => s.triggerCentrar);
  const seleccionarProyecto = useNavigationStore((s) => s.seleccionarProyecto);
  const irAGalaxia = useNavigationStore((s) => s.irAGalaxia);
  const proyectoSeleccionadoStore = useNavigationStore((s) => s.proyecto);
  const resetInicioTrigger = useNavigationStore((s) => s.resetInicioTrigger);
  const lastResetInicioRef = React.useRef<number>(resetInicioTrigger);
  const lastAppliedUrlProyectoRef = React.useRef<string | null>(null);

  const proyectoUrlId = searchParams.get('proyecto');
  const proyectoEnFocoId: string | null = proyectoUrlId || proyectoSeleccionadoStore?.id || null;

  const [filtroSemaforo, setFiltroSemaforo] = useState<string>('todos');
  const [filtroArea, setFiltroArea] = useState<string>('todas');
  const [mostrarCerradosCancelados, setMostrarCerradosCancelados] = useState<boolean>(false);
  const [focoIndex, setFocoIndex] = useState<number>(0);

  // Toggle de vistas: 'galaxia' | 'tarjetas' | 'tabla', persistido en URL y localStorage
  const [vista, setVista] = useState<'galaxia' | 'tarjetas' | 'tabla'>(() => {
    const urlVista = searchParams.get('vista');
    if (urlVista === 'galaxia' || urlVista === 'tarjetas' || urlVista === 'tabla') return urlVista;
    if (urlVista === 'lista') return 'tarjetas';
    try {
      const saved = localStorage.getItem('vista_proyectos');
      if (saved === 'galaxia' || saved === 'tarjetas' || saved === 'tabla') return saved;
    } catch {
      // ignore
    }
    return vistaInicialLista ? 'tarjetas' : 'galaxia';
  });

  const cambiarVista = (nuevaVista: 'galaxia' | 'tarjetas' | 'tabla', proyectoObjetivo?: ProyectoView | null) => {
    const objetivo = proyectoObjetivo ?? proyectoSeleccionadoStore ?? (proyectoEnFocoId ? proyectos.find((p) => p.id === proyectoEnFocoId) : null);

    setVista(nuevaVista);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('vista', nuevaVista);

    if (objetivo) {
      nextParams.set('proyecto', objetivo.id);
      if (objetivo.cerrado || objetivo.cancelado) {
        setMostrarCerradosCancelados(true);
      }
      if (nuevaVista === 'galaxia') {
        seleccionarProyecto(objetivo);
      }
    }

    setSearchParams(nextParams, { replace: true });
    try {
      localStorage.setItem('vista_proyectos', nuevaVista);
    } catch {
      // ignore
    }
  };

  const quitarProyectoEnFoco = () => {
    irAGalaxia();
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('proyecto');
    setSearchParams(nextParams, { replace: true });
    lastAppliedUrlProyectoRef.current = null;
  };

  const verProyectoEnGalaxia = (p: ProyectoView) => {
    cambiarVista('galaxia', p);
  };

  const [matchingIds, setMatchingIds] = useState<Set<string> | null>(null);
  const [mostrarFiltrosMobile, setMostrarFiltrosMobile] = useState<boolean>(false);

  // Al apretar el logo de Comando Estelar desde cualquier vista/ruta, volver al inicio limpio (Galaxia)
  React.useEffect(() => {
    if (resetInicioTrigger !== lastResetInicioRef.current) {
      lastResetInicioRef.current = resetInicioTrigger;
      lastAppliedUrlProyectoRef.current = null;
      setFiltroSemaforo('todos');
      setFiltroArea('todas');
      setMostrarCerradosCancelados(false);
      setMatchingIds(null);
      setMostrarFiltrosMobile(false);
      setVista('galaxia');
      try {
        localStorage.setItem('vista_proyectos', 'galaxia');
      } catch {
        // ignore
      }
    }
  }, [resetInicioTrigger]);

  const { isDemo } = useAuth();
  const { data: proyectosCargados, isLoading, error } = useProyectos();
  const proyectos: ProyectoView[] = isDemo
    ? ((proyectosCargados || obtenerProyectosSeed(usuarioActual)) as any[]).map(mapProyecto)
    : (proyectosCargados || []);

  // Sincronizar ?proyecto=<id> y ?vista= cuando se llega desde la Ficha completa o al cambiar de vista
  React.useEffect(() => {
    if (!proyectoUrlId || proyectos.length === 0) return;
    const key = `${vista}:${proyectoUrlId}`;
    if (lastAppliedUrlProyectoRef.current === key) return;

    const encontrado = proyectos.find((p) => p.id === proyectoUrlId);
    if (!encontrado) return;

    lastAppliedUrlProyectoRef.current = key;
    if (encontrado.cerrado || encontrado.cancelado) {
      setMostrarCerradosCancelados(true);
    }
    if (vista === 'galaxia') {
      seleccionarProyecto(encontrado);
    } else if (vista === 'tarjetas') {
      setTimeout(() => {
        const card = document.querySelector<HTMLElement>(
          `[data-proyecto-card="${CSS.escape(encontrado.id)}"]`
        );
        card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
    }
  }, [proyectoUrlId, vista, proyectos, seleccionarProyecto]);

  const proyectoEnFoco = React.useMemo(
    () => (proyectoEnFocoId ? proyectos.find((p) => p.id === proyectoEnFocoId) || null : null),
    [proyectoEnFocoId, proyectos]
  );

  const activasCount = proyectos.filter((p) => !p.cerrado && !p.cancelado).length;
  const cerradasCount = proyectos.filter((p) => p.cerrado || p.cancelado).length;

  const proyectosSegunCierre = React.useMemo(
    () => proyectos.filter((p) => (mostrarCerradosCancelados ? true : (!p.cerrado && !p.cancelado))),
    [proyectos, mostrarCerradosCancelados]
  );

  const areasConConteo = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of proyectosSegunCierre) {
      const area = p.area_nombre || p.area_solicitante || 'Sin clasificar';
      counts.set(area, (counts.get(area) || 0) + 1);
    }
    if (filtroArea !== 'todas' && !counts.has(filtroArea)) {
      counts.set(filtroArea, 0);
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'es'))
      .map(([nombre, count]) => ({ nombre, count }));
  }, [proyectosSegunCierre, filtroArea]);

  const esModoListaOTabla = vista === 'tarjetas' || vista === 'tabla';

  const proyectosFiltrados = React.useMemo(
    () =>
      proyectos
        .filter((p) => (mostrarCerradosCancelados ? true : (!p.cerrado && !p.cancelado)))
        .filter((p) => (filtroSemaforo === 'todos' ? true : p.semaforo === filtroSemaforo))
        .filter((p) => (filtroArea === 'todas' ? true : (p.area_nombre || p.area_solicitante) === filtroArea))
        .filter((p) => (esModoListaOTabla && matchingIds ? matchingIds.has(p.id) : true))
        .sort((a, b) => {
          // Orden canónico: Crítico, Alerta, Sin evaluar, Nominal, Cerrado, Cancelado; después por nombre
          const ordenRiesgo = (item: ProyectoView) => {
            if (item.cancelado) return 6;
            if (item.cerrado) return 5;
            if (item.semaforo === 'rojo') return 1;
            if (item.semaforo === 'amarillo') return 2;
            if (item.semaforo === 'gris') return 3;
            return 4; // verde
          };
          const diff = ordenRiesgo(a) - ordenRiesgo(b);
          return diff !== 0 ? diff : a.nombre.localeCompare(b.nombre);
        }),
    [proyectos, mostrarCerradosCancelados, filtroSemaforo, filtroArea, esModoListaOTabla, matchingIds]
  );

  // Manejo de teclado estilo consola (flechas para navegar misiones, Enter para ingresar)
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (isEditableElement(e.target)) return;
    if (e.key === 'Escape') {
      const nivelAntes = useNavigationStore.getState().nivel;
      useNavigationStore.getState().volverUnNivel();
      if (nivelAntes === 'planeta' && searchParams.has('proyecto')) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('proyecto');
        setSearchParams(nextParams, { replace: true });
      }
      return;
    }
    if (proyectosFiltrados.length === 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setFocoIndex((prev) => (prev + 1) % proyectosFiltrados.length);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setFocoIndex((prev) => (prev - 1 + proyectosFiltrados.length) % proyectosFiltrados.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const p = proyectosFiltrados[focoIndex];
      if (p) {
        navigate(`/proyectos/${p.id}`);
      }
    }
  };

  // REQUERIMIENTO 1: Seleccionar proyecto en el buscador según la vista
  const handleSelectBuscador = (p: ProyectoView) => {
    if (vista === 'galaxia') {
      seleccionarProyecto(p);
    } else {
      navigate(`/proyectos/${p.id}`);
    }
  };

  if (isLoading) {
    return (
      <PageLayout usuarioActual={usuarioActual!} onCambiarUsuario={onCambiarUsuario || (() => {})}>
        <div className="panel p-12 text-center max-w-lg mx-auto border border-border my-16 bg-card font-mono text-xs">
          <div className="w-4 h-4 rounded-full bg-terracotta animate-pulse mx-auto mb-4" />
          <h2 className="text-base font-bold text-foreground uppercase tracking-tight">
            Consultando Base de Datos Estelar...
          </h2>
          <p className="text-xs text-muted-foreground mt-2">
            Cargando proyectos sincronizados en Supabase...
          </p>
        </div>
      </PageLayout>
    );
  }

  if (error) {
    return (
      <PageLayout usuarioActual={usuarioActual!} onCambiarUsuario={onCambiarUsuario || (() => {})}>
        <div className="panel p-12 text-center max-w-lg mx-auto border border-health-red/30 my-16 bg-card">
          <ShieldAlert className="w-16 h-16 text-health-red mx-auto mb-4" />
          <h2 className="text-xl font-bold text-foreground uppercase tracking-tight">
            Error al consultar Supabase
          </h2>
          <p className="text-xs font-mono text-health-red mt-2 leading-relaxed">
            {(error as any)?.message || 'No fue posible sincronizar los proyectos remotos.'}
          </p>
          <p className="text-[11px] font-mono text-muted-foreground mt-4">
            Verifica tu sesión o las políticas de acceso de tu usuario en Supabase.
          </p>
        </div>
      </PageLayout>
    );
  }

  if (proyectos.length === 0) {
    return (
      <PageLayout usuarioActual={usuarioActual!} onCambiarUsuario={onCambiarUsuario || (() => {})}>
        <div className="panel p-12 text-center max-w-lg mx-auto border border-border my-16 bg-card">
          <ShieldAlert className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-xl font-bold text-foreground uppercase tracking-tight">
            Sin Proyectos Visibles
          </h2>
          <p className="text-sm font-mono text-muted-foreground mt-2">
            No se encontraron proyectos disponibles en Supabase para el perfil ({usuarioActual?.email || 'Sin sesión'}).
          </p>
        </div>
      </PageLayout>
    );
  }

  const renderToolbar = () => (
    <header className="min-h-[56px] h-auto py-2 w-full px-3 sm:px-4 bg-surface/90 backdrop-blur-md border-b border-border flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 sm:gap-3 z-30 shrink-0 select-none text-foreground">
      {/* Izquierda: Badge de misiones activas y cerradas */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-card border border-border text-foreground font-mono text-[11px] sm:text-xs shadow-sm">
          <span className="w-1.5 h-1.5 rounded-full bg-terracotta shrink-0" />
          <span className="font-bold">Misiones</span>
          <span className="text-muted-foreground">·</span>
          <span>
            {activasCount} <span className="hidden xs:inline">activas</span>
            <span className="hidden sm:inline"> · {cerradasCount} cerradas</span>
          </span>
        </div>
      </div>

      {/* Centro: Buscador unificado con Fuse y Dropdown en Portal */}
      <div className="flex-1 min-w-[180px] sm:min-w-[220px] max-w-full sm:max-w-md mx-0 sm:mx-1 order-3 lg:order-2 w-full lg:w-auto">
        <GalaxySearchBar
          proyectos={proyectos}
          onSelectProyecto={handleSelectBuscador}
          onFilterChange={(_q, ids) => setMatchingIds(ids)}
          placeholder="Buscar proyecto…"
        />
      </div>

      {/* Derecha: Filtros tácticos, Toggle Segmentado y Botón Centrar */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 font-mono text-xs order-2 lg:order-3 flex-wrap justify-end">
        {/* Botón Filtros en Mobile */}
        <button
          onClick={() => setMostrarFiltrosMobile(!mostrarFiltrosMobile)}
          className="sm:hidden px-2.5 py-1 rounded-full bg-card border border-border text-foreground text-xs flex items-center gap-1 shadow-sm"
        >
          <Filter className="w-3.5 h-3.5 text-terracotta" />
          <span>Filtros</span>
        </button>

        {/* Filtro Estado */}
        <div className="hidden sm:flex items-center bg-card border border-border rounded-full px-3 py-1 shadow-sm">
          <select
            className="bg-transparent border-0 focus:ring-0 text-foreground text-xs pr-2 cursor-pointer outline-none font-mono appearance-none"
            value={filtroSemaforo}
            onChange={(e) => setFiltroSemaforo(e.target.value)}
            aria-label="Filtrar por estado"
          >
            <option value="todos" className="bg-card text-foreground">Estado ▾</option>
            <option value="rojo" className="bg-card text-health-red">🔴 Crítico</option>
            <option value="amarillo" className="bg-card text-health-amber">🟡 Alerta</option>
            <option value="verde" className="bg-card text-health-green">🟢 Nominal</option>
          </select>
        </div>

        {/* Filtro Área / Sector dinámico integrado en el header */}
        <div
          className={`hidden sm:flex items-center bg-card border rounded-full px-3 py-1 shadow-sm transition-colors ${
            filtroArea !== 'todas' ? 'border-terracotta/70' : 'border-border'
          }`}
        >
          <select
            className="bg-transparent border-0 focus:ring-0 text-foreground text-xs pr-2 cursor-pointer outline-none font-mono appearance-none"
            value={filtroArea}
            onChange={(e) => setFiltroArea(e.target.value)}
            aria-label="Filtrar por área"
            data-filtro-area-select="true"
          >
            <option value="todas" className="bg-card text-foreground">
              Área ({areasConConteo.length}) ▾
            </option>
            {areasConConteo.map((area) => (
              <option key={area.nombre} value={area.nombre} className="bg-card text-foreground">
                {area.nombre} ({area.count})
              </option>
            ))}
          </select>
        </div>

        {/* Filtro Cerrados/Cancelados */}
        <button
          type="button"
          onClick={() => setMostrarCerradosCancelados(!mostrarCerradosCancelados)}
          className={`hidden md:flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-mono transition-all ${
            mostrarCerradosCancelados
              ? 'bg-card border-border text-foreground shadow-sm'
              : 'bg-surface border-border text-muted-foreground hover:text-foreground'
          }`}
          title="Alternar proyectos cerrados y cancelados"
        >
          <span className={`w-1.5 h-1.5 rounded-full ${mostrarCerradosCancelados ? 'bg-terracotta' : 'bg-muted'}`} />
          <span>Cerrados/Cancelados ({cerradasCount})</span>
        </button>

        {/* Toggle Segmentado de 3 vistas */}
        <div className="flex items-center p-0.5 rounded-full bg-surface border border-border">
          <button
            type="button"
            onClick={() => cambiarVista('galaxia')}
            className={`px-3 py-1 rounded-full text-xs font-mono transition-all flex items-center gap-1.5 ${
              vista === 'galaxia'
                ? 'bg-terracotta text-white font-semibold shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Vista Galaxia 3D"
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Galaxia</span>
          </button>
          <button
            type="button"
            onClick={() => cambiarVista('tarjetas')}
            className={`px-3 py-1 rounded-full text-xs font-mono transition-all flex items-center gap-1.5 ${
              vista === 'tarjetas'
                ? 'bg-terracotta text-white font-semibold shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Vista Lista"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Tarjetas</span>
          </button>
          <button
            type="button"
            onClick={() => cambiarVista('tabla')}
            className={`px-3 py-1 rounded-full text-xs font-mono transition-all flex items-center gap-1.5 ${
              vista === 'tabla'
                ? 'bg-terracotta text-white font-semibold shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Vista Tabla"
          >
            <Table className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Tabla</span>
          </button>
        </div>

        {/* Botón Centrar */}
        {vista === 'galaxia' && (
          <button
            type="button"
            onClick={() => triggerCentrar()}
            className="px-3 py-1 rounded-full bg-card border border-border text-foreground hover:border-terracotta text-xs font-mono transition-colors flex items-center gap-1.5 shadow-sm"
            title="Centrar galaxia (ajustar vista)"
          >
            <Crosshair className="w-3.5 h-3.5 text-terracotta" />
            <span className="hidden sm:inline">Centrar</span>
          </button>
        )}
      </div>
    </header>
  );

  const renderFiltrosMobile = () => (
    mostrarFiltrosMobile && (
      <div className="sm:hidden p-3 rounded-2xl bg-card border border-border flex flex-col gap-2 font-mono text-xs z-20 shrink-0 shadow-panel">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Estado:</span>
          <select
            className="bg-surface border border-border rounded-lg px-2 py-1 text-foreground text-xs"
            value={filtroSemaforo}
            onChange={(e) => setFiltroSemaforo(e.target.value)}
          >
            <option value="todos">Todos</option>
            <option value="rojo">🔴 Crítico</option>
            <option value="amarillo">🟡 Alerta</option>
            <option value="verde">🟢 Nominal</option>
          </select>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Área:</span>
          <select
            className="bg-surface border border-border rounded-lg px-2 py-1 text-foreground text-xs"
            value={filtroArea}
            onChange={(e) => setFiltroArea(e.target.value)}
          >
            <option value="todas">Todas ({areasConConteo.length})</option>
            {areasConConteo.map((area) => (
              <option key={area.nombre} value={area.nombre}>
                {area.nombre} ({area.count})
              </option>
            ))}
          </select>
        </div>
      </div>
    )
  );

  if (vista === 'galaxia') {
    return (
      <SceneLayout usuarioActual={usuarioActual!} onCambiarUsuario={onCambiarUsuario || (() => {})}>
        <MisionesErrorBoundary fallbackTitle="Error al cargar la escena 3D">
          <div
            onKeyDown={handleKeyDown}
            tabIndex={0}
            className="outline-none w-full h-full flex flex-col flex-1 min-h-0 overflow-hidden"
          >
            {renderToolbar()}
            {renderFiltrosMobile()}

            {/* Vista Principal: Mapa Galáctico 3D */}
            <div className="flex-1 w-full min-h-0 overflow-hidden flex flex-col">
              <SemanticGalaxyDirector
                proyectos={proyectosFiltrados}
                matchingIds={matchingIds}
              />
            </div>
          </div>
        </MisionesErrorBoundary>
      </SceneLayout>
    );
  }

  // Vistas 2D en PageLayout (tarjetas o tabla)
  return (
    <PageLayout usuarioActual={usuarioActual!} onCambiarUsuario={onCambiarUsuario || (() => {})}>
      {/* Vistas 2D en PageLayout (tarjetas o tabla) */}
      <MisionesErrorBoundary fallbackTitle="Error al cargar la lista de proyectos">
        <div onKeyDown={handleKeyDown} tabIndex={0} className="outline-none w-full space-y-5">
          {renderToolbar()}
          {renderFiltrosMobile()}

          {/* Banner de continuidad cuando el usuario cambió de vista con un proyecto activo */}
          {proyectoEnFoco && (
            <div
              data-proyecto-foco-banner="true"
              className="p-3 sm:p-3.5 rounded-2xl bg-card border border-terracotta/50 shadow-panel flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs font-mono"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-terracotta shrink-0" />
                <span className="text-muted-foreground shrink-0">Proyecto activo:</span>
                <strong className="text-foreground font-sans text-sm truncate">
                  {proyectoEnFoco.nombre}
                </strong>
                <span className="hidden md:inline text-muted-foreground shrink-0">
                  ({proyectoEnFoco.etapa_actual_nombre || proyectoEnFoco.fase_macro} · {proyectoEnFoco.avance_pct}%)
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => navigate(`/proyectos/${proyectoEnFoco.id}`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-terracotta hover:opacity-90 text-white font-sans font-semibold text-xs shadow-cta cursor-pointer transition-all"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Ficha completa</span>
                </button>
                <button
                  type="button"
                  onClick={() => verProyectoEnGalaxia(proyectoEnFoco)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface hover:bg-muted border border-border hover:border-terracotta text-foreground font-mono text-xs cursor-pointer transition-colors"
                >
                  <Orbit className="w-3.5 h-3.5 text-terracotta" />
                  <span>Ver en Galaxia</span>
                </button>
                <button
                  type="button"
                  onClick={quitarProyectoEnFoco}
                  className="p-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                  title="Quitar foco del proyecto"
                  aria-label="Quitar foco del proyecto"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {vista === 'tabla' ? (
            <ProyectosTabla
              proyectos={proyectosFiltrados}
              proyectoDestacadoId={proyectoEnFocoId}
              onSelectProyecto={(p) => {
                seleccionarProyecto(p);
                navigate(`/proyectos/${p.id}`);
              }}
              onVerEnGalaxia={verProyectoEnGalaxia}
              onLimpiarFiltros={() => {
                setFiltroSemaforo('todos');
                setFiltroArea('todas');
                setMatchingIds(null);
              }}
            />
          ) : (
            /* Vista de Tarjetas de Grilla */
            proyectosFiltrados.length === 0 ? (
              <div className="panel p-8 text-center space-y-4 border border-border my-6 bg-card">
                <p className="font-mono text-sm text-muted-foreground">
                  No hay proyectos con estos filtros
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFiltroSemaforo('todos');
                    setFiltroArea('todas');
                    setMatchingIds(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-mono bg-surface text-foreground border border-border hover:bg-muted transition-colors shadow-sm"
                >
                  Limpiar filtros
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {proyectosFiltrados.map((p, idx) => {
                  const isFocused = idx === focoIndex;

                  let semBadge = {
                    label: 'NOMINAL',
                    color: 'text-health-green',
                    border: 'border-health-green/40',
                    bg: 'bg-health-green-soft',
                  };

                  if (p.semaforo === 'rojo') {
                    semBadge = {
                      label: 'CRÍTICO // BLOQUEADO',
                      color: 'text-health-red',
                      border: 'border-health-red/40',
                      bg: 'bg-health-red-soft',
                    };
                  } else if (p.semaforo === 'amarillo') {
                    semBadge = {
                      label: 'ALERTA // REABIERTA',
                      color: 'text-health-amber',
                      border: 'border-health-amber/40',
                      bg: 'bg-health-amber-soft',
                    };
                  }

                  const radius = 28;
                  const circumference = 2 * Math.PI * radius;
                  const strokeDashoffset = circumference - (p.avance_pct / 100) * circumference;

                  const fmtCorto = (f?: string | null) => {
                    if (!f) return 'S/D';
                    const m = f.match(/(\d{4})-(\d{2})-(\d{2})/);
                    return m ? `${m[3]}/${m[2]}` : f;
                  };

                  const isProyectoEnFoco = proyectoEnFocoId === p.id;
                  return (
                    <motion.div
                      key={p.id}
                      data-proyecto-card={p.id}
                      data-proyecto-activo={isProyectoEnFoco ? 'true' : undefined}
                      tabIndex={0}
                      layout
                      initial={{ opacity: 0, y: 15 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.25, delay: idx * 0.03 }}
                      onClick={() => {
                        setFocoIndex(idx);
                        seleccionarProyecto(p);
                        navigate(`/proyectos/${p.id}`);
                      }}
                      onMouseEnter={() => setFocoIndex(idx)}
                      className={`relative group cursor-pointer rounded-3xl p-5 sm:p-6 transition-all duration-200 flex flex-col justify-between overflow-hidden bg-card border ${
                        p.cerrado || p.cancelado ? 'opacity-70' : 'opacity-100'
                      } ${
                        isProyectoEnFoco
                          ? 'border-2 border-terracotta ring-2 ring-terracotta/30 shadow-panel'
                          : isFocused
                          ? 'border-terracotta ring-2 ring-terracotta/20 shadow-panel scale-[1.01]'
                          : 'border-border hover:border-border-strong shadow-panel'
                      }`}
                    >
                      <div>
                        {/* Sector, Fase y Código (solo si existe código) */}
                        <div className="flex items-center justify-between gap-2 mb-3 font-mono text-[11px] flex-wrap">
                          <div className="flex items-center gap-1.5">
                            <span className="px-2.5 py-0.5 rounded-full bg-surface border border-border text-foreground uppercase tracking-wider font-semibold">
                              {p.area_nombre}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-surface border border-border text-muted-foreground text-[10px] font-medium">
                              {p.fase_macro}
                            </span>
                          </div>
                          {p.codigo && (
                            <span className="text-terracotta font-semibold tracking-wider">
                              {p.codigo}
                            </span>
                          )}
                        </div>

                        {/* Título de Proyecto */}
                        <h3 className="font-display text-lg font-bold text-foreground tracking-tight group-hover:text-terracotta-text transition-colors line-clamp-1 mb-1">
                          {p.nombre}
                        </h3>

                        {/* Descripción (solo si existe) */}
                        {p.descripcion && (
                          <p className="text-sm text-muted-foreground line-clamp-2 mb-3 leading-relaxed" title={p.descripcion}>
                            {p.descripcion}
                          </p>
                        )}

                        {/* Estado y Alertas de Gobierno */}
                        <div className="flex items-center gap-2 mb-3 flex-wrap">
                          <div
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold tracking-wide uppercase border ${semBadge.bg} ${semBadge.border} ${semBadge.color}`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-current" />
                            <span>{p.estado_display}</span>
                          </div>
                          {p.atraso_dh !== null && p.atraso_dh > 0 && (
                            <span className="text-[11px] font-mono text-health-red font-semibold">
                              +{p.atraso_dh}d hábiles
                            </span>
                          )}
                          {p.alertas_gobierno && p.alertas_gobierno.length > 0 && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-health-amber-soft text-health-amber border border-health-amber/30 font-medium"
                              title={p.alertas_gobierno.join(' · ')}
                            >
                              Datos incompletos ({p.alertas_gobierno.length})
                            </span>
                          )}
                        </div>

                        {/* Motivo Semáforo */}
                        {p.motivos_semaforo.length > 0 && (
                          <p className="text-xs text-muted-foreground font-sans mb-3 line-clamp-2 bg-surface p-2 rounded-xl border border-border">
                            {p.motivos_semaforo[0]}
                          </p>
                        )}
                      </div>

                      {/* REQUERIMIENTO 4: Anillo de progreso y debajo fila de fechas completa con wrap sin cortes */}
                      <div className="pt-3 border-t border-border space-y-3">
                        <div className="flex items-center gap-3">
                          {/* Anillo de progreso */}
                          <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
                            <svg className="w-14 h-14 transform -rotate-90">
                              <circle
                                cx="28"
                                cy="28"
                                r={radius}
                                stroke="var(--muted)"
                                strokeWidth="4.5"
                                fill="transparent"
                              />
                              <circle
                                cx="28"
                                cy="28"
                                r={radius}
                                stroke="var(--viz-average)"
                                strokeWidth="4.5"
                                strokeDasharray={circumference}
                                strokeDashoffset={strokeDashoffset}
                                strokeLinecap="round"
                                fill="transparent"
                                className="transition-all duration-500 ease-out"
                              />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center">
                              <span className="text-xs font-mono font-bold text-foreground leading-none">
                                {p.avance_pct}%
                              </span>
                            </div>
                          </div>

                          <div className="min-w-0 flex-1">
                            <span className="text-xs text-muted-foreground block">
                              Etapa actual
                            </span>
                            <span className="text-sm font-semibold text-foreground truncate block">
                              {p.etapa_actual_nombre}
                            </span>
                          </div>
                        </div>

                        {/* Fila de fechas propia, ancho completo, con wrap y sin desbordarse */}
                        <div className="w-full flex items-center justify-between text-[11px] font-mono text-muted-foreground bg-surface p-2 rounded-xl border border-border flex-wrap gap-1">
                          <span className="truncate">
                            Estimada <strong className="text-foreground font-bold">{fmtCorto(p.fecha_reproyectada)}</strong>
                          </span>
                          <span className="text-border-strong">·</span>
                          <span className="truncate">
                            Compromiso <strong className="text-foreground">{fmtCorto(p.fecha_comprometida)}</strong>
                          </span>
                        </div>

                        {/* Fila inferior: Sprints y Responsable con overflow seguro */}
                        <div className="flex items-center justify-between text-xs font-mono text-muted-foreground pt-1">
                          <div className="flex items-center gap-1.5 truncate max-w-[170px]">
                            <User className="w-3.5 h-3.5 text-terracotta shrink-0" />
                            <span className="truncate text-foreground font-medium">{p.responsable_comunicar_nombre}</span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                verProyectoEnGalaxia(p);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface hover:bg-terracotta/15 border border-border hover:border-terracotta text-[10px] font-mono font-semibold text-foreground hover:text-terracotta-text transition-colors cursor-pointer"
                              title={`Ver ${p.nombre} en Galaxia 3D`}
                            >
                              <Orbit className="w-3 h-3 text-terracotta" />
                              <span>Galaxia</span>
                            </button>
                            <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-terracotta transition-colors" />
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )
          )}
        </div>
      </MisionesErrorBoundary>
    </PageLayout>
  );
};
