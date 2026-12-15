import type { AuthUser } from '../context.js';
import type { Db, Queryable } from '../db.js';
import { HttpError } from '../http.js';
import { LAND_TYPES, type ListQuery, type PropertyAction, type PropertyInput } from '../validation/property.js';
import { slugify } from '../validation/text.js';
import type { MediaStorage } from './storage.js';

// ------------------------------------------------------------------ helpers

export const REFERENCE_PREFIX = 'JL';

const PROPERTY_COLUMNS = [
  'title', 'reference_code', 'property_type', 'purpose', 'short_description', 'description',
  'built_area', 'total_area', 'private_area', 'bedrooms', 'suites', 'bathrooms', 'parking_spaces', 'floors',
  'construction_year', 'condition',
  'sale_price', 'rental_price', 'condominium_fee', 'property_tax', 'property_tax_period', 'promotional_price',
  'price_on_request', 'accepts_financing', 'accepts_exchange', 'allows_negotiation', 'is_exclusive',
  'show_on_home', 'is_featured', 'is_launch', 'show_price', 'show_full_address', 'allows_visits', 'allows_whatsapp',
  'slug', 'seo_title', 'seo_description',
] as const;

const LOCATION_COLUMNS = [
  'zip_code', 'state', 'city', 'neighborhood', 'street', 'street_number', 'complement', 'condominium_name',
  'latitude', 'longitude',
] as const;

const NUMERIC_FIELDS = new Set([
  'sale_price', 'rental_price', 'condominium_fee', 'property_tax', 'promotional_price',
  'total_area', 'built_area', 'private_area', 'latitude', 'longitude',
]);

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const iso = (v: unknown): string | null => (v === null || v === undefined ? null : new Date(v as string).toISOString());

function normalizeRow<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = { ...row };
  for (const [k, v] of Object.entries(out)) {
    if (v instanceof Date) out[k] = v.toISOString();
    else if (NUMERIC_FIELDS.has(k)) out[k] = num(v);
    else if (typeof v === 'bigint') out[k] = Number(v);
  }
  return out as T;
}

function escapeLike(v: string): string {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Cláusula de controle de acesso: admin vê tudo; corretor vê apenas os próprios imóveis. */
function accessClause(user: AuthUser, params: unknown[], alias = 'p'): string {
  if (user.role === 'admin') return 'TRUE';
  params.push(user.id);
  return `${alias}.owner_id = $${params.length}`;
}

export function mediaUrls(id: string) {
  return { url: `/media/${id}/full`, thumb_url: `/media/${id}/thumb` };
}

export async function logActivity(
  q: Queryable, propertyId: string | null, userId: string | null, action: string, details: Record<string, unknown> = {},
): Promise<void> {
  await q.query(
    'INSERT INTO property_activity_logs (property_id, user_id, action, details) VALUES ($1, $2, $3, $4::jsonb)',
    [propertyId, userId, action, JSON.stringify(details)],
  );
}

export async function uniqueSlug(q: Queryable, base: string, excludeId: string | null = null): Promise<string> {
  const root = slugify(base, 70) || 'imovel';
  for (let i = 0; i < 200; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    const { rows } = await q.query<{ id: string }>(
      'SELECT id FROM properties WHERE slug = $1 AND ($2::uuid IS NULL OR id <> $2::uuid) LIMIT 1',
      [candidate, excludeId],
    );
    if (rows.length === 0) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}

async function nextReferenceCode(q: Queryable): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const { rows } = await q.query<{ n: string | number }>("SELECT nextval('property_reference_seq') AS n");
    const code = `${REFERENCE_PREFIX}-${rows[0]?.n}`;
    const exists = await q.query('SELECT 1 FROM properties WHERE reference_code = $1', [code]);
    if (exists.rowCount === 0) return code;
  }
  throw new HttpError(500, 'Não foi possível gerar o código de referência.');
}

async function assertReferenceAvailable(q: Queryable, code: string, excludeId: string | null): Promise<void> {
  const { rowCount } = await q.query(
    'SELECT 1 FROM properties WHERE reference_code = $1 AND ($2::uuid IS NULL OR id <> $2::uuid)',
    [code, excludeId],
  );
  if (rowCount > 0) {
    throw new HttpError(409, 'Este código de referência já está em uso.', { reference_code: 'Este código de referência já está em uso.' });
  }
}

async function assertSlugAvailable(q: Queryable, slug: string, excludeId: string | null): Promise<void> {
  const { rowCount } = await q.query(
    'SELECT 1 FROM properties WHERE slug = $1 AND ($2::uuid IS NULL OR id <> $2::uuid)',
    [slug, excludeId],
  );
  if (rowCount > 0) {
    throw new HttpError(409, 'Este slug já está em uso por outro imóvel.', { slug: 'Este slug já está em uso por outro imóvel.' });
  }
}

// ------------------------------------------------------------------ leitura

export interface PublishIssue { field: string; step: number; message: string }

export type PropertyDetail = Record<string, unknown> & {
  id: string;
  reference_code: string;
  title: string;
  publication_status: string;
  availability_status: string;
  purpose: string | null;
  version: number;
  location: Record<string, unknown>;
  amenity_ids: string[];
  videos: { youtube: string | null; vimeo: string | null; virtual_tour: string | null };
  media: Array<Record<string, unknown> & { id: string; is_cover: boolean; media_type: string }>;
  publish_issues: PublishIssue[];
};

export async function loadProperty(q: Queryable, user: AuthUser, id: string): Promise<PropertyDetail> {
  const params: unknown[] = [id];
  const where = accessClause(user, params);
  const { rows } = await q.query<Record<string, unknown>>(
    `SELECT p.*, pr.full_name AS owner_name
       FROM properties p LEFT JOIN profiles pr ON pr.id = p.owner_id
      WHERE p.id = $1 AND ${where}`,
    params,
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, 'Imóvel não encontrado.');
  delete row.creation_key;

  const [loc, amen, vids, media] = await Promise.all([
    q.query<Record<string, unknown>>(
      `SELECT ${LOCATION_COLUMNS.join(', ')} FROM property_locations WHERE property_id = $1`, [id]),
    q.query<{ amenity_id: string }>('SELECT amenity_id FROM property_amenities WHERE property_id = $1', [id]),
    q.query<{ video_type: string; video_url: string }>('SELECT video_type, video_url FROM property_videos WHERE property_id = $1', [id]),
    q.query<Record<string, unknown> & { id: string }>(
      `SELECT id, media_type, alt_text, sort_order, is_cover, width, height, size_bytes, created_at
         FROM property_media WHERE property_id = $1 ORDER BY sort_order, created_at`, [id]),
  ]);

  const videos = { youtube: null as string | null, vimeo: null as string | null, virtual_tour: null as string | null };
  for (const v of vids.rows) {
    if (v.video_type === 'youtube' || v.video_type === 'vimeo' || v.video_type === 'virtual_tour') videos[v.video_type] = v.video_url;
  }
  const location = normalizeRow(loc.rows[0] ?? Object.fromEntries(LOCATION_COLUMNS.map((c) => [c, null])));

  const detail = {
    ...normalizeRow(row),
    location,
    amenity_ids: amen.rows.map((a) => a.amenity_id),
    videos,
    media: media.rows.map((m) => ({ ...normalizeRow(m), ...mediaUrls(m.id) })),
  } as unknown as PropertyDetail;
  detail.publish_issues = publishIssues(detail);
  return detail;
}

/** Requisitos para publicar. Usado no backend (bloqueia) e exibido na etapa de revisão. */
export function publishIssues(p: Record<string, unknown> & { location: Record<string, unknown>; media: Array<{ media_type: string }> }): PublishIssue[] {
  const issues: PublishIssue[] = [];
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const n = (v: unknown) => (typeof v === 'number' ? v : v == null ? null : Number(v));

  if (str(p.title).length < 3) issues.push({ field: 'title', step: 1, message: 'Informe o título.' });
  if (!p.property_type) issues.push({ field: 'property_type', step: 1, message: 'Selecione o tipo de imóvel.' });
  if (!p.purpose) issues.push({ field: 'purpose', step: 1, message: 'Selecione a finalidade.' });
  if (str(p.short_description).length < 20) issues.push({ field: 'short_description', step: 1, message: 'A descrição resumida deve ter pelo menos 20 caracteres.' });
  if (str(p.description).length < 80) issues.push({ field: 'description', step: 1, message: 'A descrição completa deve ter pelo menos 80 caracteres.' });

  if (!str(p.location.city)) issues.push({ field: 'location.city', step: 2, message: 'Informe a cidade.' });
  if (!str(p.location.state)) issues.push({ field: 'location.state', step: 2, message: 'Informe o estado.' });
  if (!str(p.location.neighborhood)) issues.push({ field: 'location.neighborhood', step: 2, message: 'Informe o bairro.' });

  const isLand = LAND_TYPES.has(String(p.property_type ?? ''));
  const hasArea = isLand ? (n(p.total_area) ?? 0) > 0
    : [p.built_area, p.private_area, p.total_area].some((a) => (n(a) ?? 0) > 0);
  if (!hasArea) issues.push({ field: isLand ? 'total_area' : 'built_area', step: 3, message: isLand ? 'Informe a área total.' : 'Informe pelo menos uma área (construída, privativa ou total).' });

  if (!p.price_on_request) {
    if ((p.purpose === 'sale' || p.purpose === 'sale_rent') && !((n(p.sale_price) ?? 0) > 0)) {
      issues.push({ field: 'sale_price', step: 4, message: 'Informe o valor de venda ou marque "Valor sob consulta".' });
    }
    if ((p.purpose === 'rent' || p.purpose === 'sale_rent') && !((n(p.rental_price) ?? 0) > 0)) {
      issues.push({ field: 'rental_price', step: 4, message: 'Informe o valor de locação ou marque "Valor sob consulta".' });
    }
  }
  if (!p.media.some((m) => m.media_type === 'photo')) {
    issues.push({ field: 'media', step: 5, message: 'Envie pelo menos uma fotografia.' });
  }
  return issues;
}

export async function listProperties(db: Db, user: AuthUser, f: ListQuery) {
  const params: unknown[] = [];
  const where: string[] = [accessClause(user, params)];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    where.push(sql.replaceAll('$?', `$${params.length}`));
  };
  if (f.q) add("(p.title ILIKE $? ESCAPE '\\' OR p.reference_code ILIKE $? ESCAPE '\\')", `%${escapeLike(f.q)}%`);
  if (f.code) add("p.reference_code ILIKE $? ESCAPE '\\'", `%${escapeLike(f.code)}%`);
  if (f.city) add("l.city ILIKE $? ESCAPE '\\'", `%${escapeLike(f.city)}%`);
  if (f.neighborhood) add("l.neighborhood ILIKE $? ESCAPE '\\'", `%${escapeLike(f.neighborhood)}%`);
  if (f.type) add('p.property_type = $?', f.type);
  if (f.purpose) add('p.purpose = $?', f.purpose);
  if (f.status) add('p.publication_status = $?', f.status);
  else if (!f.include_archived) where.push("p.publication_status <> 'archived'");
  if (f.availability) add('p.availability_status = $?', f.availability);
  if (f.featured) where.push('p.is_featured');
  if (f.launch) where.push('p.is_launch');
  if (f.min_price !== undefined) add('COALESCE(p.sale_price, p.rental_price) >= $?', f.min_price);
  if (f.max_price !== undefined) add('COALESCE(p.sale_price, p.rental_price) <= $?', f.max_price);

  const sortSql: Record<ListQuery['sort'], string> = {
    updated_at: 'p.updated_at',
    created_at: 'p.created_at',
    price: 'COALESCE(p.sale_price, p.rental_price)',
    title: 'lower(p.title)',
    reference_code: 'p.reference_code',
  };
  const dir = f.dir === 'asc' ? 'ASC' : 'DESC';
  const whereSql = where.join(' AND ');
  const from = `FROM properties p LEFT JOIN property_locations l ON l.property_id = p.id`;

  const countRes = await db.query<{ total: number }>(`SELECT count(*)::int AS total ${from} WHERE ${whereSql}`, params);
  const total = Number(countRes.rows[0]?.total ?? 0);

  const offset = (f.page - 1) * f.page_size;
  const listParams = [...params, f.page_size, offset];
  const { rows } = await db.query<Record<string, unknown>>(
    `SELECT p.id, p.reference_code, p.title, p.slug, p.property_type, p.purpose, p.publication_status,
            p.availability_status, p.sale_price, p.rental_price, p.promotional_price, p.price_on_request,
            p.is_featured, p.is_launch, p.show_on_home, p.created_at, p.updated_at, p.published_at, p.version,
            l.city, l.neighborhood, l.state, cover.id AS cover_id
       ${from}
       LEFT JOIN LATERAL (
         SELECT m.id FROM property_media m
          WHERE m.property_id = p.id AND m.media_type = 'photo'
          ORDER BY m.is_cover DESC, m.sort_order, m.created_at LIMIT 1
       ) cover ON TRUE
      WHERE ${whereSql}
      ORDER BY ${sortSql[f.sort]} ${dir} NULLS LAST, p.id
      LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );
  return {
    items: rows.map((r) => {
      const n = normalizeRow(r);
      const coverId = n.cover_id as string | null;
      delete n.cover_id;
      return { ...n, cover_thumb_url: coverId ? mediaUrls(coverId).thumb_url : null };
    }),
    total,
    page: f.page,
    page_size: f.page_size,
    total_pages: Math.max(1, Math.ceil(total / f.page_size)),
  };
}

// ------------------------------------------------------------------ escrita

function pickColumns(input: PropertyInput): Array<[string, unknown]> {
  const out: Array<[string, unknown]> = [];
  for (const col of PROPERTY_COLUMNS) {
    const v = (input as Record<string, unknown>)[col];
    if (v !== undefined) out.push([col, v]);
  }
  return out;
}

async function saveLocation(q: Queryable, propertyId: string, loc: PropertyInput['location']): Promise<void> {
  if (!loc) {
    await q.query('INSERT INTO property_locations (property_id) VALUES ($1) ON CONFLICT (property_id) DO NOTHING', [propertyId]);
    return;
  }
  const cols = LOCATION_COLUMNS.filter((c) => loc[c] !== undefined);
  const values = cols.map((c) => loc[c]);
  const insertCols = ['property_id', ...cols];
  const placeholders = insertCols.map((_, i) => `$${i + 1}`);
  const updates = cols.length ? cols.map((c) => `${c} = EXCLUDED.${c}`).join(', ') : 'property_id = EXCLUDED.property_id';
  await q.query(
    `INSERT INTO property_locations (${insertCols.join(', ')}) VALUES (${placeholders.join(', ')})
     ON CONFLICT (property_id) DO UPDATE SET ${updates}`,
    [propertyId, ...values],
  );
}

async function saveAmenities(q: Queryable, propertyId: string, ids: string[] | undefined): Promise<void> {
  if (ids === undefined) return;
  await q.query('DELETE FROM property_amenities WHERE property_id = $1', [propertyId]);
  const unique = [...new Set(ids)];
  if (unique.length === 0) return;
  const { rowCount } = await q.query(
    `INSERT INTO property_amenities (property_id, amenity_id)
     SELECT $1, a.id FROM amenities a WHERE a.id = ANY($2::uuid[])`,
    [propertyId, unique],
  );
  if (rowCount !== unique.length) throw new HttpError(422, 'Uma ou mais características não existem.', { amenity_ids: 'Característica inválida.' });
}

async function saveVideos(q: Queryable, propertyId: string, videos: PropertyInput['videos']): Promise<void> {
  if (!videos) return;
  for (const type of ['youtube', 'vimeo', 'virtual_tour'] as const) {
    const url = videos[type];
    if (url === undefined) continue;
    if (url === null) {
      await q.query('DELETE FROM property_videos WHERE property_id = $1 AND video_type = $2', [propertyId, type]);
    } else {
      await q.query(
        `INSERT INTO property_videos (property_id, video_type, video_url) VALUES ($1, $2, $3)
         ON CONFLICT (property_id, video_type) DO UPDATE SET video_url = EXCLUDED.video_url`,
        [propertyId, type, url],
      );
    }
  }
}

export async function createProperty(db: Db, user: AuthUser, input: PropertyInput, creationKey?: string): Promise<{ id: string; existing: boolean }> {
  return db.tx(async (q) => {
    if (creationKey) {
      // Idempotência: um reenvio do mesmo formulário (duplo clique, rede instável) não cria duplicata.
      const { rows } = await q.query<{ id: string; owner_id: string | null }>(
        'SELECT id, owner_id FROM properties WHERE creation_key = $1', [creationKey]);
      const found = rows[0];
      if (found) {
        if (user.role !== 'admin' && found.owner_id !== user.id) throw new HttpError(409, 'Este cadastro já foi enviado.');
        return { id: found.id, existing: true };
      }
    }
    const data = { ...input };
    if (data.reference_code) await assertReferenceAvailable(q, data.reference_code, null);
    else data.reference_code = await nextReferenceCode(q);
    if (data.slug) await assertSlugAvailable(q, data.slug, null);
    else data.slug = await uniqueSlug(q, `${data.title} ${data.location?.city ?? ''}`);

    const cols = pickColumns(data);
    const names = ['owner_id', 'creation_key', ...cols.map(([c]) => c)];
    const values = [user.id, creationKey ?? null, ...cols.map(([, v]) => v)];
    const { rows } = await q.query<{ id: string }>(
      `INSERT INTO properties (${names.join(', ')}) VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      values,
    );
    const id = rows[0]!.id;
    await saveLocation(q, id, data.location);
    await saveAmenities(q, id, data.amenity_ids);
    await saveVideos(q, id, data.videos);
    await logActivity(q, id, user.id, 'created', { reference_code: data.reference_code, title: data.title });
    return { id, existing: false };
  });
}

export async function updateProperty(db: Db, user: AuthUser, id: string, input: PropertyInput, version: number): Promise<PropertyDetail> {
  return db.tx(async (q) => {
    const params: unknown[] = [id];
    const where = accessClause(user, params);
    const { rows } = await q.query<{ version: number; publication_status: string; slug: string; reference_code: string }>(
      `SELECT version, publication_status, slug, reference_code FROM properties p WHERE p.id = $1 AND ${where} FOR UPDATE`, params);
    const current = rows[0];
    if (!current) throw new HttpError(404, 'Imóvel não encontrado.');
    if (current.version !== version) {
      throw new HttpError(409, 'Este imóvel foi alterado em outra aba ou por outra pessoa. Recarregue para ver a versão mais recente antes de salvar.', undefined, { conflict: true, current_version: current.version });
    }
    const data = { ...input };
    if (data.reference_code === null) delete data.reference_code;
    else if (data.reference_code && data.reference_code !== current.reference_code) await assertReferenceAvailable(q, data.reference_code, id);
    if (data.slug === null) data.slug = await uniqueSlug(q, `${data.title} ${data.location?.city ?? ''}`, id);
    else if (data.slug && data.slug !== current.slug) await assertSlugAvailable(q, data.slug, id);

    const cols = pickColumns(data);
    const sets = cols.map(([c], i) => `${c} = $${i + 2}`);
    await q.query(
      `UPDATE properties SET ${[...sets, 'version = version + 1'].join(', ')} WHERE id = $1`,
      [id, ...cols.map(([, v]) => v)],
    );
    await saveLocation(q, id, data.location);
    await saveAmenities(q, id, data.amenity_ids);
    await saveVideos(q, id, data.videos);

    const detail = await loadProperty(q, user, id);
    if (current.publication_status === 'published' && detail.publish_issues.length) {
      throw new HttpError(422, 'Este imóvel está publicado e a alteração deixaria o anúncio incompleto.', Object.fromEntries(detail.publish_issues.map((i) => [i.field, i.message])), { publish_issues: detail.publish_issues });
    }
    await logActivity(q, id, user.id, 'updated', {});
    return detail;
  });
}

// ------------------------------------------------------------------ ciclo de vida

const ACTION_LABEL: Record<PropertyAction, string> = {
  publish: 'published', unpublish: 'unpublished', archive: 'archived', restore: 'restored',
  feature: 'featured', unfeature: 'unfeatured',
  mark_available: 'marked_available', mark_reserved: 'marked_reserved', mark_sold: 'marked_sold', mark_rented: 'marked_rented',
};

export async function applyAction(db: Db, user: AuthUser, id: string, action: PropertyAction): Promise<PropertyDetail> {
  return db.tx(async (q) => {
    const params: unknown[] = [id];
    const where = accessClause(user, params);
    const lock = await q.query('SELECT id FROM properties p WHERE p.id = $1 AND ' + where + ' FOR UPDATE', params);
    if (lock.rowCount === 0) throw new HttpError(404, 'Imóvel não encontrado.');
    const p = await loadProperty(q, user, id);
    const pub = p.publication_status;
    const avail = p.availability_status;
    const conflict = (msg: string) => new HttpError(409, msg);
    let sql = '';
    const args: unknown[] = [id];

    switch (action) {
      case 'publish':
        if (pub === 'published') throw conflict('O imóvel já está publicado.');
        if (pub === 'archived') throw conflict('Restaure o imóvel arquivado antes de publicá-lo.');
        if (p.publish_issues.length) {
          throw new HttpError(422, 'Complete os itens obrigatórios antes de publicar.', Object.fromEntries(p.publish_issues.map((i) => [i.field, i.message])), { publish_issues: p.publish_issues });
        }
        if (!p.media.some((m) => m.is_cover)) {
          await q.query(
            `UPDATE property_media SET is_cover = true WHERE id = (
               SELECT id FROM property_media WHERE property_id = $1 AND media_type = 'photo' ORDER BY sort_order, created_at LIMIT 1)`,
            [id]);
        }
        sql = "publication_status = 'published', published_at = COALESCE(published_at, now())";
        break;
      case 'unpublish':
        if (pub !== 'published') throw conflict('Somente imóveis publicados podem ser despublicados.');
        sql = "publication_status = 'unpublished'";
        break;
      case 'archive':
        if (pub === 'archived') throw conflict('O imóvel já está arquivado.');
        sql = "publication_status = 'archived', archived_at = now(), is_featured = false, show_on_home = false";
        break;
      case 'restore':
        if (pub !== 'archived') throw conflict('Somente imóveis arquivados podem ser restaurados.');
        sql = "publication_status = 'draft', archived_at = NULL";
        break;
      case 'feature':
      case 'unfeature': {
        if (pub === 'archived') throw conflict('Restaure o imóvel antes de alterar o destaque.');
        const want = action === 'feature';
        if (Boolean(p.is_featured) === want) throw conflict(want ? 'O imóvel já está em destaque.' : 'O imóvel não está em destaque.');
        sql = 'is_featured = $2';
        args.push(want);
        break;
      }
      case 'mark_available':
      case 'mark_reserved':
      case 'mark_sold':
      case 'mark_rented': {
        if (pub === 'archived') throw conflict('Restaure o imóvel antes de alterar o status comercial.');
        const target = action.replace('mark_', '');
        if (avail === target) throw conflict('O imóvel já está com este status.');
        if (target === 'sold' && p.purpose !== 'sale' && p.purpose !== 'sale_rent') throw conflict('Apenas imóveis à venda podem ser marcados como vendidos.');
        if (target === 'rented' && p.purpose !== 'rent' && p.purpose !== 'sale_rent') throw conflict('Apenas imóveis para locação podem ser marcados como alugados.');
        sql = 'availability_status = $2';
        args.push(target);
        break;
      }
    }
    await q.query(`UPDATE properties SET ${sql}, version = version + 1 WHERE id = $1`, args);
    await logActivity(q, id, user.id, ACTION_LABEL[action], { from: { publication: pub, availability: avail } });
    return loadProperty(q, user, id);
  });
}

export async function duplicateProperty(db: Db, storage: MediaStorage, user: AuthUser, id: string): Promise<string> {
  const copied: string[] = [];
  try {
    return await db.tx(async (q) => {
      const src = await loadProperty(q, user, id);
      const newCode = await nextReferenceCode(q);
      const title = `${String(src.title).slice(0, 128)} (cópia)`;
      const slug = await uniqueSlug(q, `${title} ${String(src.location.city ?? '')}`);
      const cols = PROPERTY_COLUMNS.filter((c) => !['title', 'reference_code', 'slug', 'is_featured', 'show_on_home'].includes(c));
      const names = ['owner_id', 'title', 'reference_code', 'slug', ...cols];
      const values = [user.id, title, newCode, slug, ...cols.map((c) => src[c] ?? null)];
      const { rows } = await q.query<{ id: string }>(
        `INSERT INTO properties (${names.join(', ')}) VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, values);
      const newId = rows[0]!.id;
      await q.query(
        `INSERT INTO property_locations (property_id, ${LOCATION_COLUMNS.join(', ')})
         SELECT $2, ${LOCATION_COLUMNS.join(', ')} FROM property_locations WHERE property_id = $1`, [id, newId]);
      await saveLocation(q, newId, undefined);
      await q.query('INSERT INTO property_amenities (property_id, amenity_id) SELECT $2, amenity_id FROM property_amenities WHERE property_id = $1', [id, newId]);
      await q.query('INSERT INTO property_videos (property_id, video_type, video_url) SELECT $2, video_type, video_url FROM property_videos WHERE property_id = $1', [id, newId]);

      const { rows: media } = await q.query<{ storage_path: string; thumb_path: string | null; media_type: string; alt_text: string | null; sort_order: number; is_cover: boolean; width: number | null; height: number | null; size_bytes: number | null }>(
        'SELECT storage_path, thumb_path, media_type, alt_text, sort_order, is_cover, width, height, size_bytes FROM property_media WHERE property_id = $1 ORDER BY sort_order', [id]);
      for (const m of media) {
        const folder = `properties/${newId}`;
        const full = await storage.copy(m.storage_path, folder);
        copied.push(full);
        const thumb = m.thumb_path ? await storage.copy(m.thumb_path, folder) : null;
        if (thumb) copied.push(thumb);
        await q.query(
          `INSERT INTO property_media (property_id, storage_path, thumb_path, media_type, alt_text, sort_order, is_cover, width, height, size_bytes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [newId, full, thumb, m.media_type, m.alt_text, m.sort_order, m.is_cover, m.width, m.height, m.size_bytes]);
      }
      await logActivity(q, newId, user.id, 'duplicated', { source_reference_code: src.reference_code });
      return newId;
    });
  } catch (err) {
    await storage.remove(...copied);
    throw err;
  }
}

export async function deleteProperty(db: Db, storage: MediaStorage, user: AuthUser, id: string, confirmCode: string): Promise<void> {
  await db.tx(async (q) => {
    const params: unknown[] = [id];
    const where = accessClause(user, params);
    const { rows } = await q.query<{ reference_code: string; title: string }>(
      `SELECT reference_code, title FROM properties p WHERE p.id = $1 AND ${where} FOR UPDATE`, params);
    const p = rows[0];
    if (!p) throw new HttpError(404, 'Imóvel não encontrado.');
    if (confirmCode.trim().toUpperCase() !== p.reference_code) {
      throw new HttpError(422, 'Para confirmar a exclusão, digite exatamente o código do imóvel.', { confirm_code: 'Código não confere.' });
    }
    await logActivity(q, id, user.id, 'deleted', { reference_code: p.reference_code, title: p.title });
    await q.query('DELETE FROM properties WHERE id = $1', [id]);
  });
  // Arquivos removidos somente após a confirmação da transação.
  await storage.removeFolder(`properties/${id}`);
}

// ------------------------------------------------------------------ dashboard

export async function dashboard(db: Db, user: AuthUser) {
  const params: unknown[] = [];
  const where = accessClause(user, params);
  const { rows } = await db.query<Record<string, number>>(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE availability_status = 'available' AND publication_status <> 'archived')::int AS available,
            count(*) FILTER (WHERE publication_status = 'published')::int AS published,
            count(*) FILTER (WHERE publication_status = 'draft')::int AS drafts,
            count(*) FILTER (WHERE is_featured AND publication_status <> 'archived')::int AS featured,
            count(*) FILTER (WHERE availability_status = 'sold')::int AS sold,
            count(*) FILTER (WHERE availability_status = 'rented')::int AS rented,
            count(*) FILTER (WHERE publication_status = 'archived')::int AS archived
       FROM properties p WHERE ${where}`,
    params,
  );
  const actParams: unknown[] = [];
  const actWhere = user.role === 'admin' ? 'TRUE' : (actParams.push(user.id), `a.user_id = $${actParams.length}`);
  const activity = await db.query<Record<string, unknown>>(
    `SELECT a.id, a.action, a.details, a.created_at, a.property_id,
            p.title AS property_title, p.reference_code, pr.full_name AS user_name
       FROM property_activity_logs a
       LEFT JOIN properties p ON p.id = a.property_id
       LEFT JOIN profiles pr ON pr.id = a.user_id
      WHERE ${actWhere}
      ORDER BY a.created_at DESC LIMIT 12`,
    actParams,
  );
  const counts = rows[0] ?? {};
  return {
    counts: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Number(v)])),
    recent_activity: activity.rows.map((r) => ({ ...r, created_at: iso(r.created_at) })),
  };
}
