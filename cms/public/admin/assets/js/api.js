/* Cliente HTTP do painel: JSON, token CSRF, tratamento de falhas de rede e sessão expirada. */

let csrfToken = '';

export function setCsrf(token) {
  csrfToken = token || '';
}

export class ApiError extends Error {
  constructor(status, body) {
    super((body && body.error) || (status === 0 ? 'Sem conexão com o servidor. Verifique sua internet e tente novamente.' : 'Erro inesperado.'));
    this.status = status;
    this.body = body || {};
    this.fields = (body && body.fields) || {};
  }
}

function onUnauthorized() {
  // Sessão expirada: volta para o login (os dados do formulário ficam salvos localmente no navegador).
  window.dispatchEvent(new CustomEvent('cms:unauthorized'));
}

export async function api(method, url, body, opts = {}) {
  const headers = { Accept: 'application/json' };
  const init = { method, headers, credentials: 'same-origin' };
  if (method !== 'GET') headers['X-CSRF-Token'] = csrfToken;
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  if (opts.signal) init.signal = opts.signal;
  let res;
  try {
    res = await fetch(url, init);
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    throw new ApiError(0, null);
  }
  let data = null;
  const text = await res.text();
  if (text) {
    try { data = JSON.parse(text); } catch { data = { error: 'Resposta inválida do servidor.' }; }
  }
  if (!res.ok) {
    if (res.status === 401 && !opts.allow401) onUnauthorized();
    throw new ApiError(res.status, data);
  }
  return data;
}

export const get = (url, opts) => api('GET', url, undefined, opts);
export const post = (url, body, opts) => api('POST', url, body ?? {}, opts);
export const put = (url, body, opts) => api('PUT', url, body, opts);
export const patch = (url, body, opts) => api('PATCH', url, body, opts);
export const del = (url, body, opts) => api('DELETE', url, body ?? {}, opts);

/** Upload com barra de progresso (XHR, pois fetch não informa progresso de envio). */
export function uploadFile(url, file, { method = 'POST', fields = {}, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-CSRF-Token', csrfToken);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let data;
      try { data = xhr.responseText ? JSON.parse(xhr.responseText) : null; } catch { data = null; }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else {
        if (xhr.status === 401) onUnauthorized();
        reject(new ApiError(xhr.status, data));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, null));
    xhr.ontimeout = () => reject(new ApiError(0, null));
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    fd.append('file', file);
    xhr.send(fd);
  });
}
