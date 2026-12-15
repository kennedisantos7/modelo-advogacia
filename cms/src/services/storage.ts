import { mkdir, rm, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { HttpError } from '../http.js';

sharp.cache(false);

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const MAX_INPUT_PIXELS = 80_000_000; // ~ 80 MP — protege contra "decompression bombs"

export interface ProcessedImage {
  storagePath: string;
  thumbPath: string;
  width: number;
  height: number;
  sizeBytes: number;
}

/** Verifica a assinatura binária (magic bytes) — não confia em extensão nem Content-Type. */
export function sniffImageType(buf: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

export class MediaStorage {
  constructor(
    private readonly root: string,
    private readonly opts: { maxDimension: number; quality: number },
  ) {}

  resolve(relative: string): string {
    const full = path.resolve(this.root, relative);
    const rootWithSep = path.resolve(this.root) + path.sep;
    if (!full.startsWith(rootWithSep)) throw new Error('Caminho de mídia inválido.');
    return full;
  }

  /**
   * Valida e otimiza a imagem:
   * - confere assinatura binária e decodifica com sharp (rejeita arquivos corrompidos/disfarçados);
   * - corrige a orientação (EXIF) e redimensiona sem ampliar;
   * - re-codifica em WebP: TODOS os metadados (EXIF, GPS, XMP) são descartados.
   */
  async saveImage(folder: string, input: Buffer): Promise<ProcessedImage> {
    const sniffed = sniffImageType(input);
    if (!sniffed) throw new HttpError(415, 'Formato não suportado. Envie fotos JPEG, PNG ou WebP.');
    let meta: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
    try {
      meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    } catch {
      throw new HttpError(415, 'Arquivo de imagem inválido ou corrompido.');
    }
    if (!meta.format || !ALLOWED_FORMATS.has(meta.format) || meta.format !== sniffed) {
      throw new HttpError(415, 'Formato não suportado. Envie fotos JPEG, PNG ou WebP.');
    }
    if ((meta.width ?? 0) < 200 || (meta.height ?? 0) < 200) {
      throw new HttpError(422, 'Imagem muito pequena. Use fotos com pelo menos 200×200 pixels.');
    }
    if (meta.pages && meta.pages > 1) throw new HttpError(415, 'Imagens animadas não são aceitas.');

    const id = randomUUID();
    const dir = this.resolve(folder);
    await mkdir(dir, { recursive: true });
    const storagePath = path.posix.join(folder, `${id}.webp`);
    const thumbPath = path.posix.join(folder, `${id}_thumb.webp`);

    try {
      const base = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();
      const { data, info } = await base
        .clone()
        .resize({ width: this.opts.maxDimension, height: this.opts.maxDimension, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: this.opts.quality, effort: 4, smartSubsample: true })
        .toBuffer({ resolveWithObject: true });
      const thumb = await base
        .clone()
        .resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 78, effort: 4 })
        .toBuffer();
      await writeFile(this.resolve(storagePath), data);
      await writeFile(this.resolve(thumbPath), thumb);
      return { storagePath, thumbPath, width: info.width, height: info.height, sizeBytes: data.length };
    } catch (err) {
      await this.remove(storagePath, thumbPath);
      if (err instanceof HttpError) throw err;
      throw new HttpError(422, 'Não foi possível processar a imagem. Tente outro arquivo.');
    }
  }

  async copy(fromRelative: string, toFolder: string): Promise<string> {
    const ext = path.extname(fromRelative) || '.webp';
    const suffix = fromRelative.endsWith('_thumb.webp') ? '_thumb' : '';
    const target = path.posix.join(toFolder, `${randomUUID()}${suffix}${suffix ? '.webp' : ext}`);
    await mkdir(this.resolve(toFolder), { recursive: true });
    await copyFile(this.resolve(fromRelative), this.resolve(target));
    return target;
  }

  async remove(...relatives: Array<string | null | undefined>): Promise<void> {
    for (const rel of relatives) {
      if (!rel) continue;
      await rm(this.resolve(rel), { force: true }).catch(() => undefined);
    }
  }

  async removeFolder(folder: string): Promise<void> {
    await rm(this.resolve(folder), { recursive: true, force: true }).catch(() => undefined);
  }
}
