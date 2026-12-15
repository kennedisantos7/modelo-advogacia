import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { HttpError } from '../http.js';
import { enforce } from '../security/rateLimit.js';
import { requireRole } from '../security/session.js';
import { cleanText } from '../validation/text.js';

const opt = (max: number) => z.preprocess(
  (v) => (typeof v === 'string' ? cleanText(v) || null : v === undefined ? null : v),
  z.string().max(max, `Máximo de ${max} caracteres.`).nullable(),
);

export const settingsSchema = z.object({
  broker_name: z.preprocess((v) => (typeof v === 'string' ? cleanText(v) : v), z.string().min(2, 'Informe o nome profissional.').max(120)),
  broker_creci: opt(40),
  contact_email: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toLowerCase() || null : v ?? null),
    z.string().email('E-mail inválido.').max(254).nullable(),
  ),
  contact_phone: opt(30),
  whatsapp_number: z.preprocess(
    (v) => (typeof v === 'string' ? v.replace(/\D/g, '') || null : v ?? null),
    z.string().regex(/^\d{10,15}$/, 'Informe DDI + DDD + número (ex.: 5544999999999).').nullable(),
  ),
  instagram_url: z.preprocess(
    (v) => {
      if (typeof v !== 'string') return v ?? null;
      const t = v.trim();
      if (!t) return null;
      if (/^@?[A-Za-z0-9._]{1,30}$/.test(t)) return `https://www.instagram.com/${t.replace(/^@/, '')}/`;
      return t;
    },
    z.string().max(200).regex(/^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?$/, 'Use o @usuário ou o link do perfil do Instagram.').nullable(),
  ),
  default_city: opt(100),
  default_state: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toUpperCase() || null : v ?? null),
    z.string().regex(/^[A-Z]{2}$/, 'Use a sigla do estado (ex.: PR).').nullable(),
  ),
  office_address: opt(300),
}).strict();

const profileSchema = z.object({
  full_name: z.preprocess((v) => (typeof v === 'string' ? cleanText(v) : v), z.string().min(2, 'Informe seu nome.').max(120)),
  phone: opt(30),
  creci: opt(40),
}).strict();

function settingsDto(row: Record<string, unknown>) {
  const { broker_photo_path, updated_at, ...rest } = row;
  return {
    ...rest,
    broker_photo_url: broker_photo_path ? `/media/broker-photo?v=${encodeURIComponent(new Date(updated_at as string).getTime())}` : null,
    updated_at: updated_at ? new Date(updated_at as string).toISOString() : null,
  };
}

export function settingsRoutes(ctx: AppContext): Router {
  const r = Router();
  const { db, storage } = ctx;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: ctx.config.maxUploadMb * 1024 * 1024, files: 1 },
  });

  r.get('/me', (req, res) => {
    const a = req.auth!;
    res.json({ user: a.user, csrf_token: a.csrfToken, public_site_url: ctx.config.publicSiteUrl, max_upload_mb: ctx.config.maxUploadMb, max_photos: ctx.config.maxPhotosPerProperty });
  });

  r.get('/profile', async (req, res) => {
    const { rows } = await db.query('SELECT id, full_name, email, phone, role, creci, avatar_url, created_at FROM profiles WHERE id = $1', [req.auth!.user.id]);
    res.json(rows[0]);
  });

  // O próprio usuário altera apenas nome, telefone e CRECI. Papel (role), e-mail de login
  // e status nunca são alteráveis por esta API.
  r.put('/profile', async (req, res) => {
    const body = profileSchema.parse(req.body);
    const { rows } = await db.query(
      'UPDATE profiles SET full_name = $2, phone = $3, creci = $4 WHERE id = $1 RETURNING id, full_name, email, phone, role, creci',
      [req.auth!.user.id, body.full_name, body.phone, body.creci]);
    res.json(rows[0]);
  });

  r.get('/settings', async (_req, res) => {
    const { rows } = await db.query<Record<string, unknown>>('SELECT * FROM site_settings WHERE id = 1');
    if (!rows[0]) throw new HttpError(500, 'Configurações não inicializadas. Rode as migrations.');
    res.json(settingsDto(rows[0]));
  });

  r.put('/settings', requireRole('admin'), async (req, res) => {
    const s = settingsSchema.parse(req.body);
    const { rows } = await db.query<Record<string, unknown>>(
      `UPDATE site_settings SET broker_name = $1, broker_creci = $2, contact_email = $3, contact_phone = $4,
              whatsapp_number = $5, instagram_url = $6, default_city = $7, default_state = $8, office_address = $9,
              updated_by = $10
        WHERE id = 1 RETURNING *`,
      [s.broker_name, s.broker_creci, s.contact_email, s.contact_phone, s.whatsapp_number, s.instagram_url,
        s.default_city, s.default_state, s.office_address, req.auth!.user.id]);
    res.json(settingsDto(rows[0]!));
  });

  r.post('/settings/photo', requireRole('admin'), (req, _res, next) => {
    enforce(ctx.limiters.upload, `user:${req.auth!.user.id}`);
    next();
  }, upload.single('file'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Nenhum arquivo enviado.');
    const img = await storage.saveImage('settings', req.file.buffer);
    const { rows: old } = await db.query<{ broker_photo_path: string | null }>('SELECT broker_photo_path FROM site_settings WHERE id = 1');
    const { rows } = await db.query<Record<string, unknown>>(
      'UPDATE site_settings SET broker_photo_path = $1, updated_by = $2 WHERE id = 1 RETURNING *', [img.storagePath, req.auth!.user.id]);
    const prev = old[0]?.broker_photo_path;
    if (prev) await storage.remove(prev, prev.replace(/\.webp$/, '_thumb.webp'));
    res.json(settingsDto(rows[0]!));
  });

  r.delete('/settings/photo', requireRole('admin'), async (req, res) => {
    const { rows: old } = await db.query<{ broker_photo_path: string | null }>('SELECT broker_photo_path FROM site_settings WHERE id = 1');
    const { rows } = await db.query<Record<string, unknown>>(
      'UPDATE site_settings SET broker_photo_path = NULL, updated_by = $1 WHERE id = 1 RETURNING *', [req.auth!.user.id]);
    const prev = old[0]?.broker_photo_path;
    if (prev) await storage.remove(prev, prev.replace(/\.webp$/, '_thumb.webp'));
    res.json(settingsDto(rows[0]!));
  });

  return r;
}
