import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ResumenPage } from './pages/ResumenPage';
import { DetallePage } from './pages/DetallePage';
import { ImprimirPage } from './pages/ImprimirPage';
import { AvisosPage } from './pages/AvisosPage';
import { EncuestaPage } from './pages/EncuestaPage';
import { AdminPage } from './pages/AdminPage';
import { LoginPage } from './pages/LoginPage';
import { IrPage } from './pages/IrPage';
import { PageLayout } from './layouts/PageLayout';
import { AuthProvider, useAuth } from './auth/AuthProvider';

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppContent />
      </BrowserRouter>
    </AuthProvider>
  );
};

const AppContent: React.FC = () => {
  const { session, loading, isDemo, usuarioActual, cambiarUsuarioDemo, cerrarSesion } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="h-screen w-full bg-background text-foreground flex items-center justify-center font-mono text-xs">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-terracotta animate-pulse" />
          <span>Verificando credenciales de Comando Estelar...</span>
        </div>
      </div>
    );
  }

  // Si no hay sesión y no estamos en modo demo, redirigir a Login preservando la ruta solicitada (ej. /ir/gestor_wwp/...)
  const estaAutenticado = !!session || isDemo;

  // En producción, un usuario autenticado sin fila activa en usuario_rol no ve proyectos (muestra pantalla Sin acceso)
  if (estaAutenticado && !isDemo && usuarioActual.rol === 'Sin perfil' && location.pathname !== '/login') {
    return (
      <div className="min-h-screen w-full bg-background text-foreground flex items-center justify-center p-6 font-sans">
        <div className="w-full max-w-md bg-card border border-border rounded-3xl p-8 shadow-panel text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-surface border border-border mx-auto flex items-center justify-center p-2">
            <img src="/wwp-mark.svg" alt="WWP Mark" className="w-8 h-8 object-contain" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold tracking-tight text-foreground">Sin acceso asignado</h1>
            <p className="text-xs font-mono text-muted-foreground leading-relaxed">
              Ingresaste como <strong className="text-foreground">{usuarioActual.nombre}</strong> ({usuarioActual.email}), pero tu cuenta aún no tiene un perfil activo asignado en Comando Estelar.
            </p>
            <p className="text-xs font-mono text-muted-foreground leading-relaxed">
              Solicita al administrador que te asigne tu rol y área o proyectos correspondientes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => cerrarSesion()}
            className="px-5 py-2.5 rounded-xl bg-terracotta text-white font-mono text-xs font-semibold hover:opacity-95 shadow-cta transition-all cursor-pointer"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  const loginRedirect = (
    <Navigate
      to="/login"
      replace
      state={{ from: `${location.pathname}${location.search}` }}
    />
  );

  return (
    <Routes>
      <Route
        path="/login"
        element={<LoginPage />}
      />
      <Route
        path="/"
        element={
          !estaAutenticado ? (
            loginRedirect
          ) : (
            <ResumenPage
              usuarioActual={usuarioActual}
              onCambiarUsuario={cambiarUsuarioDemo}
            />
          )
        }
      />
      <Route
        path="/lista"
        element={
          !estaAutenticado ? (
            loginRedirect
          ) : (
            <ResumenPage
              usuarioActual={usuarioActual}
              onCambiarUsuario={cambiarUsuarioDemo}
              vistaInicialLista
            />
          )
        }
      />
      <Route
        path="/proyectos/:id"
        element={
          !estaAutenticado ? (
            loginRedirect
          ) : (
            <PageLayout usuarioActual={usuarioActual} onCambiarUsuario={cambiarUsuarioDemo}>
              <DetallePage usuarioActual={usuarioActual} />
            </PageLayout>
          )
        }
      />
      <Route
        path="/proyectos/:id/imprimir"
        element={
          !estaAutenticado ? (
            loginRedirect
          ) : (
            <PageLayout usuarioActual={usuarioActual} onCambiarUsuario={cambiarUsuarioDemo} maxWidth="max-w-none">
              <ImprimirPage />
            </PageLayout>
          )
        }
      />
      <Route
        path="/avisos"
        element={
          !estaAutenticado ? (
            loginRedirect
          ) : (
            <PageLayout usuarioActual={usuarioActual} onCambiarUsuario={cambiarUsuarioDemo}>
              <AvisosPage />
            </PageLayout>
          )
        }
      />
      <Route
        path="/encuesta"
        element={
          !estaAutenticado ? (
            loginRedirect
          ) : (
            <PageLayout usuarioActual={usuarioActual} onCambiarUsuario={cambiarUsuarioDemo}>
              <EncuestaPage usuarioActual={usuarioActual} />
            </PageLayout>
          )
        }
      />
      <Route
        path="/admin"
        element={
          !estaAutenticado ? (
            loginRedirect
          ) : (
            <PageLayout usuarioActual={usuarioActual} onCambiarUsuario={cambiarUsuarioDemo}>
              <AdminPage usuarioActual={usuarioActual} />
            </PageLayout>
          )
        }
      />
      <Route
        path="/ir/:fuente/:id"
        element={
          !estaAutenticado ? (
            loginRedirect
          ) : (
            <PageLayout usuarioActual={usuarioActual} onCambiarUsuario={cambiarUsuarioDemo}>
              <IrPage />
            </PageLayout>
          )
        }
      />
    </Routes>
  );
};

export default App;
