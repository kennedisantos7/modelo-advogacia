import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { HttpError } from '../http.js';

/**
 * Entrega de imagens.
 * - Mídia de imóvel PUBLICADO: pública (cacheável) — será usada pelo site na Fase 02.
 * - Mídia de rascunho/despublicado/arquivado: somente para usuários autenticados com acesso ao imóvel.
 */
export function mediaRoutes(ctx: AppContext): Router {
  const r = Router();

  r.get('/broker-photo', async (_req, res) => {
    const { rows } = await ctx.db.query<{ broker_photo_path: string | null }>('SELECT broker_photo_path FROM site_settings WHERE id = 1');
    const p = rows[0]?.broker_photo_path;
    if (!p) throw new HttpError(404, 'Foto não cadastrada.');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('image/webp').sendFile(ctx.storage.resolve(p));
  });

  r.get('/:id/:variant', async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    const variant = req.params.variant === 'thumb' ? 'thumb' : req.params.variant === 'full' ? 'full' : null;
    if (!id.success || !variant) throw new HttpError(404, 'Mídia não encontrada.');

    const { rows } = await ctx.db.query<{ storage_path: string; thumb_path: string | null; publication_status: string; owner_id: string | null }>(
      `SELECT m.storage_path, m.thumb_path, p.publication_status, p.owner_id
         FROM property_media m JOIN properties p ON p.id = m.property_id WHERE m.id = $1`, [id.data]);
    const m = rows[0];
    if (!m) throw new HttpError(404, 'Mídia não encontrada.');

    const isPublic = m.publication_status === 'published';
    if (!isPublic) {
      const user = req.auth?.user;
      if (!user || (user.role !== 'admin' && m.owner_id !== user.id)) throw new HttpError(404, 'Mídia não encontrada.');
    }
    const file = variant === 'thumb' && m.thumb_path ? m.thumb_path : m.storage_path;
    res.setHeader('Cache-Control', isPublic ? 'public, max-age=86400' : 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type('image/webp').sendFile(ctx.storage.resolve(file), (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: 'Arquivo não encontrado.' });
    });
  });

  return r;
}
