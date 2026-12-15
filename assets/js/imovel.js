/* Página do imóvel — renderizada a partir de ?cod= */
(function () {
  'use strict';
  var IM = window.IMOVEIS, U = window.U;
  var $ = function (id) { return document.getElementById(id); };
  var cod = new URLSearchParams(location.search).get('cod');
  var im = U.byCode(cod);

  /* Imóvel inexistente ou removido: não exibe outro anúncio no lugar */
  if (!im) {
    document.title = 'Imóvel não encontrado | Rafael Almeida Imóveis';
    var noIdx = document.createElement('meta');
    noIdx.name = 'robots'; noIdx.content = 'noindex';
    document.head.appendChild(noIdx);
    var mb = $('m-bar'); if (mb) mb.hidden = true;
    $('prop-root').innerHTML =
      '<section class="section" style="text-align:center">' +
        '<h1 class="headline-lg">Imóvel não encontrado</h1>' +
        '<p style="margin:12px auto 24px;max-width:520px">Este anúncio não está mais disponível ou o endereço está incorreto. Confira outros imóveis no catálogo ou fale conosco pelo WhatsApp.</p>' +
        '<p style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">' +
          '<a class="btn btn--primary" href="imoveis.html">Ver catálogo</a>' +
          '<a class="btn btn--wa" target="_blank" rel="noopener" href="' + U.wa('Olá! Procurei um imóvel no seu site' + (cod ? ' (Cód. ' + cod + ')' : '') + ' e não encontrei. Pode me ajudar?') + '">' + U.ico('wa') + 'Falar pelo WhatsApp</a>' +
        '</p>' +
      '</section>';
    return;
  }

  var aluguel = im.finalidade === 'aluguel';
  var url = location.origin + location.pathname + '?cod=' + im.codigo;

  document.title = im.titulo + ' — Cód. ' + im.codigo + ' | Rafael Almeida Imóveis';
  $('crumb-fin').textContent = aluguel ? 'Alugar' : 'Comprar';
  $('crumb-fin').href = 'imoveis.html?finalidade=' + im.finalidade;
  $('crumb-t').textContent = im.titulo;

  /* ---------- Galeria ---------- */
  var fotos = im.fotos;
  var g = $('gallery');
  var shown = fotos.slice(0, 5);
  g.innerHTML = shown.map(function (f, i) {
    return '<button type="button" class="' + (i === 0 ? 'gallery__main' : 'gallery__thumb') + '" data-i="' + i + '" aria-label="Abrir foto ' + (i + 1) + '">' +
      '<img src="' + U.img(f) + '" alt="' + (i === 0 ? U.esc(im.titulo) : '') + '"' + (i ? ' loading="lazy"' : ' fetchpriority="high"') + '></button>';
  }).join('') +
    '<div class="gallery__bar"><div class="left">' +
      '<a class="gbtn" target="_blank" rel="noopener" href="' + U.wa('Olá! Gostaria de receber o vídeo do imóvel ' + im.titulo + ' (Cód. ' + im.codigo + ').\n' + url) + '">' + U.ico('video') + 'Vídeo</a>' +
      '<a class="gbtn" target="_blank" rel="noopener" href="' + U.wa('Olá! Gostaria de agendar um tour virtual do imóvel ' + im.titulo + ' (Cód. ' + im.codigo + ').\n' + url) + '">' + U.ico('cube') + 'Tour virtual</a>' +
    '</div><button class="gbtn" type="button" data-i="0">' + U.ico('image') + 'Ver todas as fotos (' + fotos.length + ')</button></div>';
  /* Preenche grade de 5 quando houver menos fotos */
  if (shown.length < 5 && window.innerWidth >= 768) {
    g.style.gridTemplateColumns = shown.length === 1 ? '1fr' : shown.length <= 3 ? '2fr 1fr' : '';
    if (shown.length === 1) g.querySelector('.gallery__main').style.aspectRatio = '16/7';
  }

  /* ---------- Cabeçalho ---------- */
  $('p-tags').innerHTML = '<span class="tag">' + U.esc(im.tipo) + '</span><span class="tag tag--ok"><i></i>Disponível</span>' +
    (im.altoPadrao ? '<span class="tag">Alto padrão</span>' : '') + '<span class="card__code" style="margin-left:4px">Cód. ' + im.codigo + '</span>';
  $('p-title').textContent = im.titulo;
  $('p-loc').innerHTML = U.ico('pin') + U.esc(im.bairro) + ', Maringá — PR';

  var q = im.suites ? ['Suítes', im.suites + (im.suites > 1 ? ' suítes' : ' suíte')] : [im.tipo === 'Comercial' ? 'Salas' : 'Quartos', im.quartos + (im.tipo === 'Comercial' ? ' salas' : ' quartos')];
  $('p-facts').innerHTML = [
    ['area', 'Área construída', im.area + ' m²'], ['bed', q[0], q[1]],
    ['bath', 'Banheiros', im.banheiros + ' banheiros'], ['car', 'Garagem', im.vagas + (im.vagas > 1 ? ' vagas' : ' vaga')]
  ].map(function (f) { return '<div>' + U.ico(f[0]) + '<span>' + f[1] + '</span><b>' + f[2] + '</b></div>'; }).join('');

  $('p-desc').insertAdjacentHTML('beforeend', im.descricao.map(function (p) { return '<p>' + U.esc(p) + '</p>'; }).join(''));
  var li = function (arr) { return arr.map(function (d) { return '<li>' + U.ico('check') + '<span>' + U.esc(d) + '</span></li>'; }).join(''); };
  $('p-dif').innerHTML = li(im.diferenciais);
  $('p-lazer').innerHTML = li(im.lazer);

  $('p-map').innerHTML = U.mapBase() +
    '<span class="pin pin--area" style="left:' + im.x + '%;top:' + im.y + '%"></span>' +
    '<span class="pin pin--dot" style="left:' + im.x + '%;top:' + im.y + '%"></span>';
  $('p-bairro').textContent = im.bairro + ' — Maringá, PR';
  $('p-ref').textContent = im.referencia;

  /* ---------- Card de conversão ---------- */
  var label = aluguel ? 'Valor do aluguel' : 'Valor de venda';
  $('b-label').textContent = label; $('m-label').textContent = label;
  $('b-price').textContent = U.preco(im); $('m-price').textContent = U.preco(im);
  $('b-fees').innerHTML = '<div><span>Condomínio</span><b>' + U.brl(im.condominio) + '/mês</b></div><div><span>IPTU</span><b>' + U.brl(im.iptu) + '/ano</b></div>';
  /* Mensagem com os dados reais do anúncio (valor omitido quando não informado) */
  var baseMsg = 'Olá! Encontrei este imóvel no seu site e gostaria de receber mais informações.\n\n' +
    'Imóvel: ' + im.titulo + '\nCódigo: ' + im.codigo +
    (im.preco ? '\nValor: ' + U.preco(im) : '') +
    '\nLink: ' + url;
  $('b-wa').href = U.wa(baseMsg);

  $('visit-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = this, ok = true;
    ['nome', 'tel'].forEach(function (n) {
      var el = f.elements[n], v = el.value.trim().length > 1;
      el.style.borderColor = v ? '' : 'var(--error)'; if (!v && ok) { el.focus(); ok = false; }
    });
    if (!ok) { U.toast('Preencha nome e WhatsApp para agendar'); return; }
    var msg = baseMsg + '\n\nNome: ' + f.elements.nome.value + '\nWhatsApp: ' + f.elements.tel.value + '\nPreferência: ' + f.elements.pref.value;
    window.open(U.wa(msg), '_blank', 'noopener');
  });

  /* Favoritar / compartilhar */
  $('p-fav').setAttribute('data-fav', im.codigo);
  U.syncFavs();
  $('p-fav').addEventListener('click', function () { setTimeout(function () { $('p-fav').classList.toggle('is-on', U.isFav(im.codigo)); }, 0); });
  $('p-fav').classList.toggle('is-on', U.isFav(im.codigo));
  $('p-share').addEventListener('click', function () {
    if (navigator.share) { navigator.share({ title: im.titulo, url: url }).catch(function () {}); return; }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () { U.toast('Link copiado'); }, function () { window.prompt('Copie o link do imóvel:', url); });
    } else {
      window.prompt('Copie o link do imóvel:', url);
    }
  });

  /* Semelhantes */
  var sim = IM.filter(function (i) { return i.codigo !== im.codigo && i.finalidade === im.finalidade; })
    .sort(function (a, b) { return Math.abs(a.preco - im.preco) - Math.abs(b.preco - im.preco); }).slice(0, 3);
  $('similar').innerHTML = sim.map(function (i) { return U.card(i); }).join('');
  U.syncFavs();

  /* ---------- Lightbox ---------- */
  var lb = $('lb'), cur = 0, lastFocus;
  $('lb-thumbs').innerHTML = fotos.map(function (f, i) { return '<button type="button" data-t="' + i + '" aria-label="Foto ' + (i + 1) + '"><img src="' + U.img(f) + '" alt=""></button>'; }).join('');
  function show(i) {
    cur = (i + fotos.length) % fotos.length;
    $('lb-img').src = U.img(fotos[cur]);
    $('lb-img').alt = im.titulo + ' — foto ' + (cur + 1);
    $('lb-count').textContent = (cur + 1) + ' / ' + fotos.length;
    $('lb-thumbs').querySelectorAll('button').forEach(function (b, n) { b.classList.toggle('is-on', n === cur); });
  }
  function openLb(i) { lastFocus = document.activeElement; show(i); lb.classList.add('is-open'); document.body.classList.add('no-scroll'); lb.querySelector('[data-close]').focus(); }
  function closeLb() { lb.classList.remove('is-open'); document.body.classList.remove('no-scroll'); if (lastFocus) lastFocus.focus(); }
  g.addEventListener('click', function (e) { var b = e.target.closest('[data-i]'); if (b) openLb(+b.getAttribute('data-i')); });
  lb.querySelector('.lb-prev').addEventListener('click', function () { show(cur - 1); });
  lb.querySelector('.lb-next').addEventListener('click', function () { show(cur + 1); });
  $('lb-thumbs').addEventListener('click', function (e) { var b = e.target.closest('[data-t]'); if (b) show(+b.getAttribute('data-t')); });
  lb.querySelector('[data-close]').addEventListener('click', closeLb);
  var tx = 0;
  lb.addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', function (e) { var d = e.changedTouches[0].clientX - tx; if (Math.abs(d) > 50) show(cur + (d < 0 ? 1 : -1)); });

  /* ---------- Simulador (Price) ---------- */
  var modal = $('sim'), sf = $('sim-form');
  if (aluguel) { $('open-sim').hidden = true; }
  sf.elements.valor.value = im.preco.toLocaleString('pt-BR');
  function calc() {
    var v = parseFloat(sf.elements.valor.value.replace(/\D/g, '')) || 0;
    var ep = +sf.elements.entrada.value, n = +sf.elements.prazo.value;
    var ja = parseFloat(sf.elements.juros.value.replace(',', '.')) || 0;
    var ent = v * ep / 100, fin = v - ent;
    var i = Math.pow(1 + ja / 100, 1 / 12) - 1;
    var parc = i > 0 ? fin * i / (1 - Math.pow(1 + i, -n)) : fin / n;
    $('s-ent-l').textContent = ep + '%';
    $('s-ent').textContent = U.brl(ent);
    $('s-fin').textContent = U.brl(fin);
    $('s-parc').textContent = U.brl(parc) + '/mês';
    $('s-renda').textContent = U.brl(parc / 0.3);
    $('s-wa').href = U.wa(baseMsg + '\nSimulei: entrada de ' + U.brl(ent) + ', ' + (n / 12) + ' anos, parcela estimada de ' + U.brl(parc) + '. Pode me ajudar com o financiamento?');
  }
  sf.addEventListener('input', calc);
  sf.elements.valor.addEventListener('blur', function () {
    var v = parseFloat(this.value.replace(/\D/g, '')) || 0; this.value = v.toLocaleString('pt-BR'); calc();
  });
  sf.addEventListener('submit', function (e) { e.preventDefault(); });
  function openSim() { lastFocus = document.activeElement; calc(); modal.classList.add('is-open'); document.body.classList.add('no-scroll'); setTimeout(function () { sf.elements.valor.focus(); }, 50); }
  function closeSim() { modal.classList.remove('is-open'); document.body.classList.remove('no-scroll'); if (lastFocus) lastFocus.focus(); }
  $('open-sim').addEventListener('click', openSim);
  modal.querySelector('[data-close]').addEventListener('click', closeSim);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeSim(); });
  if (location.hash === '#simular' && !aluguel) setTimeout(openSim, 300);

  document.addEventListener('keydown', function (e) {
    if (lb.classList.contains('is-open')) {
      if (e.key === 'Escape') closeLb();
      if (e.key === 'ArrowRight') show(cur + 1);
      if (e.key === 'ArrowLeft') show(cur - 1);
    } else if (modal.classList.contains('is-open') && e.key === 'Escape') closeSim();
  });
})();
