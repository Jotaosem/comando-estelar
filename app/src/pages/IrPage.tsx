import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthProvider';
import { obtenerProyectosSeed } from '../lib/proyectosData';
import { Compass, AlertCircle, ArrowLeft } from 'lucide-react';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const IrPage: React.FC = () => {
  const { fuente, id } = useParams<{ fuente: string; id: string }>();
  const { isDemo, session } = useAuth();
  const navigate = useNavigate();
  const [buscando, setBuscando] = useState(true);

  useEffect(() => {
    let activo = true;

    async function resolverRuta() {
      if (!fuente || !id) {
        if (activo) setBuscando(false);
        return;
      }

      const idLimpio = decodeURIComponent(id).trim();

      // 1. En modo demo/E2E sin sesión real, resolver contra catálogo seed local
      if (isDemo && !session) {
        const localProyectos = obtenerProyectosSeed();
        const localMatch = localProyectos.find(
          (p) =>
            p.id === idLimpio ||
            p.notion_id === idLimpio ||
            p.codigo_visible?.toLowerCase() === idLimpio.toLowerCase() ||
            p.callsign?.toLowerCase() === idLimpio.toLowerCase()
        );

        if (localMatch && activo) {
          navigate(`/proyectos/${localMatch.id}`, { replace: true });
          return;
        }
        if (activo) setBuscando(false);
        return;
      }

      // 2. Resolver contra Supabase respetando RLS del usuario (funciona para cualquier perfil, no solo Admin)
      try {
        const fetchRemote = async (): Promise<string | null> => {
          // 2a. Buscar por código visible (ej. INN-TD-LEG2-0050) — permitido por RLS proyecto_visible()
          const { data: proyPorCodigo } = await supabase
            .from('proyecto')
            .select('id')
            .ilike('codigo_visible', idLimpio)
            .maybeSingle();

          if (proyPorCodigo && (proyPorCodigo as { id: string }).id) {
            return (proyPorCodigo as { id: string }).id;
          }

          // 2b. Buscar en proyecto_fuente por id_origen o codigo_origen (RLS proyecto_visible, sin leer tabla fuente)
          const { data: vinculoPorId } = await supabase
            .from('proyecto_fuente')
            .select('proyecto_id')
            .eq('id_origen', idLimpio)
            .maybeSingle();

          if (vinculoPorId && (vinculoPorId as { proyecto_id: string }).proyecto_id) {
            return (vinculoPorId as { proyecto_id: string }).proyecto_id;
          }

          const { data: vinculoPorCodigo } = await supabase
            .from('proyecto_fuente')
            .select('proyecto_id')
            .ilike('codigo_origen', idLimpio)
            .maybeSingle();

          if (vinculoPorCodigo && (vinculoPorCodigo as { proyecto_id: string }).proyecto_id) {
            return (vinculoPorCodigo as { proyecto_id: string }).proyecto_id;
          }

          // 2c. Si ya venía un UUID directo de proyecto en Comando Estelar
          if (UUID_RE.test(idLimpio)) {
            const { data: proyPorUuid } = await supabase
              .from('proyecto')
              .select('id')
              .eq('id', idLimpio)
              .maybeSingle();

            if (proyPorUuid && (proyPorUuid as { id: string }).id) {
              return (proyPorUuid as { id: string }).id;
            }
          }

          return null;
        };

        const remoteId = await Promise.race([
          fetchRemote(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
        ]);

        if (remoteId && activo) {
          navigate(`/proyectos/${remoteId}`, { replace: true });
          return;
        }

        if (activo) {
          setBuscando(false);
        }
      } catch (err) {
        console.warn('Error resolviendo deep link remoto:', err);
        if (activo) {
          setBuscando(false);
        }
      }
    }

    resolverRuta();

    return () => {
      activo = false;
    };
  }, [fuente, id, isDemo, session, navigate]);

  if (buscando) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Compass className="w-8 h-8 text-terracotta animate-spin" />
        <p className="text-sm font-mono text-muted-foreground">
          Localizando proyecto en órbita ({fuente} / {id})...
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto my-20 p-8 rounded-3xl bg-card border border-border shadow-panel text-center space-y-5">
      <div className="w-14 h-14 rounded-2xl bg-health-amber-soft border border-health-amber/30 flex items-center justify-center mx-auto text-health-amber">
        <AlertCircle className="w-7 h-7" />
      </div>

      <div className="space-y-2">
        <h1 className="text-lg font-bold text-foreground">Proyecto no encontrado</h1>
        <p className="text-xs text-muted-foreground leading-relaxed">
          No se encontró ningún proyecto disponible para la fuente <span className="font-mono text-terracotta">{fuente}</span> con identificador{' '}
          <span className="font-mono text-terracotta">{id}</span>, o no está asignado a tu perfil.
        </p>
      </div>

      <Link
        to="/"
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-terracotta hover:opacity-90 text-white text-xs font-mono font-bold transition-all shadow-cta"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Volver a Comando Estelar</span>
      </Link>
    </div>
  );
};
