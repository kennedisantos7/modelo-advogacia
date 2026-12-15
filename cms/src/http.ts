import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { pgConstraint, pgErrorCode } from './db.js';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fields?: Record<string, string>,
    public readonly extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function zodFields(err: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of err.issues) {
    // O formulário envia { data: {...} }: os campos são reportados sem o prefixo "data.".
    const key = issue.path.join('.').replace(/^data\./, '') || '_';
    fields[key] ??= issue.message;
  }
  return fields;
}

const CONSTRAINT_MESSAGES: Array<[RegExp, string, string]> = [
  [/reference_code/, 'reference_code', 'Este código de referência já está em uso.'],
  [/slug/, 'slug', 'Este slug já está em uso por outro imóvel.'],
  [/email/, 'email', 'Este e-mail já está cadastrado.'],
  [/creation_key/, '_', 'Este cadastro já foi enviado.'],
];

/** Tratamento centralizado: nunca expõe stack trace nem detalhes internos ao cliente. */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    if (err.extra?.retryAfter) res.setHeader('Retry-After', String(err.extra.retryAfter));
    res.status(err.status).json({ error: err.message, fields: err.fields, ...err.extra });
    return;
  }
  if (err instanceof ZodError) {
    res.status(422).json({ error: 'Verifique os campos destacados.', fields: zodFields(err) });
    return;
  }
  const code = pgErrorCode(err);
  if (code === '23505') {
    const c = pgConstraint(err);
    const hit = CONSTRAINT_MESSAGES.find(([re]) => re.test(c));
    res.status(409).json({
      error: hit?.[2] ?? 'Registro duplicado.',
      fields: hit ? { [hit[1]]: hit[2] } : undefined,
    });
    return;
  }
  if (code === '23514' || code === '22P02' || code === '22003') {
    res.status(422).json({ error: 'Dados inválidos. Revise os valores informados.' });
    return;
  }
  // multer
  if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: 'Arquivo maior que o limite permitido.' });
    return;
  }
  if (err && typeof err === 'object' && 'type' in err && (err as { type: string }).type === 'entity.too.large') {
    res.status(413).json({ error: 'Requisição muito grande.' });
    return;
  }
  if (err && typeof err === 'object' && 'type' in err && (err as { type: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: 'JSON inválido.' });
    return;
  }
  console.error(`[erro] ${req.method} ${req.path}:`, err);
  res.status(500).json({ error: 'Erro interno. Tente novamente em instantes.' });
}
