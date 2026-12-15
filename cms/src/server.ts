import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createLimiters } from './context.js';
import { createPgDb } from './db.js';
import { createMailer } from './mailer.js';
import { runMigrations } from './migrate.js';
import { MediaStorage } from './services/storage.js';

const config = loadConfig();
const db = createPgDb(config.databaseUrl, config.databaseSsl);

await runMigrations(db);

const storage = new MediaStorage(config.uploadDir, { maxDimension: config.maxImageDimension, quality: config.imageQuality });
const app = createApp({ config, db, storage, mailer: createMailer(config), limiters: createLimiters() });

// Limpeza periódica de sessões e tokens expirados.
const cleanup = setInterval(() => {
  db.query("DELETE FROM auth_sessions WHERE expires_at < now()")
    .then(() => db.query("DELETE FROM password_reset_tokens WHERE expires_at < now() - interval '1 day'"))
    .catch((err: Error) => console.error('[cleanup]', err.message));
}, 60 * 60 * 1000);
cleanup.unref();

const server = app.listen(config.port, () => {
  console.log(`[cms] painel em ${config.appUrl}/admin (porta ${config.port}, ${config.env})`);
});

function shutdown() {
  server.close(() => {
    db.close().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
