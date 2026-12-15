/* Página inicial */
(function () {
  'use strict';
  var IM = window.IMOVEIS, U = window.U;

  requestAnimationFrame(function () { requestAnimationFrame(function () { document.documentElement.classList.add('is-ready'); }); });

  /* Total no hero */
  var tot = document.querySelector('[data-count-total]');
  if (tot) tot.textContent = IM.length;

  /* ---------- Categorias com contagem real ---------- */
  var count = function (fn) { return IM.filter(fn).length; };
  var tipos = [
    { n: 'Casas', ico: 'house', q: 'tipo=Casa', c: count(function (i) { return /Casa/.test(i.tipo); }), u: 'imóveis' },
    { n: 'Apartamentos', ico: 'building', q: 'tipo=Apartamento', c: count(function (i) { return i.tipo === 'Apartamento'; }), u: 'imóveis' },
    { n: 'Condomínios', ico: 'trees', q: 'tipo=Casa%20em%20condom%C3%ADnio', c: count(function (i) { return i.tipo === 'Casa em condomínio'; }), u: 'imóveis' },
    { n: 'Alto padrão', ico: 'spark', q: 'alto=1', c: count(function (i) { return i.altoPadrao; }), u: 'imóveis' },
    { n: 'Comerciais', ico: 'brief', q: 'tipo=Comercial', c: count(function (i) { return i.tipo === 'Comercial'; }), u: 'salas' },
    { n: 'Lançamentos', ico: 'crane', q: '', c: window.LANCAMENTOS.length, u: 'projetos', href: '#lancamentos' }
  ];
  var tEl = document.getElementById('types');
  if (tEl) tEl.innerHTML = tipos.map(function (t, i) {
    return '<a class="type reveal" style="--d:' + (i * 0.05) + 's" href="' + (t.href || 'imoveis.html?' + t.q) + '">' +
      '<span class="type__ico">' + U.ico(t.ico) + '</span>' +
      '<span><b>' + t.n + '</b><span>' + t.c + ' ' + (t.c === 1 ? t.u.replace(/s$/, '').replace('imóvei', 'imóvel') : t.u) + '</span></span></a>';
  }).join('');

  /* ---------- Destaques ---------- */
  var feat = document.getElementById('featured');
  var filters = {
    todos: function () { return true; },
    venda: function (i) { return i.finalidade === 'venda'; },
    aluguel: function (i) { return i.finalidade === 'aluguel'; },
    alto: function (i) { return i.altoPadrao; },
    condominio: function (i) { return i.tipo === 'Casa em condomínio'; }
  };
  function renderFeat(key) {
    var list = IM.filter(filters[key]).slice(0, 6);
    feat.innerHTML = list.length ? list.map(function (i) { return U.card(i); }).join('')
      : '<div class="empty"><b>Nenhum imóvel nesta categoria no momento</b>Fale comigo e receba opções fora do catálogo.</div>';
    feat.querySelectorAll('.card').forEach(function (c, n) { c.classList.add('reveal'); c.style.setProperty('--d', (n * 0.05) + 's'); });
    U.syncFavs(); U.reveal(feat);
  }
  renderFeat('todos');
  document.getElementById('feat-filter').addEventListener('click', function (e) {
    var b = e.target.closest('.chip'); if (!b) return;
    this.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('is-on', c === b); });
    renderFeat(b.getAttribute('data-f'));
  });

  /* ---------- Lançamentos ---------- */
  document.getElementById('launches').innerHTML = window.LANCAMENTOS.map(function (l, n) {
    var msg = 'Olá, José Luiz! Gostaria de conhecer o empreendimento ' + l.nome + '.';
    return '<article class="launch reveal" style="--d:' + (n * 0.08) + 's">' +
      '<div class="launch__media"><img src="' + U.img(l.foto) + '" alt="" loading="lazy"><span class="tag tag--blue">' + l.status + '</span></div>' +
      '<div class="launch__body"><span class="launch__when">' + U.ico('cal') + l.entrega + '</span>' +
      '<h3>' + l.nome + '</h3><p>' + (l.bairro ? l.bairro + ', ' : '') + 'Maringá — PR</p>' +
      '<div class="launch__price"><div><small>' + l.rotulo + '</small><b>' + (l.preco ? U.brl(l.preco) : 'Sob consulta') + '</b></div>' +
      '<a href="' + U.wa(msg) + '" target="_blank" rel="noopener">Conhecer ' + U.ico('arrow') + '</a></div></div></article>';
  }).join('');

  /* ---------- Abas da busca ---------- */
  var tabs = document.querySelectorAll('.search [role="tab"]');
  tabs.forEach(function (t) {
    t.addEventListener('click', function () {
      tabs.forEach(function (x) {
        var on = x === t;
        x.setAttribute('aria-selected', String(on));
        document.getElementById(x.getAttribute('aria-controls')).hidden = !on;
      });
    });
  });

  /* Busca (removida da home no redesign) — só ativa se existir na página */
  if (!document.getElementById('p-trad') || !document.getElementById('ai-form')) return;

  /* Busca tradicional: converte faixa em min/max */
  document.getElementById('p-trad').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = new FormData(this), p = new URLSearchParams();
    p.set('finalidade', f.get('finalidade'));
    if (f.get('tipo')) p.set('tipo', f.get('tipo'));
    if (f.get('q')) p.set('q', f.get('q'));
    var fx = f.get('faixa');
    if (fx) { var a = fx.split('-'); if (a[0] && a[0] !== '0') p.set('min', a[0]); if (a[1]) p.set('max', a[1]); }
    location.href = 'imoveis.html?' + p.toString();
  });

  /* ---------- Busca inteligente: interpreta a frase ---------- */
  var BAIRROS = ['Zona 01', 'Zona 03', 'Zona 07', 'Zona Sul', 'Jardim Botânico', 'Eurogarden', 'Centro'];
  function norm(s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function valor(n, unid) {
    n = parseFloat(n.replace(/\./g, '').replace(',', '.'));
    unid = unid || '';
    if (/milh/.test(unid) || unid === 'mi') return n * 1e6;
    if (unid === 'mil' || unid === 'k') return n * 1e3;
    return n < 10000 ? n * 1e3 : n;
  }
  function parse(q) {
    var t = norm(q), p = new URLSearchParams(), lido = [];
    if (/alug|locac|locar/.test(t)) { p.set('finalidade', 'aluguel'); lido.push('para alugar'); }
    else if (/compr|venda|vender/.test(t)) { p.set('finalidade', 'venda'); lido.push('à venda'); }
    if (/comercial|sala|escritorio|conjunto/.test(t)) { p.set('tipo', 'Comercial'); lido.push('comercial'); }
    else if (/apart|apto|cobertura|flat/.test(t)) { p.set('tipo', 'Apartamento'); lido.push('apartamento'); }
    else if (/terre/.test(t)) { p.set('tipo', 'Casa térrea'); lido.push('casa térrea'); }
    else if (/condomin/.test(t)) { p.set('tipo', 'Casa em condomínio'); lido.push('casa em condomínio'); }
    else if (/casa/.test(t)) { p.set('tipo', 'Casa'); lido.push('casa'); }
    var m;
    if ((m = t.match(/(\d+)\s*(suite|quarto|dormitorio)/))) { p.set('suites', m[1]); lido.push(m[1] + '+ ' + (m[2] === 'suite' ? 'suítes' : 'quartos')); }
    if ((m = t.match(/(\d+)\s*vaga/))) { p.set('vagas', m[1]); lido.push(m[1] + '+ vagas'); }
    if ((m = t.match(/(?:ate|maximo|abaixo de|menos de)\s*r?\$?\s*([\d.,]+)\s*(milhoes|milhao|mil|mi|k)?/))) { var mx = valor(m[1], m[2]); p.set('max', mx); lido.push('até ' + U.brl(mx)); }
    if ((m = t.match(/(?:acima de|a partir de|mais de|minimo)\s*r?\$?\s*([\d.,]+)\s*(milhoes|milhao|mil|mi|k)?/))) { var mn = valor(m[1], m[2]); p.set('min', mn); lido.push('a partir de ' + U.brl(mn)); }
    if ((m = t.match(/(\d+)\s*m(2|²)/))) { p.set('area', m[1]); lido.push(m[1] + '+ m²'); }
    if (/piscina/.test(t)) { p.set('piscina', '1'); lido.push('com piscina'); }
    if (/mobiliad/.test(t)) { p.set('mobiliado', '1'); lido.push('mobiliado'); }
    if (/gourmet|churrasq/.test(t)) { p.set('gourmet', '1'); lido.push('área gourmet'); }
    if (/academia/.test(t)) { p.set('academia', '1'); lido.push('academia'); }
    if (/financ/.test(t)) { p.set('financiamento', '1'); lido.push('aceita financiamento'); }
    if (/alto padrao|luxo|sofistic/.test(t)) { p.set('alto', '1'); lido.push('alto padrão'); }
    BAIRROS.forEach(function (b) {
      var nb = norm(b), alt = nb.replace('zona 0', 'zona ');
      if (t.indexOf(nb) > -1 || t.indexOf(alt + ' ') > -1 || t.slice(-alt.length) === alt) { p.set('q', b); lido.push(b); }
    });
    if (/botanico/.test(t) && !p.get('q')) { p.set('q', 'Jardim Botânico'); lido.push('Jardim Botânico'); }
    return { p: p, lido: lido };
  }

  var input = document.getElementById('ai-q'), hint = document.getElementById('ai-hint');
  input.setAttribute('aria-label', 'Descreva o imóvel que você procura');
  input.addEventListener('input', function () {
    var r = parse(input.value);
    hint.innerHTML = input.value.trim() && r.lido.length ? 'Entendi: <b>' + r.lido.join(' · ') + '</b>' : '';
  });
  function go(q) {
    var r = parse(q);
    if (!r.lido.length && q.trim()) r.p.set('q', q.trim());
    r.p.set('busca', q);
    location.href = 'imoveis.html?' + r.p.toString();
  }
  document.getElementById('ai-form').addEventListener('submit', function (e) { e.preventDefault(); go(input.value); });
  document.querySelectorAll('[data-q]').forEach(function (b) {
    b.addEventListener('click', function () { input.value = b.getAttribute('data-q'); go(input.value); });
  });
})();
