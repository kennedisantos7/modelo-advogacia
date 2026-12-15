import { del, get, put, uploadFile } from '../api.js';
import { STATES } from '../options.js';
import { $, busy, confirmDialog, dateTime, html, icon, initials, showFieldErrors, toast } from '../ui.js';
import { setLeaveGuard, state as appState } from '../app.js';

export async function renderSettings(view) {
  view.innerHTML = '<div class="skeleton sk-stat"></div><div class="skeleton sk-row"></div>';
  const [settings, profile] = await Promise.all([get('/api/admin/settings'), get('/api/admin/profile')]);
  const isAdmin = appState.me?.user.role === 'admin';
  let dirty = false;
  setLeaveGuard(() => dirty);

  const dis = isAdmin ? '' : 'disabled';
  view.innerHTML = html`
    <div class="page-head">
      <div><h1 class="h1">Configurações</h1><p>Dados profissionais e de contato. Serão usados no site público na Fase 02.</p></div>
    </div>
    ${isAdmin ? '' : html`<div class="alert alert--info mb-16">${icon('lock')}<span>Somente administradores podem alterar os dados do site. Você pode editar seu perfil abaixo.</span></div>`}
    <div class="grid">
      <section class="card">
        <div class="card__head"><h2 class="h2">Perfil profissional</h2><small class="muted" id="settings-updated">Atualizado em ${dateTime(settings.updated_at)}</small></div>
        <div class="card__body grid">
          <div class="row">
            <span class="avatar avatar--lg" id="photo-box">${settings.broker_photo_url ? html`<img src="${settings.broker_photo_url}" alt="Foto do corretor">` : initials(settings.broker_name)}</span>
            <div class="stack-6">
              <b>Fotografia</b>
              <div class="row">
                <label class="btn btn--ghost btn--sm ${isAdmin ? '' : 'is-disabled'}">${icon('upload')}Enviar foto<input type="file" id="photo" accept="image/jpeg,image/png,image/webp" class="sr-only" ${dis}></label>
                <button type="button" class="btn btn--text btn--sm" id="photo-remove" ${settings.broker_photo_url && isAdmin ? '' : 'hidden'}>Remover</button>
              </div>
              <span class="field__hint">JPEG, PNG ou WebP. Recomendado: quadrada, mínimo 400×400.</span>
            </div>
          </div>
          <form id="settings-form" class="grid" novalidate>
            <div class="grid-2">
              <div class="field"><label for="s-name">Nome profissional<span class="req" aria-hidden="true">*</span></label><input class="input" id="s-name" name="broker_name" maxlength="120" value="${settings.broker_name || ''}" ${dis}><span class="field__error" data-error-for="broker_name" hidden></span></div>
              <div class="field"><label for="s-creci">CRECI</label><input class="input" id="s-creci" name="broker_creci" maxlength="40" value="${settings.broker_creci || ''}" placeholder="CRECI-PR 00.000 F" ${dis}><span class="field__error" data-error-for="broker_creci" hidden></span></div>
              <div class="field"><label for="s-email">E-mail de contato</label><input class="input" id="s-email" name="contact_email" type="email" maxlength="254" value="${settings.contact_email || ''}" ${dis}><span class="field__error" data-error-for="contact_email" hidden></span></div>
              <div class="field"><label for="s-phone">Telefone</label><input class="input" id="s-phone" name="contact_phone" type="tel" maxlength="30" value="${settings.contact_phone || ''}" placeholder="(44) 99999-9999" ${dis}><span class="field__error" data-error-for="contact_phone" hidden></span></div>
              <div class="field"><label for="s-wa">WhatsApp</label><input class="input" id="s-wa" name="whatsapp_number" type="tel" inputmode="numeric" maxlength="20" value="${settings.whatsapp_number || ''}" placeholder="5544999999999" ${dis}><span class="field__hint">Com DDI e DDD, apenas números (ex.: 55 44 99999-9999).</span><span class="field__error" data-error-for="whatsapp_number" hidden></span></div>
              <div class="field"><label for="s-ig">Instagram</label><input class="input" id="s-ig" name="instagram_url" maxlength="200" value="${settings.instagram_url || ''}" placeholder="@seuperfil ou https://instagram.com/seuperfil" ${dis}><span class="field__error" data-error-for="instagram_url" hidden></span></div>
              <div class="field"><label for="s-city">Cidade principal</label><input class="input" id="s-city" name="default_city" maxlength="100" value="${settings.default_city || ''}" ${dis}><span class="field__error" data-error-for="default_city" hidden></span></div>
              <div class="field"><label for="s-state">Estado</label><select class="select" id="s-state" name="default_state" ${dis}><option value="">Selecione</option>${STATES.map((u) => html`<option value="${u}" ${settings.default_state === u ? 'selected' : ''}>${u}</option>`)}</select><span class="field__error" data-error-for="default_state" hidden></span></div>
              <div class="field span-2"><label for="s-addr">Endereço / informações de atendimento</label><textarea class="textarea" id="s-addr" name="office_address" maxlength="300" rows="3" ${dis}>${settings.office_address || ''}</textarea><span class="field__error" data-error-for="office_address" hidden></span></div>
            </div>
            ${isAdmin ? html`<div class="row"><button type="submit" class="btn btn--primary" id="settings-save">Salvar configurações</button></div>` : ''}
          </form>
        </div>
      </section>

      <section class="card">
        <div class="card__head"><h2 class="h2">Minha conta</h2><small class="muted">${profile.email}</small></div>
        <form class="card__body grid" id="profile-form" novalidate>
          <div class="grid-3">
            <div class="field"><label for="p-name">Seu nome<span class="req" aria-hidden="true">*</span></label><input class="input" id="p-name" name="full_name" maxlength="120" value="${profile.full_name || ''}"><span class="field__error" data-error-for="full_name" hidden></span></div>
            <div class="field"><label for="p-phone">Telefone</label><input class="input" id="p-phone" name="phone" type="tel" maxlength="30" value="${profile.phone || ''}"><span class="field__error" data-error-for="phone" hidden></span></div>
            <div class="field"><label for="p-creci">CRECI</label><input class="input" id="p-creci" name="creci" maxlength="40" value="${profile.creci || ''}"><span class="field__error" data-error-for="creci" hidden></span></div>
          </div>
          <p class="field__hint">O e-mail de acesso e o nível de permissão só podem ser alterados pelo administrador do sistema. Para trocar a senha, use "Esqueci minha senha" na tela de login.</p>
          <div class="row"><button type="submit" class="btn btn--ghost" id="profile-save">Salvar meu perfil</button></div>
        </form>
      </section>
    </div>`.html;

  const sForm = $('#settings-form', view);
  const pForm = $('#profile-form', view);
  sForm.addEventListener('input', () => { dirty = true; });
  pForm.addEventListener('input', () => { dirty = true; });

  sForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!isAdmin) return;
    const data = Object.fromEntries(new FormData(sForm));
    const errs = {};
    if (String(data.broker_name || '').trim().length < 2) errs.broker_name = 'Informe o nome profissional.';
    const first = showFieldErrors(sForm, errs);
    if (first) { first.focus(); return; }
    const restore = busy($('#settings-save', view), 'Salvando…');
    try {
      const saved = await put('/api/admin/settings', data);
      dirty = false;
      showFieldErrors(sForm, {});
      sForm.whatsapp_number.value = saved.whatsapp_number || '';
      sForm.instagram_url.value = saved.instagram_url || '';
      $('#settings-updated', view).textContent = `Atualizado em ${dateTime(saved.updated_at)}`;
      toast('Configurações salvas.');
    } catch (err) {
      if (err.fields) showFieldErrors(sForm, err.fields)?.focus();
      toast(err.message, 'error');
    } finally { restore(); }
  });

  pForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(pForm));
    const restore = busy($('#profile-save', view), 'Salvando…');
    try {
      const saved = await put('/api/admin/profile', data);
      dirty = false;
      showFieldErrors(pForm, {});
      document.getElementById('user-name').textContent = saved.full_name;
      document.getElementById('user-initials').textContent = initials(saved.full_name);
      toast('Perfil salvo.');
    } catch (err) {
      if (err.fields) showFieldErrors(pForm, err.fields)?.focus();
      toast(err.message, 'error');
    } finally { restore(); }
  });

  function setPhoto(url, name) {
    const box = $('#photo-box', view);
    box.innerHTML = url ? html`<img src="${url}" alt="Foto do corretor">`.html : html`${initials(name)}`.html;
    $('#photo-remove', view).hidden = !url;
  }

  $('#photo', view)?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast('Formato não suportado. Use JPEG, PNG ou WebP.', 'error'); return; }
    if (file.size > (appState.me?.max_upload_mb || 15) * 1024 * 1024) { toast('Arquivo muito grande.', 'error'); return; }
    toast('Enviando foto…', 'info', 2000);
    try {
      const saved = await uploadFile('/api/admin/settings/photo', file);
      setPhoto(saved.broker_photo_url, saved.broker_name);
      toast('Foto atualizada.');
    } catch (err) { toast(err.message, 'error'); }
  });

  $('#photo-remove', view).addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Remover fotografia?', message: 'A foto do corretor será apagada.', confirmLabel: 'Remover', danger: true });
    if (!ok) return;
    try {
      const saved = await del('/api/admin/settings/photo');
      setPhoto(null, saved.broker_name);
      toast('Foto removida.');
    } catch (err) { toast(err.message, 'error'); }
  });
}
