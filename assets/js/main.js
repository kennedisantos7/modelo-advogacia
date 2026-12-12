/* ALMEIDA. — interações do site */
(function () {
  'use strict';

  /* ===== Configuração: altere aqui ===== */
  var CONFIG = {
    whatsapp: '5511999990000', // DDI + DDD + número, só dígitos
    mensagemPadrao: 'Olá! Gostaria de agendar um atendimento.'
  };

  var doc = document.documentElement;
  doc.classList.add('js');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function waLink(text) {
    return 'https://wa.me/' + CONFIG.whatsapp + '?text=' + encodeURIComponent(text || CONFIG.mensagemPadrao);
  }

  /* Links de WhatsApp */
  document.querySelectorAll('[data-wa]').forEach(function (a) {
    a.href = waLink();
    a.target = '_blank';
    a.rel = 'noopener';
  });

  /* Ano no rodapé */
  document.querySelectorAll('[data-year]').forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });

  /* Retratos: mostra composição tipográfica se a foto não existir */
  document.querySelectorAll('[data-photo]').forEach(function (fig) {
    var img = fig.querySelector('img');
    if (!img) return;
    var fail = function () { fig.classList.add('is-empty'); };
    if (img.complete && img.naturalWidth === 0) fail();
    img.addEventListener('error', fail);
  });

  /* Título do hero: divide em palavras para a animação */
  document.querySelectorAll('[data-split]').forEach(function (el) {
    var words = el.textContent.trim().split(/\s+/);
    el.setAttribute('aria-label', el.textContent.trim());
    el.innerHTML = words.map(function (w, i) {
      return '<span class="w" aria-hidden="true"><span style="--i:' + i + '">' + w + '</span></span>';
    }).join(' ');
  });
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { doc.classList.add('is-ready'); });
  });

  /* Cabeçalho, botão flutuante e progresso das etapas */
  var header = document.querySelector('.header');
  var waFloat = document.querySelector('.wa-float');
  var steps = document.querySelector('[data-steps]');
  var stepItems = steps ? steps.querySelectorAll('.step') : [];
  var ticking = false;

  function onScroll() {
    var y = window.scrollY;
    header.classList.toggle('is-scrolled', y > 8);
    if (waFloat) waFloat.classList.toggle('is-visible', y > window.innerHeight * 0.6);

    if (steps) {
      var r = steps.getBoundingClientRect();
      var vh = window.innerHeight;
      var p = (vh * 0.75 - r.top) / (r.height + vh * 0.15);
      p = Math.max(0, Math.min(1, p));
      steps.style.setProperty('--p', p.toFixed(3));
      var lit = Math.ceil(p * stepItems.length - 0.05);
      stepItems.forEach(function (s, i) { s.classList.toggle('is-lit', i < lit); });
    }
    ticking = false;
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { requestAnimationFrame(onScroll); ticking = true; }
  }, { passive: true });
  onScroll();

  /* Menu mobile */
  var toggle = document.querySelector('.menu-toggle');
  var drawer = document.getElementById('drawer');
  function setMenu(open) {
    drawer.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    toggle.querySelector('use').setAttribute('href', open ? '#i-close' : '#i-menu');
  }
  toggle.addEventListener('click', function () { setMenu(drawer.hidden); });
  drawer.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !drawer.hidden) setMenu(false); });

  /* Revelação ao rolar */
  var reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* Link ativo no menu */
  var navLinks = document.querySelectorAll('.nav a');
  var sections = ['inicio', 'sobre', 'areas', 'artigos', 'contato']
    .map(function (id) { return document.getElementById(id); }).filter(Boolean);
  if ('IntersectionObserver' in window) {
    var navIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        navLinks.forEach(function (a) {
          a.classList.toggle('is-active', a.getAttribute('href') === '#' + en.target.id);
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach(function (s) { navIO.observe(s); });
  }

  /* Contador das áreas (desktop) */
  var counter = document.querySelector('[data-area-num]');
  document.querySelectorAll('.area a').forEach(function (a) {
    var n = a.querySelector('.area__n').textContent;
    a.addEventListener('mouseenter', function () {
      if (!counter || counter.textContent === n) return;
      counter.textContent = n;
      counter.classList.remove('is-flip');
      void counter.offsetWidth;
      counter.classList.add('is-flip');
    });
    /* Clique em uma área: preenche o formulário */
    a.addEventListener('click', function () {
      var sel = document.querySelector('#form-contato select[name="area"]');
      if (sel) sel.value = a.getAttribute('data-area');
    });
  });

  /* FAQ: abertura suave e apenas um item aberto por vez */
  document.querySelectorAll('.acc').forEach(function (d) {
    var summary = d.querySelector('summary');
    var body = d.querySelector('.acc__body');
    summary.addEventListener('click', function (e) {
      if (reduceMotion || !body.animate) return;
      e.preventDefault();
      if (d.open) {
        var h = body.offsetHeight;
        body.animate([{ height: h + 'px' }, { height: '0px' }], { duration: 300, easing: 'cubic-bezier(0.2,0,0,1)' })
          .onfinish = function () { d.open = false; };
      } else {
        document.querySelectorAll('.acc[open]').forEach(function (o) { if (o !== d) o.open = false; });
        d.open = true;
        var full = body.offsetHeight;
        body.animate([{ height: '0px' }, { height: full + 'px' }], { duration: 300, easing: 'cubic-bezier(0.2,0,0,1)' });
      }
    });
  });

  /* Formulário: valida e abre o WhatsApp com a mensagem */
  var form = document.getElementById('form-contato');
  if (form) {
    var errorBox = form.querySelector('.form__error');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var invalid = [];
      form.querySelectorAll('[required]').forEach(function (f) {
        var wrap = f.closest('.field, .check');
        var ok = f.type === 'checkbox' ? f.checked : f.checkValidity() && f.value.trim() !== '';
        wrap.classList.toggle('is-invalid', !ok);
        if (!ok) invalid.push(f);
      });
      if (invalid.length) {
        errorBox.hidden = false;
        errorBox.textContent = invalid.some(function (f) { return f.name === 'lgpd'; }) && invalid.length === 1
          ? 'Para enviar, é necessário concordar com a Política de Privacidade.'
          : 'Verifique os campos destacados e tente novamente.';
        invalid[0].focus();
        return;
      }
      errorBox.hidden = true;
      var d = new FormData(form);
      var msg = [
        'Olá! Gostaria de agendar um atendimento.',
        '',
        'Nome: ' + d.get('nome'),
        'Telefone: ' + d.get('telefone'),
        'E-mail: ' + d.get('email'),
        'Área: ' + d.get('area'),
        '',
        d.get('mensagem')
      ].join('\n');
      window.open(waLink(msg), '_blank', 'noopener');
    });
    form.addEventListener('input', function (e) {
      var wrap = e.target.closest('.field, .check');
      if (wrap && wrap.classList.contains('is-invalid')) {
        var f = e.target;
        var ok = f.type === 'checkbox' ? f.checked : f.checkValidity() && f.value.trim() !== '';
        if (ok) wrap.classList.remove('is-invalid');
      }
    });
  }
})();
