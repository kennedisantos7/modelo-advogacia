import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from './db.js';

export const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

/**
 * Aplica migrations versionadas (arquivos NNN_nome.sql) em ordem, uma única vez cada.
 * Cada arquivo roda dentro de uma transação. Migrations já aplicadas nunca são reexecutadas.
 */
export async function runMigrations(db: Db, dir = MIGRATIONS_DIR, log: (msg: string) => void = console.log): Promise<string[]> {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const files = (await readdir(dir)).filter((f) => /^\d{3,}_[a-z0-9_]+\.sql$/.test(f)).sort();
  const { rows } = await db.query<{ version: string }>('SELECT version FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.version));
  const done: string[] = [];
  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    if (applied.has(version)) continue;
    const sql = await readFile(path.join(dir, file), 'utf8');
    await db.exec(`BEGIN;\n${sql}\nINSERT INTO schema_migrations (version) VALUES ('${version.replace(/'/g, "''")}');\nCOMMIT;`)
      .catch(async (err: unknown) => {
        await db.exec('ROLLBACK').catch(() => undefined);
        throw err;
      });
    log(`[migrate] aplicada: ${version}`);
    done.push(version);
  }
  return done;
}
