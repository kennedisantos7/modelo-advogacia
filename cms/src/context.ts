import type { AppConfig } from './config.js';
import type { Db } from './db.js';
import type { Mailer } from './mailer.js';
import { RateLimiter } from './security/rateLimit.js';
import type { MediaStorage } from './services/storage.js';

export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  role: 'admin' | 'broker';
}

export interface AuthContext {
  sessionId: string;
  csrfToken: string;
  user: AuthUser;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}

export interface AppContext {
  config: AppConfig;
  db: Db;
  mailer: Mailer;
  storage: MediaStorage;
  limiters: {
    loginIp: RateLimiter;
    loginAccount: RateLimiter;
    forgot: RateLimiter;
    reset: RateLimiter;
    upload: RateLimiter;
    mutation: RateLimiter;
  };
}

export function createLimiters(): AppContext['limiters'] {
  const MIN = 60_000;
  return {
    loginIp: new RateLimiter(20, 15 * MIN),
    loginAccount: new RateLimiter(5, 15 * MIN),
    forgot: new RateLimiter(3, 60 * MIN),
    reset: new RateLimiter(10, 15 * MIN),
    upload: new RateLimiter(150, 10 * MIN),
    mutation: new RateLimiter(400, 5 * MIN),
  };
}
