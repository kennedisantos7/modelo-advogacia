import { del, get, post } from '../api.js';
import { AVAILABILITY, LABEL, PROPERTY_TYPES, PUBLICATION, PURPOSES, priceLabel } from '../options.js';
import { $, $$, confirmDialog, date, dateTime, html, icon, raw, toast } from '../ui.js';
import { navigate } from '../app.js';

const FILTER_KEYS = ['q', 'code', 'city', 'neighborhood', 'type', 'purpose', 'status', 'availability', 'featured', 'min_price', 'max_price', 'include_archived', 'sort', 'dir', 'page'];
const VIEW_KEY = 'cms.listView';

const opts = (list, selected, empty = 'Todos') =>
  raw(`<option value="">${empty}</option>` + list.map(([v, l]) => html`<option value="${v}" ${v === selected ? 'selected' : ''}>${l}</option>`.html).join(''));

function readFilters(launch) {
  const p = new URLSearchParams(location.search);
  const f = {};
  for (const k of FILTER_KEYS) if (p.get(k)) f[k] = p.get(k);
  if (launch) f.launch = '1';
  return f;
}

function writeFilters(f, launch) {
  const p = new URLSearchParams();
  for (const k of FILTER_KEYS) if (f[k]) p.set(k, f[k]);
  const base = launch ? '/admin/lancamentos' : '/admin/imoveis';
  const qs = p.toString();
  history.replaceState(null, '', qs ? `${base}?${qs}` : base);
}

function statusBadges(p) {
  return html`<span class="badge badge--${p.publication_status}">${LABEL.publication[p.publication_status]}</span>
    <span class="badge badge--${p.availability_status}">${LABEL.availability[p.availability_status]}</span>`;
}

function locationLabel(p) {
  return [p.neighborhood, p.city].filter(Boolean).join(', ') || '—';
}

function actionsMenu(p) {
  const items = [];
  const item = (act, ic, label, danger = false) => html`<button type="button" class="menu__item ${danger ? 'menu__item--danger' : ''}" role="menuitem" data-act="${act}" data-id="${p.id}">${icon(ic)}${label}</button>`;
  const sep = raw('<div class="menu__sep" role="separator"></div>');
  items.push(item('view', 'eye', 'Visualizar'), item('edit', 'edit', 'Editar'), item('duplicate', 'copy', 'Duplicar'));
  if (p.publication_status !== 'archived') {
    items.push(sep);
    items.push(p.is_featured ? item('unfeature', 'star', 'Remover destaque') : item('feature', 'star', 'Destacar'));
    if (p.publication_status === 'published') items.push(item('unpublish', 'eye-off', 'Despublicar'));
    else items.push(item('publish', 'send', 'Publicar'));
    items.push(sep);
    if (p.availability_status !== 'available') items.push(item('mark_available', 'check-circle', 'Marcar como disponível'));
    if (p.availability_status !== 'reserved') items.push(item('mark_reserved', 'clock', 'Marcar como reservado'));
    if (p.availability_status !== 'sold' && (p.purpose === 'sale' || p.purpose === 'sale_rent')) items.push(item('mark_sold', 'tag', 'Marcar como vendido'));
    if (p.availability_status !== 'rented' && (p.purpose === 'rent' || p.purpose === 'sale_rent')) items.push(item('mark_rented', 'key', 'Marcar como alugado'));
    items.push(sep, item('archive', 'archive', 'Arquivar'));
  } else {
    items.push(sep, item('restore', 'refresh', 'Restaurar como rascunho'));
  }
  items.push(item('delete', 'trash', 'Excluir definitivamente', true));
  return html`<div class="menu">
    <button type="button" class="btn btn--ghost btn--icon btn--sm" aria-haspopup="menu" aria-expanded="false" aria-label="Ações para ${p.title}" data-menu>${icon('more')}</button>
    <div class="menu__list" role="menu" hidden>${items}</div>
  </div>`;
}

function cover(p, cls = 'thumb') {
  return p.cover_thumb_url
    ? html`<img class="${cls}" src="${p.cover_thumb_url}" alt="" loading="lazy" width="64" height="48">`
    : html`<span class="${cls} thumb--empty">${icon('image')}</span>`;
}

function tableView(items) {
  return html`<div class="table-wrap"><table class="table">
    <thead><tr>
      <th scope="col">Imóvel</th><th scope="col">Categoria</th><th scope="col">Localização</th>
      <th scope="col">Valor</th><th scope="col">Status</th><th scope="col">Cadastro</th><th scope="col">Atualização</th><th scope="col"><span class="sr-only">Ações</span></th>
    </tr></thead>
    <tbody>${items.map((p) => html`<tr>
      <td><div class="prop-cell">${cover(p)}<div>
        <a href="/admin/imoveis/${p.id}/editar" data-link><b>${p.title}</b></a>
        <small class="num">${p.reference_code}</small>
        ${p.is_featured ? html` <span class="badge badge--star">${icon('star')}Destaque</span>` : ''}
        ${p.is_launch ? html` <span class="badge badge--plain">Lançamento</span>` : ''}
      </div></div></td>
      <td><div class="cell-stack"><span>${LABEL.type[p.property_type] || '—'}</span><small class="muted">${LABEL.purpose[p.purpose] || '—'}</small></div></td>
      <td>${locationLabel(p)}</td>
      <td class="num">${priceLabel(p)}</td>
      <td><div class="cell-stack">${statusBadges(p)}</div></td>
      <td class="num" title="${dateTime(p.created_at)}">${date(p.created_at)}</td>
      <td class="num" title="${dateTime(p.updated_at)}">${date(p.updated_at)}</td>
      <td>${actionsMenu(p)}</td>
    </tr>`)}</tbody>
  </table></div>`;
}

function cardsView(items) {
  return html`<div class="cards card__body">${items.map((p) => html`<article class="pcard">
    <div class="pcard__media">${p.cover_thumb_url ? html`<img src="${p.cover_thumb_url}" alt="" loading="lazy">` : html`<span class="thumb--empty">${icon('image')}</span>`}
      <div class="pcard__badges">${statusBadges(p)}${p.is_featured ? html`<span class="badge badge--star">${icon('star')}Destaque</span>` : ''}</div>
    </div>
    <div class="pcard__body">
      <small class="muted num">${p.reference_code} · ${LABEL.type[p.property_type] || 'Sem tipo'} · ${LABEL.purpose[p.purpose] || 'Sem finalidade'}</small>
      <a href="/admin/imoveis/${p.id}/editar" data-link class="h3">${p.title}</a>
      <span class="muted">${icon('map-pin')} ${locationLabel(p)}</span>
      <span class="pcard__price num">${priceLabel(p)}</span>
    </div>
    <div class="pcard__foot"><small class="muted">Atualizado ${date(p.updated_at)}</small>${actionsMenu(p)}</div>
  </article>`)}</div>`;
}

export async function renderList(view, { launch = false } = {}) {
  let f = readFilters(launch);
  let mode = localStorage.getItem(VIEW_KEY) === 'cards' ? 'cards' : 'table';
  const hasAdvanced = ['code', 'city', 'neighborhood', 'type', 'purpose', 'status', 'availability', 'featured', 'min_price', 'max_price'].some((k) => f[k]);

  view.innerHTML = html`
    <div class="page-head">
      <div>
        <h1 class="h1">${launch ? 'Lançamentos' : 'Meus imóveis'}</h1>
        <p>${launch ? 'Imóveis marcados como lançamento.' : 'Gerencie, publique e acompanhe o status dos seus anúncios.'}</p>
      </div>
      <div class="page-head__actions"><a class="btn btn--primary" href="/admin/imoveis/novo" data-link>${icon('plus')}Cadastrar novo imóvel</a></div>
    </div>
    <div class="toolbar">
      <div class="toolbar__row">
        <label class="toolbar__search"><span class="sr-only">Buscar por nome ou código</span>${icon('search')}
          <input class="input" type="search" name="q" placeholder="Buscar por nome ou código" value="${f.q || ''}" maxlength="100"></label>
        <button type="button" class="btn btn--ghost" id="toggle-filters" aria-expanded="${String(hasAdvanced)}" aria-controls="filters">${icon('filter')}Filtros</button>
        <select class="select" name="sort" aria-label="Ordenar por">
          ${raw([['updated_at:desc', 'Última atualização'], ['created_at:desc', 'Mais recentes'], ['created_at:asc', 'Mais antigos'], ['price:asc', 'Menor preço'], ['price:desc', 'Maior preço'], ['title:asc', 'Nome (A–Z)'], ['reference_code:asc', 'Código']]
            .map(([v, l]) => html`<option value="${v}" ${v === `${f.sort || 'updated_at'}:${f.dir || 'desc'}` ? 'selected' : ''}>${l}</option>`.html).join(''))}
        </select>
        <div class="segmented" role="group" aria-label="Modo de visualização">
          <button type="button" data-mode="table" aria-pressed="${String(mode === 'table')}">${icon('list')}<span class="sr-only">Tabela</span></button>
          <button type="button" data-mode="cards" aria-pressed="${String(mode === 'cards')}">${icon('grid')}<span class="sr-only">Cards</span></button>
        </div>
      </div>
      <form class="card filters" id="filters" ${hasAdvanced ? '' : 'hidden'}>
        <div class="field"><label for="f-code">Código</label><input class="input" id="f-code" name="code" value="${f.code || ''}" maxlength="30"></div>
        <div class="field"><label for="f-city">Cidade</label><input class="input" id="f-city" name="city" value="${f.city || ''}" maxlength="100"></div>
        <div class="field"><label for="f-nb">Bairro</label><input class="input" id="f-nb" name="neighborhood" value="${f.neighborhood || ''}" maxlength="100"></div>
        <div class="field"><label for="f-type">Tipo</label><select class="select" id="f-type" name="type">${opts(PROPERTY_TYPES, f.type)}</select></div>
        <div class="field"><label for="f-purpose">Finalidade</label><select class="select" id="f-purpose" name="purpose">${opts(PURPOSES, f.purpose, 'Todas')}</select></div>
        <div class="field"><label for="f-status">Publicação</label><select class="select" id="f-status" name="status">${opts(PUBLICATION, f.status)}</select></div>
        <div class="field"><label for="f-av">Status comercial</label><select class="select" id="f-av" name="availability">${opts(AVAILABILITY, f.availability)}</select></div>
        <div class="field"><label for="f-min">Preço mínimo (R$)</label><input class="input" id="f-min" name="min_price" inputmode="numeric" value="${f.min_price || ''}"></div>
        <div class="field"><label for="f-max">Preço máximo (R$)</label><input class="input" id="f-max" name="max_price" inputmode="numeric" value="${f.max_price || ''}"></div>
        <label class="check"><input type="checkbox" name="featured" value="1" ${f.featured ? 'checked' : ''}><span><b>Somente destaques</b></span></label>
        <label class="check"><input type="checkbox" name="include_archived" value="1" ${f.include_archived ? 'checked' : ''}><span><b>Incluir arquivados</b></span></label>
        <div class="row"><button type="button" class="btn btn--text" id="clear-filters">Limpar filtros</button></div>
      </form>
    </div>
    <section class="card" id="results" aria-busy="true"></section>`.html;

  const results = $('#results', view);
  const filtersForm = $('#filters', view);
  let ctrl = null;

  async function load() {
    writeFilters(f, launch);
    if (ctrl) ctrl.abort();
    ctrl = new AbortController();
    results.setAttribute('aria-busy', 'true');
    results.innerHTML = '<div class="skeleton sk-row"></div>'.repeat(5);
    const p = new URLSearchParams({ page_size: '12' });
    for (const [k, v] of Object.entries(f)) if (v) p.set(k, k.endsWith('_price') ? String(v).replace(/\D/g, '') : v);
    let data;
    try {
      data = await get(`/api/admin/properties?${p}`, { signal: ctrl.signal });
    } catch (err) {
      if (err.name === 'AbortError') return;
      results.innerHTML = html`<div class="empty"><span class="empty__icon">${icon('alert')}</span><h2 class="h2">Não foi possível carregar</h2><p>${err.message}</p><button class="btn btn--primary" type="button" id="retry">Tentar novamente</button></div>`.html;
      $('#retry', results).addEventListener('click', load);
      return;
    }
    results.removeAttribute('aria-busy');
    if (!data.items.length) {
      const filtered = Object.keys(f).some((k) => !['sort', 'dir', 'page', 'launch'].includes(k));
      results.innerHTML = html`<div class="empty"><span class="empty__icon">${icon(filtered ? 'search' : 'building')}</span>
        <h2 class="h2">${filtered ? 'Nenhum imóvel encontrado' : launch ? 'Nenhum lançamento cadastrado' : 'Nenhum imóvel cadastrado'}</h2>
        <p>${filtered ? 'Ajuste a busca ou limpe os filtros.' : 'Cadastre seu primeiro imóvel em poucos passos.'}</p>
        ${filtered ? html`<button class="btn btn--ghost" type="button" id="empty-clear">Limpar filtros</button>` : html`<a class="btn btn--primary" href="/admin/imoveis/novo" data-link>${icon('plus')}Cadastrar novo imóvel</a>`}</div>`.html;
      $('#empty-clear', results)?.addEventListener('click', clearFilters);
      return;
    }
    results.innerHTML = html`${mode === 'cards' ? cardsView(data.items) : tableView(data.items)}
      <div class="pagination"><span class="muted">${String(data.total)} imóvel(is) · página ${String(data.page)} de ${String(data.total_pages)}</span>
        <div class="pagination__btns">
          <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>${icon('chevron-left')}Anterior</button>
          <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page + 1}" ${data.page >= data.total_pages ? 'disabled' : ''}>Próxima${icon('chevron-right')}</button>
        </div></div>`.html;
    results._items = data.items;
  }

  function clearFilters() {
    f = launch ? { launch: '1' } : {};
    filtersForm.reset();
    $$('input:not([type=checkbox]), select', filtersForm).forEach((el) => { el.value = ''; });
    $$('input[type=checkbox]', filtersForm).forEach((el) => { el.checked = false; });
    $('input[name=q]', view).value = '';
    load();
  }

  // --- eventos
  let searchTimer;
  $('input[name=q]', view).addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { f.q = e.target.value.trim(); f.page = ''; load(); }, 300);
  });
  $('select[name=sort]', view).addEventListener('change', (e) => {
    const [sort, dir] = e.target.value.split(':');
    f.sort = sort; f.dir = dir; f.page = '';
    load();
  });
  $('#toggle-filters', view).addEventListener('click', (e) => {
    filtersForm.hidden = !filtersForm.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!filtersForm.hidden));
  });
  let filterTimer;
  const onFilter = () => {
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => {
      const fd = new FormData(filtersForm);
      for (const k of ['code', 'city', 'neighborhood', 'type', 'purpose', 'status', 'availability', 'min_price', 'max_price', 'featured', 'include_archived']) {
        f[k] = String(fd.get(k) || '').trim();
      }
      f.page = '';
      load();
    }, 300);
  };
  filtersForm.addEventListener('input', onFilter);
  filtersForm.addEventListener('submit', (e) => { e.preventDefault(); onFilter(); });
  $('#clear-filters', view).addEventListener('click', clearFilters);
  $$('[data-mode]', view).forEach((b) => b.addEventListener('click', () => {
    mode = b.dataset.mode;
    localStorage.setItem(VIEW_KEY, mode);
    $$('[data-mode]', view).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    load();
  }));

  // Menus de ação e paginação (delegação de eventos)
  results.addEventListener('click', async (e) => {
    const pageBtn = e.target.closest('[data-page]');
    if (pageBtn && !pageBtn.disabled) { f.page = pageBtn.dataset.page; load(); return; }
    const trigger = e.target.closest('[data-menu]');
    if (trigger) {
      const list = trigger.nextElementSibling;
      const open = list.hidden;
      closeMenus();
      if (open) {
        list.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        const rect = trigger.getBoundingClientRect();
        list.classList.toggle('is-up', window.innerHeight - rect.bottom < 380 && rect.top > 380);
        list.querySelector('.menu__item')?.focus();
      }
      return;
    }
    const act = e.target.closest('[data-act]');
    if (act) {
      closeMenus();
      const item = (results._items || []).find((p) => p.id === act.dataset.id);
      if (item) await runAction(act.dataset.act, item);
    }
  });
  function closeMenus() {
    $$('.menu__list', results).forEach((l) => { l.hidden = true; });
    $$('[data-menu]', results).forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }
  const outside = (e) => { if (!e.target.closest('.menu')) closeMenus(); };
  document.addEventListener('click', outside);
  results.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenus();
  });

  const SUCCESS = {
    publish: 'Imóvel publicado. A exibição no site público será ativada na Fase 02.',
    unpublish: 'Imóvel despublicado.', archive: 'Imóvel arquivado.', restore: 'Imóvel restaurado como rascunho.',
    feature: 'Imóvel destacado.', unfeature: 'Destaque removido.',
    mark_available: 'Marcado como disponível.', mark_reserved: 'Marcado como reservado.',
    mark_sold: 'Marcado como vendido.', mark_rented: 'Marcado como alugado.',
  };

  async function runAction(act, p) {
    if (act === 'view') return navigate(`/admin/imoveis/${p.id}/visualizar`);
    if (act === 'edit') return navigate(`/admin/imoveis/${p.id}/editar`);
    try {
      if (act === 'duplicate') {
        const copy = await post(`/api/admin/properties/${p.id}/duplicate`);
        toast(`Cópia criada como rascunho (${copy.reference_code}).`);
        return navigate(`/admin/imoveis/${copy.id}/editar`);
      }
      if (act === 'delete') {
        const typed = await confirmDialog({
          title: 'Excluir definitivamente?',
          message: `O imóvel "${p.title}", suas fotos e dados serão apagados permanentemente. Esta ação não pode ser desfeita. Se quiser apenas tirar do ar, use "Arquivar".`,
          confirmLabel: 'Excluir definitivamente', danger: true,
          requireText: p.reference_code, requireLabel: `Digite o código ${p.reference_code} para confirmar`,
        });
        if (!typed) return;
        await del(`/api/admin/properties/${p.id}`, { confirm_code: typed });
        toast('Imóvel excluído definitivamente.');
        return load();
      }
      if (act === 'archive') {
        const ok = await confirmDialog({ title: 'Arquivar imóvel?', message: 'Ele sai das listagens ativas e perde o destaque. Você pode restaurá-lo depois.', confirmLabel: 'Arquivar' });
        if (!ok) return;
      }
      await post(`/api/admin/properties/${p.id}/actions`, { action: act });
      toast(SUCCESS[act] || 'Status atualizado.');
      load();
    } catch (err) {
      if (err.status === 422 && err.body.publish_issues) {
        toast(`Não foi possível publicar: ${err.body.publish_issues.map((i) => i.message).join(' ')}`, 'error', 8000);
      } else toast(err.message, 'error');
    }
  }

  await load();
  // Remove listener global ao sair da página
  const obs = new MutationObserver(() => {
    if (!document.body.contains(results)) { document.removeEventListener('click', outside); obs.disconnect(); }
  });
  obs.observe(view, { childList: true });
}
