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

    // 2. Emitir sesión oficial ES256 de Supabase Auth vía Admin generate_link + verify
    //    (crea el usuario en auth.users automáticamente si es su primer ingreso)
    const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
    const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY!.trim();

    const linkRes = await fetch(`${supabaseUrl}/auth/v1/admin/generate_link`, {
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

    return jsonResponse({
      access_token: sessionData.access_token,
      refresh_token: sessionData.refresh_token,
      expires_at: sessionData.expires_at ?? Math.floor(Date.now() / 1000) + (sessionData.expires_in ?? 3600),
      email,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error verificando sesión de Cloudflare Access';
    return jsonResponse({ error: 'access_verification_failed', message }, 401);
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/session') {
      return handleApiSession(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
