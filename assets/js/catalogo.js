/* Catálogo de imóveis — filtros sincronizados com a URL */
(function () {
  'use strict';
  var IM = window.IMOVEIS, U = window.U;
  var KEYS = ['finalidade', 'tipo', 'q', 'min', 'max', 'area', 'suites', 'vagas', 'cod',
    'piscina', 'gourmet', 'academia', 'elevador', 'mobiliado', 'financiamento', 'alto', 'favoritos'];
  var params = new URLSearchParams(location.search);
  var state = {};
  KEYS.forEach(function (k) { if (params.get(k)) state[k] = params.get(k); });
  var view = params.get('view') || 'grade';
  var sort = 'rel';
  var busca = params.get('busca');

  var form = document.getElementById('fform');
  var results = document.getElementById('results');
  var info = document.getElementById('info');
  var filtersEl = document.getElementById('filters');

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function num(v) { return parseFloat(String(v).replace(/\D/g, '')) || 0; }

  function match(i) {
    var s = state;
    if (s.finalidade && i.finalidade !== s.finalidade) return false;
    if (s.tipo && i.tipo.indexOf(s.tipo) === -1) return false;
    if (s.q) {
      var q = norm(s.q);
      var hay = norm(i.bairro + ' ' + i.titulo + ' ' + i.tipo + ' ' + i.codigo);
      if (hay.indexOf(q) === -1) return false;
    }
    if (s.min && i.preco < num(s.min)) return false;
    if (s.max && i.preco > num(s.max)) return false;
    if (s.area && i.area < num(s.area)) return false;
    if (s.suites && Math.max(i.suites, i.quartos) < +s.suites) return false;
    if (s.vagas && i.vagas < +s.vagas) return false;
    if (s.cod && norm(i.codigo).indexOf(norm(s.cod)) === -1) return false;
    if (s.piscina && !i.piscina) return false;
    if (s.gourmet && !i.gourmet) return false;
    if (s.academia && !i.academia) return false;
    if (s.elevador && !i.elevador) return false;
    if (s.mobiliado && !i.mobiliado) return false;
    if (s.financiamento && !i.financiamento) return false;
    if (s.alto && !i.altoPadrao) return false;
    if (s.favoritos && !U.isFav(i.codigo)) return false;
    return true;
  }

  function sorted(list) {
    var l = list.slice();
    if (sort === 'menor') l.sort(function (a, b) { return a.preco - b.preco; });
    if (sort === 'maior') l.sort(function (a, b) { return b.preco - a.preco; });
    if (sort === 'area') l.sort(function (a, b) { return b.area - a.area; });
    return l;
  }

  /* ---------- Sincronia estado → interface ---------- */
  function syncUI() {
    form.querySelectorAll('[data-group]').forEach(function (g) {
      var k = g.getAttribute('data-group'), v = state[k] || '';
      g.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('is-on', c.getAttribute('data-v') === v); });
    });
    ['tipo', 'q', 'min', 'max', 'area', 'cod'].forEach(function (k) {
      var el = form.elements[k]; if (!el) return;
      if (el.tagName === 'SELECT' && state[k] && ![].some.call(el.options, function (o) { return (o.value || o.text) === state[k]; })) {
        var o = document.createElement('option'); o.text = state[k]; el.add(o);
      }
      el.value = state[k] || '';
    });
    form.querySelectorAll('input[type="checkbox"]').forEach(function (c) { c.checked = !!state[c.name]; });
    document.querySelectorAll('[data-quick]').forEach(function (c) {
      var k = c.getAttribute('data-quick');
      c.classList.toggle('is-on', state[k] === c.getAttribute('data-v'));
    });
    document.querySelectorAll('[data-view]').forEach(function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-view') === view)); });
  }

  function writeURL() {
    var p = new URLSearchParams();
    Object.keys(state).forEach(function (k) { if (state[k]) p.set(k, state[k]); });
    if (view !== 'grade') p.set('view', view);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }

  /* ---------- Renderização ---------- */
  function render() {
    var list = sorted(IM.filter(match));
    var n = list.length;
    var title = 'Imóveis disponíveis em Maringá';
    if (state.favoritos) title = 'Meus imóveis favoritos';
    else if (state.finalidade === 'aluguel') title = 'Imóveis para alugar em Maringá';
    else if (state.finalidade === 'venda') title = 'Imóveis à venda em Maringá';
    document.getElementById('cat-title').textContent = title;
    document.getElementById('cat-sub').textContent = n + (n === 1 ? ' imóvel encontrado' : ' imóveis encontrados') + ' na curadoria';
    info.innerHTML = busca ? 'Resultados para “<b>' + U.esc(busca) + '</b>”' : '';
    info.hidden = !busca;
    document.getElementById('apply').textContent = 'Ver ' + n + (n === 1 ? ' imóvel' : ' imóveis');

    if (!n) {
      results.innerHTML = '<div class="empty"><b>Nenhum imóvel com esses critérios</b>' +
        (state.favoritos ? 'Toque no coração dos imóveis para salvá-los aqui.' : 'Ajuste os filtros ou fale comigo: posso buscar opções fora do catálogo.') +
        '<div style="display:flex;gap:8px;justify-content:center;margin-top:20px;flex-wrap:wrap"><button class="btn btn--outline btn--sm" type="button" data-clear>Limpar filtros</button>' +
        '<a class="btn btn--wa btn--sm" target="_blank" rel="noopener" href="' + U.wa('Olá, Rafael! Não encontrei no site o imóvel que procuro. Pode me ajudar?') + '">' + U.ico('wa') + 'Pedir curadoria</a></div></div>';
      return;
    }
    if (view === 'mapa') {
      results.innerHTML = '<div class="map map--tall" id="map">' + U.mapBase() +
        '<span class="map__legend">' + n + (n === 1 ? ' imóvel visível' : ' imóveis visíveis') + ' nesta área</span>' +
        list.map(function (i) {
          return '<button class="pin" type="button" data-pin="' + i.codigo + '" style="left:' + i.x + '%;top:' + i.y + '%">' + U.precoCurto(i) + '</button>';
        }).join('') + '<div class="map__card" id="map-card" hidden></div></div>' +
        '<p class="results-info" style="margin-top:12px">Localizações aproximadas. O endereço completo é informado no agendamento da visita.</p>';
      var showCard = function (code) {
        var i = U.byCode(code), card = document.getElementById('map-card');
        results.querySelectorAll('.pin').forEach(function (p) { p.classList.toggle('is-on', p.getAttribute('data-pin') === code); });
        card.hidden = false;
        card.innerHTML = '<img src="' + U.img(i.fotos[0]) + '" alt=""><div><b>' + U.esc(i.titulo) + '</b><span>' + i.bairro + ' · ' + i.area + ' m²</span>' +
          '<p class="price">' + U.preco(i) + '</p><a class="link" style="font-size:14px" href="imovel.html?cod=' + i.codigo + '">Ver detalhes ' + U.ico('arrow') + '</a></div>';
      };
      results.querySelectorAll('.pin').forEach(function (p) {
        p.addEventListener('click', function () { showCard(p.getAttribute('data-pin')); });
        p.addEventListener('mouseenter', function () { showCard(p.getAttribute('data-pin')); });
      });
      showCard(list[0].codigo);
    } else {
      var lista = view === 'lista';
      results.innerHTML = '<div class="' + (lista ? 'list-cards' : 'grid-cards') + '">' +
        list.map(function (i) { return U.card(i, { list: lista }); }).join('') + '</div>';
    }
    U.syncFavs();
  }

  function update() { syncUI(); writeURL(); render(); }

  /* ---------- Eventos ---------- */
  form.addEventListener('click', function (e) {
    var c = e.target.closest('[data-group] .chip'); if (!c) return;
    var k = c.parentNode.getAttribute('data-group'), v = c.getAttribute('data-v');
    if (v) state[k] = v; else delete state[k];
    busca = null; update();
  });
  form.addEventListener('change', function (e) {
    var el = e.target;
    if (el.type === 'checkbox') { if (el.checked) state[el.name] = '1'; else delete state[el.name]; }
    else if (el.name) { if (el.value.trim()) state[el.name] = el.value.trim(); else delete state[el.name]; }
    busca = null; update();
  });
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  var tm;
  form.addEventListener('input', function (e) {
    if (e.target.tagName !== 'INPUT' || e.target.type === 'checkbox') return;
    clearTimeout(tm);
    tm = setTimeout(function () {
      var el = e.target;
      if (el.value.trim()) state[el.name] = el.value.trim(); else delete state[el.name];
      busca = null; update();
    }, 350);
  });
  function clearAll() { state = {}; busca = null; update(); }
  document.getElementById('clear').addEventListener('click', clearAll);
  results.addEventListener('click', function (e) { if (e.target.closest('[data-clear]')) clearAll(); });

  document.getElementById('quick').addEventListener('click', function (e) {
    var c = e.target.closest('[data-quick]'); if (!c) return;
    var k = c.getAttribute('data-quick'), v = c.getAttribute('data-v');
    if (state[k] === v) delete state[k]; else state[k] = v;
    busca = null; update();
  });
  document.getElementById('sort').addEventListener('change', function () { sort = this.value; render(); });
  document.querySelectorAll('[data-view]').forEach(function (t) {
    t.addEventListener('click', function () { view = t.getAttribute('data-view'); update(); });
  });

  /* Favoritos: re-renderiza se a lista estiver filtrada por favoritos */
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-fav]') && state.favoritos) setTimeout(render, 0);
  });

  /* Filtros no mobile */
  var openF = function (o) { filtersEl.classList.toggle('is-open', o); document.body.classList.toggle('no-scroll', o); };
  document.getElementById('open-filters').addEventListener('click', function () { openF(true); });
  document.getElementById('close-filters').addEventListener('click', function () { openF(false); });
  document.getElementById('apply').addEventListener('click', function () { openF(false); window.scrollTo({ top: 0 }); });

  update();
})();
