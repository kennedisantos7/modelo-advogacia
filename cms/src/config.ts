import path from 'node:path';

export interface AppConfig {
  env: 'development' | 'production' | 'test';
  port: number;
  /** URL pública do painel (ex.: https://admin.seudominio.com.br). Usada para checar Origin e montar links de e-mail. */
  appUrl: string;
  /** URL do site público (botão "Visualizar site"). */
  publicSiteUrl: string;
  databaseUrl: string;
  databaseSsl: boolean;
  uploadDir: string;
  maxUploadMb: number;
  maxPhotosPerProperty: number;
  maxImageDimension: number;
  imageQuality: number;
  sessionTtlHours: number;
  cookieSecure: boolean;
  trustProxy: boolean;
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
  } | null;
}

function int(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = value === undefined || value === '' ? fallback : Number.parseInt(value, 10);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error(`Valor inválido de configuração: ${value} (esperado entre ${min} e ${max})`);
  }
  return n;
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = (env.NODE_ENV === 'production' || env.NODE_ENV === 'test') ? env.NODE_ENV : 'development';
  const isProd = nodeEnv === 'production';

  const databaseUrl = env.DATABASE_URL ?? '';
  if (!databaseUrl && nodeEnv !== 'test') {
    throw new Error('DATABASE_URL não definida. Configure a conexão com o PostgreSQL (veja cms/.env.example).');
  }
  const appUrl = (env.APP_URL ?? (isProd ? '' : 'http://localhost:3000')).replace(/\/+$/, '');
  if (!appUrl) throw new Error('APP_URL é obrigatória em produção (ex.: https://admin.seudominio.com.br).');

  const smtpHost = env.SMTP_HOST ?? '';
  const smtp = smtpHost
    ? {
        host: smtpHost,
        port: int(env.SMTP_PORT, 587, 1, 65535),
        secure: bool(env.SMTP_SECURE, false),
        user: env.SMTP_USER ?? '',
        pass: env.SMTP_PASS ?? '',
        from: env.SMTP_FROM ?? env.SMTP_USER ?? '',
      }
    : null;

  return {
    env: nodeEnv,
    port: int(env.PORT, 3000, 1, 65535),
    appUrl,
    publicSiteUrl: (env.PUBLIC_SITE_URL ?? '/').replace(/\/+$/, '') || '/',
    databaseUrl,
    databaseSsl: bool(env.DATABASE_SSL, false),
    uploadDir: path.resolve(env.UPLOAD_DIR ?? './uploads'),
    maxUploadMb: int(env.MAX_UPLOAD_MB, 15, 1, 50),
    maxPhotosPerProperty: int(env.MAX_PHOTOS_PER_PROPERTY, 40, 1, 200),
    maxImageDimension: int(env.MAX_IMAGE_DIMENSION, 2400, 800, 6000),
    imageQuality: int(env.IMAGE_QUALITY, 84, 50, 100),
    sessionTtlHours: int(env.SESSION_TTL_HOURS, 12, 1, 720),
    cookieSecure: bool(env.COOKIE_SECURE, isProd),
    trustProxy: bool(env.TRUST_PROXY, isProd),
    smtp,
  };
}
