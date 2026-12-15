# José Luiz — Consultoria Imobiliária

Site público (HTML/CSS/JS estático, servido por nginx) + **CMS imobiliário** com painel
administrativo (Node.js/TypeScript + PostgreSQL), no mesmo repositório.

| Parte | Pasta | Deploy |
|---|---|---|
| Site público | raiz (`index.html`, `imoveis.html`, `imovel.html`, `assets/`) | `Dockerfile` raiz (nginx) |
| Painel / API do CMS | [`cms/`](cms) | `cms/Dockerfile` (Node 22) — serviço separado no Coolify |

> A integração do site público com o banco é a **Fase 02** e ainda não está ativa:
> o site continua lendo os imóveis de `assets/js/data.js`.

## CMS — início rápido (desenvolvimento)

Requisitos: Node.js 20+ e um PostgreSQL 13+.

```sh
cd cms
npm install
cp .env.example .env          # ajuste DATABASE_URL e APP_URL=http://localhost:3000, COOKIE_SECURE=false
npm run build
npm run create-admin -- --email voce@exemplo.com --name "Seu Nome"   # pede a senha no terminal
npm run dev                   # http://localhost:3000/admin
```

Scripts: `npm run build`, `npm run typecheck`, `npm run lint`, `npm test` (testes de integração com
PostgreSQL embutido via PGlite — não precisam de banco externo), `npm run migrate`.

## Documentação

- [`docs/CMS-IMPLEMENTATION.md`](docs/CMS-IMPLEMENTATION.md) — arquitetura, banco, segurança,
  ativação no Coolify, primeiro administrador, testes, limitações e contratos da Fase 02.
- [`cms/.env.example`](cms/.env.example) — variáveis de ambiente.
