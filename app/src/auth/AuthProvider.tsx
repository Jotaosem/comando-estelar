// src/auth/AuthProvider.tsx
import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { USUARIOS_SEED, type UsuarioPrueba } from '../components/DevUserSelector';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isDemo: boolean;
  ssoError: string | null;
  usuarioActual: UsuarioPrueba;
  cambiarUsuarioDemo: (u: UsuarioPrueba) => void;
  cerrarSesion: () => Promise<void>;
  reintentarSSO: () => Promise<boolean>;
  enviarEnlaceMagico: (email: string) => Promise<{ error: string | null }>;
  iniciarSesionPassword: (email: string, password: string) => Promise<{ error: string | null }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function resolverPerfilDesdeBD(
  emailRaw: string,
  fallbackNombre?: string
): Promise<UsuarioPrueba> {
  const email = emailRaw.trim().toLowerCase();
  const nombreDefault = fallbackNombre || email.split('@')[0];

  try {
    const { data: dbUser } = await supabase
      .from('usuario_rol')
      .select('email, nombre, rol, area, activo')
      .ilike('email', email)
      .eq('activo', true)
      .maybeSingle();

    if (dbUser) {
      const perfil: UsuarioPrueba = {
        email: dbUser.email.toLowerCase(),
        nombre: dbUser.nombre || nombreDefault,
        rol: dbUser.rol,
        area: dbUser.area || undefined,
      };
      try {
        localStorage.setItem('user_email', perfil.email);
        localStorage.setItem('user_rol', perfil.rol);
      } catch {
        // ignore storage errors
      }
      return perfil;
    }
  } catch {
    // fallback abajo
  }

  // En producción, un usuario sin fila activa en usuario_rol es estrictamente 'Sin perfil' (sin escalar privilegios)
  if (import.meta.env.PROD) {
    try {
      localStorage.setItem('user_email', email);
      localStorage.setItem('user_rol', 'Sin perfil');
    } catch {
      // ignore
    }
    return {
      email,
      nombre: nombreDefault,
      rol: 'Sin perfil',
    };
  }

  // Solo en desarrollo local permitimos fallback a USUARIOS_SEED
  const seed = USUARIOS_SEED.find((u) => u.email.toLowerCase() === email);
  return {
    email,
    nombre: seed?.nombre || nombreDefault,
    rol: seed?.rol || (email.includes('admin') || email.includes('medra') ? 'Admin' : 'Sin perfil'),
    area: seed?.area || undefined,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [ssoError, setSsoError] = useState<string | null>(null);

  // Modo demo activo solo si está explícitamente forzado por env (tests), webdriver o query param ?demo=true
  const [isDemo, setIsDemo] = useState<boolean>(() => {
    if (import.meta.env.PROD) return false;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('demo') === 'true') return true;
      if ((window.navigator as any)?.webdriver) return true;
    }
    return import.meta.env.VITE_MODO_DEMO === 'true';
  });

  // Usuario activo (en producción se sobreescribe siempre desde Supabase Auth + usuario_rol)
  const [usuarioActual, setUsuarioActual] = useState<UsuarioPrueba>(() => {
    if (import.meta.env.PROD) {
      return { email: '', nombre: 'Usuario', rol: 'Sin perfil' };
    }
    const savedEmail = localStorage.getItem('user_email');
    return USUARIOS_SEED.find((u) => u.email === savedEmail) || USUARIOS_SEED[0];
  });

  useEffect(() => {
    // Si estamos en demo forzado por env o E2E (nunca en producción)
    if (!import.meta.env.PROD && import.meta.env.VITE_MODO_DEMO === 'true') {
      setIsDemo(true);
      setLoading(false);
      return;
    }

    let activo = true;

    async function inicializarSesion() {
      try {
        const {
          data: { session: existingSession },
        } = await supabase.auth.getSession();

        let currentSession = existingSession;
        let perfilDesdeWorker: UsuarioPrueba | null = null;

        // 1. En producción (Cloudflare Access), validar siempre la identidad contra /api/session
        //    para iniciar sesión automáticamente con el correo corporativo real del usuario (sin doble login)
        if (import.meta.env.PROD) {
          // Nunca conservar una sesión heredada de la cuenta demo admin@prontopaga.com en producción
          if (currentSession?.user?.email?.toLowerCase() === 'admin@prontopaga.com') {
            await supabase.auth.signOut();
            currentSession = null;
            try {
              localStorage.removeItem('user_email');
              localStorage.removeItem('user_rol');
              localStorage.removeItem('user_area');
            } catch {
              // ignore
            }
          }

          try {
            const res = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' });
            if (res.ok) {
              setSsoError(null);
              const accessData = (await res.json()) as {
                access_token?: string;
                refresh_token?: string;
                email?: string;
                perfil?: UsuarioPrueba;
              };
              const cfEmail = accessData?.email?.toLowerCase();
              const sessionEmail = currentSession?.user?.email?.toLowerCase();
              const expiresAtMs = (currentSession?.expires_at ?? 0) * 1000;
              const sesionPorExpirar = !currentSession || expiresAtMs < Date.now() + 10 * 60 * 1000;

              if (accessData?.perfil?.email) {
                perfilDesdeWorker = accessData.perfil;
              }

              // Aplicar siempre la sesión fresca si cambió el usuario o si el token almacenado venció/vence pronto
              if (
                accessData?.access_token &&
                accessData?.refresh_token &&
                (sesionPorExpirar || sessionEmail !== cfEmail)
              ) {
                const { data: setAuthData, error: setAuthErr } = await supabase.auth.setSession({
                  access_token: accessData.access_token,
                  refresh_token: accessData.refresh_token,
                });
                if (!setAuthErr && setAuthData?.session) {
                  currentSession = setAuthData.session;
                } else {
                  setSsoError(`No se pudo activar tu sesión SSO (${setAuthErr?.message || 'setSession'}).`);
                  await supabase.auth.signOut();
                  currentSession = null;
                }
              }
            } else {
              const errBody = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
              setSsoError(
                errBody.message ||
                  `SSO Cloudflare Access no respondió (${res.status}${errBody.error ? `: ${errBody.error}` : ''}).`
              );
              if (res.status === 401 || res.status === 403) {
                if (currentSession) {
                  await supabase.auth.signOut();
                  currentSession = null;
                }
              }
            }
          } catch {
            setSsoError('No se pudo contactar /api/session para completar el ingreso automático.');
          }
        } else if (!currentSession && !isDemo) {
          // Solo en desarrollo local: sesión de servicio en background para probar RPC/Copiloto
          try {
            const { data: bgAuth } = await supabase.auth.signInWithPassword({
              email: 'admin@prontopaga.com',
              password: 'ProntoPaga2026!',
            });
            if (bgAuth?.session) {
              currentSession = bgAuth.session;
            }
          } catch {
            // continuar sin sesión
          }
        }

        if (!activo) return;
        setSession(currentSession);
        setUser(currentSession?.user ?? null);

        if (currentSession?.user?.email) {
          setIsDemo(false);
          const sessionEmail = currentSession.user.email.toLowerCase();
          if (perfilDesdeWorker && perfilDesdeWorker.email.toLowerCase() === sessionEmail) {
            setUsuarioActual(perfilDesdeWorker);
          } else {
            const perfil = await resolverPerfilDesdeBD(
              sessionEmail,
              currentSession.user.user_metadata?.nombre
            );
            if (activo) {
              setUsuarioActual(perfil);
            }
          }
        } else if (import.meta.env.PROD) {
          setUsuarioActual({ email: '', nombre: 'Usuario', rol: 'Sin perfil' });
        }
      } finally {
        if (activo) {
          setLoading(false);
        }
      }
    }

    inicializarSesion();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!activo) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);

      if (nextSession?.user?.email) {
        setIsDemo(false);
        const perfil = await resolverPerfilDesdeBD(
          nextSession.user.email,
          nextSession.user.user_metadata?.nombre
        );
        if (activo) {
          setUsuarioActual(perfil);
        }
      } else if (import.meta.env.PROD) {
        setUsuarioActual({ email: '', nombre: 'Usuario', rol: 'Sin perfil' });
      }
      setLoading(false);
    });

    return () => {
      activo = false;
      subscription.unsubscribe();
    };
  }, []);

  const cambiarUsuarioDemo = (u: UsuarioPrueba) => {
    if (import.meta.env.PROD) return;
    setUsuarioActual(u);
    localStorage.setItem('user_email', u.email);
    localStorage.setItem('user_rol', u.rol);
    if (u.area) {
      localStorage.setItem('user_area', u.area);
    } else {
      localStorage.removeItem('user_area');
    }
  };

  const enviarEnlaceMagico = async (email: string): Promise<{ error: string | null }> => {
    const emailNorm = email.trim().toLowerCase();
    if (!emailNorm.endsWith('@prontopaga.com')) {
      return { error: 'Acceso restringido: debes usar tu correo corporativo (@prontopaga.com).' };
    }

    const { error } = await supabase.auth.signInWithOtp({
      email: emailNorm,
      options: {
        emailRedirectTo: window.location.origin,
      },
    });

    if (error) {
      return { error: error.message };
    }
    return { error: null };
  };

  const iniciarSesionPassword = async (email: string, password: string): Promise<{ error: string | null }> => {
    const emailNorm = email.trim().toLowerCase();
    if (!emailNorm.endsWith('@prontopaga.com')) {
      return { error: 'Acceso restringido: debes usar tu correo corporativo (@prontopaga.com).' };
    }

    if (import.meta.env.PROD && emailNorm === 'admin@prontopaga.com') {
      return { error: 'La cuenta demo admin@prontopaga.com no está permitida en producción. Usa tu correo corporativo.' };
    }

    // 1. Autenticar contra Supabase Auth
    const { data, error } = await supabase.auth.signInWithPassword({
      email: emailNorm,
      password,
    });

    if (!error && data.session) {
      setSession(data.session);
      setUser(data.session.user);
      setIsDemo(false);
      const perfil = await resolverPerfilDesdeBD(
        emailNorm,
        data.session.user.user_metadata?.nombre
      );
      setUsuarioActual(perfil);
      return { error: null };
    }

    // 2. Fallback de prueba SOLO en desarrollo local (nunca en producción)
    if (!import.meta.env.PROD && password === 'ProntoPaga2026!') {
      try {
        const { data: adminAuth } = await supabase.auth.signInWithPassword({
          email: 'admin@prontopaga.com',
          password: 'ProntoPaga2026!',
        });
        if (adminAuth?.session) {
          setSession(adminAuth.session);
          setUser(adminAuth.session.user);
        }
      } catch {
        // continuar
      }

      const perfil = await resolverPerfilDesdeBD(emailNorm);
      setIsDemo(false);
      setUsuarioActual(perfil);
      return { error: null };
    }

    return { error: error?.message || 'Credenciales inválidas.' };
  };

  const cerrarSesion = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setUsuarioActual({ email: '', nombre: 'Usuario', rol: 'Sin perfil' });
    try {
      localStorage.removeItem('user_email');
      localStorage.removeItem('user_rol');
      localStorage.removeItem('user_area');
    } catch {
      // ignore
    }
    if (import.meta.env.PROD) {
      window.location.href = '/cdn-cgi/access/logout';
    } else {
      setIsDemo(true);
    }
  };

  const reintentarSSO = async (): Promise<boolean> => {
    setSsoError(null);
    try {
      const res = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        setSsoError(
          errBody.message ||
            `No se pudo iniciar sesión por Cloudflare Access (${res.status}${errBody.error ? `: ${errBody.error}` : ''}).`
        );
        return false;
      }
      const accessData = (await res.json()) as {
        access_token?: string;
        refresh_token?: string;
        email?: string;
        perfil?: UsuarioPrueba;
      };
      if (!accessData.access_token || !accessData.refresh_token) {
        setSsoError('Respuesta incompleta de /api/session.');
        return false;
      }
      const { data: setAuthData, error: setAuthErr } = await supabase.auth.setSession({
        access_token: accessData.access_token,
        refresh_token: accessData.refresh_token,
      });
      if (setAuthErr || !setAuthData?.session) {
        setSsoError(setAuthErr?.message || 'Error activando la sesión de Supabase.');
        return false;
      }
      setSession(setAuthData.session);
      setUser(setAuthData.session.user);
      setIsDemo(false);
      if (accessData.perfil?.email) {
        setUsuarioActual(accessData.perfil);
      } else if (setAuthData.session.user.email) {
        const perfil = await resolverPerfilDesdeBD(
          setAuthData.session.user.email,
          setAuthData.session.user.user_metadata?.nombre
        );
        setUsuarioActual(perfil);
      }
      return true;
    } catch {
      setSsoError('Error de red al contactar /api/session.');
      return false;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        isDemo,
        ssoError,
        usuarioActual,
        cambiarUsuarioDemo,
        cerrarSesion,
        reintentarSSO,
        enviarEnlaceMagico,
        iniciarSesionPassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    const savedEmail = typeof window !== 'undefined' ? localStorage.getItem('user_email') : null;
    const defaultUser = USUARIOS_SEED.find((u) => u.email === savedEmail) || USUARIOS_SEED[0];
    return {
      user: null,
      session: null,
      loading: false,
      isDemo: true,
      ssoError: null,
      usuarioActual: defaultUser,
      cambiarUsuarioDemo: () => {},
      cerrarSesion: async () => {},
      reintentarSSO: async () => false,
      enviarEnlaceMagico: async () => ({ error: null }),
      iniciarSesionPassword: async () => ({ error: null }),
    };
  }
  return context;
};
