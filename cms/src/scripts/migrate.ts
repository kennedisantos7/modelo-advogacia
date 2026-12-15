import { loadConfig } from '../config.js';
import { createPgDb } from '../db.js';
import { runMigrations } from '../migrate.js';

const config = loadConfig();
const db = createPgDb(config.databaseUrl, config.databaseSsl);
try {
  const applied = await runMigrations(db);
  console.log(applied.length ? `[migrate] ${applied.length} migration(s) aplicada(s).` : '[migrate] banco já está atualizado.');
} finally {
  await db.close();
}
