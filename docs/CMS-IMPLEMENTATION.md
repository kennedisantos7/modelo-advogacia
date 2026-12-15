# CMS Imobiliário — Fase 01: análise e plano técnico

> **Status: NÃO IMPLEMENTADO.** Este documento traz a análise do projeto e o plano
> técnico. O código do painel ainda não foi escrito, porque a implementação depende de
> decisões e acessos que precisam ser autorizados pelo responsável do projeto (veja a seção 3).
> Nenhuma parte do site público foi alterada.

## 1. Análise do projeto atual

| Item | Situação encontrada |
|---|---|
| Framework | Nenhum. Site estático em HTML + CSS + JavaScript puro (`index.html`, `imoveis.html`, `imovel.html`) |
| Build / package manager | Não existe (`package.json` ausente), portanto não há lint, type-check nem testes automatizados |
| Hospedagem | `Dockerfile` com `nginx:alpine` que só serve arquivos estáticos (`COPY . /usr/share/nginx/html/`) |
| Backend / API | Nenhum |
| Banco de dados | Nenhum. Imóveis e dados do corretor ficam fixos em `assets/js/data.js` (`window.SITE`, `window.IMOVEIS`) |
| Autenticação | Nenhuma |
| Armazenamento de arquivos | Imagens versionadas no repositório, em `assets/img/*.jpg` |
| Design system | `assets/css/style.css` (tokens do Modelo 05: #335EEA, #101828, #E9EDF5, #F8F9FC; Plus Jakarta Sans + Outfit) |
| Variáveis de ambiente | Nenhuma em uso |

## 2. Arquitetura proposta (sem trocar a stack pública)

Manter o site estático no nginx e adicionar:

- **Supabase** (PostgreSQL + Auth + Storage + RLS) como backend.
- **Painel `/admin/`** em HTML/JS no mesmo padrão do site, usando o `supabase-js` (somente
  com a *anon key*, que é pública; a proteção real fica nas políticas RLS).
- **Edge Functions do Supabase** para as operações sensíveis: upload validado (tipo, *magic bytes*,
  tamanho, remoção de EXIF/GPS, otimização), transições de status, duplicação, exclusão definitiva
  e rate limiting. A `service_role key` existe **só** nas Edge Functions, nunca no frontend.
- Rotas: `/admin/login.html`, `/admin/recuperar-senha.html`, `/admin/index.html` (visão geral),
  `/admin/imoveis.html`, `/admin/imovel-form.html?id=` (novo/editar, wizard de 7 etapas),
  `/admin/configuracoes.html`.

### 2.1 Modelagem (resumo)

Tabelas conforme a especificação: `profiles`, `properties`, `property_locations`,
`property_media`, `amenities`, `property_amenities`, `property_videos`, `site_settings`,
`property_activity_logs`.

Pontos-chave:

- `id uuid default gen_random_uuid()`; valores monetários em `numeric(12,2)`.
- `unique (reference_code)`, `unique (slug)`.
- Enums/checks: `publication_status in ('draft','published','unpublished','archived')`,
  `availability_status in ('available','reserved','sold','rented')`,
  `purpose in ('sale','rent','sale_rent')`.
- Coluna `version int` em `properties` para controle de concorrência otimista
  (update só é aplicado com `where id = ? and version = ?`).
- Índices: `(publication_status, availability_status)`, `property_locations(city, neighborhood)`,
  `properties(property_type, purpose)`, `properties(is_featured)`, busca textual em `title`.
- `profiles.role` alterável apenas pela `service_role` (trigger que bloqueia mudança pelo próprio usuário).

### 2.2 Segurança

- Cadastro público desativado no Supabase Auth (*Disable signups*).
- RLS ligado em todas as tabelas: leitura pública apenas de imóveis `published` + `available/reserved`
  (Fase 02); escrita somente para `profiles.role = 'admin'`.
- Bucket `property-media` privado para rascunhos; mídias publicadas servidas por URL assinada ou
  cópia em bucket público após a publicação.
- Endereço completo só retornado publicamente se `show_full_address = true` (view pública dedicada).
- Vídeos aceitos apenas como URL validada de YouTube/Vimeo (sem HTML/iframe livre).

### 2.3 Primeiro administrador (quando o Supabase existir)

1. Criar o usuário em *Authentication → Users → Add user* no painel do Supabase.
2. No SQL Editor: `update profiles set role = 'admin' where email = '<email do corretor>';`
3. Nunca criar administrador pelo frontend.

## 3. O que bloqueia a implementação (pendências do responsável)

1. **Criar o projeto Supabase** e fornecer a URL e a *anon key* (a *service_role* fica só no
   Supabase, nunca no repositório).
2. **Autorizar** a criação de migrations SQL e de Edge Functions no repositório
   (pasta `supabase/`), e a inclusão do `supabase-js` (CDN ou `package.json`) — são uma nova
   dependência e uma mudança de infraestrutura.
3. **Autorizar** um ajuste no deploy: hoje o `Dockerfile` copia o repositório inteiro para o nginx,
   então pastas como `supabase/` e `docs/` ficariam acessíveis publicamente. É preciso restringir o
   que vai para a imagem (por exemplo, via `.dockerignore`).
4. Disponibilizar um ambiente com terminal para rodar migrations, testes e o build.

## 4. Contrato de dados para a Fase 02 (site público)

O site público hoje lê `window.IMOVEIS` de `assets/js/data.js`. Na Fase 02, um serviço
`assets/js/api.js` deve buscar no Supabase e devolver **o mesmo formato**, para que
`home.js`, `catalogo.js` e `imovel.js` continuem funcionando sem redesign:

| Campo atual (`data.js`) | Origem no banco |
|---|---|
| `codigo` | `properties.reference_code` |
| `titulo` | `properties.title` |
| `tipo` / `etiqueta` | `properties.property_type` |
| `finalidade` (`venda`/`aluguel`) | `properties.purpose` |
| `bairro` | `property_locations.neighborhood` |
| `area`, `quartos`, `suites`, `banheiros`, `vagas` | `built_area`/`private_area`, `bedrooms`, `suites`, `bathrooms`, `parking_spaces` |
| `preco`, `condominio`, `iptu` | `sale_price`/`rental_price`, `condominium_fee`, `property_tax` |
| `piscina`, `gourmet`, `academia`, `elevador`, `mobiliado` | `property_amenities` |
| `financiamento` | `accepts_financing` |
| `lancamento` | `is_launch` |
| `fotos` | `property_media` ordenado por `sort_order` (capa = `is_cover`) |
| `descricao` | `description` (dividido em parágrafos) |
| `window.SITE` | `site_settings` |

Os campos `x`/`y` (pin do mapa ilustrado) não existem na modelagem; precisam ser adicionados ou
derivados de latitude/longitude na Fase 02.
