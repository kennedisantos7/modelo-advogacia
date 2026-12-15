/* Gerenciador de fotografias: upload múltiplo, câmera, progresso, capa, ordem, substituição e reenvio. */
import { del, patch, post, put, uploadFile } from '../api.js';
import { $, $$, confirmDialog, html, icon, toast } from '../ui.js';

const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];

export function mountMediaManager(root, { property, maxMb, maxPhotos, onChange }) {
  let list = [...(property.media || [])];
  const queue = []; // { id, file, preview, progress, status: 'waiting'|'uploading'|'error', error, mediaType }
  let active = 0;
  const CONCURRENCY = 2;

  root.innerHTML = html`
    <div class="dropzone" id="dropzone">
      <span class="dropzone__icon">${icon('upload')}</span>
      <div><b>Arraste as fotos para cá</b><p class="muted">JPEG, PNG ou WebP · até ${String(maxMb)} MB cada · máximo ${String(maxPhotos)} arquivos</p></div>
      <div class="dropzone__btns">
        <label class="btn btn--primary">${icon('image')}Escolher fotos<input type="file" id="pick" accept="image/jpeg,image/png,image/webp" multiple class="sr-only"></label>
        <label class="btn btn--ghost">${icon('camera')}Tirar foto<input type="file" id="camera" accept="image/*" capture="environment" class="sr-only"></label>
        <label class="btn btn--ghost">${icon('eye-slash-doc')}Enviar planta<input type="file" id="plan" accept="image/jpeg,image/png,image/webp" multiple class="sr-only"></label>
      </div>
      <p class="field__hint">As fotos são otimizadas automaticamente e os dados de localização (GPS) da câmera são removidos.</p>
    </div>
    <div class="queue mt-16" id="queue" aria-live="polite"></div>
    <div class="mt-16 stack-12">
      <div class="row row--between"><h3 class="h3">Galeria <span class="muted" id="count"></span></h3><span class="field__hint">Arraste para reordenar ou use as setas. A primeira com selo "Capa" é a principal.</span></div>
      <div class="gallery" id="gallery"></div>
      <span class="field__error" data-error-for="media" hidden></span>
    </div>
    <input type="file" id="replace-input" accept="image/jpeg,image/png,image/webp" class="sr-only" tabindex="-1" aria-hidden="true">`.html;

  const gallery = $('#gallery', root);
  const queueEl = $('#queue', root);
  const dz = $('#dropzone', root);

  function emit() { onChange?.(list); }

  // ------------------------------------------------------------ galeria
  function renderGallery() {
    $('#count', root).textContent = `(${list.length})`;
    if (!list.length) {
      gallery.innerHTML = html`<div class="empty span-2"><span class="empty__icon">${icon('image')}</span><p>Nenhuma foto enviada ainda. Para publicar, envie pelo menos uma fotografia.</p></div>`.html;
      return;
    }
    gallery.innerHTML = list.map((m, i) => html`
      <figure class="gitem ${m.is_cover ? 'is-cover' : ''}" draggable="true" data-id="${m.id}">
        <div class="gitem__media">
          <img src="${m.thumb_url}?t=${m._t || ''}" alt="${m.alt_text || ''}" loading="lazy">
          <div class="gitem__badges">${m.is_cover ? html`<span class="badge badge--published badge--plain">Capa</span>` : ''}${m.media_type === 'floor_plan' ? html`<span class="badge badge--plain">Planta</span>` : ''}</div>
          <span class="gitem__pos">${String(i + 1)}</span>
        </div>
        <figcaption class="gitem__body">
          <label class="sr-only" for="alt-${m.id}">Texto alternativo</label>
          <input class="input" id="alt-${m.id}" data-alt="${m.id}" maxlength="200" placeholder="Descrição da foto (acessibilidade)" value="${m.alt_text || ''}">
          <label class="sr-only" for="type-${m.id}">Tipo</label>
          <select class="select" id="type-${m.id}" data-type="${m.id}"><option value="photo" ${m.media_type === 'photo' ? 'selected' : ''}>Fotografia</option><option value="floor_plan" ${m.media_type === 'floor_plan' ? 'selected' : ''}>Planta do imóvel</option></select>
          <div class="gitem__actions">
            <button type="button" class="btn btn--ghost btn--icon btn--sm" data-move="-1" data-id="${m.id}" aria-label="Mover para a esquerda" ${i === 0 ? 'disabled' : ''}>${icon('chevron-left')}</button>
            <button type="button" class="btn btn--ghost btn--icon btn--sm" data-move="1" data-id="${m.id}" aria-label="Mover para a direita" ${i === list.length - 1 ? 'disabled' : ''}>${icon('chevron-right')}</button>
            ${m.is_cover || m.media_type !== 'photo' ? '' : html`<button type="button" class="btn btn--ghost btn--sm" data-cover="${m.id}">${icon('star')}Capa</button>`}
            <button type="button" class="btn btn--ghost btn--icon btn--sm" data-replace="${m.id}" aria-label="Substituir foto">${icon('refresh')}</button>
            <button type="button" class="btn btn--ghost btn--icon btn--sm" data-remove="${m.id}" aria-label="Remover foto">${icon('trash')}</button>
          </div>
        </figcaption>
      </figure>`.html).join('');
  }

  async function saveOrder(prev) {
    try {
      await put(`/api/admin/properties/${property.id}/media/order`, { ids: list.map((m) => m.id) });
      emit();
    } catch (err) {
      list = prev;
      renderGallery();
      toast(err.message, 'error');
    }
  }

  function move(id, delta) {
    const i = list.findIndex((m) => m.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    const prev = [...list];
    [list[i], list[j]] = [list[j], list[i]];
    renderGallery();
    gallery.querySelector(`[data-move="${delta}"][data-id="${CSS.escape(id)}"]`)?.focus();
    saveOrder(prev);
  }

  gallery.addEventListener('click', async (e) => {
    const mv = e.target.closest('[data-move]');
    if (mv) { move(mv.dataset.id, Number(mv.dataset.move)); return; }
    const cv = e.target.closest('[data-cover]');
    if (cv) {
      cv.disabled = true;
      try {
        await post(`/api/admin/media/${cv.dataset.cover}/cover`);
        list = list.map((m) => ({ ...m, is_cover: m.id === cv.dataset.cover }));
        renderGallery();
        emit();
        toast('Foto de capa atualizada.');
      } catch (err) { cv.disabled = false; toast(err.message, 'error'); }
      return;
    }
    const rm = e.target.closest('[data-remove]');
    if (rm) {
      const ok = await confirmDialog({ title: 'Remover foto?', message: 'A foto será apagada definitivamente.', confirmLabel: 'Remover', danger: true });
      if (!ok) return;
      try {
        await del(`/api/admin/media/${rm.dataset.remove}`);
        const removed = list.find((m) => m.id === rm.dataset.remove);
        list = list.filter((m) => m.id !== rm.dataset.remove);
        if (removed?.is_cover) {
          const first = list.find((m) => m.media_type === 'photo');
          if (first) first.is_cover = true;
        }
        renderGallery();
        emit();
        toast('Foto removida.');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const rp = e.target.closest('[data-replace]');
    if (rp) {
      const inp = $('#replace-input', root);
      inp.dataset.target = rp.dataset.replace;
      inp.value = '';
      inp.click();
    }
  });

  gallery.addEventListener('change', async (e) => {
    const alt = e.target.closest('[data-alt]');
    if (alt) {
      try {
        await patch(`/api/admin/media/${alt.dataset.alt}`, { alt_text: alt.value });
        const m = list.find((x) => x.id === alt.dataset.alt);
        if (m) m.alt_text = alt.value.trim() || null;
        toast('Descrição da foto salva.', 'success', 2000);
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const tp = e.target.closest('[data-type]');
    if (tp) {
      const m = list.find((x) => x.id === tp.dataset.type);
      try {
        await patch(`/api/admin/media/${tp.dataset.type}`, { media_type: tp.value });
        if (m) m.media_type = tp.value;
        renderGallery();
        emit();
      } catch (err) {
        tp.value = m?.media_type || 'photo';
        toast(err.message, 'error');
      }
    }
  });

  $('#replace-input', root).addEventListener('change', async (e) => {
    const file = e.target.files[0];
    const id = e.target.dataset.target;
    if (!file || !id) return;
    const problem = checkFile(file);
    if (problem) { toast(problem, 'error'); return; }
    const card = gallery.querySelector(`[data-id="${CSS.escape(id)}"]`);
    card?.classList.add('is-dragging');
    try {
      await uploadFile(`/api/admin/media/${id}/file`, file, { method: 'PUT' });
      const m = list.find((x) => x.id === id);
      if (m) m._t = Date.now();
      renderGallery();
      emit();
      toast('Foto substituída.');
    } catch (err) {
      card?.classList.remove('is-dragging');
      toast(err.message, 'error');
    }
  });

  // Reordenação por arrastar (desktop). No celular, use as setas.
  let dragId = null;
  gallery.addEventListener('dragstart', (e) => {
    const it = e.target.closest('.gitem');
    if (!it) return;
    dragId = it.dataset.id;
    it.classList.add('is-dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
  });
  gallery.addEventListener('dragend', () => {
    dragId = null;
    $$('.gitem', gallery).forEach((g) => g.classList.remove('is-dragging', 'is-target'));
  });
  gallery.addEventListener('dragover', (e) => {
    if (!dragId) return;
    const it = e.target.closest('.gitem');
    if (!it) return;
    e.preventDefault();
    $$('.gitem', gallery).forEach((g) => g.classList.toggle('is-target', g === it && g.dataset.id !== dragId));
  });
  gallery.addEventListener('drop', (e) => {
    if (!dragId) return;
    const it = e.target.closest('.gitem');
    if (!it) return;
    e.preventDefault();
    const from = list.findIndex((m) => m.id === dragId);
    const to = list.findIndex((m) => m.id === it.dataset.id);
    if (from < 0 || to < 0 || from === to) return;
    const prev = [...list];
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    renderGallery();
    saveOrder(prev);
  });

  // ------------------------------------------------------------ fila de upload
  function checkFile(file) {
    if (!ACCEPT.includes(file.type)) return `"${file.name}": formato não suportado. Use JPEG, PNG ou WebP.`;
    if (file.size > maxMb * 1024 * 1024) return `"${file.name}": arquivo maior que ${maxMb} MB.`;
    return null;
  }

  function addFiles(files, mediaType = 'photo') {
    const room = maxPhotos - list.length - queue.length;
    const arr = Array.from(files);
    if (arr.length > room) toast(`Limite de ${maxPhotos} arquivos por imóvel. ${Math.max(room, 0)} arquivo(s) serão enviados.`, 'error', 6000);
    for (const file of arr.slice(0, Math.max(room, 0))) {
      const problem = checkFile(file);
      if (problem) { toast(problem, 'error', 6000); continue; }
      queue.push({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file), progress: 0, status: 'waiting', error: '', mediaType });
    }
    renderQueue();
    pump();
  }

  function renderQueue() {
    queueEl.innerHTML = queue.map((q) => html`
      <div class="queue__item ${q.status === 'error' ? 'is-error' : ''}" data-q="${q.id}">
        <img src="${q.preview}" alt="">
        <div class="queue__info"><b>${q.file.name}</b>
          ${q.status === 'error'
            ? html`<span class="field__error">${q.error}</span>`
            : html`<div class="progress" role="progressbar" aria-label="Enviando ${q.file.name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${String(q.progress)}"><span data-bar="${q.id}"></span></div>`}
        </div>
        ${q.status === 'error'
          ? html`<button type="button" class="btn btn--ghost btn--sm" data-retry="${q.id}">${icon('refresh')}Reenviar</button><button type="button" class="btn btn--ghost btn--icon btn--sm" data-cancel="${q.id}" aria-label="Descartar">${icon('x')}</button>`
          : html`<small class="muted num" data-pct="${q.id}">${q.status === 'waiting' ? 'Na fila' : `${q.progress}%`}</small>`}
      </div>`.html).join('');
    queue.forEach((q) => {
      const bar = queueEl.querySelector(`[data-bar="${q.id}"]`);
      if (bar) bar.style.width = `${q.progress}%`;
    });
  }

  function updateProgress(q) {
    const bar = queueEl.querySelector(`[data-bar="${q.id}"]`);
    const pct = queueEl.querySelector(`[data-pct="${q.id}"]`);
    if (bar) { bar.style.width = `${q.progress}%`; bar.parentElement.setAttribute('aria-valuenow', String(q.progress)); }
    if (pct) pct.textContent = q.progress >= 100 ? 'Processando…' : `${q.progress}%`;
  }

  async function uploadOne(q) {
    q.status = 'uploading';
    q.progress = 0;
    renderQueue();
    try {
      const m = await uploadFile(`/api/admin/properties/${property.id}/media`, q.file, {
        fields: { media_type: q.mediaType },
        onProgress: (p) => { q.progress = p; updateProgress(q); },
      });
      list.push(m);
      queue.splice(queue.indexOf(q), 1);
      URL.revokeObjectURL(q.preview);
      renderGallery();
      emit();
    } catch (err) {
      q.status = 'error';
      q.error = err.message;
    }
    renderQueue();
  }

  function pump() {
    while (active < CONCURRENCY) {
      const next = queue.find((q) => q.status === 'waiting');
      if (!next) break;
      active++;
      uploadOne(next).finally(() => {
        active--;
        pump();
        if (!queue.some((q) => q.status !== 'error') && !active) {
          const failed = queue.filter((q) => q.status === 'error').length;
          if (failed) toast(`${failed} arquivo(s) não foram enviados. Use "Reenviar".`, 'error');
          else toast('Fotos enviadas com sucesso.');
        }
      });
    }
  }

  queueEl.addEventListener('click', (e) => {
    const r = e.target.closest('[data-retry]');
    if (r) {
      const q = queue.find((x) => x.id === r.dataset.retry);
      if (q) { q.status = 'waiting'; q.error = ''; renderQueue(); pump(); }
      return;
    }
    const c = e.target.closest('[data-cancel]');
    if (c) {
      const i = queue.findIndex((x) => x.id === c.dataset.cancel);
      if (i >= 0) { URL.revokeObjectURL(queue[i].preview); queue.splice(i, 1); renderQueue(); }
    }
  });

  $('#pick', root).addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  $('#camera', root).addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  $('#plan', root).addEventListener('change', (e) => { addFiles(e.target.files, 'floor_plan'); e.target.value = ''; });

  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dz.classList.add('is-over');
  }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, () => dz.classList.remove('is-over')));
  dz.addEventListener('drop', (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    addFiles(e.dataTransfer.files);
  });

  renderGallery();
  return { getList: () => list };
}
