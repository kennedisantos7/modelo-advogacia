# CMS Imobiliário — Fase 01 (implementada)

> **Status:** Fase 01 implementada no diretório [`cms/`](../cms): painel administrativo protegido,
> cadastro de imóveis em 7 etapas, upload real de fotos, rascunhos, ciclo de vida dos anúncios e
> configurações do corretor, tudo persistido em **PostgreSQL**.
> A exibição no site público (Fase 02) **ainda não está ligada**: o site continua lendo
> `assets/js/data.js`. Publicar um imóvel no painel muda o status no banco, mas ele não aparece no
> site até a Fase 02.

## 1. Análise do projeto (antes da Fase 01)

| Item | Situação encontrada |
|---|---|
| Site público | HTML + CSS + JS puro (`index.html`, `imoveis.html`, `imovel.html`), sem build |
| Hospedagem | `Dockerfile` raiz com `nginx:alpine` servindo o repositório (Coolify) |
| Dados | Fixos em `assets/js/data.js` (`window.SITE`, `window.IMOVEIS`) |
| Backend / banco / login | Inexistentes |
| Design system | `assets/css/style.css` — Modelo 05 (#335EEA, #101828, #E9EDF5, #F8F9FC; Plus Jakarta Sans + Outfit) |

## 2. Arquitetura implementada

O site público **não foi alterado**. O CMS é um **serviço separado**, no mesmo repositório:

```
modelocorretor/
├── index.html, imoveis.html, imovel.html, assets/   ← site público (nginx, inalterado)
├── Dockerfile                                        ← deploy do site (inalterado)
└── cms/                                              ← NOVO: painel + API
    ├── Dockerfile               imagem Node 22 (Coolify: Base Directory = /cms)
    ├── migrations/001_init.sql  schema versionado (não destrutivo)
    ├── src/                     backend TypeScript (Express 5)
    │   ├── server.ts            inicialização (aplica migrations ao subir)
    │   ├── app.ts               rotas, CSP/helmet, proteção das páginas /admin
    │   ├── config.ts            leitura e validação das variáveis de ambiente
    │   ├── db.ts                acesso ao Postgres (pg), sempre com parâmetros ($1…)
    │   ├── migrate.ts           executor de migrations (tabela schema_migrations)
    │   ├── security/            scrypt, sessões, CSRF, origem, rate limiting
    │   ├── validation/          schemas zod + sanitização de texto/URLs
    │   ├── services/            regras de negócio (imóveis, ciclo de vida, storage de imagens)
    │   ├── routes/              auth, imóveis/mídias, configurações, entrega de mídia
    │   └── scripts/             migrate e create-admin (CLI)
    ├── public/admin/            painel (HTML/CSS/JS sem build, mesma identidade do site)
    └── test/                    testes de integração (PostgreSQL real em WASM via PGlite)
```

**Por que um serviço Node separado e não Supabase:** o pedido define Postgres na VPS Coolify. O
site é estático e o deploy dele não pôde ser alterado; um serviço próprio mantém o site intacto e
concentra autenticação, autorização e validação no backend.

**Tecnologias:** Node.js 22, TypeScript, Express 5, `pg`, `zod` (validação), `sharp` (imagens),
`multer` (upload em memória), `helmet` (cabeçalhos/CSP), `nodemailer` (recuperação de senha).
Senhas com `scrypt` nativo do Node (sem dependências nativas).

## 3. Banco de dados

Migration: `cms/migrations/001_init.sql` — só `CREATE … IF NOT EXISTS` e
`INSERT … ON CONFLICT DO NOTHING`. Nenhum dado é apagado. As migrations rodam sozinhas quando o
serviço sobe (ou com `npm run migrate`), cada uma uma única vez, dentro de transação.

| Tabela | Conteúdo |
|---|---|
| `profiles` | Usuários do painel (`role`: `admin` ou `broker`), e-mail único sem diferenciar maiúsculas |
| `auth_credentials` | Hash da senha (separado do perfil) |
| `auth_sessions` | Sessões (id = SHA-256 do token do cookie; o token nunca é gravado), token CSRF, expiração |
| `password_reset_tokens` | Hash do token de recuperação, uso único, expira em 60 min |
| `properties` | Todos os campos pedidos + `version` (concorrência otimista) + `creation_key` (idempotência) |
| `property_locations` | 1:1 com o imóvel; CEP (8 dígitos), UF, cidade, bairro, endereço, lat/long |
| `property_media` | Fotos/plantas: caminho no storage, miniatura, ordem, capa (no máx. 1 por imóvel), dimensões |
| `amenities` / `property_amenities` | 19 características padrão + personalizadas (`is_custom`) |
| `property_videos` | YouTube, Vimeo e tour virtual (1 de cada por imóvel, só URL https) |
| `site_settings` | Linha única com dados do corretor (inicializada com os dados atuais de `data.js`) |
| `property_activity_logs` | Histórico (usuário, ação, detalhes JSON); preservado após exclusão |
| `schema_migrations` | Controle das migrations aplicadas |

Destaques: UUIDs (`gen_random_uuid()`), valores em `numeric(14,2)`, áreas em `numeric(12,2)`,
`CHECK` para todos os enums/status/limites, FKs com `ON DELETE CASCADE` (dados do imóvel) ou
`SET NULL` (autor/histórico), índices para busca/filtros/ordenação, `UNIQUE` em
`reference_code`, `slug`, e-mail e capa por imóvel, `updated_at` automático por trigger.

## 4. Segurança

| Requisito | Implementação |
|---|---|
| Sem cadastro público | Não existe rota de cadastro; usuários só via CLI `create-admin` |
| Sessão segura | Cookie `cms_sid` `HttpOnly`, `SameSite=Strict`, `Secure` em produção, expira em 12 h (configurável); logout apaga a sessão no banco |
| Rotas protegidas | Páginas `/admin/*` só são entregues com sessão válida (redirecionam ao login); toda a API `/api/admin/*` exige sessão |
| Autorização no backend | `admin` acessa tudo; `broker` só os próprios imóveis (filtro por `owner_id` em todas as consultas). Configurações do site só para `admin` |
| Privilégios | Nenhuma rota altera `role`, e-mail de login ou status do usuário; schemas `strict` rejeitam campos extras (ex.: `owner_id`, `role`) |
| CSRF | Token por sessão no cabeçalho `X-CSRF-Token` + verificação de `Origin`/`Sec-Fetch-Site` + `SameSite=Strict` |
| Rate limiting | Login (5 tentativas/15 min por e-mail; 20 falhas/15 min por IP), recuperação (3/h), redefinição, uploads (150/10 min) e escrita geral (400/5 min) |
| SQL Injection | Somente consultas parametrizadas; ordenação via lista fechada; `LIKE` com escape |
| XSS | Texto puro (tags removidas na entrada), escape em toda renderização no painel, CSP sem `unsafe-inline` |
| Uploads | Tipo checado por *magic bytes* + decodificação com sharp (JPEG/PNG/WebP), limite de tamanho, de pixels (anti "decompression bomb") e de quantidade; reencode em WebP **sem metadados** (EXIF/GPS removidos); nomes aleatórios; caminho protegido contra *path traversal* |
| Mídias privadas | `/media/:id/...` só é público se o imóvel estiver `published`; rascunhos exigem sessão com acesso ao imóvel |
| Senhas | scrypt (N=2¹⁵), mínimo 10 caracteres com letras e números; resposta idêntica para e-mail inexistente (sem enumeração) |
| Erros | Tratamento centralizado; nunca expõe stack trace ou SQL ao cliente |
| LGPD | Endereço completo privado por padrão (`show_full_address = false`); credenciais separadas do perfil; tokens só como hash; IP/navegador da sessão apagados ao expirar |

> **RLS:** não se aplica — não há Supabase nem acesso direto do navegador ao banco. O banco só é
> acessado pelo backend, e o controle de acesso fica nas consultas do serviço. Recomenda-se um
> usuário Postgres exclusivo para o CMS, dono apenas do seu banco.

## 5. Variáveis de ambiente

Ver [`cms/.env.example`](../cms/.env.example). Obrigatórias em produção: `DATABASE_URL`, `APP_URL`.
Recomendadas: `PUBLIC_SITE_URL`, `UPLOAD_DIR` (volume persistente), `SMTP_*` (recuperação de senha).

## 6. Ativação no Coolify (pendente — requer acesso ao painel da VPS)

1. **Banco:** criar um recurso PostgreSQL (15+ recomendado) e copiar a *Internal URL*.
2. **Serviço CMS:** novo recurso → este repositório → *Build Pack: Dockerfile*,
   **Base Directory `/cms`**, porta **3000**, domínio (ex.: `admin.seudominio.com.br`) com HTTPS.
3. **Volume persistente:** montar em `/data/uploads` (sem ele, as fotos se perdem a cada deploy).
4. **Variáveis:** `DATABASE_URL`, `APP_URL` (= domínio do passo 2), `PUBLIC_SITE_URL`, `SMTP_*`.
5. **Deploy.** As migrations são aplicadas automaticamente na subida (veja os logs: `[migrate] aplicada: 001_init`).
6. **Primeiro administrador** (no *Terminal* do container no Coolify):
   ```sh
   node dist/scripts/create-admin.js --email corretor@exemplo.com --name "José Luiz"
   ```
   A senha é digitada no terminal (oculta) — nunca vai para argumentos, código ou repositório.
   Alternativa não interativa: `ADMIN_PASSWORD='…' node dist/scripts/create-admin.js …` (só para esse comando).
   Para redefinir: acrescente `--reset-password`. Para um corretor sem acesso às configurações: `--role broker`.
7. Acessar `https://admin.seudominio.com.br/admin`.

> O `Dockerfile` raiz (site) copia o repositório inteiro para o nginx, então o código-fonte em
> `cms/` e `docs/` fica baixável no domínio do site (não há segredos nele). Recomenda-se, quando o
> responsável autorizar mudança no deploy do site, adicionar um `.dockerignore` na raiz excluindo
> `cms/`, `docs/` e `*.zip`. Não foi alterado nesta fase por regra do projeto.

## 7. Como usar o painel

| Rota | Função |
|---|---|
| `/admin/login` | Login (e-mail, senha com "mostrar senha", erros, carregamento) |
| `/admin/recuperar-senha` / `/admin/redefinir-senha` | Recuperação por e-mail (link de 60 min, uso único, encerra sessões) |
| `/admin` | Visão geral: 8 indicadores reais do banco + atividades recentes |
| `/admin/imoveis` | Tabela ou cards, busca, filtros (nome, código, cidade, bairro, tipo, finalidade, faixa de preço, status, destaque), ordenação e paginação no servidor |
| `/admin/lancamentos` | Mesma listagem filtrada por "Lançamento" |
| `/admin/imoveis/novo` | Cadastro em 7 etapas |
| `/admin/imoveis/:id/editar` | Edição |
| `/admin/imoveis/:id/visualizar` | Pré-visualização interna |
| `/admin/configuracoes` | Dados do corretor (nome, CRECI, foto, e-mail, WhatsApp, Instagram, cidade, UF, atendimento) e perfil |

**Ações por imóvel:** visualizar, editar, duplicar (com fotos, vira rascunho), destacar/remover
destaque, publicar/despublicar, marcar disponível/reservado/vendido/alugado, arquivar/restaurar e
excluir definitivamente (exige digitar o código do imóvel).

**Formulário:** indicador de progresso, navegação livre entre etapas, validação local e no
servidor (erros levam à etapa certa), "Salvar rascunho" a qualquer momento (só o título é
obrigatório), código e slug gerados automaticamente, CEP via ViaCEP com edição manual, campos
adaptados ao tipo (terreno/chácara/fazenda sem quartos; comerciais sem quartos/suítes), máscara
monetária brasileira, sugestões de SEO, aviso de alterações não salvas, cópia de segurança local
(sessionStorage) para não perder dados em queda de conexão ou sessão expirada, envio idempotente
(sem duplicar por duplo clique) e detecção de edição simultânea (versão) sem sobrescrever.

**Fotos:** upload múltiplo, arrastar e soltar, galeria e câmera do celular, barra de progresso,
pré-visualização, reordenação (arrastar ou setas no celular), capa, texto alternativo,
substituição, remoção, reenvio em caso de falha, e upload de planta do imóvel.

## 8. Ciclo de vida (validado no backend)

- **Publicação:** `draft → published`, `unpublished → published` (republicar), `published → unpublished`,
  qualquer → `archived`, `archived → draft` (restaurar). Publicar exige: tipo, finalidade, descrições
  (20/80 caracteres), cidade/UF/bairro, área, preço conforme finalidade (ou "sob consulta") e ao menos
  uma foto. Um imóvel publicado não pode ser editado para ficar incompleto nem perder a última foto.
- **Comercial:** `available`, `reserved`, `sold` (só venda), `rented` (só locação); não altera arquivados.
- Arquivar remove destaque e "página inicial". Cada operação gera registro em `property_activity_logs`.

## 9. Testes executados

`cd cms && npm test` — 32 testes de integração com **PostgreSQL real** compilado em WASM (PGlite) executando
a mesma migration de produção. Todos passando nesta entrega. Cobrem: login/logout, mensagens
genéricas, cookie seguro, rate limiting, recuperação de senha (token de uso único, sessões
encerradas), proteção das páginas e da API, CSRF e origem, bloqueio de troca de papel, permissões
admin × broker, rascunho incompleto, validação e sanitização (XSS), unicidade de código e
idempotência, persistência completa, vídeos inválidos, upload real com remoção de GPS, bloqueio de
arquivos falsos/SVG/GIF/minúsculos, reordenação, capa, texto alternativo, substituição,
privacidade de mídia de rascunho, concorrência (409), transições de status, dashboard, duplicação,
filtros/paginação/injeção SQL, exclusão com confirmação e configurações.

Também executados: `npm run build`, `npm run typecheck` (código e testes) e `npm run lint`
(TypeScript + JS do painel) — sem erros.

**Não executado:** teste manual no navegador (desktop/tablet/celular) e teste contra o Postgres
da VPS — este ambiente não tem navegador nem acesso ao Coolify. O layout foi construído
mobile-first (sidebar recolhível, formulários em coluna única, upload pela câmera), mas precisa
ser conferido manualmente após o deploy.

## 10. Limitações conhecidas

- Rate limiting em memória: correto para **uma instância**. Com várias réplicas, mover para Redis/Postgres.
- Sem SMTP configurado, a recuperação de senha não envia e-mail em produção (o administrador pode
  usar `create-admin --reset-password`).
- Imagens ficam em disco (volume). Backup do volume `/data/uploads` deve ser configurado no Coolify
  junto com o backup do Postgres.
- Reordenação por arrastar usa HTML5 drag-and-drop (desktop); no celular usa os botões de seta.
- "Visualizar site" abre `PUBLIC_SITE_URL`; anúncios publicados ainda não aparecem lá (Fase 02).

## 11. Contratos para a Fase 02 (o que falta para integrar ao site público)

**Ainda falta:**
1. Criar endpoints públicos somente leitura no CMS (ex.: `GET /api/public/properties`,
   `GET /api/public/properties/:slug`, `GET /api/public/settings`) com CORS liberado apenas para o
   domínio do site.
2. Criar `assets/js/api.js` no site e trocar a origem de `home.js`, `catalogo.js` e `imovel.js`
   (hoje `window.IMOVEIS`), mantendo o layout.
3. Decidir o tratamento dos campos `x`/`y` do mapa ilustrado (não existem no banco; derivar de
   latitude/longitude ou adicionar coluna em nova migration).
4. Migrar os imóveis atuais de `data.js` para o banco (script de importação) — opcional.

**Regras de exposição pública (já garantidas pelo modelo):**
- Somente `publication_status = 'published'`. Catálogo de disponíveis: `availability_status IN ('available','reserved')`
  (vendidos/alugados fora por padrão). Índice `properties_public_catalog_idx` já criado.
- Endereço: se `show_full_address = false`, expor só bairro/cidade/UF (nunca rua, número,
  complemento, CEP nem coordenadas exatas).
- Preço: se `show_price = false` ou `price_on_request = true`, não expor valores.
- Mídias: `GET /media/{id}/full` e `/media/{id}/thumb` já são públicas para imóveis publicados
  (WebP, cache de 1 dia); ordem por `sort_order`, capa em `is_cover`, `media_type = 'photo'` para galeria.
- Vídeos: URLs normalizadas (`https://www.youtube.com/watch?v=ID`, `https://vimeo.com/ID`) — gerar o
  embed no site a partir do ID, nunca inserir HTML do banco.
- Contato: `site_settings` (`whatsapp_number` só dígitos com DDI; foto em `GET /media/broker-photo`).

| Campo atual (`data.js`) | Origem no banco |
|---|---|
| `codigo` | `properties.reference_code` |
| `titulo` | `properties.title` |
| `tipo` / `etiqueta` | `properties.property_type` |
| `finalidade` (`venda`/`aluguel`) | `properties.purpose` (`sale`/`rent`/`sale_rent`) |
| `bairro` | `property_locations.neighborhood` |
| `area`, `quartos`, `suites`, `banheiros`, `vagas` | `built_area`/`private_area`/`total_area`, `bedrooms`, `suites`, `bathrooms`, `parking_spaces` |
| `preco`, `condominio`, `iptu` | `sale_price`/`rental_price`, `condominium_fee`, `property_tax` |
| `piscina`, `gourmet`, `academia`, `elevador`, `mobiliado` | `property_amenities` (slugs `piscina`, `area-gourmet`, `academia`, `elevador`, `mobiliado`) |
| `financiamento` | `accepts_financing` |
| `lancamento` | `is_launch` |
| `fotos` | `property_media` (URLs `/media/{id}/full`) |
| `descricao` | `description` (parágrafos separados por linha em branco) |
| `window.SITE` | `site_settings` |

## 12. Arquivos

**Criados:** todo o diretório `cms/` (backend, migrations, painel, testes, Dockerfile, `.env.example`),
`README.md` (raiz).
**Modificados:** `docs/CMS-IMPLEMENTATION.md` (este documento).
**Não modificados:** site público (`*.html`, `assets/`), `Dockerfile` raiz, `.github/`, `.claude/`.
