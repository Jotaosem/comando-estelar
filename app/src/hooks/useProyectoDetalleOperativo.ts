import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthProvider';
import { obtenerDetalleOperativoProyecto } from '../lib/datos/supabaseFuente';

export function useProyectoDetalleOperativo(proyectoId?: string | null) {
  const { isDemo, session } = useAuth();

  return useQuery<{ tareas: any[]; historial: any[] }>({
    queryKey: ['proyecto-detalle-operativo', proyectoId, session?.user?.id],
    queryFn: async () => {
      if (!proyectoId) return { tareas: [], historial: [] };
      return obtenerDetalleOperativoProyecto(proyectoId);
    },
    enabled: Boolean(proyectoId) && !(isDemo && !session),
    staleTime: 1000 * 60 * 2,
  });
}
