/* Cadastro/edição de imóvel em 7 etapas, com rascunho, validação e controle de versão. */
import { get, post, put } from '../api.js';
import {
  COMMERCIAL_TYPES, CONDITIONS, LABEL, LAND_TYPES, PROPERTY_TYPES, PURPOSES, STATES, TAX_PERIODS, priceLabel,
} from '../options.js';
import {
  $, $$, attachMoneyMask, busy, confirmDialog, dateTime, formatMoneyInput, html, icon, money, parseMoney, raw,
  showFieldErrors, toast,
} from '../ui.js';
import { navigate, setLeaveGuard, state as appState } from '../app.js';
import { mountMediaManager } from './media.js';

const STEPS = [
  ['Informações principais', 'Título, tipo e descrição'],
  ['Localização', 'Endereço e mapa'],
  ['Características', 'Áreas e comodidades'],
  ['Valores', 'Preços e condições'],
  ['Fotos e mídias', 'Galeria, vídeos e planta'],
  ['Configurações do anúncio', 'Exibição e SEO'],
  ['Revisão', 'Conferir e publicar'],
];

const STEP_OF_FIELD = (field) => {
  if (/^(title|reference_code|property_type|purpose|short_description|description)$/.test(field)) return 1;
  if (field.startsWith('location')) return 2;
  if (/^(built_area|total_area|private_area|bedrooms|suites|bathrooms|parking_spaces|floors|construction_year|condition|amenity_ids)/.test(field)) return 3;
  if (/^(sale_price|rental_price|condominium_fee|property_tax|property_tax_period|promotional_price|price_on_request|accepts_|allows_negotiation|is_exclusive)/.test(field)) return 4;
  if (field.startsWith('videos') || field === 'media') return 5;
  return 6;
};

const EMPTY = () => ({
  title: '', reference_code: '', property_type: null, purpose: null, short_description: '', description: '',
  location: { zip_code: '', state: '', city: '', neighborhood: '', street: '', street_number: '', complement: '', condominium_name: '', latitude: null, longitude: null },
  built_area: null, total_area: null, private_area: null, bedrooms: null, suites: null, bathrooms: null, parking_spaces: null, floors: null, construction_year: null, condition: null,
  amenity_ids: [],
  sale_price: null, rental_price: null, condominium_fee: null, property_tax: null, property_tax_period: 'yearly', promotional_price: null,
  price_on_request: false, accepts_financing: false, accepts_exchange: false, allows_negotiation: false, is_exclusive: false,
  videos: { youtube: '', vimeo: '', virtual_tour: '' },
  show_on_home: false, is_featured: false, is_launch: false, show_price: true, show_full_address: false, allows_visits: true, allows_whatsapp: true,
  slug: '', seo_title: '', seo_description: '',
});

function fromProperty(p) {
  const d = EMPTY();
  for (const k of Object.keys(d)) {
    if (k === 'location' || k === 'videos') continue;
    if (p[k] !== undefined) d[k] = p[k] ?? (typeof d[k] === 'string' ? '' : d[k] === false ? false : null);
  }
  for (const k of Object.keys(d.location)) d.location[k] = p.location?.[k] ?? (typeof d.location[k] === 'string' ? '' : null);
  for (const k of Object.keys(d.videos)) d.videos[k] = p.videos?.[k] ?? '';
  d.amenity_ids = [...(p.amenity_ids || [])];
  if (!d.property_tax_period) d.property_tax_period = 'yearly';
  return d;
}

const getPath = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, path, v) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((a, k) => a[k], o);
  target[last] = v;
}

// ---------------------------------------------------------------- componentes de campo
const err = (k) => html`<span class="field__error" data-error-for="${k}" hidden></span>`;
function input(k, label, { type = 'text', t = 'text', req = false, hint = '', max = null, ph = '', mode = '', step = '', min = '', cls = '' } = {}) {
  return html`<div class="field ${cls}"><label for="f-${k}">${label}${req ? raw('<span class="req" aria-hidden="true">*</span>') : ''}</label>
    <input class="input" id="f-${k}" name="${k}" data-k="${k}" data-t="${t}" type="${type}" ${max ? raw(`maxlength="${max}"`) : ''} ${ph ? html`placeholder="${ph}"` : ''} ${mode ? html`inputmode="${mode}"` : ''} ${step ? html`step="${step}"` : ''} ${min !== '' ? html`min="${min}"` : ''} ${req ? 'aria-required="true"' : ''}>
    ${hint ? html`<span class="field__hint">${hint}</span>` : ''}${err(k)}</div>`;
}
function moneyInput(k, label, hint = '') {
  return html`<div class="field"><label for="f-${k}">${label}</label>
    <div class="input-prefix"><span>R$</span><input class="input num" id="f-${k}" name="${k}" data-k="${k}" data-t="money" inputmode="numeric" placeholder="0,00" autocomplete="off"></div>
    ${hint ? html`<span class="field__hint">${hint}</span>` : ''}${err(k)}</div>`;
}
function select(k, label, options, { req = false, empty = 'Selecione', hint = '' } = {}) {
  return html`<div class="field"><label for="f-${k}">${label}${req ? raw('<span class="req" aria-hidden="true">*</span>') : ''}</label>
    <select class="select" id="f-${k}" name="${k}" data-k="${k}" data-t="select">${empty !== null ? html`<option value="">${empty}</option>` : ''}${options.map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select>
    ${hint ? html`<span class="field__hint">${hint}</span>` : ''}${err(k)}</div>`;
}
function textarea(k, label, { max, rows = 4, req = false, hint = '', cls = '' }) {
  return html`<div class="field ${cls}"><label for="f-${k}">${label}${req ? raw('<span class="req" aria-hidden="true">*</span>') : ''}</label>
    <textarea class="textarea" id="f-${k}" name="${k}" data-k="${k}" data-t="text" rows="${rows}" maxlength="${max}"></textarea>
    <div class="row row--between">${hint ? html`<span class="field__hint">${hint}</span>` : raw('<span></span>')}<span class="counter" data-counter="${k}" data-max="${max}"></span></div>${err(k)}</div>`;
}
function check(k, label, desc = '') {
  return html`<label class="check"><input type="checkbox" name="${k}" data-k="${k}" data-t="bool"><span><b>${label}</b>${desc ? html`<small>${desc}</small>` : ''}</span></label>`;
}

// ---------------------------------------------------------------- render principal
export async function renderForm(view, id) {
  view.innerHTML = '<div class="skeleton sk-stat"></div><div class="skeleton sk-row"></div><div class="skeleton sk-row"></div>';
  const [amenRes, propRes] = await Promise.all([
    get('/api/admin/amenities'),
    id ? get(`/api/admin/properties/${id}`) : Promise.resolve(null),
  ]);

  const s = {
    property: propRes,
    d: propRes ? fromProperty(propRes) : EMPTY(),
    step: 1,
    dirty: false,
    saving: false,
    errors: {},
    amenities: amenRes.items,
    creationKey: crypto.randomUUID(),
    visited: new Set([1]),
  };
  let backupKey = `cms.form.${id || 'new'}`;
  if (!id) {
    const params = new URLSearchParams(location.search);
    if (params.get('launch') === '1') s.d.is_launch = true;
  }

  setLeaveGuard(() => s.dirty);

  view.innerHTML = html`
    <div class="page-head">
      <div>
        <a class="btn btn--text" href="/admin/imoveis" data-link>${icon('arrow-left')}Meus imóveis</a>
        <h1 class="h1" id="form-title"></h1>
        <p id="form-sub"></p>
      </div>
      <div class="page-head__actions"><span class="save-state" id="save-state" aria-live="polite"></span></div>
    </div>
    <div id="restore-banner"></div>
    <div class="wizard">
      <nav aria-label="Etapas do cadastro">
        <div class="progress mb-16" aria-hidden="true"><span id="progress-bar"></span></div>
        <ol class="steps" id="steps"></ol>
      </nav>
      <div class="wizard__panel">
        <form class="card" id="step-form" novalidate><div class="card__body" id="panel"></div></form>
        <div class="wizard__nav" id="wizard-nav"></div>
      </div>
    </div>`.html;

  const panel = $('#panel', view);
  const form = $('#step-form', view);

  // ---------- backup local (preserva dados em falha de conexão / sessão expirada)
  function backup() {
    try { sessionStorage.setItem(backupKey, JSON.stringify({ at: Date.now(), version: s.property?.version ?? null, d: s.d })); } catch { /* sem espaço */ }
  }
  function clearBackup() { sessionStorage.removeItem(backupKey); }
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem(backupKey) || 'null'); } catch { return null; } })();
  if (saved && saved.d && (saved.version ?? null) === (s.property?.version ?? null)) {
    const banner = $('#restore-banner', view);
    banner.innerHTML = html`<div class="alert alert--info mb-16">${icon('info')}<div class="stack-12"><span>Encontramos alterações não salvas deste formulário (${dateTime(saved.at)}). Deseja restaurá-las?</span>
      <div class="row"><button type="button" class="btn btn--primary btn--sm" data-restore="yes">Restaurar</button><button type="button" class="btn btn--ghost btn--sm" data-restore="no">Descartar</button></div></div></div>`.html;
    banner.addEventListener('click', (e) => {
      const b = e.target.closest('[data-restore]');
      if (!b) return;
      if (b.dataset.restore === 'yes') {
        s.d = { ...EMPTY(), ...saved.d, location: { ...EMPTY().location, ...saved.d.location }, videos: { ...EMPTY().videos, ...saved.d.videos } };
        s.dirty = true;
        renderStep();
        updateHeader();
      } else clearBackup();
      banner.innerHTML = '';
    });
  }

  // ---------- cabeçalho / navegação
  function updateHeader() {
    const p = s.property;
    $('#form-title', view).textContent = p ? 'Editar imóvel' : 'Cadastrar novo imóvel';
    const sub = $('#form-sub', view);
    sub.innerHTML = p
      ? html`<span class="num">${p.reference_code}</span> · <span class="badge badge--${p.publication_status}">${LABEL.publication[p.publication_status]}</span> <span class="badge badge--${p.availability_status}">${LABEL.availability[p.availability_status]}</span>`.html
      : 'Preencha as etapas. Você pode salvar como rascunho a qualquer momento.';
    const st = $('#save-state', view);
    if (s.saving) st.innerHTML = html`<span class="spinner" aria-hidden="true"></span>Salvando…`.html;
    else if (s.dirty) st.innerHTML = html`${icon('edit')}Alterações não salvas`.html;
    else if (p) st.innerHTML = html`${icon('check')}Salvo em ${dateTime(p.updated_at)}`.html;
    else st.textContent = '';
  }

  function stepErrors() {
    const byStep = new Set();
    for (const f of Object.keys(s.errors)) byStep.add(STEP_OF_FIELD(f));
    return byStep;
  }

  function renderSteps() {
    const errSteps = stepErrors();
    $('#steps', view).innerHTML = STEPS.map(([t, sub], i) => {
      const n = i + 1;
      const cls = [n === s.step ? 'is-active' : '', errSteps.has(n) ? 'has-error' : (s.visited.has(n) && n !== s.step ? 'is-done' : '')].join(' ');
      return html`<li><button type="button" class="step-btn ${cls}" data-step="${n}" ${n === s.step ? 'aria-current="step"' : ''}>
        <span class="step-btn__n">${errSteps.has(n) ? '!' : s.visited.has(n) && n !== s.step ? raw('✓') : String(n)}</span>
        <span class="step-btn__txt">${t}<small>${sub}</small></span></button></li>`.html;
    }).join('');
    $('#progress-bar', view).style.width = `${Math.round((s.step / STEPS.length) * 100)}%`;
  }

  function renderNav() {
    const nav = $('#wizard-nav', view);
    const dis = s.saving ? 'disabled' : '';
    if (s.step < 7) {
      nav.innerHTML = html`<div>${s.step > 1 ? html`<button type="button" class="btn btn--ghost" data-nav="prev" ${dis}>${icon('arrow-left')}Voltar</button>` : ''}</div>
        <div><button type="button" class="btn btn--ghost" data-nav="draft" ${dis}>Salvar rascunho</button>
        <button type="button" class="btn btn--primary" data-nav="next" ${dis}>Próximo${icon('arrow-right')}</button></div>`.html;
    } else {
      const published = s.property?.publication_status === 'published';
      const archived = s.property?.publication_status === 'archived';
      nav.innerHTML = html`<div><button type="button" class="btn btn--ghost" data-nav="prev" ${dis}>${icon('arrow-left')}Voltar e editar</button></div>
        <div><button type="button" class="btn btn--ghost" data-nav="draft" ${dis}>${published ? 'Salvar alterações' : 'Salvar como rascunho'}</button>
        <button type="button" class="btn btn--ghost" data-nav="preview" ${dis}>${icon('eye')}Pré-visualizar</button>
        ${published || archived ? '' : html`<button type="button" class="btn btn--primary" data-nav="publish" ${dis}>${icon('send')}Publicar imóvel</button>`}</div>`.html;
    }
  }

  // ---------- etapas
  function stepHtml() {
    const d = s.d;
    const isLand = LAND_TYPES.has(d.property_type);
    const isCommercial = COMMERCIAL_TYPES.has(d.property_type);
    switch (s.step) {
      case 1: return html`
        <div class="section-title"><h2 class="h2">Informações principais</h2><span class="field__hint">* obrigatório para publicar</span></div>
        <div class="grid">
          ${input('title', 'Título do anúncio', { req: true, max: 140, ph: 'Ex.: Casa contemporânea em condomínio fechado' })}
          <div class="grid-3">
            ${input('reference_code', 'Código de referência', { t: 'upper', max: 30, ph: 'Gerado automaticamente', hint: 'Deixe em branco para gerar (ex.: JL-1001).' })}
            ${select('property_type', 'Tipo de imóvel', PROPERTY_TYPES, { req: true })}
            ${select('purpose', 'Finalidade', PURPOSES, { req: true })}
          </div>
          ${textarea('short_description', 'Descrição resumida', { max: 300, rows: 2, req: true, hint: 'Aparece nos cards e resultados de busca.' })}
          ${textarea('description', 'Descrição completa', { max: 8000, rows: 9, req: true, hint: 'Texto simples. Separe parágrafos com uma linha em branco.' })}
        </div>`;
      case 2: return html`
        <div class="section-title"><h2 class="h2">Localização</h2></div>
        <div class="alert alert--info mb-16">${icon('lock')}<span>O endereço completo (rua, número e complemento) fica <b>privado</b> por padrão. Para exibi-lo no anúncio, ative a opção na etapa 6.</span></div>
        <div class="grid-4">
          <div class="field"><label for="f-location.zip_code">CEP</label>
            <input class="input num" id="f-location.zip_code" name="location.zip_code" data-k="location.zip_code" data-t="cep" inputmode="numeric" maxlength="9" placeholder="00000-000" autocomplete="postal-code">
            <span class="field__hint" id="cep-hint">Preenche o endereço automaticamente.</span>${err('location.zip_code')}</div>
          ${select('location.state', 'Estado', STATES.map((u) => [u, u]), { req: true })}
          ${input('location.city', 'Cidade', { req: true, max: 100, cls: 'span-2' })}
        </div>
        <div class="grid-2 mt-16">
          ${input('location.neighborhood', 'Bairro', { req: true, max: 100 })}
          ${input('location.condominium_name', 'Condomínio / empreendimento', { max: 120 })}
        </div>
        <div class="grid-4 mt-16">
          ${input('location.street', 'Logradouro', { max: 160, cls: 'span-2' })}
          ${input('location.street_number', 'Número', { max: 20 })}
          ${input('location.complement', 'Complemento', { max: 100 })}
        </div>
        <div class="grid-2 mt-16">
          ${input('location.latitude', 'Latitude', { type: 'number', t: 'num', step: 'any', min: -90, ph: '-23.420999', hint: 'Opcional. Usado no mapa na Fase 02.' })}
          ${input('location.longitude', 'Longitude', { type: 'number', t: 'num', step: 'any', min: -180, ph: '-51.933056' })}
        </div>`;
      case 3: return html`
        <div class="section-title"><h2 class="h2">Características</h2>${d.property_type ? html`<span class="field__hint">Campos adaptados para: ${LABEL.type[d.property_type]}</span>` : ''}</div>
        <div class="grid-3">
          ${isLand ? '' : input('built_area', 'Área construída (m²)', { type: 'number', t: 'num', step: '0.01', min: 0, mode: 'decimal' })}
          ${input('total_area', 'Área total (m²)', { type: 'number', t: 'num', step: '0.01', min: 0, mode: 'decimal', req: isLand })}
          ${isLand ? '' : input('private_area', 'Área privativa (m²)', { type: 'number', t: 'num', step: '0.01', min: 0, mode: 'decimal' })}
        </div>
        <div class="grid-4 mt-16">
          ${isLand || isCommercial ? '' : input('bedrooms', 'Quartos', { type: 'number', t: 'int', step: '1', min: 0, mode: 'numeric' })}
          ${isLand || isCommercial ? '' : input('suites', 'Suítes', { type: 'number', t: 'int', step: '1', min: 0, mode: 'numeric' })}
          ${isLand ? '' : input('bathrooms', 'Banheiros', { type: 'number', t: 'int', step: '1', min: 0, mode: 'numeric' })}
          ${input('parking_spaces', 'Vagas de garagem', { type: 'number', t: 'int', step: '1', min: 0, mode: 'numeric' })}
          ${isLand ? '' : input('floors', d.property_type === 'apartamento' || d.property_type === 'cobertura' || d.property_type === 'sala_comercial' ? 'Andar' : 'Pavimentos', { type: 'number', t: 'int', step: '1', min: 0, mode: 'numeric' })}
          ${isLand ? '' : input('construction_year', 'Ano de construção', { type: 'number', t: 'int', step: '1', min: 1800, mode: 'numeric' })}
          ${isLand ? '' : select('condition', 'Estado de conservação', CONDITIONS)}
        </div>
        <div class="mt-16 stack-12">
          <h3 class="h3">Comodidades e diferenciais</h3>
          <div class="chips" id="amenities">${s.amenities.map((a) => html`<label class="chip"><input type="checkbox" data-amenity="${a.id}" ${d.amenity_ids.includes(a.id) ? 'checked' : ''}>${a.name}</label>`)}</div>
          <div class="row">
            <label class="sr-only" for="custom-amenity">Nova característica</label>
            <input class="input input--narrow" id="custom-amenity" maxlength="60" placeholder="Adicionar característica personalizada">
            <button type="button" class="btn btn--ghost" id="add-amenity">${icon('plus')}Adicionar</button>
          </div>
          ${err('amenity_ids')}
        </div>`;
      case 4: {
        const sale = !d.purpose || d.purpose === 'sale' || d.purpose === 'sale_rent';
        const rent = !d.purpose || d.purpose === 'rent' || d.purpose === 'sale_rent';
        return html`
        <div class="section-title"><h2 class="h2">Valores</h2>${d.purpose ? html`<span class="field__hint">Finalidade: ${LABEL.purpose[d.purpose]}</span>` : ''}</div>
        <div class="grid-3">
          ${sale ? moneyInput('sale_price', 'Valor de venda') : ''}
          ${rent ? moneyInput('rental_price', 'Valor de locação (mensal)') : ''}
          ${moneyInput('promotional_price', 'Valor promocional', 'Opcional. Deve ser menor que o valor original.')}
          ${moneyInput('condominium_fee', 'Condomínio (mensal)')}
          ${moneyInput('property_tax', 'IPTU')}
          ${select('property_tax_period', 'Periodicidade do IPTU', TAX_PERIODS, { empty: null })}
        </div>
        <div class="grid-3 mt-16">
          ${check('price_on_request', 'Valor sob consulta', 'O preço não será exibido no anúncio.')}
          ${sale ? check('accepts_financing', 'Aceita financiamento') : ''}
          ${check('accepts_exchange', 'Aceita permuta')}
          ${check('allows_negotiation', 'Aceita negociação')}
          ${check('is_exclusive', 'Exclusividade', 'Imóvel captado com exclusividade.')}
        </div>`;
      }
      case 5: return html`
        <div class="section-title"><h2 class="h2">Fotos e mídias</h2></div>
        <div id="media-root"></div>
        <div class="mt-16 stack-12">
          <h3 class="h3">Vídeos e tour virtual</h3>
          <p class="field__hint">Cole apenas o link (não use códigos de incorporação/HTML).</p>
          <div class="grid-3">
            ${input('videos.youtube', 'Vídeo do YouTube', { type: 'url', max: 500, ph: 'https://youtu.be/…' })}
            ${input('videos.vimeo', 'Vídeo do Vimeo', { type: 'url', max: 500, ph: 'https://vimeo.com/…' })}
            ${input('videos.virtual_tour', 'Tour virtual (link https)', { type: 'url', max: 500, ph: 'https://…' })}
          </div>
        </div>`;
      case 6: return html`
        <div class="section-title"><h2 class="h2">Configurações do anúncio</h2></div>
        <div class="grid-3">
          ${check('show_on_home', 'Exibir na página inicial')}
          ${check('is_featured', 'Imóvel em destaque')}
          ${check('is_launch', 'Lançamento')}
          ${check('show_price', 'Exibir preço')}
          ${check('show_full_address', 'Exibir endereço completo', 'Desativado: mostra só bairro e cidade.')}
          ${check('allows_visits', 'Permitir agendamento de visitas')}
          ${check('allows_whatsapp', 'Permitir contato por WhatsApp')}
        </div>
        <div class="mt-16 stack-12">
          <div class="row row--between"><h3 class="h3">SEO (Google)</h3><button type="button" class="btn btn--ghost btn--sm" id="seo-suggest">${icon('refresh')}Gerar sugestões</button></div>
          <div class="field"><label for="f-slug">Slug (endereço da página)</label>
            <input class="input" id="f-slug" name="slug" data-k="slug" data-t="slug" maxlength="160" placeholder="casa-contemporanea-maringa">
            <span class="field__hint">Somente letras minúsculas, números e hífens. Deve ser único.</span>${err('slug')}</div>
          ${input('seo_title', 'Meta title', { max: 70 })}<span class="counter" data-counter="seo_title" data-max="70"></span>
          ${textarea('seo_description', 'Meta description', { max: 170, rows: 3 })}
          <div class="card card__body" aria-label="Prévia no Google"><small class="muted">Prévia no Google</small>
            <div class="blue h3" id="seo-prev-title"></div><small class="muted" id="seo-prev-url"></small><p class="muted" id="seo-prev-desc"></p></div>
        </div>`;
      case 7: return reviewHtml();
      default: return html``;
    }
  }

  function reviewHtml() {
    const d = s.d;
    const p = s.property;
    const issues = p?.publish_issues || [];
    const loc = d.location;
    const yes = (v) => (v ? 'Sim' : 'Não');
    const row = (k, v) => html`<div><dt>${k}</dt><dd>${v === null || v === undefined || v === '' ? '—' : String(v)}</dd></div>`;
    const amen = s.amenities.filter((a) => d.amenity_ids.includes(a.id)).map((a) => a.name).join(', ');
    const photos = (p?.media || []).filter((m) => m.media_type === 'photo').length;
    const plans = (p?.media || []).filter((m) => m.media_type === 'floor_plan').length;
    return html`
      <div class="section-title"><h2 class="h2">Revisão</h2></div>
      ${p ? '' : html`<div class="alert alert--warn mb-16">${icon('alert')}<span>Salve o rascunho para validar o cadastro e enviar fotos.</span></div>`}
      ${issues.length ? html`<div class="alert alert--error mb-16">${icon('alert')}<div class="stack-6"><b>Para publicar, resolva:</b><div class="issues">${issues.map((i) => html`<button type="button" data-goto="${i.step}">${icon('chevron-right')}${i.message} (etapa ${String(i.step)})</button>`)}</div></div></div>`
        : p ? html`<div class="alert alert--success mb-16">${icon('check-circle')}<span>Todos os requisitos para publicação foram atendidos.</span></div>` : ''}
      <div class="review">
        <section class="card card__body"><div class="row row--between"><h3 class="h3">Informações principais</h3><button type="button" class="btn btn--text" data-goto="1">Editar</button></div>
          <dl class="dl">${row('Título', d.title)}${row('Código', d.reference_code || p?.reference_code || 'Automático')}${row('Tipo', LABEL.type[d.property_type])}${row('Finalidade', LABEL.purpose[d.purpose])}</dl>
          <p class="muted mt-16">${d.short_description || 'Sem descrição resumida.'}</p></section>
        <section class="card card__body"><div class="row row--between"><h3 class="h3">Localização</h3><button type="button" class="btn btn--text" data-goto="2">Editar</button></div>
          <dl class="dl">${row('Cidade/UF', [loc.city, loc.state].filter(Boolean).join(' / '))}${row('Bairro', loc.neighborhood)}${row('Endereço', [loc.street, loc.street_number, loc.complement].filter(Boolean).join(', '))}${row('Condomínio', loc.condominium_name)}${row('Endereço público', yes(d.show_full_address))}${row('CEP', loc.zip_code)}</dl></section>
        <section class="card card__body"><div class="row row--between"><h3 class="h3">Características</h3><button type="button" class="btn btn--text" data-goto="3">Editar</button></div>
          <dl class="dl">${row('Área construída', d.built_area != null ? `${d.built_area} m²` : '')}${row('Área total', d.total_area != null ? `${d.total_area} m²` : '')}${row('Área privativa', d.private_area != null ? `${d.private_area} m²` : '')}${row('Quartos / suítes', d.bedrooms != null ? `${d.bedrooms} / ${d.suites ?? 0}` : '')}${row('Banheiros', d.bathrooms)}${row('Vagas', d.parking_spaces)}${row('Ano', d.construction_year)}${row('Conservação', LABEL.condition[d.condition])}</dl>
          ${amen ? html`<p class="muted mt-16">${amen}</p>` : ''}</section>
        <section class="card card__body"><div class="row row--between"><h3 class="h3">Valores</h3><button type="button" class="btn btn--text" data-goto="4">Editar</button></div>
          <dl class="dl">${row('Preço', priceLabel(d))}${row('Venda', d.sale_price != null ? money(d.sale_price) : '')}${row('Locação', d.rental_price != null ? money(d.rental_price) : '')}${row('Promocional', d.promotional_price != null ? money(d.promotional_price) : '')}${row('Condomínio', d.condominium_fee != null ? money(d.condominium_fee, true) : '')}${row('IPTU', d.property_tax != null ? `${money(d.property_tax, true)} (${LABEL.taxPeriod[d.property_tax_period] || ''})` : '')}${row('Financiamento', yes(d.accepts_financing))}${row('Permuta', yes(d.accepts_exchange))}${row('Negociação', yes(d.allows_negotiation))}${row('Exclusividade', yes(d.is_exclusive))}</dl></section>
        <section class="card card__body"><div class="row row--between"><h3 class="h3">Mídias</h3><button type="button" class="btn btn--text" data-goto="5">Editar</button></div>
          <dl class="dl">${row('Fotografias', String(photos))}${row('Plantas', String(plans))}${row('YouTube', d.videos.youtube)}${row('Vimeo', d.videos.vimeo)}${row('Tour virtual', d.videos.virtual_tour)}</dl></section>
        <section class="card card__body"><div class="row row--between"><h3 class="h3">Anúncio e SEO</h3><button type="button" class="btn btn--text" data-goto="6">Editar</button></div>
          <dl class="dl">${row('Página inicial', yes(d.show_on_home))}${row('Destaque', yes(d.is_featured))}${row('Lançamento', yes(d.is_launch))}${row('Exibir preço', yes(d.show_price))}${row('Visitas', yes(d.allows_visits))}${row('WhatsApp', yes(d.allows_whatsapp))}${row('Slug', d.slug || p?.slug || 'Automático')}${row('Meta title', d.seo_title)}</dl></section>
        <p class="field__hint">A publicação fica registrada no painel. A exibição no site público será ativada na Fase 02.</p>
      </div>`;
  }

  // ---------- preencher valores e eventos da etapa
  function fillValues() {
    $$('[data-k]', panel).forEach((el) => {
      const v = getPath(s.d, el.dataset.k);
      const t = el.dataset.t;
      if (t === 'bool') el.checked = Boolean(v);
      else if (t === 'money') el.value = formatMoneyInput(v);
      else if (t === 'cep') el.value = v && String(v).length === 8 ? `${String(v).slice(0, 5)}-${String(v).slice(5)}` : (v || '');
      else el.value = v ?? '';
    });
    $$('[data-t="money"]', panel).forEach(attachMoneyMask);
    updateCounters();
    if (s.step === 6) updateSeoPreview();
  }

  function readValue(el) {
    const t = el.dataset.t;
    const v = el.value;
    switch (t) {
      case 'bool': return el.checked;
      case 'money': return parseMoney(v);
      case 'num': return v === '' ? null : Number(v);
      case 'int': return v === '' ? null : Number.parseInt(v, 10);
      case 'select': return v || null;
      case 'upper': return v.toUpperCase();
      case 'cep': return v.replace(/\D/g, '').slice(0, 8);
      case 'slug': return v.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-{2,}/g, '-');
      default: return v;
    }
  }

  function updateCounters() {
    $$('[data-counter]', panel).forEach((c) => {
      const v = String(getPath(s.d, c.dataset.counter) || '');
      c.textContent = `${v.length}/${c.dataset.max}`;
    });
  }

  function markDirty() {
    if (!s.dirty) { s.dirty = true; updateHeader(); }
    backup();
  }

  form.addEventListener('input', (e) => {
    const el = e.target.closest('[data-k]');
    if (el) {
      const v = readValue(el);
      setPath(s.d, el.dataset.k, v);
      if (el.dataset.t === 'upper' && el.value !== v) el.value = v;
      if (el.dataset.t === 'cep') {
        const digits = v;
        el.value = digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
        if (digits.length === 8) lookupCep(digits);
      }
      if (s.errors[el.dataset.k]) {
        delete s.errors[el.dataset.k];
        el.removeAttribute('aria-invalid');
        const msg = panel.querySelector(`[data-error-for="${CSS.escape(el.dataset.k)}"]`);
        if (msg) msg.hidden = true;
      }
      updateCounters();
      if (s.step === 6) updateSeoPreview();
      markDirty();
      return;
    }
    const am = e.target.closest('[data-amenity]');
    if (am) {
      const ids = new Set(s.d.amenity_ids);
      if (am.checked) ids.add(am.dataset.amenity); else ids.delete(am.dataset.amenity);
      s.d.amenity_ids = [...ids];
      markDirty();
    }
  });
  form.addEventListener('change', (e) => {
    const el = e.target.closest('[data-k]');
    // Tipo/finalidade alteram os campos das etapas 3 e 4.
    if (el && (el.dataset.k === 'property_type' || el.dataset.k === 'purpose')) renderSteps();
  });
  form.addEventListener('submit', (e) => e.preventDefault());

  panel.addEventListener('click', async (e) => {
    const go = e.target.closest('[data-goto]');
    if (go) { goTo(Number(go.dataset.goto)); return; }
    if (e.target.closest('#add-amenity')) addAmenity();
    if (e.target.closest('#seo-suggest')) suggestSeo();
  });
  panel.addEventListener('keydown', (e) => {
    if (e.target.id === 'custom-amenity' && e.key === 'Enter') { e.preventDefault(); addAmenity(); }
  });

  async function addAmenity() {
    const inp = $('#custom-amenity', panel);
    const name = inp.value.trim();
    if (name.length < 2) { inp.focus(); return; }
    const btn = $('#add-amenity', panel);
    const restore = busy(btn, 'Adicionando…');
    try {
      const a = await post('/api/admin/amenities', { name });
      if (!s.amenities.some((x) => x.id === a.id)) s.amenities.push(a);
      if (!s.d.amenity_ids.includes(a.id)) s.d.amenity_ids.push(a.id);
      markDirty();
      renderStep();
      toast(`Característica "${a.name}" adicionada.`);
    } catch (err) {
      restore();
      toast(err.message, 'error');
    }
  }

  let cepCtrl = null;
  async function lookupCep(cep) {
    const hint = $('#cep-hint', panel);
    if (cepCtrl) cepCtrl.abort();
    cepCtrl = new AbortController();
    hint.textContent = 'Buscando endereço…';
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: cepCtrl.signal });
      const data = await res.json();
      if (!res.ok || data.erro) { hint.textContent = 'CEP não encontrado. Preencha manualmente.'; return; }
      const loc = s.d.location;
      if (data.uf) loc.state = String(data.uf).slice(0, 2).toUpperCase();
      if (data.localidade) loc.city = String(data.localidade).slice(0, 100);
      if (data.bairro) loc.neighborhood = String(data.bairro).slice(0, 100);
      if (data.logradouro) loc.street = String(data.logradouro).slice(0, 160);
      fillValues();
      markDirty();
      hint.textContent = 'Endereço preenchido. Confira e complete o número.';
      $('[name="location.street_number"]', panel)?.focus();
    } catch (err) {
      if (err.name !== 'AbortError') hint.textContent = 'Não foi possível consultar o CEP agora. Preencha manualmente.';
    }
  }

  function seoSuggestion() {
    const d = s.d;
    const type = LABEL.type[d.property_type] || 'Imóvel';
    const purpose = d.purpose === 'rent' ? 'para alugar' : d.purpose === 'sale_rent' ? 'à venda ou para alugar' : 'à venda';
    const where = [d.location.neighborhood, d.location.city].filter(Boolean).join(', ');
    let title = `${type} ${purpose}${where ? ` em ${where}` : ''}`;
    if (title.length > 70) title = `${title.slice(0, 67).trimEnd()}…`;
    const base = (d.short_description || d.description || d.title || '').replace(/\s+/g, ' ').trim();
    const desc = base.length > 160 ? `${base.slice(0, 157).trimEnd()}…` : base;
    return { title, desc };
  }

  async function suggestSeo() {
    const { title, desc } = seoSuggestion();
    s.d.seo_title = title;
    s.d.seo_description = desc;
    try {
      const q = new URLSearchParams({ title: s.d.title || title, city: s.d.location.city || '' });
      if (s.property) q.set('exclude', s.property.id);
      const r = await get(`/api/admin/properties/slug-suggestion?${q}`);
      s.d.slug = r.slug;
    } catch (err) {
      toast(err.message, 'error');
    }
    fillValues();
    markDirty();
  }

  function updateSeoPreview() {
    const sug = seoSuggestion();
    const t = $('#seo-prev-title', panel);
    if (!t) return;
    t.textContent = s.d.seo_title || sug.title;
    $('#seo-prev-url', panel).textContent = `…/imovel/${s.d.slug || s.property?.slug || 'slug-do-imovel'}`;
    $('#seo-prev-desc', panel).textContent = s.d.seo_description || sug.desc || 'Adicione uma descrição para o Google.';
  }

  function renderStep() {
    panel.innerHTML = stepHtml().html;
    fillValues();
    showFieldErrors(panel, s.errors);
    renderSteps();
    renderNav();
    if (s.step === 5) mountMedia();
  }

  function mountMedia() {
    const root = $('#media-root', panel);
    if (!s.property) {
      root.innerHTML = html`<div class="dropzone"><span class="dropzone__icon">${icon('image')}</span>
        <b>Salve o rascunho para enviar fotos</b><p class="muted">As fotos ficam vinculadas ao imóvel. É preciso ter pelo menos o título preenchido.</p>
        <button type="button" class="btn btn--primary" id="save-for-media">Salvar rascunho e enviar fotos</button></div>`.html;
      $('#save-for-media', root).addEventListener('click', async () => {
        if (await save()) renderStep();
      });
      return;
    }
    mountMediaManager(root, {
      property: s.property,
      maxMb: appState.me?.max_upload_mb || 15,
      maxPhotos: appState.me?.max_photos || 40,
      onChange: (list) => {
        s.property.media = list;
        if (s.errors.media) { delete s.errors.media; renderSteps(); }
      },
    });
  }

  // ---------- validação local (formato). Requisitos de publicação são validados no backend.
  function validateStep(step) {
    const d = s.d;
    const e = {};
    if (step === 1) {
      if ((d.title || '').trim().length < 3) e.title = 'Informe um título com pelo menos 3 caracteres.';
      if (d.reference_code && !/^[A-Z0-9][A-Z0-9-]{1,29}$/.test(d.reference_code)) e.reference_code = 'Use de 2 a 30 caracteres: letras, números e hífen.';
    }
    if (step === 2) {
      if (d.location.zip_code && d.location.zip_code.length !== 8) e['location.zip_code'] = 'CEP deve ter 8 dígitos.';
      const lat = d.location.latitude;
      const lng = d.location.longitude;
      if (lat != null && (Number.isNaN(lat) || lat < -90 || lat > 90)) e['location.latitude'] = 'Latitude entre -90 e 90.';
      if (lng != null && (Number.isNaN(lng) || lng < -180 || lng > 180)) e['location.longitude'] = 'Longitude entre -180 e 180.';
    }
    if (step === 3) {
      for (const k of ['built_area', 'total_area', 'private_area', 'bedrooms', 'suites', 'bathrooms', 'parking_spaces', 'floors']) {
        if (d[k] != null && (Number.isNaN(d[k]) || d[k] < 0)) e[k] = 'Informe um número válido.';
      }
      if (d.suites != null && d.bedrooms != null && d.suites > d.bedrooms) e.suites = 'Suítes não podem exceder o número de quartos.';
      if (d.construction_year != null && (d.construction_year < 1800 || d.construction_year > 2100)) e.construction_year = 'Ano inválido.';
    }
    if (step === 4 && d.promotional_price != null) {
      const base = d.purpose === 'rent' ? d.rental_price : d.sale_price;
      if (base != null && d.promotional_price >= base) e.promotional_price = 'O valor promocional deve ser menor que o valor original.';
    }
    if (step === 6 && d.slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.slug)) e.slug = 'Use apenas letras minúsculas, números e hífens (sem hífen no início/fim).';
    // Inputs numéricos com valor inválido digitado
    $$('input[type=number]', panel).forEach((el) => { if (el.validity.badInput) e[el.dataset.k] = 'Número inválido.'; });
    return e;
  }

  function applyErrors(fields) {
    s.errors = { ...fields };
    const first = showFieldErrors(panel, s.errors);
    renderSteps();
    return first;
  }

  async function goTo(step) {
    if (step === s.step || step < 1 || step > 7) return;
    if (step > s.step) {
      const e = validateStep(s.step);
      if (Object.keys(e).length) {
        const first = applyErrors({ ...s.errors, ...e });
        first?.focus();
        toast('Corrija os campos destacados antes de continuar.', 'error');
        return;
      }
    }
    // Ao chegar na revisão, salva o rascunho para obter a validação do servidor.
    if (step === 7 && (s.dirty || !s.property)) {
      const ok = await save({ silent: true });
      if (!ok && !s.property) { /* mostra revisão mesmo assim */ }
    }
    s.step = step;
    s.visited.add(step);
    renderStep();
    $('#step-form', view).scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- salvar
  function payload() {
    const d = structuredClone(s.d);
    const clean = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);
    for (const k of Object.keys(d)) if (typeof d[k] === 'string') d[k] = clean(d[k]);
    for (const k of Object.keys(d.location)) d.location[k] = clean(d.location[k]);
    for (const k of Object.keys(d.videos)) d.videos[k] = clean(d.videos[k]);
    if (!d.title) d.title = '';
    // Campos ocultos pelo tipo de imóvel não são enviados como valores antigos.
    if (LAND_TYPES.has(d.property_type)) { d.built_area = null; d.private_area = null; d.bedrooms = null; d.suites = null; d.bathrooms = null; d.floors = null; d.construction_year = null; d.condition = null; }
    if (COMMERCIAL_TYPES.has(d.property_type)) { d.bedrooms = null; d.suites = null; }
    if (d.purpose === 'sale') d.rental_price = null;
    if (d.purpose === 'rent') { d.sale_price = null; d.accepts_financing = false; }
    return d;
  }

  async function save({ silent = false } = {}) {
    if (s.saving) return false;
    const e1 = validateStep(1);
    if (Object.keys(e1).length) {
      if (s.step !== 1) { s.step = 1; renderStep(); }
      applyErrors(e1);
      $('[name="title"]', panel)?.focus();
      toast('Informe o título para salvar o rascunho.', 'error');
      return false;
    }
    s.saving = true;
    updateHeader();
    renderNav();
    try {
      let p;
      if (!s.property) {
        p = await post('/api/admin/properties', { creation_key: s.creationKey, data: payload() });
        history.replaceState(null, '', `/admin/imoveis/${p.id}/editar`);
        sessionStorage.removeItem(backupKey);
        backupKey = `cms.form.${p.id}`;
      } else {
        p = await put(`/api/admin/properties/${s.property.id}`, { version: s.property.version, data: payload() });
      }
      s.property = p;
      // Sincroniza valores normalizados pelo servidor (código, slug, CEP etc.)
      s.d.reference_code = p.reference_code;
      s.d.slug = p.slug;
      s.dirty = false;
      s.errors = {};
      clearBackup();
      if (!silent) toast('Rascunho salvo.');
      return true;
    } catch (err) {
      if (err.status === 409 && err.body.conflict) {
        const reload = await confirmDialog({
          title: 'Imóvel alterado em outro lugar',
          message: 'Este cadastro foi modificado em outra aba ou por outra pessoa depois que você abriu. Para não sobrescrever essas mudanças, recarregue a versão mais recente. Suas alterações atuais ficam salvas neste navegador e poderão ser restauradas.',
          confirmLabel: 'Recarregar versão atual',
        });
        if (reload) {
          backup();
          sessionStorage.setItem(backupKey, JSON.stringify({ at: Date.now(), version: err.body.current_version, d: s.d }));
          s.dirty = false;
          navigate(location.pathname, { replace: true, force: true });
        }
        return false;
      }
      if (err.fields && Object.keys(err.fields).length) {
        const firstStep = Math.min(...Object.keys(err.fields).map(STEP_OF_FIELD));
        s.errors = { ...err.fields };
        if (firstStep !== s.step && firstStep < 7) { s.step = firstStep; s.visited.add(firstStep); }
        renderStep();
        panel.querySelector('[aria-invalid="true"]')?.focus();
      }
      toast(err.message, 'error', 7000);
      return false;
    } finally {
      s.saving = false;
      updateHeader();
      renderNav();
    }
  }

  async function publish() {
    const btn = $('[data-nav="publish"]', view);
    if (s.dirty || !s.property) { if (!(await save({ silent: true }))) return; }
    const restore = busy(btn, 'Publicando…');
    try {
      const p = await post(`/api/admin/properties/${s.property.id}/actions`, { action: 'publish' });
      s.property = p;
      s.dirty = false;
      clearBackup();
      toast('Imóvel marcado como publicado. A exibição no site público será ativada na Fase 02.', 'success', 7000);
      navigate('/admin/imoveis', { force: true });
    } catch (err) {
      restore();
      if (err.body?.publish_issues) {
        s.property.publish_issues = err.body.publish_issues;
        s.errors = { ...err.fields };
        renderStep();
      }
      toast(err.message, 'error', 7000);
    }
  }

  $('#steps', view).addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (b) goTo(Number(b.dataset.step));
  });
  $('#wizard-nav', view).addEventListener('click', async (e) => {
    const b = e.target.closest('[data-nav]');
    if (!b || b.disabled) return;
    const act = b.dataset.nav;
    if (act === 'prev') goTo(s.step === 7 ? 1 : s.step - 1);
    if (act === 'next') goTo(s.step + 1);
    if (act === 'draft') {
      const restore = busy(b, 'Salvando…');
      const ok = await save();
      restore();
      if (ok) { renderStep(); updateHeader(); }
    }
    if (act === 'preview') {
      if (s.dirty || !s.property) { if (!(await save({ silent: true }))) return; }
      navigate(`/admin/imoveis/${s.property.id}/visualizar`, { force: true });
    }
    if (act === 'publish') publish();
  });

  updateHeader();
  renderStep();
}
