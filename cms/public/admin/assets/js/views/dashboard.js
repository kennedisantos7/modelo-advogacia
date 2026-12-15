import { get } from '../api.js';
import { ACTIVITY_LABEL } from '../options.js';
import { html, icon, raw, relTime, dateTime } from '../ui.js';
import { state } from '../app.js';

const STATS = [
  ['total', 'Total de imóveis', 'building', '/admin/imoveis?include_archived=1'],
  ['available', 'Disponíveis', 'check-circle', '/admin/imoveis?availability=available'],
  ['published', 'Publicados', 'send', '/admin/imoveis?status=published'],
  ['drafts', 'Rascunhos', 'edit', '/admin/imoveis?status=draft'],
  ['featured', 'Em destaque', 'star', '/admin/imoveis?featured=1'],
  ['sold', 'Vendidos', 'tag', '/admin/imoveis?availability=sold&include_archived=1'],
  ['rented', 'Alugados', 'key', '/admin/imoveis?availability=rented&include_archived=1'],
  ['archived', 'Arquivados', 'archive', '/admin/imoveis?status=archived'],
];

export async function renderDashboard(view) {
  const first = (state.me?.user.full_name || '').split(' ')[0];
  view.innerHTML = html`
    <div class="page-head">
      <div>
        <h1 class="h1">Olá${first ? `, ${first}` : ''}!</h1>
        <p>Resumo dos seus imóveis, com dados atualizados do banco.</p>
      </div>
      <div class="page-head__actions">
        <a class="btn btn--primary" href="/admin/imoveis/novo" data-link>${icon('plus')}Cadastrar novo imóvel</a>
      </div>
    </div>
    <div class="stats" id="stats">${raw(STATS.map(() => '<div class="skeleton sk-stat"></div>').join(''))}</div>
    <div class="dash-grid">
      <section class="card">
        <div class="card__head"><h2 class="h2">Atividades recentes</h2></div>
        <ul class="activity" id="activity">${raw('<li><div class="skeleton sk-line"></div></li>'.repeat(4))}</ul>
      </section>
      <section class="card">
        <div class="card__head"><h2 class="h2">Atalhos</h2></div>
        <div class="card__body stack-12">
          <a class="btn btn--ghost btn--block" href="/admin/imoveis?status=draft" data-link>${icon('edit')}Continuar rascunhos</a>
          <a class="btn btn--ghost btn--block" href="/admin/lancamentos" data-link>${icon('rocket')}Ver lançamentos</a>
          <a class="btn btn--ghost btn--block" href="/admin/configuracoes" data-link>${icon('settings')}Dados de contato</a>
          <p class="field__hint">A exibição dos imóveis publicados no site público será ativada na Fase 02.</p>
        </div>
      </section>
    </div>`.html;

  const data = await get('/api/admin/dashboard');
  const c = data.counts || {};
  view.querySelector('#stats').innerHTML = STATS.map(([key, label, ic, href]) => html`
    <a class="stat" href="${href}" data-link>
      <span class="stat__label">${icon(ic)}${label}</span>
      <span class="stat__value">${String(c[key] ?? 0)}</span>
    </a>`.html).join('');

  const list = view.querySelector('#activity');
  if (!data.recent_activity.length) {
    list.innerHTML = html`<li class="empty"><span class="empty__icon">${icon('clock')}</span><p>Nenhuma atividade ainda. Cadastre seu primeiro imóvel para começar.</p></li>`.html;
    return;
  }
  list.innerHTML = data.recent_activity.map((a) => {
    const verb = ACTIVITY_LABEL[a.action] || a.action;
    const name = a.property_title || a.details?.title || 'imóvel removido';
    const code = a.reference_code || a.details?.reference_code || '';
    const target = a.property_id && a.property_title
      ? html`<a class="blue" href="/admin/imoveis/${a.property_id}/editar" data-link>${name}</a>`
      : html`<b>${name}</b>`;
    return html`<li><span class="activity__dot" aria-hidden="true"></span><div><span><b>${a.user_name || 'Usuário'}</b> ${verb} ${target}${code ? html` <span class="muted">(${code})</span>` : ''}</span><time datetime="${a.created_at}" title="${dateTime(a.created_at)}">${relTime(a.created_at)}</time></div></li>`.html;
  }).join('');
}
