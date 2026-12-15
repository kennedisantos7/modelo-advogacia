/**
 * Provisionamento seguro de administradores (não existe cadastro público).
 *
 * Uso (dentro do container ou com DATABASE_URL configurada):
 *   node dist/scripts/create-admin.js --email corretor@exemplo.com --name "José Luiz" [--role admin|broker] [--reset-password]
 *
 * A senha é lida da variável ADMIN_PASSWORD (apenas para este comando) ou digitada no terminal.
 * Ela nunca é passada por argumento de linha de comando (que fica no histórico do shell).
 */
import { createInterface } from 'node:readline';
import { loadConfig } from '../config.js';
import { createPgDb } from '../db.js';
import { runMigrations } from '../migrate.js';
import { hashPassword, validatePasswordStrength } from '../security/crypto.js';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function prompt(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
      out._writeToOutput = (s: string) => {
        if (s.includes(question)) out.output.write(s);
        else out.output.write('*');
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

const email = (arg('email') ?? '').trim().toLowerCase();
const name = (arg('name') ?? '').trim();
const role = (arg('role') ?? 'admin') as 'admin' | 'broker';
const reset = process.argv.includes('--reset-password');

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Informe um e-mail válido: --email corretor@exemplo.com');
  process.exit(1);
}
if (!['admin', 'broker'].includes(role)) {
  console.error('--role deve ser admin ou broker');
  process.exit(1);
}

let password = process.env.ADMIN_PASSWORD ?? '';
if (!password) {
  password = await prompt('Senha (mín. 10 caracteres, letras e números): ', true);
  const confirm = await prompt('Confirme a senha: ', true);
  if (password !== confirm) {
    console.error('As senhas não conferem.');
    process.exit(1);
  }
}
const weak = validatePasswordStrength(password);
if (weak) {
  console.error(weak);
  process.exit(1);
}

const config = loadConfig();
const db = createPgDb(config.databaseUrl, config.databaseSsl);
try {
  await runMigrations(db);
  const hash = await hashPassword(password);
  const { rows } = await db.query<{ id: string }>('SELECT id FROM profiles WHERE lower(email) = $1', [email]);
  const existing = rows[0];
  if (existing && !reset) {
    console.error('Já existe um usuário com este e-mail. Use --reset-password para redefinir a senha.');
    process.exitCode = 1;
  } else if (existing) {
    await db.tx(async (tx) => {
      await tx.query(
        `INSERT INTO auth_credentials (profile_id, password_hash) VALUES ($1, $2)
         ON CONFLICT (profile_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, password_updated_at = now()`,
        [existing.id, hash]);
      await tx.query('DELETE FROM auth_sessions WHERE profile_id = $1', [existing.id]);
    });
    console.log(`Senha redefinida para ${email}. Sessões anteriores foram encerradas.`);
  } else {
    if (name.length < 2) {
      console.error('Informe o nome: --name "Nome do corretor"');
      process.exitCode = 1;
    } else {
      await db.tx(async (tx) => {
        const ins = await tx.query<{ id: string }>(
          'INSERT INTO profiles (full_name, email, role) VALUES ($1, $2, $3) RETURNING id', [name, email, role]);
        await tx.query('INSERT INTO auth_credentials (profile_id, password_hash) VALUES ($1, $2)', [ins.rows[0]!.id, hash]);
      });
      console.log(`Usuário ${role} criado: ${email}`);
    }
  }
} finally {
  await db.close();
}
