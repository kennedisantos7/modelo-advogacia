/* Pré-visualização interna do anúncio (somente para usuários logados). */
import { get } from '../api.js';
import { LABEL, priceLabel } from '../options.js';
import { html, icon, money } from '../ui.js';

export async function renderPreview(view, id) {
  view.innerHTML = '<div class="skeleton sk-stat"></div><div class="skeleton sk-row"></div>';
  const [p, amen] = await Promise.all([get(`/api/admin/properties/${id}`), get('/api/admin/amenities')]);
  const photos = p.media.filter((m) => m.media_type === 'photo');
  const plans = p.media.filter((m) => m.media_type === 'floor_plan');
  const cover = photos.find((m) => m.is_cover) || photos[0];
  const ordered = cover ? [cover, ...photos.filter((m) => m !== cover)] : photos;
  const loc = p.location || {};
  const place = p.show_full_address
    ? [loc.street && `${loc.street}${loc.street_number ? `, ${loc.street_number}` : ''}`, loc.neighborhood, loc.city && `${loc.city}${loc.state ? ` – ${loc.state}` : ''}`].filter(Boolean).join(' · ')
    : [loc.neighborhood, loc.city && `${loc.city}${loc.state ? ` – ${loc.state}` : ''}`].filter(Boolean).join(' · ');
  const amenityNames = amen.items.filter((a) => p.amenity_ids.includes(a.id)).map((a) => a.name);
  const facts = [
    [p.built_area ?? p.private_area ?? p.total_area, 'm²'],
    [p.bedrooms, 'quartos'], [p.suites, 'suítes'], [p.bathrooms, 'banheiros'], [p.parking_spaces, 'vagas'],
  ].filter(([v]) => v !== null && v !== undefined);

  view.innerHTML = html`
    <div class="alert alert--warn mb-16">${icon('eye')}<span><b>Pré-visualização interna.</b> Esta página é visível apenas no painel. A exibição no site público será ativada na Fase 02.</span></div>
    <div class="page-head">
      <div>
        <span class="eyebrow">${LABEL.type[p.property_type] || 'Imóvel'} · ${LABEL.purpose[p.purpose] || ''} · ${p.reference_code}</span>
        <h1 class="h1">${p.title}</h1>
        <p>${icon('map-pin')} ${place || 'Localização não informada'}</p>
      </div>
      <div class="page-head__actions">
        <a class="btn btn--ghost" href="/admin/imoveis" data-link>${icon('arrow-left')}Voltar</a>
        <a class="btn btn--primary" href="/admin/imoveis/${p.id}/editar" data-link>${icon('edit')}Editar</a>
      </div>
    </div>
    ${ordered.length
      ? html`<div class="preview-hero">${ordered.slice(0, 3).map((m) => html`<img src="${m.url}" alt="${m.alt_text || p.title}">`)}</div>`
      : html`<div class="card"><div class="empty"><span class="empty__icon">${icon('image')}</span><p>Sem fotografias.</p></div></div>`}
    <div class="preview-body">
      <div class="stack-12">
        ${facts.length ? html`<div class="facts">${facts.map(([v, l]) => html`<span class="fact"><b class="num">${String(v)}</b>${l}</span>`)}</div>` : ''}
        ${p.short_description ? html`<p class="body-lg">${p.short_description}</p>` : ''}
        <section class="card card__body"><h2 class="h2">Descrição</h2><div class="prose mt-16">${p.description || 'Sem descrição.'}</div></section>
        ${amenityNames.length ? html`<section class="card card__body"><h2 class="h2">Diferenciais</h2><div class="chips mt-16">${amenityNames.map((n) => html`<span class="chip">${icon('check')}${n}</span>`)}</div></section>` : ''}
        ${ordered.length > 3 ? html`<section class="card card__body"><h2 class="h2">Galeria</h2><div class="gallery mt-16">${ordered.slice(3).map((m) => html`<img class="gitem" src="${m.thumb_url}" alt="${m.alt_text || ''}" loading="lazy">`)}</div></section>` : ''}
        ${plans.length ? html`<section class="card card__body"><h2 class="h2">Planta</h2><div class="gallery mt-16">${plans.map((m) => html`<img class="gitem" src="${m.url}" alt="${m.alt_text || 'Planta do imóvel'}" loading="lazy">`)}</div></section>` : ''}
      </div>
      <aside class="card card__body stack-12">
        <span class="muted">${p.purpose === 'rent' ? 'Aluguel' : 'Valor'}</span>
        <span class="h1 num">${p.show_price ? priceLabel(p) : 'Sob consulta'}</span>
        ${p.promotional_price && p.show_price && !p.price_on_request ? html`<span class="badge badge--published badge--plain">Promoção: ${money(p.promotional_price)}</span>` : ''}
        <dl class="dl">
          ${p.condominium_fee != null ? html`<div><dt>Condomínio</dt><dd>${money(p.condominium_fee, true)}</dd></div>` : ''}
          ${p.property_tax != null ? html`<div><dt>IPTU (${LABEL.taxPeriod[p.property_tax_period] || ''})</dt><dd>${money(p.property_tax, true)}</dd></div>` : ''}
          <div><dt>Financiamento</dt><dd>${p.accepts_financing ? 'Aceita' : 'Não'}</dd></div>
          <div><dt>Permuta</dt><dd>${p.accepts_exchange ? 'Aceita' : 'Não'}</dd></div>
        </dl>
        ${p.allows_whatsapp ? html`<span class="btn btn--primary btn--block" aria-disabled="true">Falar pelo WhatsApp</span>` : ''}
        ${p.allows_visits ? html`<span class="btn btn--ghost btn--block" aria-disabled="true">Agendar visita</span>` : ''}
        <small class="muted">Botões ilustrativos na pré-visualização.</small>
      </aside>
    </div>`.html;
}
