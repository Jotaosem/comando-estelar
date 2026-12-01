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
  const { session, loading, isDemo, usuarioActual, cambiarUsuarioDemo } = useAuth();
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
