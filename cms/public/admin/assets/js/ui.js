/* Utilitários de interface. Todo conteúdo dinâmico passa por escape (proteção contra XSS). */

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
export function esc(value) {
  return String(value ?? '').replace(/[&<>"'`]/g, (c) => ESC[c]);
}

/** Marca um trecho de HTML como confiável (gerado pelo próprio código, nunca pelo usuário). */
export class Raw {
  constructor(html) { this.html = html; }
  toString() { return this.html; }
}
export const raw = (s) => new Raw(s);

/** Template tag: escapa todas as interpolações, exceto Raw e arrays de Raw. */
export function html(strings, ...values) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < values.length) {
      const v = values[i];
      if (v instanceof Raw) out += v.html;
      else if (Array.isArray(v)) out += v.map((x) => (x instanceof Raw ? x.html : esc(x))).join('');
      else if (v === false || v === null || v === undefined) out += '';
      else out += esc(v);
    }
  });
  return raw(out);
}

export function icon(name, cls = 'ico') {
  return raw(`<svg class="${cls}" aria-hidden="true"><use href="/admin/assets/icons.svg#${name}"></use></svg>`);
}

export function $(sel, root = document) { return root.querySelector(sel); }
export function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

// ---------------------------------------------------------------- formatação
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 });
const brlInt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export function money(v, cents = false) {
  if (v === null || v === undefined || v === '') return '—';
  return (cents ? brl : brlInt).format(Number(v));
}
export function dateTime(v) {
  if (!v) return '—';
  return new Date(v).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function date(v) {
  if (!v) return '—';
  return new Date(v).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
export function relTime(v) {
  if (!v) return '';
  const diff = (Date.now() - new Date(v).getTime()) / 1000;
  if (diff < 60) return 'agora mesmo';
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  if (diff < 86400 * 7) return `há ${Math.floor(diff / 86400)} dia(s)`;
  return date(v);
}
export function initials(name) {
  return String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '··';
}

// ---------------------------------------------------------------- máscara monetária (pt-BR)
export function parseMoney(str) {
  const digits = String(str || '').replace(/\D/g, '');
  if (!digits) return null;
  return Number(digits) / 100;
}
export function formatMoneyInput(n) {
  if (n === null || n === undefined || n === '') return '';
  return Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function attachMoneyMask(input) {
  input.addEventListener('input', () => {
    const v = parseMoney(input.value);
    input.value = v === null ? '' : formatMoneyInput(v);
    input.setSelectionRange(input.value.length, input.value.length);
  });
}
export function parseNumber(str) {
  if (str === null || str === undefined) return null;
  const s = String(str).trim().replace(/\./g, '').replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

// ---------------------------------------------------------------- toast
export function toast(message, type = 'success', timeout = 4500) {
  const host = document.getElementById('toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = html`${icon(type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check-circle')}<span>${message}</span><button type="button" aria-label="Fechar">${icon('x')}</button>`.html;
  el.querySelector('button').addEventListener('click', () => el.remove());
  host.appendChild(el);
  if (timeout) setTimeout(() => el.remove(), timeout);
}

// ---------------------------------------------------------------- modal de confirmação
export function confirmDialog({ title, message, confirmLabel = 'Confirmar', danger = false, requireText = null, requireLabel = '' }) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'modal-title');
    wrap.innerHTML = html`
      <div class="modal__box">
        ${danger ? html`<span class="modal__icon">${icon('alert')}</span>` : ''}
        <div class="stack-6">
          <h2 class="h2" id="modal-title">${title}</h2>
          <p class="muted">${message}</p>
        </div>
        ${requireText ? html`<div class="field"><label for="modal-confirm-input">${requireLabel}</label><input class="input" id="modal-confirm-input" autocomplete="off" spellcheck="false"></div>` : ''}
        <div class="modal__actions">
          <button type="button" class="btn btn--ghost" data-act="cancel">Cancelar</button>
          <button type="button" class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-act="ok" ${requireText ? 'disabled' : ''}>${confirmLabel}</button>
        </div>
      </div>`.html;
    document.body.appendChild(wrap);
    document.body.classList.add('no-scroll');
    const ok = wrap.querySelector('[data-act="ok"]');
    const input = wrap.querySelector('#modal-confirm-input');
    const close = (val) => {
      wrap.remove();
      document.body.classList.remove('no-scroll');
      document.removeEventListener('keydown', onKey);
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      resolve(val === true && requireText ? input.value : val);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') close(false);
      if (e.key === 'Tab') {
        const f = $$('button:not(:disabled), input', wrap);
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(false); });
    wrap.querySelector('[data-act="cancel"]').addEventListener('click', () => close(false));
    ok.addEventListener('click', () => close(true));
    if (input) {
      input.addEventListener('input', () => { ok.disabled = input.value.trim().toUpperCase() !== String(requireText).toUpperCase(); });
      input.focus();
    } else ok.focus();
  });
}

/** Coloca um botão em estado de carregamento; devolve função para restaurar. */
export function busy(btn, label) {
  if (!btn) return () => undefined;
  const prev = btn.innerHTML;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  btn.innerHTML = html`<span class="spinner" aria-hidden="true"></span>${label || ''}`.html;
  return () => {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    btn.innerHTML = prev;
  };
}

/** Mostra erros de campo vindos do backend (ou validação local). */
export function showFieldErrors(root, fields) {
  $$('[data-error-for]', root).forEach((el) => { el.hidden = true; el.textContent = ''; });
  $$('[aria-invalid="true"]', root).forEach((el) => el.removeAttribute('aria-invalid'));
  let first = null;
  for (const [name, msg] of Object.entries(fields || {})) {
    const err = root.querySelector(`[data-error-for="${CSS.escape(name)}"]`);
    if (err) { err.textContent = msg; err.hidden = false; }
    const input = root.querySelector(`[name="${CSS.escape(name)}"]`);
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      if (!first) first = input;
    }
  }
  return first;
}
