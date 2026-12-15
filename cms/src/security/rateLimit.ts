import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../http.js';

/**
 * Rate limiter em memória (janela deslizante). Adequado para uma instância única do serviço.
 * Para várias réplicas, substitua o `store` por Redis/Postgres mantendo a mesma interface.
 */
export class RateLimiter {
  private hits = new Map<string, number[]>();

  constructor(private readonly limit: number, private readonly windowMs: number) {}

  /** Registra uma tentativa. Retorna segundos até liberar, ou 0 se permitido. */
  consume(key: string, now = Date.now()): number {
    const from = now - this.windowMs;
    const list = (this.hits.get(key) ?? []).filter((t) => t > from);
    if (list.length >= this.limit) {
      this.hits.set(key, list);
      return Math.ceil(((list[0] ?? now) + this.windowMs - now) / 1000);
    }
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 10_000) this.sweep(now);
    return 0;
  }

  /** Consulta sem registrar tentativa. Retorna segundos até liberar, ou 0. */
  peek(key: string, now = Date.now()): number {
    const from = now - this.windowMs;
    const list = (this.hits.get(key) ?? []).filter((t) => t > from);
    if (list.length < this.limit) return 0;
    return Math.ceil(((list[0] ?? now) + this.windowMs - now) / 1000);
  }

  reset(key: string): void {
    this.hits.delete(key);
  }

  private sweep(now: number): void {
    const from = now - this.windowMs;
    for (const [k, list] of this.hits) {
      if (!list.some((t) => t > from)) this.hits.delete(k);
    }
  }
}

export function enforce(limiter: RateLimiter, key: string, message = 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'): void {
  const wait = limiter.consume(key);
  if (wait > 0) throw new HttpError(429, message, undefined, { retryAfter: wait });
}

export function rateLimitMiddleware(limiter: RateLimiter, keyFn: (req: Request) => string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    enforce(limiter, keyFn(req));
    next();
  };
}
