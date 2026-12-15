import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { HttpError } from '../http.js';
import { enforce } from '../security/rateLimit.js';
import {
  getDummyHash, hashPassword, randomToken, sha256, validatePasswordStrength, verifyPassword,
} from '../security/crypto.js';
import { clearSessionCookie, createSession, requireAuth } from '../security/session.js';

const emailSchema = z.string().trim().toLowerCase().email('Informe um e-mail válido.').max(254);
const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Informe a senha.').max(200),
});
const RESET_TTL_MINUTES = 60;

export function authRoutes(ctx: AppContext): Router {
  const r = Router();

  r.post('/login', async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    // IP: bloqueia após muitas FALHAS; conta: limita tentativas por e-mail (zera após sucesso).
    const ipKey = `ip:${req.ip}`;
    const ipWait = ctx.limiters.loginIp.peek(ipKey);
    if (ipWait > 0) throw new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.', undefined, { retryAfter: ipWait });
    enforce(ctx.limiters.loginAccount, `acct:${email}`);

    const { rows } = await ctx.db.query<{ id: string; password_hash: string }>(
      `SELECT p.id, c.password_hash
         FROM profiles p JOIN auth_credentials c ON c.profile_id = p.id
        WHERE lower(p.email) = $1 AND p.is_active`,
      [email],
    );
    const user = rows[0];
    const ok = await verifyPassword(password, user?.password_hash ?? (await getDummyHash()));
    if (!user || !ok) {
      ctx.limiters.loginIp.consume(ipKey);
      throw new HttpError(401, 'E-mail ou senha incorretos.');
    }

    ctx.limiters.loginAccount.reset(`acct:${email}`);
    // Limpa sessões expiradas do usuário (manutenção barata).
    await ctx.db.query('DELETE FROM auth_sessions WHERE profile_id = $1 AND expires_at <= now()', [user.id]);
    await createSession(ctx, res, req, user.id);
    res.json({ ok: true });
  });

  r.post('/logout', async (req, res) => {
    // Logout aceita sessão ausente (idempotente), mas exige CSRF quando há sessão.
    if (req.auth) {
      requireAuth(req, res, () => undefined);
      await ctx.db.query('DELETE FROM auth_sessions WHERE id = $1', [req.auth.sessionId]);
    }
    clearSessionCookie(ctx, res);
    res.json({ ok: true });
  });

  r.post('/forgot-password', async (req, res) => {
    const { email } = z.object({ email: emailSchema }).parse(req.body);
    enforce(ctx.limiters.forgot, `ip:${req.ip}`);
    enforce(ctx.limiters.forgot, `acct:${email}`);

    const { rows } = await ctx.db.query<{ id: string; full_name: string; email: string }>(
      'SELECT id, full_name, email FROM profiles WHERE lower(email) = $1 AND is_active',
      [email],
    );
    const user = rows[0];
    if (user) {
      const token = randomToken(32);
      await ctx.db.tx(async (tx) => {
        await tx.query('UPDATE password_reset_tokens SET used_at = now() WHERE profile_id = $1 AND used_at IS NULL', [user.id]);
        await tx.query(
          `INSERT INTO password_reset_tokens (profile_id, token_hash, expires_at)
           VALUES ($1, $2, now() + make_interval(mins => $3))`,
          [user.id, sha256(token), RESET_TTL_MINUTES],
        );
      });
      const link = `${ctx.config.appUrl}/admin/redefinir-senha?token=${encodeURIComponent(token)}`;
      try {
        await ctx.mailer.send({
          to: user.email,
          subject: 'Redefinição de senha — Painel do corretor',
          text: `Olá, ${user.full_name}.\n\nRecebemos um pedido para redefinir a senha do painel.\n`
            + `Para criar uma nova senha, acesse o link abaixo (válido por ${RESET_TTL_MINUTES} minutos):\n\n${link}\n\n`
            + 'Se você não fez este pedido, ignore este e-mail. Sua senha atual continua válida.',
        });
      } catch (err) {
        console.error('[auth] falha ao enviar e-mail de recuperação:', (err as Error).message);
      }
    }
    // Resposta idêntica exista ou não o e-mail (evita enumeração de contas).
    res.json({ ok: true, message: 'Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.' });
  });

  r.post('/reset-password', async (req, res) => {
    const body = z.object({
      token: z.string().min(20).max(100),
      password: z.string().max(200),
    }).parse(req.body);
    enforce(ctx.limiters.reset, `ip:${req.ip}`);
    const weak = validatePasswordStrength(body.password);
    if (weak) throw new HttpError(422, weak, { password: weak });

    const hash = await hashPassword(body.password);
    const updated = await ctx.db.tx(async (tx) => {
      const { rows } = await tx.query<{ id: string; profile_id: string }>(
        `UPDATE password_reset_tokens SET used_at = now()
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
          RETURNING id, profile_id`,
        [sha256(body.token)],
      );
      const t = rows[0];
      if (!t) return false;
      await tx.query(
        `UPDATE auth_credentials SET password_hash = $2, password_updated_at = now() WHERE profile_id = $1`,
        [t.profile_id, hash],
      );
      // Encerra todas as sessões existentes do usuário.
      await tx.query('DELETE FROM auth_sessions WHERE profile_id = $1', [t.profile_id]);
      return true;
    });
    if (!updated) throw new HttpError(400, 'Link inválido ou expirado. Solicite uma nova recuperação de senha.');
    res.json({ ok: true });
  });

  return r;
}
