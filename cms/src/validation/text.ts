/**
 * Sanitização de texto puro. Todo conteúdo do CMS é texto (não HTML):
 * removemos tags e caracteres de controle na entrada e o front-end sempre
 * renderiza com escape (textContent). Não há campo que aceite HTML/scripts.
 */
export function cleanText(value: string, multiline = false): string {
  let v = value.normalize('NFC');
  v = v.replace(/<\/?[a-zA-Z!][^>]*>/g, ''); // remove tags HTML
  v = multiline
    ? v.replace(/[^\S\n]*\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '') // eslint-disable-line no-control-regex
    : v.replace(/[\u0000-\u001F\u007F]/g, ' '); // eslint-disable-line no-control-regex
  v = multiline ? v.replace(/\n{3,}/g, '\n\n') : v.replace(/\s{2,}/g, ' ');
  return v.trim();
}

export function slugify(value: string, max = 80): string {
  const s = value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
  return s;
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

export function normalizeYoutube(url: string): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^(www\.|m\.)/, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1] ?? null;
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else {
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([^/?#]+)/);
      id = m?.[1] ?? null;
    }
  }
  return id && YT_ID.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
}

export function normalizeVimeo(url: string): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^www\./, '');
  let m: RegExpMatchArray | null = null;
  if (host === 'vimeo.com') m = u.pathname.match(/^\/(\d{5,12})(?:\/([a-f0-9]{6,20}))?\/?$/);
  else if (host === 'player.vimeo.com') m = u.pathname.match(/^\/video\/(\d{5,12})\/?$/);
  if (!m) return null;
  return m[2] ? `https://vimeo.com/${m[1]}/${m[2]}` : `https://vimeo.com/${m[1]}`;
}

/** Tour virtual: apenas links https comuns (sem credenciais, sem javascript:, sem HTML). */
export function normalizeTourUrl(url: string): string | null {
  let u: URL;
  try { u = new URL(url.trim()); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  if (u.username || u.password) return null;
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)) return null;
  const out = u.toString();
  return out.length <= 500 ? out : null;
}
