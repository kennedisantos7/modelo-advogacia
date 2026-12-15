import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { HttpError } from '../http.js';
import { enforce } from '../security/rateLimit.js';
import {
  applyAction, createProperty, dashboard, deleteProperty, duplicateProperty, listProperties, loadProperty,
  logActivity, mediaUrls, uniqueSlug, updateProperty,
} from '../services/properties.js';
import {
  PROPERTY_ACTIONS, createPropertySchema, listQuerySchema, updatePropertySchema,
} from '../validation/property.js';
import { cleanText, slugify } from '../validation/text.js';

const idSchema = z.uuid('Identificador inválido.');

export function propertyRoutes(ctx: AppContext): Router {
  const r = Router();
  const { db, storage } = ctx;

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: ctx.config.maxUploadMb * 1024 * 1024, files: 1, fields: 5 },
    fileFilter: (_req, file, cb) => {
      // Primeira barreira (barata). A validação definitiva é feita pelos bytes do arquivo em MediaStorage.
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
        cb(new HttpError(415, 'Formato não suportado. Envie fotos JPEG, PNG ou WebP.'));
        return;
      }
      cb(null, true);
    },
  });

  // Limite geral para operações de escrita.
  r.use((req, _res, next) => {
    if (req.method !== 'GET' && req.auth) enforce(ctx.limiters.mutation, `user:${req.auth.user.id}`);
    next();
  });

  r.get('/dashboard', async (req, res) => {
    res.json(await dashboard(db, req.auth!.user));
  });

  r.get('/properties', async (req, res) => {
    const filters = listQuerySchema.parse(req.query);
    res.json(await listProperties(db, req.auth!.user, filters));
  });

  r.get('/properties/slug-suggestion', async (req, res) => {
    const q = z.object({
      title: z.string().max(200).default(''),
      city: z.string().max(100).default(''),
      exclude: idSchema.optional(),
    }).parse(req.query);
    const base = slugify(`${cleanText(q.title)} ${cleanText(q.city)}`);
    res.json({ slug: await uniqueSlug(db, base || 'imovel', q.exclude ?? null) });
  });

  r.get('/properties/:id', async (req, res) => {
    res.json(await loadProperty(db, req.auth!.user, idSchema.parse(req.params.id)));
  });

  r.post('/properties', async (req, res) => {
    const body = createPropertySchema.parse(req.body);
    const { id, existing } = await createProperty(db, req.auth!.user, body.data, body.creation_key);
    res.status(existing ? 200 : 201).json(await loadProperty(db, req.auth!.user, id));
  });

  r.put('/properties/:id', async (req, res) => {
    const id = idSchema.parse(req.params.id);
    const body = updatePropertySchema.parse(req.body);
    res.json(await updateProperty(db, req.auth!.user, id, body.data, body.version));
  });

  r.post('/properties/:id/actions', async (req, res) => {
    const id = idSchema.parse(req.params.id);
    const { action } = z.object({ action: z.enum(PROPERTY_ACTIONS, { message: 'Ação inválida.' }) }).parse(req.body);
    res.json(await applyAction(db, req.auth!.user, id, action));
  });

  r.post('/properties/:id/duplicate', async (req, res) => {
    const id = idSchema.parse(req.params.id);
    const newId = await duplicateProperty(db, storage, req.auth!.user, id);
    res.status(201).json(await loadProperty(db, req.auth!.user, newId));
  });

  r.delete('/properties/:id', async (req, res) => {
    const id = idSchema.parse(req.params.id);
    const { confirm_code } = z.object({ confirm_code: z.string().max(40) }).parse(req.body ?? {});
    await deleteProperty(db, storage, req.auth!.user, id, confirm_code);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------- mídias

  /** Garante acesso ao imóvel (dono ou admin) e devolve a linha bloqueada. */
  async function lockPropertyForMedia(propertyId: string, userId: string, role: string) {
    const params: unknown[] = [propertyId];
    let where = 'TRUE';
    if (role !== 'admin') { params.push(userId); where = 'owner_id = $2'; }
    const { rows } = await db.query<{ id: string; publication_status: string }>(
      `SELECT id, publication_status FROM properties WHERE id = $1 AND ${where}`, params);
    if (!rows[0]) throw new HttpError(404, 'Imóvel não encontrado.');
    return rows[0];
  }

  async function loadMedia(mediaId: string, userId: string, role: string) {
    const params: unknown[] = [mediaId];
    let where = 'TRUE';
    if (role !== 'admin') { params.push(userId); where = 'p.owner_id = $2'; }
    const { rows } = await db.query<{ id: string; property_id: string; storage_path: string; thumb_path: string | null; is_cover: boolean; publication_status: string; media_type: string }>(
      `SELECT m.id, m.property_id, m.storage_path, m.thumb_path, m.is_cover, m.media_type, p.publication_status
         FROM property_media m JOIN properties p ON p.id = m.property_id
        WHERE m.id = $1 AND ${where}`, params);
    if (!rows[0]) throw new HttpError(404, 'Mídia não encontrada.');
    return rows[0];
  }

  // Mídias têm operações atômicas próprias: apenas atualizam updated_at, sem alterar a
  // versão do formulário (evita conflito falso ao salvar o cadastro após enviar fotos).
  function touchProperty(propertyId: string) {
    return db.query('UPDATE properties SET updated_at = now() WHERE id = $1', [propertyId]);
  }

  r.post('/properties/:id/media', (req, _res, next) => {
    enforce(ctx.limiters.upload, `user:${req.auth!.user.id}`, 'Muitos envios em sequência. Aguarde alguns minutos.');
    next();
  }, upload.single('file'), async (req, res) => {
    const propertyId = idSchema.parse(req.params.id);
    const user = req.auth!.user;
    await lockPropertyForMedia(propertyId, user.id, user.role);
    if (!req.file) throw new HttpError(400, 'Nenhum arquivo enviado.');
    const mediaType = z.enum(['photo', 'floor_plan']).default('photo').parse(req.body?.media_type || undefined);

    const { rows: countRows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM property_media WHERE property_id = $1', [propertyId]);
    if (Number(countRows[0]?.n ?? 0) >= ctx.config.maxPhotosPerProperty) {
      throw new HttpError(422, `Limite de ${ctx.config.maxPhotosPerProperty} arquivos por imóvel atingido.`);
    }
    const img = await storage.saveImage(`properties/${propertyId}`, req.file.buffer);
    try {
      const media = await db.tx(async (q) => {
        const { rows } = await q.query<{ next: number; has_cover: boolean }>(
          `SELECT COALESCE(max(sort_order), -1) + 1 AS next, bool_or(is_cover) AS has_cover
             FROM property_media WHERE property_id = $1`, [propertyId]);
        const isCover = mediaType === 'photo' && !rows[0]?.has_cover;
        const ins = await q.query<{ id: string }>(
          `INSERT INTO property_media (property_id, storage_path, thumb_path, media_type, sort_order, is_cover, width, height, size_bytes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
          [propertyId, img.storagePath, img.thumbPath, mediaType, Number(rows[0]?.next ?? 0), isCover, img.width, img.height, img.sizeBytes]);
        await q.query('UPDATE properties SET updated_at = now() WHERE id = $1', [propertyId]);
        await logActivity(q, propertyId, user.id, 'media_uploaded', {});
        return { id: ins.rows[0]!.id, is_cover: isCover };
      });
      res.status(201).json({ id: media.id, media_type: mediaType, is_cover: media.is_cover, width: img.width, height: img.height, size_bytes: img.sizeBytes, alt_text: null, ...mediaUrls(media.id) });
    } catch (err) {
      await storage.remove(img.storagePath, img.thumbPath);
      throw err;
    }
  });

  r.put('/media/:mediaId/file', (req, _res, next) => {
    enforce(ctx.limiters.upload, `user:${req.auth!.user.id}`, 'Muitos envios em sequência. Aguarde alguns minutos.');
    next();
  }, upload.single('file'), async (req, res) => {
    const user = req.auth!.user;
    const media = await loadMedia(idSchema.parse(req.params.mediaId), user.id, user.role);
    if (!req.file) throw new HttpError(400, 'Nenhum arquivo enviado.');
    const img = await storage.saveImage(`properties/${media.property_id}`, req.file.buffer);
    try {
      await db.query(
        'UPDATE property_media SET storage_path = $2, thumb_path = $3, width = $4, height = $5, size_bytes = $6 WHERE id = $1',
        [media.id, img.storagePath, img.thumbPath, img.width, img.height, img.sizeBytes]);
    } catch (err) {
      await storage.remove(img.storagePath, img.thumbPath);
      throw err;
    }
    await storage.remove(media.storage_path, media.thumb_path);
    await touchProperty(media.property_id);
    await logActivity(db, media.property_id, user.id, 'media_replaced', {});
    res.json({ id: media.id, width: img.width, height: img.height, ...mediaUrls(media.id) });
  });

  r.patch('/media/:mediaId', async (req, res) => {
    const user = req.auth!.user;
    const media = await loadMedia(idSchema.parse(req.params.mediaId), user.id, user.role);
    const body = z.object({
      alt_text: z.preprocess((v) => (typeof v === 'string' ? cleanText(v) || null : v), z.string().max(200, 'Máximo de 200 caracteres.').nullable()).optional(),
      media_type: z.enum(['photo', 'floor_plan']).optional(),
    }).strict().parse(req.body);
    if (body.media_type === 'floor_plan' && media.is_cover) {
      throw new HttpError(422, 'A foto de capa não pode ser marcada como planta. Escolha outra capa antes.');
    }
    const sets: string[] = [];
    const args: unknown[] = [media.id];
    if (body.alt_text !== undefined) { args.push(body.alt_text); sets.push(`alt_text = $${args.length}`); }
    if (body.media_type !== undefined) { args.push(body.media_type); sets.push(`media_type = $${args.length}`); }
    if (sets.length) await db.query(`UPDATE property_media SET ${sets.join(', ')} WHERE id = $1`, args);
    res.json({ ok: true });
  });

  r.post('/media/:mediaId/cover', async (req, res) => {
    const user = req.auth!.user;
    const media = await loadMedia(idSchema.parse(req.params.mediaId), user.id, user.role);
    if (media.media_type !== 'photo') throw new HttpError(422, 'Somente fotografias podem ser capa.');
    await db.tx(async (q) => {
      await q.query('UPDATE property_media SET is_cover = false WHERE property_id = $1 AND is_cover', [media.property_id]);
      await q.query('UPDATE property_media SET is_cover = true WHERE id = $1', [media.id]);
      await q.query('UPDATE properties SET updated_at = now() WHERE id = $1', [media.property_id]);
      await logActivity(q, media.property_id, user.id, 'cover_changed', {});
    });
    res.json({ ok: true });
  });

  r.put('/properties/:id/media/order', async (req, res) => {
    const propertyId = idSchema.parse(req.params.id);
    const user = req.auth!.user;
    await lockPropertyForMedia(propertyId, user.id, user.role);
    const { ids } = z.object({ ids: z.array(idSchema).min(1).max(500) }).parse(req.body);
    await db.tx(async (q) => {
      const { rows } = await q.query<{ id: string }>('SELECT id FROM property_media WHERE property_id = $1', [propertyId]);
      const existing = new Set(rows.map((r2) => r2.id));
      if (ids.length !== existing.size || new Set(ids).size !== ids.length || !ids.every((i) => existing.has(i))) {
        throw new HttpError(409, 'A galeria mudou desde o último carregamento. Recarregue e tente novamente.');
      }
      for (let i = 0; i < ids.length; i++) {
        await q.query('UPDATE property_media SET sort_order = $2 WHERE id = $1', [ids[i], i]);
      }
      await q.query('UPDATE properties SET updated_at = now() WHERE id = $1', [propertyId]);
      await logActivity(q, propertyId, user.id, 'media_reordered', {});
    });
    res.json({ ok: true });
  });

  r.delete('/media/:mediaId', async (req, res) => {
    const user = req.auth!.user;
    const media = await loadMedia(idSchema.parse(req.params.mediaId), user.id, user.role);
    await db.tx(async (q) => {
      await q.query('DELETE FROM property_media WHERE id = $1', [media.id]);
      if (media.is_cover) {
        await q.query(
          `UPDATE property_media SET is_cover = true WHERE id = (
             SELECT id FROM property_media WHERE property_id = $1 AND media_type = 'photo' ORDER BY sort_order, created_at LIMIT 1)`,
          [media.property_id]);
      }
      if (media.publication_status === 'published') {
        const { rows } = await q.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM property_media WHERE property_id = $1 AND media_type = 'photo'", [media.property_id]);
        if (Number(rows[0]?.n ?? 0) === 0) {
          throw new HttpError(422, 'Um imóvel publicado precisa de pelo menos uma fotografia. Despublique-o antes de remover a última foto.');
        }
      }
      await q.query('UPDATE properties SET updated_at = now() WHERE id = $1', [media.property_id]);
      await logActivity(q, media.property_id, user.id, 'media_removed', {});
    });
    await storage.remove(media.storage_path, media.thumb_path);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------- características

  r.get('/amenities', async (_req, res) => {
    const { rows } = await db.query('SELECT id, name, slug, icon, is_custom FROM amenities ORDER BY is_custom, name');
    res.json({ items: rows });
  });

  r.post('/amenities', async (req, res) => {
    const { name } = z.object({
      name: z.preprocess((v) => (typeof v === 'string' ? cleanText(v) : v), z.string().min(2, 'Informe o nome.').max(60, 'Máximo de 60 caracteres.')),
    }).parse(req.body);
    const slug = slugify(name, 60);
    if (!slug) throw new HttpError(422, 'Nome inválido.', { name: 'Nome inválido.' });
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO amenities (name, slug, is_custom) VALUES ($1, $2, true)
       ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug
       RETURNING id, name, slug, icon, is_custom`, [name, slug]);
    res.status(201).json(rows[0]);
  });

  return r;
}
