/* =========================================================
   Base de imóveis — edite aqui para atualizar todo o site.
   finalidade: 'venda' | 'aluguel'
   x / y: posição do pin no mapa ilustrado (0–100)
   ========================================================= */
window.SITE = {
  corretor: 'José Luiz',
  creci: 'CRECI-PR 15.905 F',
  whatsapp: '5544991794422',
  telefone: '(44) 99179-4422',
  email: 'jlesperanca@msn.com',
  cidade: 'Maringá, Paraná — Brasil'
};

window.IMOVEIS = [
  {
    codigo: 'RA-1042',
    titulo: 'Casa contemporânea em condomínio',
    tipo: 'Casa em condomínio',
    etiqueta: 'Condomínio',
    finalidade: 'venda',
    bairro: 'Zona Sul',
    area: 280, suites: 3, quartos: 3, banheiros: 4, vagas: 4,
    preco: 1850000, condominio: 1150, iptu: 3400,
    piscina: true, financiamento: true, gourmet: true, academia: true, elevador: false, mobiliado: false,
    altoPadrao: true, lancamento: false,
    fotos: ['ra1042-fachada', 'ra1042-living', 'ra1042-sala', 'ra1042-suite', 'ra1042-escada', 'ra1042-piscina'],
    descricao: [
      'Projeto arquitetônico contemporâneo em condomínio fechado na Zona Sul de Maringá, desenvolvido com foco em iluminação natural, ventilação cruzada e integração total entre área social e lazer privativo.',
      'O pavimento térreo reúne living com pé-direito duplo, escritório reservado, cozinha gourmet equipada com ilha em mármore e varanda conectada à piscina aquecida. No pavimento superior, a suíte master dispõe de closet amplo e varanda voltada para a área verde do condomínio.'
    ],
    diferenciais: ['Piscina privativa com aquecimento', 'Área gourmet integrada com churrasqueira', 'Energia fotovoltaica instalada', 'Esquadrias em alumínio com persianas automatizadas', 'Aceita financiamento bancário'],
    lazer: ['Portaria 24 horas com controle biométrico', 'Academia completa e estúdio funcional', 'Quadra de beach tennis e poliesportiva', 'Salão de festas e espaço coworking', 'Bosque privativo com pista de caminhada'],
    referencia: 'A 5 min do Parque Alfredo Nyffeler e fácil acesso à Av. Gastão Vidigal',
    x: 46, y: 74
  },
  {
    codigo: 'RA-1089',
    titulo: 'Apartamento com vista panorâmica',
    tipo: 'Apartamento',
    etiqueta: 'Apartamento',
    finalidade: 'venda',
    bairro: 'Zona 01',
    area: 142, suites: 1, quartos: 3, banheiros: 3, vagas: 2,
    preco: 980000, condominio: 890, iptu: 2100,
    piscina: true, financiamento: true, gourmet: true, academia: true, elevador: true, mobiliado: false,
    altoPadrao: false, lancamento: false,
    fotos: ['ra1089-edificio', 'ra1089-sala', 'ra1089-living'],
    descricao: [
      'Apartamento em andar alto na Zona 01, com vista aberta para o Parque do Ingá e o skyline central de Maringá. Planta funcional com living integrado à varanda gourmet e três dormitórios, sendo uma suíte.',
      'Edifício com lazer completo, a poucos minutos a pé de comércio, restaurantes e serviços da região central.'
    ],
    diferenciais: ['Vista permanente para o Parque do Ingá', 'Varanda gourmet com churrasqueira', 'Duas vagas de garagem cobertas', 'Aceita financiamento bancário'],
    lazer: ['Piscina adulto e infantil', 'Academia equipada', 'Salão de festas', 'Portaria 24 horas'],
    referencia: 'A 3 min do Parque do Ingá e da Av. Brasil',
    x: 52, y: 40
  },
  {
    codigo: 'RA-1104',
    titulo: 'Residência com piscina privativa',
    tipo: 'Casa em condomínio',
    etiqueta: 'Alto padrão',
    finalidade: 'venda',
    bairro: 'Jardim Botânico',
    area: 320, suites: 4, quartos: 4, banheiros: 5, vagas: 4,
    preco: 2450000, condominio: 1380, iptu: 4200,
    piscina: true, financiamento: true, gourmet: true, academia: true, elevador: false, mobiliado: true,
    altoPadrao: true, lancamento: false,
    fotos: ['ra1104-fachada', 'ra1042-living', 'ra1042-suite', 'ra1042-piscina'],
    descricao: [
      'Residência de alto padrão no Jardim Botânico com volumetria marcante, grandes panos de vidro e piscina privativa em borda infinita voltada para o jardim.',
      'Quatro suítes, home office, adega climatizada e espaço gourmet integrado. Entregue com mobiliário planejado.'
    ],
    diferenciais: ['Piscina com borda infinita', 'Quatro suítes com closet', 'Adega climatizada', 'Mobiliário planejado incluso', 'Aceita financiamento bancário'],
    lazer: ['Portaria 24 horas', 'Área verde preservada', 'Academia', 'Playground'],
    referencia: 'Próximo ao Jardim Botânico e ao Contorno Sul',
    x: 70, y: 62
  },
  {
    codigo: 'RA-1127',
    titulo: 'Cobertura duplex com terraço',
    tipo: 'Apartamento',
    etiqueta: 'Cobertura',
    finalidade: 'venda',
    bairro: 'Zona 03',
    area: 245, suites: 3, quartos: 3, banheiros: 4, vagas: 3,
    preco: 2180000, condominio: 1650, iptu: 3900,
    piscina: true, financiamento: true, gourmet: true, academia: true, elevador: true, mobiliado: false,
    altoPadrao: true, lancamento: false,
    fotos: ['ra1127-cobertura', 'ra1042-sala', 'ra1089-living'],
    descricao: [
      'Cobertura duplex na Zona 03 com terraço privativo, piscina e espaço gourmet com vista 360° da cidade.',
      'Três suítes no pavimento inferior e área social integrada ao terraço no superior, ideal para receber.'
    ],
    diferenciais: ['Terraço com piscina privativa', 'Espaço gourmet com vista 360°', 'Três vagas de garagem', 'Aceita financiamento bancário'],
    lazer: ['Academia', 'Salão de festas', 'Portaria 24 horas', 'Bicicletário'],
    referencia: 'Próximo à Av. Tiradentes e ao Shopping Avenida Center',
    x: 38, y: 46
  },
  {
    codigo: 'RA-1152',
    titulo: 'Casa térrea minimalista',
    tipo: 'Casa térrea',
    etiqueta: 'Casa térrea',
    finalidade: 'venda',
    bairro: 'Eurogarden',
    area: 210, suites: 3, quartos: 3, banheiros: 4, vagas: 2,
    preco: 1490000, condominio: 780, iptu: 2600,
    piscina: false, financiamento: true, gourmet: true, academia: false, elevador: false, mobiliado: false,
    altoPadrao: false, lancamento: false,
    fotos: ['ra1152-casa', 'ra1042-sala', 'ra1042-suite'],
    descricao: [
      'Casa térrea de linhas minimalistas no Eurogarden, com integração entre living, cozinha e jardim interno.',
      'Três suítes, pé-direito elevado e acabamentos em madeira e concreto aparente.'
    ],
    diferenciais: ['Planta térrea sem escadas', 'Jardim interno integrado', 'Área gourmet', 'Aceita financiamento bancário'],
    lazer: ['Portaria 24 horas', 'Praças e áreas verdes', 'Quadra poliesportiva'],
    referencia: 'Acesso rápido à PR-317 e ao Contorno Norte',
    x: 24, y: 22
  },
  {
    codigo: 'RA-1180',
    titulo: 'Residência Villa Araucária',
    tipo: 'Casa em condomínio',
    etiqueta: 'Condomínio',
    finalidade: 'venda',
    bairro: 'Jardim Botânico',
    area: 360, suites: 4, quartos: 4, banheiros: 5, vagas: 4,
    preco: 2890000, condominio: 1450, iptu: 4800,
    piscina: true, financiamento: true, gourmet: true, academia: true, elevador: false, mobiliado: false,
    altoPadrao: true, lancamento: false,
    fotos: ['ra1180-villa', 'ra1042-living', 'ra1042-escada', 'ra1042-suite'],
    descricao: [
      'A Villa Araucária combina arquitetura contemporânea, piscina com raia e generosos espaços de convivência em um dos condomínios mais arborizados do Jardim Botânico.',
      'Quatro suítes, escritório com vista para o jardim e área gourmet totalmente integrada ao lazer.'
    ],
    diferenciais: ['Piscina com raia de 12 m', 'Escritório com vista para o jardim', 'Automação residencial', 'Aceita financiamento bancário'],
    lazer: ['Portaria 24 horas', 'Bosque privativo', 'Academia', 'Quadra de tênis'],
    referencia: 'Ao lado do Jardim Botânico de Maringá',
    x: 76, y: 56
  },
  {
    codigo: 'RA-2018',
    titulo: 'Conjunto corporativo Tiradentes',
    tipo: 'Comercial',
    etiqueta: 'Comercial',
    finalidade: 'aluguel',
    bairro: 'Centro',
    area: 118, suites: 0, quartos: 3, banheiros: 2, vagas: 2,
    preco: 6800, condominio: 980, iptu: 1800,
    piscina: false, financiamento: false, gourmet: false, academia: false, elevador: true, mobiliado: true,
    altoPadrao: false, lancamento: false,
    fotos: ['ra2018-comercial'],
    descricao: [
      'Conjunto corporativo no Centro com três salas, recepção e copa, pronto para operação.',
      'Edifício com controle de acesso, elevadores e vagas privativas.'
    ],
    diferenciais: ['Entregue mobiliado', 'Três salas e recepção', 'Duas vagas privativas'],
    lazer: ['Controle de acesso', 'Elevadores', 'Auditório compartilhado'],
    referencia: 'Na Av. Tiradentes, próximo à Catedral',
    x: 50, y: 32
  }
];

window.LANCAMENTOS = [
  { nome: 'Atrium Residence', bairro: 'Zona 07', status: 'Em obras', entrega: 'Entrega: Dez/2027', rotulo: 'A partir de', preco: 890000, foto: 'lanc-atrium' },
  { nome: 'Horizonte Parque', bairro: 'Zona 01', status: 'Lançamento', entrega: 'Entrega: Out/2028', rotulo: 'A partir de', preco: 1240000, foto: 'lanc-horizonte' },
  { nome: 'Reserva das Palmeiras', bairro: 'Eurogarden', status: 'Pronto para construir', entrega: 'Entrega imediata', rotulo: 'Lotes a partir de', preco: 620000, foto: 'lanc-palmeiras' },
  /* Novos lançamentos — bairro, entrega, preço e foto definitivos a confirmar */
  { nome: 'Acqualina', bairro: '', status: 'Lançamento', entrega: 'Consulte a previsão de entrega', rotulo: 'Valores', preco: null, foto: 'ra1089-edificio' },
  { nome: 'Open Life', bairro: '', status: 'Lançamento', entrega: 'Consulte a previsão de entrega', rotulo: 'Valores', preco: null, foto: 'ra1104-fachada' },
  { nome: 'Wyou', bairro: '', status: 'Lançamento', entrega: 'Consulte a previsão de entrega', rotulo: 'Valores', preco: null, foto: 'ra1127-cobertura' },
  { nome: 'Ária Home', bairro: '', status: 'Lançamento', entrega: 'Consulte a previsão de entrega', rotulo: 'Valores', preco: null, foto: 'ra1042-fachada' }
];
