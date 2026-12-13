/* Funções compartilhadas por todas as páginas */
(function () {
  'use strict';
  var S = window.SITE;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var U = window.U = {};

  U.img = function (nome) { return 'assets/img/' + nome + '.jpg'; };

  U.brl = function (v) {
    return 'R$ ' + Math.round(v).toLocaleString('pt-BR');
  };
  U.preco = function (im) {
    return im.finalidade === 'aluguel' ? U.brl(im.preco) + '/mês' : U.brl(im.preco);
  };
  U.precoCurto = function (im) {
    var v = im.preco;
    if (im.finalidade === 'aluguel') return 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil/mês';
    if (v >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi';
    return 'R$ ' + Math.round(v / 1000) + ' mil';
  };
  U.esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  U.wa = function (msg) {
    return 'https://wa.me/' + S.whatsapp + '?text=' + encodeURIComponent(msg || 'Olá, José Luiz! Gostaria de falar sobre imóveis.');
  };
  U.byCode = function (c) {
    return window.IMOVEIS.filter(function (i) { return i.codigo === c; })[0];
  };
  U.ico = function (id, cls) { return '<svg class="ico ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + id + '"/></svg>'; };

  /* ---------- Favoritos (localStorage) ---------- */
  var KEY = 'ra-favoritos';
  U.favs = function () { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  U.isFav = function (c) { return U.favs().indexOf(c) > -1; };
  U.toggleFav = function (c) {
    var f = U.favs(), i = f.indexOf(c);
    if (i > -1) f.splice(i, 1); else f.push(c);
    try { localStorage.setItem(KEY, JSON.stringify(f)); } catch (e) {}
    U.syncFavs();
    return i === -1;
  };
  U.syncFavs = function () {
    var n = U.favs().length;
    document.querySelectorAll('[data-fav-count]').forEach(function (el) {
      el.textContent = n; el.hidden = n === 0;
    });
    document.querySelectorAll('[data-fav]').forEach(function (b) {
      var on = U.isFav(b.getAttribute('data-fav'));
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? 'Remover dos favoritos' : 'Salvar nos favoritos');
    });
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-fav]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var on = U.toggleFav(b.getAttribute('data-fav'));
    U.toast(on ? 'Imóvel salvo nos favoritos' : 'Imóvel removido dos favoritos');
  });

  /* ---------- Toast ---------- */
  var toastEl, toastT;
  U.toast = function (msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast'; toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2400);
  };

  /* ---------- Card de imóvel ---------- */
  U.specs = function (im, sep) {
    var q = im.suites ? im.suites + (im.suites > 1 ? ' suítes' : ' suíte') : im.quartos + (im.tipo === 'Comercial' ? ' salas' : ' quartos');
    var arr = [
      [ 'area', im.area + ' m²' ],
      [ 'bed', q ],
      [ 'bath', im.banheiros + ' banheiros' ],
      [ 'car', im.vagas + (im.vagas > 1 ? ' vagas' : ' vaga') ]
    ];
    if (sep) return arr.map(function (a) { return a[1]; }).join(' · ');
    return arr.map(function (a) { return '<li>' + U.ico(a[0]) + '<span>' + a[1] + '</span></li>'; }).join('');
  };

  U.card = function (im, opts) {
    opts = opts || {};
    var url = 'imovel.html?cod=' + encodeURIComponent(im.codigo);
    return '' +
      '<article class="card' + (opts.list ? ' card--list' : '') + '" data-code="' + im.codigo + '">' +
        '<a class="card__media" href="' + url + '" tabindex="-1" aria-hidden="true">' +
          '<img src="' + U.img(im.fotos[0]) + '" alt="" loading="lazy" width="800" height="600">' +
        '</a>' +
        '<div class="card__tags"><span class="tag">' + U.esc(im.etiqueta) + '</span>' +
          '<span class="tag tag--' + (im.finalidade === 'venda' ? 'venda' : 'aluguel') + '"><i></i>' + (im.finalidade === 'venda' ? 'À venda' : 'Locação') + '</span></div>' +
        '<button class="fav" type="button" data-fav="' + im.codigo + '" aria-pressed="false" aria-label="Salvar nos favoritos">' + U.ico('heart') + '</button>' +
        '<div class="card__body">' +
          '<p class="card__code">Cód. ' + im.codigo + '</p>' +
          '<h3 class="card__title"><a href="' + url + '">' + U.esc(im.titulo) + '</a></h3>' +
          '<p class="card__loc">' + U.ico('pin') + U.esc(im.bairro) + ', Maringá — PR</p>' +
          '<ul class="specs">' + U.specs(im) + '</ul>' +
          '<div class="card__foot">' +
            '<p class="price">' + U.preco(im) + '</p>' +
            '<a class="card__cta" href="' + url + '">Ver detalhes ' + U.ico('arrow') + '</a>' +
          '</div>' +
        '</div>' +
      '</article>';
  };

  /* ---------- Mapa ilustrado (sem dependências) ---------- */
  U.mapBase = function () {
    var streets = '';
    for (var i = -10; i <= 110; i += 7) {
      streets += '<line x1="' + i + '" y1="-10" x2="' + (i + 18) + '" y2="110"/>';
      streets += '<line x1="-10" y1="' + i + '" x2="110" y2="' + (i - 14) + '"/>';
    }
    return '<svg class="map__base" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<rect width="100" height="100" fill="#eef1f6"/>' +
      '<g stroke="#ffffff" stroke-width=".55">' + streets + '</g>' +
      '<path d="M-5 58 C 20 52, 40 50, 60 44 S 95 30, 110 26" fill="none" stroke="#ffffff" stroke-width="2.2"/>' +
      '<path d="M-5 58 C 20 52, 40 50, 60 44 S 95 30, 110 26" fill="none" stroke="#dfe5f1" stroke-width=".5"/>' +
      '<path d="M30 -5 C 34 20, 44 40, 48 60 S 56 95, 58 110" fill="none" stroke="#ffffff" stroke-width="1.8"/>' +
      '<ellipse cx="57" cy="44" rx="7" ry="5" fill="#d7ecdf"/>' +
      '<ellipse cx="40" cy="62" rx="5.5" ry="4" fill="#d7ecdf"/>' +
      '<path d="M68 52 q8 -6 14 2 q4 8 -4 12 q-10 3 -12 -4 z" fill="#d7ecdf"/>' +
      '<ellipse cx="55" cy="80" rx="4" ry="3" fill="#d7ecdf"/>' +
      '<path d="M-5 88 C 20 84, 40 92, 60 90 S 90 84, 110 88" fill="none" stroke="#cfe0f5" stroke-width="1.6"/>' +
      '<g font-family="Outfit, sans-serif" font-size="2.2" fill="#98a2b3" font-weight="500">' +
        '<text x="54" y="38">Parque do Ingá</text><text x="70" y="70">Jardim Botânico</text><text x="18" y="16">Eurogarden</text><text x="44" y="86">Zona Sul</text><text x="44" y="27">Centro</text>' +
      '</g></svg>';
  };

  /* ---------- Revelação ao rolar ---------- */
  U.reveal = function (root) {
    var els = (root || document).querySelectorAll('.reveal:not(.is-in)');
    if (reduce || !('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('is-in'); }); return; }
    var io = new IntersectionObserver(function (en) {
      en.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('is-in'); io.unobserve(x.target); } });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
    els.forEach(function (e) { io.observe(e); });
  };

  /* ---------- Inicialização comum ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[data-wa]').forEach(function (a) {
      a.href = U.wa(a.getAttribute('data-wa') || '');
      a.target = '_blank'; a.rel = 'noopener';
    });
    document.querySelectorAll('[data-year]').forEach(function (e) { e.textContent = new Date().getFullYear(); });

    /* Cabeçalho */
    var header = document.querySelector('.header');
    var wf = document.querySelector('.wa-float');
    var onScroll = function () {
      var y = window.scrollY;
      if (header) header.classList.toggle('is-scrolled', y > 4);
      if (wf) wf.classList.toggle('is-on', y > 500);
    };
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

    /* Menu mobile */
    var t = document.querySelector('.menu-toggle'), d = document.getElementById('drawer');
    if (t && d) {
      var set = function (open) {
        d.hidden = !open; t.setAttribute('aria-expanded', String(open));
        t.querySelector('use').setAttribute('href', open ? '#i-close' : '#i-menu');
        document.body.classList.toggle('no-scroll', open);
      };
      t.addEventListener('click', function () { set(d.hidden); });
      d.addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !d.hidden) set(false); });
    }

    /* Dropdown "Serviços" */
    document.querySelectorAll('.dd').forEach(function (dd) {
      var btn = dd.querySelector('button');
      btn.addEventListener('click', function () {
        var open = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', String(open));
        dd.classList.toggle('is-open', open);
      });
      document.addEventListener('click', function (e) {
        if (!dd.contains(e.target)) { btn.setAttribute('aria-expanded', 'false'); dd.classList.remove('is-open'); }
      });
    });

    U.syncFavs();
    U.reveal();
  });
})();
