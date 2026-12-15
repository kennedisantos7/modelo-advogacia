/* Shell do painel: sessão, menu responsivo e roteamento (History API). */
import { get, post, setCsrf } from './api.js';
import { $, $$, initials, toast } from './ui.js';
import { renderDashboard } from './views/dashboard.js';
import { renderList } from './views/list.js';
import { renderForm } from './views/form.js';
import { renderSettings } from './views/settings.js';
import { renderPreview } from './views/preview.js';

export const state = { me: null };

const view = $('#view');
const sidebar = $('#sidebar');
const backdrop = $('#backdrop');
const menuToggle = $('#menu-toggle');

// ---------------------------------------------------------------- navegação protegida contra perda de dados
let leaveGuard = null; // função que retorna true se há alterações não salvas
export function setLeaveGuard(fn) { leaveGuard = fn; }
window.addEventListener('beforeunload', (e) => {
  if (leaveGuard && leaveGuard()) { e.preventDefault(); e.returnValue = ''; }
});

function confirmLeave() {
  if (leaveGuard && leaveGuard()) {
    return window.confirm('Há alterações não salvas. Deseja sair mesmo assim?');
  }
  return true;
}

const routes = [
  [/^\/admin\/?$/, 'dashboard', () => renderDashboard(view)],
  [/^\/admin\/imoveis\/?$/, 'list', () => renderList(view, {})],
  [/^\/admin\/lancamentos\/?$/, 'launch', () => renderList(view, { launch: true })],
  [/^\/admin\/imoveis\/novo\/?$/, 'new', () => renderForm(view, null)],
  [/^\/admin\/imoveis\/([0-9a-f-]{36})\/editar\/?$/, 'list', (m) => renderForm(view, m[1])],
  [/^\/admin\/imoveis\/([0-9a-f-]{36})\/visualizar\/?$/, 'list', (m) => renderPreview(view, m[1])],
  [/^\/admin\/configuracoes\/?$/, 'settings', () => renderSettings(view)],
];

let renderToken = 0;
async function render() {
  const token = ++renderToken;
  setLeaveGuard(null);
  closeMenu();
  const path = location.pathname;
  const route = routes.find(([re]) => re.test(path));
  $$('[data-nav]').forEach((a) => a.classList.toggle('is-active', route && a.dataset.nav === route[1]));
  if (!route) {
    view.innerHTML = '<div class="card"><div class="empty"><h1 class="h2">Página não encontrada</h1><a class="btn btn--primary" href="/admin" data-link>Ir para a visão geral</a></div></div>';
    return;
  }
  window.scrollTo(0, 0);
  try {
    await route[2](path.match(route[0]));
  } catch (err) {
    if (token !== renderToken) return;
    console.error(err);
    view.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'card';
    box.innerHTML = '<div class="empty"><span class="empty__icon"><svg class="ico" aria-hidden="true"><use href="/admin/assets/icons.svg#alert"></use></svg></span><h1 class="h2">Não foi possível carregar</h1><p></p><button class="btn btn--primary" type="button">Tentar novamente</button></div>';
    box.querySelector('p').textContent = err.message || 'Erro inesperado.';
    box.querySelector('button').addEventListener('click', render);
    view.appendChild(box);
  }
  if (token === renderToken) view.focus({ preventScroll: true });
}

export function navigate(url, { replace = false, force = false } = {}) {
  if (!force && !confirmLeave()) return;
  setLeaveGuard(null);
  if (replace) history.replaceState(null, '', url);
  else history.pushState(null, '', url);
  render();
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigate(a.getAttribute('href'));
});
window.addEventListener('popstate', () => render());

// ---------------------------------------------------------------- menu mobile
function openMenu() {
  sidebar.classList.add('is-open');
  backdrop.hidden = false;
  menuToggle.setAttribute('aria-expanded', 'true');
  document.body.classList.add('no-scroll');
}
function closeMenu() {
  sidebar.classList.remove('is-open');
  backdrop.hidden = true;
  menuToggle.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('no-scroll');
}
menuToggle.addEventListener('click', () => (sidebar.classList.contains('is-open') ? closeMenu() : openMenu()));
backdrop.addEventListener('click', closeMenu);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

// ---------------------------------------------------------------- sessão
window.addEventListener('cms:unauthorized', () => {
  setLeaveGuard(null);
  location.replace('/admin/login?expired=1');
});

$('#logout').addEventListener('click', async () => {
  if (!confirmLeave()) return;
  setLeaveGuard(null);
  try {
    await post('/api/auth/logout');
  } catch {
    toast('Não foi possível encerrar a sessão no servidor. Tente novamente.', 'error');
    return;
  }
  location.replace('/admin/login');
});

// ---------------------------------------------------------------- conexão
let offlineBar = null;
function updateOnline() {
  if (navigator.onLine) {
    if (offlineBar) { offlineBar.remove(); offlineBar = null; toast('Conexão restabelecida.', 'info', 2500); }
  } else if (!offlineBar) {
    offlineBar = document.createElement('div');
    offlineBar.className = 'offline-bar';
    offlineBar.setAttribute('role', 'alert');
    offlineBar.textContent = 'Você está sem internet. Os dados preenchidos continuam na tela; salve quando a conexão voltar.';
    document.body.appendChild(offlineBar);
  }
}
window.addEventListener('online', updateOnline);
window.addEventListener('offline', updateOnline);

async function boot() {
  const me = await get('/api/admin/me');
  state.me = me;
  setCsrf(me.csrf_token);
  $('#user-name').textContent = me.user.full_name;
  $('#user-email').textContent = me.user.email;
  $('#user-initials').textContent = initials(me.user.full_name);
  const site = $('#view-site');
  site.href = me.public_site_url || '/';
  updateOnline();
  await render();
}

boot().catch((err) => {
  view.textContent = err.message || 'Falha ao iniciar o painel.';
});
