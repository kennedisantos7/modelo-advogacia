import { PGlite } from '@electric-sql/pglite';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createLimiters, type AppContext } from '../src/context.js';
import type { Db, Queryable } from '../src/db.js';
import type { Mailer, MailMessage } from '../src/mailer.js';
import { runMigrations } from '../src/migrate.js';
import { hashPassword } from '../src/security/crypto.js';
import { MediaStorage } from '../src/services/storage.js';

/** Adaptador PGlite (PostgreSQL real compilado em WASM) com a mesma interface Db do `pg`. */
export function createPgliteDb(pg: PGlite): Db {
  const wrap = (q: { query: PGlite['query'] }): Queryable => ({
    async query<T>(sql: string, params: unknown[] = []) {
      const r = await q.query<T>(sql, params as never[]);
      // PGlite informa affectedRows = 0 em SELECT; o `pg` informa o nº de linhas retornadas.
      return { rows: r.rows, rowCount: Math.max(r.affectedRows ?? 0, r.rows.length) };
    },
  });
  const base = wrap(pg);
  return {
    query: base.query,
    async exec(sql: string) { await pg.exec(sql); },
    async tx(fn) { return pg.transaction(async (tx) => fn(wrap(tx))); },
    async close() { await pg.close(); },
  };
}

export interface TestEnv {
  ctx: AppContext;
  app: ReturnType<typeof createApp>;
  mails: MailMessage[];
  close(): Promise<void>;
}

export async function setup(): Promise<TestEnv> {
  const pg = new PGlite();
  await pg.waitReady;
  const db = createPgliteDb(pg);
  await runMigrations(db, undefined, () => undefined);
  const uploadDir = await mkdtemp(path.join(os.tmpdir(), 'cms-test-'));
  const config = loadConfig({ NODE_ENV: 'test', UPLOAD_DIR: uploadDir, APP_URL: 'http://localhost:3000' });
  const mails: MailMessage[] = [];
  const mailer: Mailer = { configured: true, async send(m) { mails.push(m); } };
  const ctx: AppContext = {
    config, db, mailer,
    storage: new MediaStorage(uploadDir, { maxDimension: config.maxImageDimension, quality: config.imageQuality }),
    limiters: createLimiters(),
  };
  return {
    ctx,
    app: createApp(ctx),
    mails,
    async close() {
      await db.close();
      await rm(uploadDir, { recursive: true, force: true });
    },
  };
}

export async function createUser(db: Db, email: string, password: string, role: 'admin' | 'broker' = 'admin', name = 'Corretor Teste'): Promise<string> {
  const hash = await hashPassword(password);
  return db.tx(async (tx) => {
    const { rows } = await tx.query<{ id: string }>('INSERT INTO profiles (full_name, email, role) VALUES ($1,$2,$3) RETURNING id', [name, email, role]);
    await tx.query('INSERT INTO auth_credentials (profile_id, password_hash) VALUES ($1,$2)', [rows[0]!.id, hash]);
    return rows[0]!.id;
  });
}

export interface Session {
  cookie: string;
  csrf: string;
  agent: {
    get(url: string): request.Test;
    post(url: string): request.Test;
    put(url: string): request.Test;
    patch(url: string): request.Test;
    delete(url: string): request.Test;
  };
}

export async function login(app: TestEnv['app'], email: string, password: string): Promise<Session> {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login falhou: ${res.status} ${JSON.stringify(res.body)}`);
  const setCookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
  const me = await request(app).get('/api/admin/me').set('Cookie', cookie);
  const csrf = me.body.csrf_token as string;
  const withAuth = (t: request.Test) => t.set('Cookie', cookie).set('X-CSRF-Token', csrf);
  return {
    cookie,
    csrf,
    agent: {
      get: (u) => withAuth(request(app).get(u)),
      post: (u) => withAuth(request(app).post(u)),
      put: (u) => withAuth(request(app).put(u)),
      patch: (u) => withAuth(request(app).patch(u)),
      delete: (u) => withAuth(request(app).delete(u)),
    },
  };
}

export async function makeJpeg(width = 800, height = 600, withGps = false): Promise<Buffer> {
  let img = sharp({ create: { width, height, channels: 3, background: { r: 51, g: 94, b: 234 } } }).jpeg({ quality: 90 });
  if (withGps) {
    img = img.withMetadata({
      exif: {
        IFD0: { Copyright: 'Teste', Make: 'CameraTeste' },
        IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '23/1 25/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '51/1 56/1 0/1' },
      },
    });
  }
  return img.toBuffer();
}

export const fullPropertyData = {
  title: 'Casa contemporânea em condomínio',
  property_type: 'casa',
  purpose: 'sale',
  short_description: 'Casa ampla com piscina e área gourmet na Zona Sul.',
  description: 'Projeto contemporâneo em condomínio fechado, com iluminação natural, ventilação cruzada e integração total entre área social e lazer privativo.',
  location: { zip_code: '87000-000', state: 'pr', city: 'Maringá', neighborhood: 'Zona Sul', street: 'Rua Teste', street_number: '100' },
  built_area: 280,
  bedrooms: 3,
  suites: 3,
  bathrooms: 4,
  parking_spaces: 4,
  sale_price: 1850000,
  condominium_fee: 1150.5,
  property_tax: 3400,
  property_tax_period: 'yearly',
  accepts_financing: true,
};
