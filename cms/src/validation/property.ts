import { z } from 'zod';
import { cleanText, normalizeTourUrl, normalizeVimeo, normalizeYoutube } from './text.js';

export const PROPERTY_TYPES = [
  'casa', 'apartamento', 'cobertura', 'sobrado', 'kitnet', 'studio', 'terreno',
  'chacara', 'fazenda', 'sala_comercial', 'galpao', 'loja', 'empreendimento',
] as const;
export const PURPOSES = ['sale', 'rent', 'sale_rent'] as const;
export const CONDITIONS = ['new', 'under_construction', 'excellent', 'good', 'needs_renovation'] as const;
export const PUBLICATION_STATUSES = ['draft', 'published', 'unpublished', 'archived'] as const;
export const AVAILABILITY_STATUSES = ['available', 'reserved', 'sold', 'rented'] as const;

/** Tipos sem dormitórios/banheiros (campos residenciais são ocultados no formulário). */
export const LAND_TYPES = new Set(['terreno', 'chacara', 'fazenda']);

const emptyToNull = (v: unknown) => (v === '' || v === undefined ? null : v);

const text = (max: number, multiline = false) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? (cleanText(v, multiline) || null) : emptyToNull(v)),
    z.string().max(max, `Máximo de ${max} caracteres.`).nullable(),
  ).optional();

const money = z.preprocess(
  emptyToNull,
  z.number({ message: 'Valor inválido.' }).finite().min(0, 'Não pode ser negativo.').max(999_999_999_999, 'Valor muito alto.')
    .transform((n) => Math.round(n * 100) / 100).nullable(),
).optional();

const area = z.preprocess(
  emptyToNull,
  z.number({ message: 'Área inválida.' }).finite().min(0, 'Não pode ser negativa.').max(9_999_999_999, 'Área muito grande.').nullable(),
).optional();

const count = (max: number) => z.preprocess(
  emptyToNull,
  z.number({ message: 'Número inválido.' }).int('Use números inteiros.').min(0, 'Não pode ser negativo.').max(max, `Máximo ${max}.`).nullable(),
).optional();

const enumOrNull = <T extends readonly [string, ...string[]]>(values: T, msg: string) =>
  z.preprocess(emptyToNull, z.enum(values, { message: msg }).nullable()).optional();

const flag = z.boolean().optional();

const videoField = (normalize: (u: string) => string | null, msg: string) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() || null : emptyToNull(v)),
    z.string().max(500).nullable().transform((v, ctx) => {
      if (v === null) return null;
      const n = normalize(v);
      if (!n) {
        ctx.addIssue({ code: 'custom', message: msg });
        return z.NEVER;
      }
      return n;
    }),
  ).optional();

export const locationSchema = z.object({
  zip_code: z.preprocess(
    (v) => (typeof v === 'string' ? v.replace(/\D/g, '') || null : emptyToNull(v)),
    z.string().regex(/^\d{8}$/, 'CEP deve ter 8 dígitos.').nullable(),
  ).optional(),
  state: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toUpperCase() || null : emptyToNull(v)),
    z.string().regex(/^[A-Z]{2}$/, 'Use a sigla do estado (ex.: PR).').nullable(),
  ).optional(),
  city: text(100),
  neighborhood: text(100),
  street: text(160),
  street_number: text(20),
  complement: text(100),
  condominium_name: text(120),
  latitude: z.preprocess(emptyToNull, z.number().min(-90).max(90, 'Latitude inválida.').nullable()).optional(),
  longitude: z.preprocess(emptyToNull, z.number().min(-180).max(180, 'Longitude inválida.').nullable()).optional(),
}).strict();

export const propertyInputSchema = z.object({
  title: z.preprocess(
    (v) => (typeof v === 'string' ? cleanText(v) : v),
    z.string({ message: 'Informe o título.' }).min(3, 'O título deve ter pelo menos 3 caracteres.').max(140, 'Máximo de 140 caracteres.'),
  ),
  reference_code: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toUpperCase().replace(/\s+/g, '-') || null : emptyToNull(v)),
    z.string().regex(/^[A-Z0-9][A-Z0-9-]{1,29}$/, 'Use de 2 a 30 caracteres: letras, números e hífen.').nullable(),
  ).optional(),
  property_type: enumOrNull(PROPERTY_TYPES, 'Tipo de imóvel inválido.'),
  purpose: enumOrNull(PURPOSES, 'Finalidade inválida.'),
  short_description: text(300),
  description: text(8000, true),

  location: locationSchema.optional(),

  built_area: area,
  total_area: area,
  private_area: area,
  bedrooms: count(100),
  suites: count(100),
  bathrooms: count(100),
  parking_spaces: count(500),
  floors: count(300),
  construction_year: z.preprocess(emptyToNull, z.number().int().min(1800, 'Ano inválido.').max(2100, 'Ano inválido.').nullable()).optional(),
  condition: enumOrNull(CONDITIONS, 'Estado de conservação inválido.'),
  amenity_ids: z.array(z.uuid('Característica inválida.')).max(80).optional(),

  sale_price: money,
  rental_price: money,
  condominium_fee: money,
  property_tax: money,
  property_tax_period: enumOrNull(['monthly', 'yearly'] as const, 'Periodicidade inválida.'),
  promotional_price: money,
  price_on_request: flag,
  accepts_financing: flag,
  accepts_exchange: flag,
  allows_negotiation: flag,
  is_exclusive: flag,

  videos: z.object({
    youtube: videoField(normalizeYoutube, 'Link do YouTube inválido.'),
    vimeo: videoField(normalizeVimeo, 'Link do Vimeo inválido.'),
    virtual_tour: videoField(normalizeTourUrl, 'Use um link https válido para o tour virtual.'),
  }).strict().optional(),

  show_on_home: flag,
  is_featured: flag,
  is_launch: flag,
  show_price: flag,
  show_full_address: flag,
  allows_visits: flag,
  allows_whatsapp: flag,
  slug: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toLowerCase() || null : emptyToNull(v)),
    z.string().max(160).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use apenas letras minúsculas, números e hífens.').nullable(),
  ).optional(),
  seo_title: text(70),
  seo_description: text(170),
}).strict().superRefine((v, ctx) => {
  if (v.promotional_price != null) {
    const base = v.purpose === 'rent' ? v.rental_price : v.sale_price;
    if (base != null && v.promotional_price >= base) {
      ctx.addIssue({ code: 'custom', path: ['promotional_price'], message: 'O valor promocional deve ser menor que o valor original.' });
    }
  }
  if (v.suites != null && v.bedrooms != null && v.suites > v.bedrooms) {
    ctx.addIssue({ code: 'custom', path: ['suites'], message: 'Suítes não podem exceder o número de quartos.' });
  }
});

export type PropertyInput = z.infer<typeof propertyInputSchema>;

export const createPropertySchema = z.object({
  creation_key: z.uuid().optional(),
  data: propertyInputSchema,
}).strict();

export const updatePropertySchema = z.object({
  version: z.number().int().min(1),
  data: propertyInputSchema,
}).strict();

export const PROPERTY_ACTIONS = [
  'publish', 'unpublish', 'archive', 'restore',
  'feature', 'unfeature',
  'mark_available', 'mark_reserved', 'mark_sold', 'mark_rented',
] as const;
export type PropertyAction = typeof PROPERTY_ACTIONS[number];

export const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  code: z.string().trim().max(30).optional(),
  city: z.string().trim().max(100).optional(),
  neighborhood: z.string().trim().max(100).optional(),
  type: z.enum(PROPERTY_TYPES).optional(),
  purpose: z.enum(PURPOSES).optional(),
  status: z.enum(PUBLICATION_STATUSES).optional(),
  availability: z.enum(AVAILABILITY_STATUSES).optional(),
  featured: z.enum(['1', 'true']).optional(),
  launch: z.enum(['1', 'true']).optional(),
  min_price: z.coerce.number().min(0).optional(),
  max_price: z.coerce.number().min(0).optional(),
  include_archived: z.enum(['1', 'true']).optional(),
  sort: z.enum(['updated_at', 'created_at', 'price', 'title', 'reference_code']).default('updated_at'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  page_size: z.coerce.number().int().min(1).max(50).default(12),
});
export type ListQuery = z.infer<typeof listQuerySchema>;
