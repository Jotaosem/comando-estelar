import { useEffect, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthProvider';
import type { UsuarioPrueba } from '../components/DevUserSelector';

export interface NotificacionItem {
  id: string;
  destinatario_email: string;
  categoria: 'sistema' | 'proyecto';
  tipo: string;
  severidad: 'info' | 'exito' | 'alerta' | 'error';
  titulo: string;
  cuerpo: string;
  proyecto_id: string | null;
  etapa_id: string | null;
  sync_ejecucion_id: string | null;
  url_destino: string;
  leida_en: string | null;
  creado_en: string;
}

const NOTIFS_DEMO: NotificacionItem[] = [
  {
    id: 'demo-notif-1',
    destinatario_email: 'admin@prontopaga.com',
    categoria: 'proyecto',
    tipo: 'avance_etapa',
    severidad: 'exito',
    titulo: '¡Portal Proveedores avanzó a QA y Pruebas!',
    cuerpo: 'Lleva 3 de 5 etapas completadas. Abre para ver lo cumplido y lo pendiente.',
    proyecto_id: 'p0000001-0000-0000-0000-000000000001',
    etapa_id: null,
    sync_ejecucion_id: null,
    url_destino: '/proyectos/p0000001-0000-0000-0000-000000000001',
    leida_en: null,
    creado_en: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
  },
  {
    id: 'demo-notif-2',
    destinatario_email: 'admin@prontopaga.com',
    categoria: 'proyecto',
    tipo: 'bloqueo_nuevo',
    severidad: 'alerta',
    titulo: 'Nuevo bloqueo en Portal Proveedores',
    cuerpo: 'Aprobación QA: Demora en respuesta de API bancaria externa.',
    proyecto_id: 'p0000001-0000-0000-0000-000000000001',
    etapa_id: null,
    sync_ejecucion_id: null,
    url_destino: '/proyectos/p0000001-0000-0000-0000-000000000001',
    leida_en: null,
    creado_en: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  },
];

export function useNotificaciones(usuarioActual: UsuarioPrueba) {
  const { session, isDemo } = useAuth();
  const queryClient = useQueryClient();
  const esSinPerfil = usuarioActual.rol === 'Sin perfil';
  const esAdmin = usuarioActual.rol === 'Admin';
  const email = (usuarioActual.email || session?.user?.email || '').toLowerCase();
  const queryKey = ['notificaciones', isDemo, email, usuarioActual.rol];

  const { data: notificaciones = [], isLoading, refetch } = useQuery<NotificacionItem[]>({
    queryKey,
    enabled: !esSinPerfil && (Boolean(session) || isDemo),
    staleTime: 1000 * 60 * 2,
    refetchInterval: 1000 * 60 * 5,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      if (isDemo && !session) {
        return NOTIFS_DEMO;
      }

      // Para Admin, verificar salud/atraso de sincronizaciones antes de leer la bandeja
      if (esAdmin) {
        try {
          await supabase.rpc('verificar_salud_sync_admin');
        } catch {
          // Si la migración aún no se aplicó, degradar silenciosamente
        }
      }

      const { data, error } = await supabase
        .from('notificacion')
        .select(
          'id, destinatario_email, categoria, tipo, severidad, titulo, cuerpo, proyecto_id, etapa_id, sync_ejecucion_id, url_destino, leida_en, creado_en'
        )
        .order('creado_en', { ascending: false })
        .limit(40);

      if (error) {
        // Si la tabla aún no existe en Supabase (antes de correr la migración), devolver vacío sin romper la app
        return [];
      }

      return (data as NotificacionItem[]) || [];
    },
  });

  useEffect(() => {
    const onSyncUpdated = () => {
      void refetch();
    };
    window.addEventListener('comando-estelar:sync-updated', onSyncUpdated);
    return () => window.removeEventListener('comando-estelar:sync-updated', onSyncUpdated);
  }, [refetch]);

  const marcarLeidaMutation = useMutation({
    mutationFn: async (id: string) => {
      const ahora = new Date().toISOString();
      if (!(isDemo && !session)) {
        await supabase.from('notificacion').update({ leida_en: ahora }).eq('id', id);
      }
      return { id, ahora };
    },
    onMutate: async (id: string) => {
      const ahora = new Date().toISOString();
      queryClient.setQueryData<NotificacionItem[]>(queryKey, (prev) =>
        (prev || []).map((n) => (n.id === id ? { ...n, leida_en: n.leida_en || ahora } : n))
      );
    },
  });

  const marcarTodasLeidasMutation = useMutation({
    mutationFn: async () => {
      const ahora = new Date().toISOString();
      if (!(isDemo && !session)) {
        await supabase.from('notificacion').update({ leida_en: ahora }).is('leida_en', null);
      }
      return ahora;
    },
    onMutate: async () => {
      const ahora = new Date().toISOString();
      queryClient.setQueryData<NotificacionItem[]>(queryKey, (prev) =>
        (prev || []).map((n) => ({ ...n, leida_en: n.leida_en || ahora }))
      );
    },
  });

  const marcarLeida = useCallback(
    (id: string) => {
      marcarLeidaMutation.mutate(id);
    },
    [marcarLeidaMutation]
  );

  const marcarTodasLeidas = useCallback(() => {
    marcarTodasLeidasMutation.mutate();
  }, [marcarTodasLeidasMutation]);

  const noLeidasCount = notificaciones.filter((n) => !n.leida_en).length;

  return {
    notificaciones,
    noLeidasCount,
    isLoading,
    marcarLeida,
    marcarTodasLeidas,
    refetch,
  };
}
