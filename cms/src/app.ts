import express, { type Request, type Response } from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AppContext } from './context.js';
import { errorHandler } from './http.js';
import { authRoutes } from './routes/auth.js';
import { mediaRoutes } from './routes/media.js';
import { propertyRoutes } from './routes/properties.js';
import { settingsRoutes } from './routes/settings.js';
import { loadSession, requireAuth, sameOriginGuard } from './security/session.js';

export const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

/** Rotas do painel que exigem login (o HTML só é entregue com sessão válida). */
const PROTECTED_PAGES = [
  '/admin',
  '/admin/imoveis',
  '/admin/imoveis/novo',
  '/admin/imoveis/:id/editar',
  '/admin/imoveis/:id/visualizar',
  '/admin/lancamentos',
  '/admin/configuracoes',
];

export function createApp(ctx: AppContext): express.Express {
  const app = express();
  app.disable('x-powered-by');
  if (ctx.config.trustProxy) app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", 'https://viacep.com.br'],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        ...(ctx.config.cookieSecure ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    crossOriginEmbedderPolicy: false,
    hsts: ctx.config.cookieSecure,
    referrerPolicy: { policy: 'same-origin' },
  }));

  app.get('/healthz', async (_req, res) => {
    await ctx.db.query('SELECT 1');
    res.json({ ok: true });
  });

  app.use(express.json({ limit: '256kb' }));
  app.use(loadSession(ctx));

  // ---------------------------------------------------------------- API
  const api = express.Router();
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  api.use(sameOriginGuard(ctx));
  api.use('/auth', authRoutes(ctx));
  api.use('/admin', requireAuth, propertyRoutes(ctx), settingsRoutes(ctx));
  api.use((_req, res) => { res.status(404).json({ error: 'Rota não encontrada.' }); });
  app.use('/api', api);

  app.use('/media', mediaRoutes(ctx));

  // ---------------------------------------------------------------- páginas do painel
  const page = (file: string) => (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(PUBLIC_DIR, 'admin', file));
  };
  app.get('/admin/login', (req, res, next) => (req.auth ? res.redirect(303, '/admin') : next()), page('login.html'));
  app.get('/admin/recuperar-senha', page('recuperar-senha.html'));
  app.get('/admin/redefinir-senha', page('redefinir-senha.html'));
  app.get(PROTECTED_PAGES, (req, res, next) => {
    if (!req.auth) {
      res.redirect(303, '/admin/login');
      return;
    }
    next();
  }, page('app.html'));

  app.use('/admin/assets', express.static(path.join(PUBLIC_DIR, 'admin', 'assets'), {
    maxAge: ctx.config.env === 'production' ? '1h' : 0,
    index: false,
  }));

  app.get('/', (_req, res) => res.redirect(302, '/admin'));
  app.use((_req, res) => { res.status(404).type('text/plain').send('Página não encontrada.'); });
  app.use(errorHandler);
  return app;
}
