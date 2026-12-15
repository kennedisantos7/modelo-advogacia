import type { NextFunction, Request, Response } from 'express';
import type { AppContext, AuthUser } from '../context.js';
import { HttpError } from '../http.js';
import { randomToken, safeEqual, sha256 } from './crypto.js';

export const SESSION_COOKIE = 'cms_sid';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k || k in out) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function cookieAttrs(ctx: AppContext, maxAgeSeconds: number): string {
  return [
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    ctx.config.cookieSecure ? 'Secure' : '',
    `Max-Age=${maxAgeSeconds}`,
  ].filter(Boolean).join('; ');
}

export async function createSession(ctx: AppContext, res: Response, req: Request, profileId: string): Promise<void> {
  const token = randomToken(32);
  const csrf = randomToken(24);
  const ttl = ctx.config.sessionTtlHours * 3600;
  await ctx.db.query(
    `INSERT INTO auth_sessions (id, profile_id, csrf_token, ip, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))`,
    [sha256(token), profileId, csrf, req.ip ?? null, (req.get('user-agent') ?? '').slice(0, 300), ttl],
  );
  res.append('Set-Cookie', `${SESSION_COOKIE}=${token}; ${cookieAttrs(ctx, ttl)}`);
}

export function clearSessionCookie(ctx: AppContext, res: Response): void {
  res.append('Set-Cookie', `${SESSION_COOKIE}=; ${cookieAttrs(ctx, 0)}`);
}

/** Carrega a sessão (se houver) em req.auth. Não bloqueia — use requireAuth para isso. */
export function loadSession(ctx: AppContext) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token && token.length >= 20 && token.length <= 100) {
      const id = sha256(token);
      const { rows } = await ctx.db.query<AuthUser & { csrf_token: string; stale: boolean }>(
        `SELECT p.id, p.full_name, p.email, p.role, s.csrf_token,
                (s.last_seen_at < now() - interval '5 minutes') AS stale
           FROM auth_sessions s
           JOIN profiles p ON p.id = s.profile_id
          WHERE s.id = $1 AND s.expires_at > now() AND p.is_active`,
        [id],
      );
      const row = rows[0];
      if (row) {
        req.auth = {
          sessionId: id,
          csrfToken: row.csrf_token,
          user: { id: row.id, full_name: row.full_name, email: row.email, role: row.role },
        };
        if (row.stale) {
          await ctx.db.query('UPDATE auth_sessions SET last_seen_at = now() WHERE id = $1', [id]);
        }
      }
    }
    next();
  };
}

/** Exige sessão válida e, em métodos que alteram dados, o token CSRF da sessão. */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) throw new HttpError(401, 'Sessão expirada. Faça login novamente.');
  if (!SAFE_METHODS.has(req.method)) {
    const sent = req.get('x-csrf-token') ?? '';
    if (!sent || !safeEqual(sent, req.auth.csrfToken)) {
      throw new HttpError(403, 'Token de segurança inválido. Recarregue a página.');
    }
  }
  next();
}

export function requireRole(...roles: AuthUser['role'][]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth || !roles.includes(req.auth.user.role)) {
      throw new HttpError(403, 'Você não tem permissão para esta operação.');
    }
    next();
  };
}

/**
 * Bloqueia requisições de outra origem em métodos que alteram estado
 * (defesa em profundidade junto com SameSite=Strict e o token CSRF).
 */
export function sameOriginGuard(ctx: AppContext) {
  const allowed = new URL(ctx.config.appUrl).origin;
  return (req: Request, _res: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    if (origin) {
      if (origin !== allowed) throw new HttpError(403, 'Origem não autorizada.');
      return next();
    }
    const site = req.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'Origem não autorizada.');
    next();
  };
}
