/* Login, recuperação e redefinição de senha. */
import { ApiError, post } from './api.js';
import { $, busy, html, icon, showFieldErrors } from './ui.js';

const page = document.querySelector('[data-page]')?.dataset.page;
const alertBox = $('#form-alert');

function showAlert(type, message) {
  alertBox.className = `alert alert--${type}`;
  alertBox.innerHTML = html`${icon(type === 'error' ? 'alert' : type === 'success' ? 'check-circle' : 'info')}<span>${message}</span>`.html;
  alertBox.hidden = false;
}

function setupPasswordToggle() {
  const btn = $('#toggle-password');
  const input = $('#password');
  if (!btn || !input) return;
  btn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', String(show));
    btn.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
    btn.innerHTML = icon(show ? 'eye-off' : 'eye').html;
  });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

if (page === 'login') {
  setupPasswordToggle();
  const form = $('#login-form');
  const params = new URLSearchParams(location.search);
  if (params.get('reset') === '1') showAlert('success', 'Senha alterada com sucesso. Entre com a nova senha.');
  if (params.get('expired') === '1') showAlert('info', 'Sua sessão expirou. Entre novamente para continuar.');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.hidden = true;
    const email = form.email.value.trim();
    const password = form.password.value;
    const errors = {};
    if (!EMAIL_RE.test(email)) errors.email = 'Informe um e-mail válido.';
    if (!password) errors.password = 'Informe a senha.';
    const first = showFieldErrors(form, errors);
    if (first) { first.focus(); return; }

    const restore = busy($('#submit'), 'Entrando…');
    try {
      await post('/api/auth/login', { email, password }, { allow401: true });
      location.replace('/admin');
    } catch (err) {
      restore();
      if (err instanceof ApiError && err.fields && Object.keys(err.fields).length) showFieldErrors(form, err.fields);
      showAlert('error', err.message);
      form.password.select();
    }
  });
}

if (page === 'forgot') {
  const form = $('#forgot-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.hidden = true;
    const email = form.email.value.trim();
    const first = showFieldErrors(form, EMAIL_RE.test(email) ? {} : { email: 'Informe um e-mail válido.' });
    if (first) { first.focus(); return; }
    const restore = busy($('#submit'), 'Enviando…');
    try {
      const res = await post('/api/auth/forgot-password', { email });
      showAlert('success', res.message);
      form.reset();
    } catch (err) {
      showAlert('error', err.message);
    } finally {
      restore();
    }
  });
}

if (page === 'reset') {
  setupPasswordToggle();
  const form = $('#reset-form');
  const token = new URLSearchParams(location.search).get('token') || '';
  // Remove o token da barra de endereço/histórico.
  history.replaceState(null, '', location.pathname);
  if (!token) {
    showAlert('error', 'Link inválido. Solicite uma nova recuperação de senha.');
    form.hidden = true;
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.hidden = true;
    const password = form.password.value;
    const errors = {};
    if (password.length < 10) errors.password = 'Use pelo menos 10 caracteres.';
    else if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) errors.password = 'Use letras e números.';
    if (form.confirm.value !== password) errors.confirm = 'As senhas não conferem.';
    const first = showFieldErrors(form, errors);
    if (first) { first.focus(); return; }
    const restore = busy($('#submit'), 'Salvando…');
    try {
      await post('/api/auth/reset-password', { token, password });
      location.replace('/admin/login?reset=1');
    } catch (err) {
      restore();
      if (err.fields) showFieldErrors(form, err.fields);
      showAlert('error', err.message);
    }
  });
}
