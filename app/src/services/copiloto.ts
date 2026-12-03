import { supabase } from '../lib/supabase';

export interface MensajeHistorial {
  rol: 'user' | 'assistant';
  texto: string;
}

export interface PreguntarCopilotoParams {
  pregunta: string;
  proyectoId?: string | null;
  historial?: MensajeHistorial[];
}

export interface CopilotoExitoResponse {
  error: false;
  respuesta: string;
  datos_al?: string;
  proyectos_consultados?: string[];
  consulta_id: string | null;
  modo?: 'normal' | 'prueba';
}

export interface CopilotoErrorResponse {
  error: true;
  respuesta: string;
}

export type CopilotoResult = CopilotoExitoResponse | CopilotoErrorResponse;

const TIMEOUT_MS = 60000;

export async function preguntarCopiloto({
  pregunta,
  proyectoId = null,
  historial = [],
}: PreguntarCopilotoParams): Promise<CopilotoResult> {
  const copilotoUrl = import.meta.env.VITE_COPILOTO_URL;
  if (!copilotoUrl || typeof copilotoUrl !== 'string' || !copilotoUrl.trim()) {
    return {
      error: true,
      respuesta: 'LAIKA no está configurada',
    };
  }

  // 1. Verificar sesión con Supabase Auth
  let { data: sessionData } = await supabase.auth.getSession();
  let token =
    sessionData?.session?.access_token ||
    (typeof window !== 'undefined' && (window as any).__MOCK_ACCESS_TOKEN__);

  // Solo en desarrollo local/demo (nunca en producción), intentar conectar con credencial de prueba
  if (!token && !import.meta.env.PROD) {
    try {
      const { data: autoLogin } = await supabase.auth.signInWithPassword({
        email: 'admin@prontopaga.com',
        password: 'ProntoPaga2026!',
      });
      token = autoLogin?.session?.access_token;
    } catch {
      // continuar a validación
    }
  }

  if (!token) {
    return {
      error: true,
      respuesta: 'Inicia sesión para consultar a LAIKA',
    };
  }

  // Máximo 1000 caracteres para la pregunta
  const preguntaPayload = pregunta.slice(0, 1000);
  // Últimos 6 mensajes del historial, sin incluir la pregunta actual
  const historialPayload = (historial || []).slice(-6);

  const bodyPayload = JSON.stringify({
    pregunta: preguntaPayload,
    proyecto_id: proyectoId || null,
    historial: historialPayload,
  });

  const doFetch = async (authToken: string): Promise<Response> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      return await fetch(copilotoUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: bodyPayload,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }
  };

  try {
    let response: Response;
    try {
      response = await doFetch(token);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return {
          error: true,
          respuesta: 'LAIKA tardó demasiado en responder. Intenta de nuevo.',
        };
      }
      return {
        error: true,
        respuesta: err?.message || 'Error de conexión con LAIKA.',
      };
    }

    // 2. Si 401, reintentar una sola vez con refreshSession()
    if (response.status === 401) {
      try {
        const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
        const nuevoToken = refreshData?.session?.access_token;

        if (refreshError || !nuevoToken) {
          const raw401 = await response.text().catch(() => '');
          let msg401 = 'Sesión expirada. Inicia sesión nuevamente.';
          try {
            const errBody = raw401 ? JSON.parse(raw401) : null;
            if (errBody && typeof errBody.respuesta === 'string' && errBody.respuesta.trim()) {
              msg401 = errBody.respuesta;
            }
          } catch {
            // mantener mensaje por defecto
          }
          return {
            error: true,
            respuesta: msg401,
          };
        }

        // Reintento único
        token = nuevoToken;
        response = await doFetch(token);
      } catch (refreshErr: any) {
        if (refreshErr?.name === 'AbortError') {
          return {
            error: true,
            respuesta: 'LAIKA tardó demasiado en responder. Intenta de nuevo.',
          };
        }
        return {
          error: true,
          respuesta: 'No fue posible renovar la sesión de LAIKA.',
        };
      }
    }

    // 3. Manejo de respuesta
    if (response.ok) {
      const data = await response.json();
      return {
        error: false,
        respuesta: data.respuesta || '',
        datos_al: data.datos_al || '',
        proyectos_consultados: data.proyectos_consultados || [],
        consulta_id: data.consulta_id || null,
        modo: data.modo || 'normal',
      };
    }

    // Errores 400 / 401 / 403 / 502 / etc.
    const rawError = await response.text().catch(() => '');
    let errorTexto = 'Error al comunicarse con LAIKA.';

    if (rawError.trim()) {
      try {
        const errorJson = JSON.parse(rawError);
        if (errorJson && typeof errorJson.respuesta === 'string' && errorJson.respuesta.trim()) {
          errorTexto = errorJson.respuesta;
        } else if (errorJson && typeof errorJson.message === 'string' && errorJson.message.trim()) {
          errorTexto = `LAIKA recibió un error del servicio (${response.status}): ${errorJson.message}`;
        }
      } catch {
        const esHtml = /<!doctype|<html/i.test(rawError);
        if (esHtml || response.status >= 502) {
          errorTexto = `LAIKA no pudo responder porque el servicio n8n devolvió HTTP ${response.status} (puerta de enlace caída o saturada). Revisa la ejecución en n8n o intenta nuevamente en un minuto.`;
        } else {
          errorTexto = rawError.trim().slice(0, 280);
        }
      }
    } else if (response.status >= 502) {
      errorTexto = `LAIKA no pudo responder porque el servicio n8n devolvió HTTP ${response.status}. Intenta nuevamente en un minuto.`;
    }

    return {
      error: true,
      respuesta: errorTexto,
    };
  } catch (outerErr: any) {
    if (outerErr?.name === 'AbortError') {
      return {
        error: true,
        respuesta: 'LAIKA tardó demasiado en responder. Intenta de nuevo.',
      };
    }
    return {
      error: true,
      respuesta: outerErr?.message || 'Error inesperado al contactar a LAIKA.',
    };
  }
}
