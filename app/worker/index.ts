import { createRemoteJWKSet, jwtVerify } from 'jose';

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: AssetsBinding;
  CF_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  N8N_SYNC_GESTOR_WEBHOOK_URL?: string;
  SYNC_SECRET?: string;
}

const DEFAULT_SUPABASE_URL = 'https://vagczftkcjoaikuvirco.supabase.co';
const CORPORATE_EMAIL_RE = /^[^@\s]+@prontopaga\.com$/i;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function extractAccessJwt(request: Request): string | null {
  const headerToken = request.headers.get('Cf-Access-Jwt-Assertion')?.trim();
  if (headerToken) return headerToken;

  const cookieHeader = request.headers.get('Cookie') || '';
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith('CF_Authorization=')) {
      const value = trimmed.slice('CF_Authorization='.length).trim();
      if (value) return value;
    }
  }
  return null;
}

function normalizeTeamDomain(raw: string): string {
  return raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

function nombreDesdeEmail(email: string): string {
  const local = email.split('@')[0] || 'Usuario';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join(' ');
}

async function generateMagicLink(
  supabaseUrl: string,
  serviceRoleKey: string,
  email: string
): Promise<Response> {
  return fetch(`${supabaseUrl}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'magiclink',
      email,
    }),
  });
}

async function handleApiSession(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405);
  }

  const missing: string[] = [];
  if (!env.CF_TEAM_DOMAIN?.trim()) missing.push('CF_TEAM_DOMAIN');
  if (!env.CF_ACCESS_AUD?.trim()) missing.push('CF_ACCESS_AUD');
  if (!env.SUPABASE_SERVICE_ROLE_KEY?.trim()) missing.push('SUPABASE_SERVICE_ROLE_KEY');

  if (missing.length > 0) {
    return jsonResponse(
      {
        error: 'sso_not_configured',
        message: 'Faltan variables de SSO en Cloudflare Worker',
        missing,
      },
      503
    );
  }

  const assertion = extractAccessJwt(request);
  if (!assertion) {
    return jsonResponse({ error: 'missing_access_jwt' }, 401);
  }

  try {
    // 1. Verificar firma criptográfica de Cloudflare Access (JWKS + AUD)
    const teamDomain = normalizeTeamDomain(env.CF_TEAM_DOMAIN!);
    const jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    const { payload } = await jwtVerify(assertion, jwks, {
      audience: env.CF_ACCESS_AUD!.trim(),
    });

    const email = String(payload.email || '').trim().toLowerCase();
    if (!email || !CORPORATE_EMAIL_RE.test(email)) {
      return jsonResponse(
        { error: 'forbidden_domain', message: 'Solo se permiten cuentas corporativas @prontopaga.com' },
        403
      );
    }

    const nombreFallback =
      (typeof payload.name === 'string' && payload.name.trim()) || nombreDesdeEmail(email);

    // 2. Emitir sesión oficial ES256 de Supabase Auth vía Admin generate_link + verify
    //    Si el usuario ingresa por primera vez y no existe en auth.users, lo crea confirmado antes de reintentar.
    const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
    const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY!.trim();

    let linkRes = await generateMagicLink(supabaseUrl, serviceRoleKey, email);

    if (!linkRes.ok) {
      await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          email_confirm: true,
          user_metadata: { nombre: nombreFallback },
        }),
      });
      linkRes = await generateMagicLink(supabaseUrl, serviceRoleKey, email);
    }

    if (!linkRes.ok) {
      const detail = await linkRes.text();
      return jsonResponse(
        { error: 'supabase_generate_link_failed', status: linkRes.status, detail: detail.slice(0, 200) },
        502
      );
    }

    const linkData = (await linkRes.json()) as {
      hashed_token?: string;
      properties?: { hashed_token?: string };
    };
    const tokenHash = linkData.hashed_token || linkData.properties?.hashed_token;

    if (!tokenHash) {
      return jsonResponse({ error: 'missing_hashed_token' }, 502);
    }

    const verifyRes = await fetch(`${supabaseUrl}/auth/v1/verify`, {
      method: 'POST',
      headers: {
        apikey: serviceRoleKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'magiclink',
        token_hash: tokenHash,
      }),
    });

    if (!verifyRes.ok) {
      const detail = await verifyRes.text();
      return jsonResponse(
        { error: 'supabase_verify_failed', status: verifyRes.status, detail: detail.slice(0, 200) },
        502
      );
    }

    const sessionData = (await verifyRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      expires_in?: number;
    };

    if (!sessionData.access_token || !sessionData.refresh_token) {
      return jsonResponse({ error: 'incomplete_supabase_session' }, 502);
    }

    // 3. Resolver perfil real desde usuario_rol (server-side, case-insensitive) para evitar cualquier fallback indebido
    let perfil: { email: string; nombre: string; rol: string; area?: string } = {
      email,
      nombre: nombreFallback,
      rol: 'Sin perfil',
    };

    try {
      const rolRes = await fetch(
        `${supabaseUrl}/rest/v1/usuario_rol?select=email,nombre,rol,area,activo&email=ilike.${encodeURIComponent(email)}&activo=eq.true&limit=1`,
        {
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
          },
        }
      );
      if (rolRes.ok) {
        const rows = (await rolRes.json()) as Array<{
          email: string;
          nombre?: string | null;
          rol: string;
          area?: string | null;
        }>;
        if (rows.length > 0 && rows[0]?.rol) {
          perfil = {
            email: rows[0].email.toLowerCase(),
            nombre: rows[0].nombre?.trim() || nombreFallback,
            rol: rows[0].rol,
            area: rows[0].area || undefined,
          };
        }
      }
    } catch {
      // Si falla la consulta auxiliar, el cliente igual consulta usuario_rol bajo RLS (y queda en 'Sin perfil' si no existe)
    }

    return jsonResponse({
      access_token: sessionData.access_token,
      refresh_token: sessionData.refresh_token,
      expires_at: sessionData.expires_at ?? Math.floor(Date.now() / 1000) + (sessionData.expires_in ?? 3600),
      email,
      perfil,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error verificando sesión de Cloudflare Access';
    return jsonResponse({ error: 'access_verification_failed', message }, 401);
  }
}

async function resolverEmailAutenticado(request: Request, env: WorkerEnv): Promise<string | null> {
  // 1. Intentar por Cloudflare Access JWT
  const assertion = extractAccessJwt(request);
  if (assertion && env.CF_TEAM_DOMAIN?.trim() && env.CF_ACCESS_AUD?.trim()) {
    try {
      const teamDomain = normalizeTeamDomain(env.CF_TEAM_DOMAIN);
      const jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
      const { payload } = await jwtVerify(assertion, jwks, {
        audience: env.CF_ACCESS_AUD.trim(),
      });
      const email = String(payload.email || '').trim().toLowerCase();
      if (email && CORPORATE_EMAIL_RE.test(email)) return email;
    } catch {
      // continuar con Bearer JWT de Supabase
    }
  }

  // 2. Fallback: Bearer JWT de Supabase Auth
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ') && env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    const token = authHeader.slice(7).trim();
    const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
    try {
      const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY.trim(),
          Authorization: `Bearer ${token}`,
        },
      });
      if (userRes.ok) {
        const userData = (await userRes.json()) as { email?: string };
        const email = String(userData.email || '').trim().toLowerCase();
        if (email && CORPORATE_EMAIL_RE.test(email)) return email;
      }
    } catch {
      // ignore
    }
  }

  return null;
}

async function handleApiSyncGestor(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405);
  }

  if (!env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return jsonResponse({ error: 'missing_service_role', message: 'Falta SUPABASE_SERVICE_ROLE_KEY en el Worker.' }, 503);
  }

  const email = await resolverEmailAutenticado(request, env);
  if (!email) {
    return jsonResponse({ error: 'unauthorized', message: 'Debes iniciar sesión como Admin para sincronizar.' }, 401);
  }

  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY.trim();

  // Verificar que el usuario sea Admin activo en usuario_rol
  const rolRes = await fetch(
    `${supabaseUrl}/rest/v1/usuario_rol?select=rol,activo&email=ilike.${encodeURIComponent(email)}&activo=eq.true&limit=1`,
    {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
    }
  );

  if (!rolRes.ok) {
    return jsonResponse({ error: 'role_check_failed', message: 'No se pudo verificar tu rol de administrador.' }, 502);
  }

  const rows = (await rolRes.json()) as Array<{ rol?: string; activo?: boolean }>;
  if (!rows.length || rows[0]?.rol !== 'Admin') {
    return jsonResponse({ error: 'forbidden', message: 'Solo un administrador puede iniciar la sincronización manual.' }, 403);
  }

  // Resolver URL del webhook de n8n (prioridad: override en parametro.webhook_sync_gestor -> variable N8N_SYNC_GESTOR_WEBHOOK_URL)
  let webhookUrl = '';
  try {
    const paramRes = await fetch(
      `${supabaseUrl}/rest/v1/parametro?select=valor&clave=eq.webhook_sync_gestor&limit=1`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      }
    );
    if (paramRes.ok) {
      const paramRows = (await paramRes.json()) as Array<{ valor?: unknown }>;
      const rawVal = paramRows[0]?.valor;
      if (typeof rawVal === 'string' && rawVal.trim()) {
        webhookUrl = rawVal.trim();
      }
    }
  } catch {
    // continuar con variable del Worker
  }

  if (!webhookUrl) {
    webhookUrl = (env.N8N_SYNC_GESTOR_WEBHOOK_URL || '').trim();
  }

  if (!webhookUrl || !/^https?:\/\//i.test(webhookUrl)) {
    return jsonResponse(
      {
        error: 'missing_webhook_url',
        message: 'Configura la URL del Webhook de n8n para WWP Gestor en Administración → Fuentes (o variable N8N_SYNC_GESTOR_WEBHOOK_URL).',
      },
      400
    );
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (env.SYNC_SECRET?.trim()) {
      headers['x-sync-secret'] = env.SYNC_SECRET.trim();
    }

    const n8nRes = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        origen: 'comando-estelar-admin',
        fuente: 'gestor_wwp',
        disparado_por: email,
        timestamp: new Date().toISOString(),
      }),
    });

    const bodyText = await n8nRes.text();
    let parsed: unknown = bodyText.slice(0, 400);
    try {
      parsed = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      // mantener texto
    }

    if (!n8nRes.ok) {
      return jsonResponse(
        {
          error: 'n8n_webhook_failed',
          status: n8nRes.status,
          message: `n8n respondió HTTP ${n8nRes.status} al iniciar la sincronización.`,
          detail: parsed,
        },
        502
      );
    }

    return jsonResponse({
      ok: true,
      disparado_por: email,
      status: n8nRes.status,
      resultado: parsed,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error de red contactando a n8n';
    return jsonResponse({ error: 'n8n_network_error', message }, 502);
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/session') {
      return handleApiSession(request, env);
    }
    if (url.pathname === '/api/sync-gestor') {
      return handleApiSyncGestor(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
