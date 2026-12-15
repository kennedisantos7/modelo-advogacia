/* Rótulos em português para os valores armazenados no banco. */

export const PROPERTY_TYPES = [
  ['casa', 'Casa'], ['apartamento', 'Apartamento'], ['cobertura', 'Cobertura'], ['sobrado', 'Sobrado'],
  ['kitnet', 'Kitnet'], ['studio', 'Studio'], ['terreno', 'Terreno'], ['chacara', 'Chácara'],
  ['fazenda', 'Fazenda'], ['sala_comercial', 'Sala comercial'], ['galpao', 'Galpão'],
  ['loja', 'Loja comercial'], ['empreendimento', 'Empreendimento'],
];
export const PURPOSES = [['sale', 'Venda'], ['rent', 'Locação'], ['sale_rent', 'Venda e locação']];
export const CONDITIONS = [
  ['new', 'Novo'], ['under_construction', 'Em construção'], ['excellent', 'Ótimo estado'],
  ['good', 'Bom estado'], ['needs_renovation', 'Precisa de reforma'],
];
export const PUBLICATION = [
  ['draft', 'Rascunho'], ['published', 'Publicado'], ['unpublished', 'Despublicado'], ['archived', 'Arquivado'],
];
export const AVAILABILITY = [
  ['available', 'Disponível'], ['reserved', 'Reservado'], ['sold', 'Vendido'], ['rented', 'Alugado'],
];
export const TAX_PERIODS = [['yearly', 'Anual'], ['monthly', 'Mensal']];
export const STATES = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

/** Tipos sem quartos/banheiros/andares. */
export const LAND_TYPES = new Set(['terreno', 'chacara', 'fazenda']);
/** Tipos comerciais (sem quartos/suítes). */
export const COMMERCIAL_TYPES = new Set(['sala_comercial', 'galpao', 'loja']);

const map = (list) => Object.fromEntries(list);
export const LABEL = {
  type: map(PROPERTY_TYPES),
  purpose: map(PURPOSES),
  condition: map(CONDITIONS),
  publication: map(PUBLICATION),
  availability: map(AVAILABILITY),
  taxPeriod: map(TAX_PERIODS),
};

export const ACTIVITY_LABEL = {
  created: 'cadastrou', updated: 'editou', published: 'publicou', unpublished: 'despublicou',
  archived: 'arquivou', restored: 'restaurou', featured: 'destacou', unfeatured: 'removeu o destaque de',
  marked_available: 'marcou como disponível', marked_reserved: 'marcou como reservado',
  marked_sold: 'marcou como vendido', marked_rented: 'marcou como alugado',
  duplicated: 'duplicou', deleted: 'excluiu definitivamente', media_uploaded: 'enviou foto em',
  media_replaced: 'substituiu foto em', media_removed: 'removeu foto de', media_reordered: 'reordenou fotos de',
  cover_changed: 'trocou a capa de',
};

export function priceLabel(p) {
  if (p.price_on_request) return 'Sob consulta';
  const fmt = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  if (p.purpose === 'rent' && p.rental_price != null) return `${fmt(p.rental_price)}/mês`;
  if (p.sale_price != null) return fmt(p.sale_price);
  if (p.rental_price != null) return `${fmt(p.rental_price)}/mês`;
  return '—';
}
