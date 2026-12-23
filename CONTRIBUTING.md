# Como contribuir com o Lavô

## 1. Antes de começar

Leia, nesta ordem:

1. `AGENTS.md` — regras obrigatórias (inclui o **herói da landing congelado**).
2. `docs/STACK.md` e `docs/ARCHITECTURE.md` — stack e camadas.
3. `docs/auditoria/BASELINE.md` e `docs/RUNBOOK.md` — estado real e operação.
4. `docs/SECURITY.md` — segurança, permissões e LGPD.

Decisões de arquitetura, banco ou produto já tomadas não devem ser reabertas sem pedido explícito
do dono. O benchmark de stack está em `docs/auditoria/WASHO-BENCHMARK.md`.

## 2. Ambiente de desenvolvimento

Pré-requisitos: Node 22+ (`.nvmrc` = 22; Node 24/26 também funcionam) e npm.

```powershell
npm ci
npm run dev -- --port 3001     # http://localhost:3001
npm run verify                 # lint + tipos + tokens + testes
npm run build                  # build de produção
```

- `.env.local` não é versionado. Para desenvolvimento, o padrão é o banco de arquivo
  `.data/db.json` (`LAVO_DB_PROVIDER` ausente). Para usar o Supabase/Postgres:
  `LAVO_DB_PROVIDER=postgres`, `DATABASE_URL` e `LAVO_DB_SSL=require`.
- Para desenvolvimento/QA local: `npm run db:seed` cria o fixture em `.data/db.json` (provider `file`).
  Produção usa `LAVO_DB_PROVIDER=postgres` + `DATABASE_URL`; o runtime nunca cria seed.
- Nunca use dados reais em desenvolvimento, testes, issues ou capturas; o seed é sintético.

## 3. Branches e commits

- Branch a partir de `main`: `feat/`, `fix/`, `docs/`, `refactor/`, `test/`, `chore/`,
  `security/`, `db/`, `ci/` + descrição curta em kebab-case.
- Conventional Commits em pt-BR, focados (não misture refatoração e comportamento).
- Não faça force push em `main`; mudanças entram por PR.

## 4. Padrões de código

- **Idioma:** domínio, mensagens e documentação em pt-BR; valores em centavos; datas em
  `America/Sao_Paulo`; formato BRL.
- **TypeScript estrito:** sem `any` novo; `import type` para tipos.
- **Next.js 16:** leia `node_modules/next/dist/docs/` antes de mexer em rotas, cache ou proxy;
  siga o padrão App Router (RSC, `proxy.ts`, route handlers).
- **Multi-tenant:** `tenantId` vem somente da sessão (`requireUser`/`requireActionUser`). Toda
  consulta e escrita filtra a empresa; nunca aceite tenant do formulário/URL.
- **Server actions:** `requireActionUser → assertCan → mutateDb/mutateDbForTenant → recordAudit`.
- **Dados:** `server/db/store.ts` com providers `file`/`postgres`/`relational`; consultas em
  `server/data/queries.ts` com `withDb(tenantId, db => ...)`; sem cache global de módulo.
- **Design System:** só tokens de `styles/tokens.css`/`styles/landing.css`; nenhuma cor, fonte,
  raio ou sombra fora do sistema (`npm run check:tokens`). Fontes Baloo 2 e Onest.
- **Herói da landing:** **congelado** — ver `AGENTS.md`. Nada de alterar
  `components/ui/pendulum-wipe-hero.tsx` nem o bloco `#topo`/`.lv-hero-wipe` de `app/site/page.tsx`.
- **Acessibilidade:** WCAG 2.2 AA (foco visível, rótulos, teclado, contraste, alvo de 24 px).
- **Erros e estados:** toda tela trata carregando, vazio, erro e sem permissão.
- **Sem segredo, senha ou PII em código, log, auditoria ou teste.**

## 5. Testes e portões de qualidade

| Comando | Cobre |
| --- | --- |
| `npm run verify` | lint, tipos, tokens e testes unitários/integração |
| `npm run build` | build de produção |
| `npm run qa:telas` | QA somente leitura de todas as rotas em 390/768/1440 |
| `npm run test:e2e` | Playwright em servidor/banco isolados (`.data/e2e`, porta 3101) |
| `npm run perf:smoke` | tempos das rotas e contagem de leituras (`LAVO_DB_TRACE=1`) |
| `npm run test:relational` | integração do store relacional (exige staging local) |
| `node scripts/stage-relacional.mjs --reset` | harness da 0002 (RLS, A/B, funções) |

- Toda correção de bug ganha teste que falharia antes.
- E2E nunca roda contra o banco demo/produção; use `.data/e2e`.
- Mudança de banco exige teste/ensaio no harness local e plano de rollback.

## 6. Processo de pull request

1. Abra a issue (quando fizer sentido) e crie a branch a partir de `main`.
2. Implemente com testes e documentação.
3. Rode os portões localmente e anexe a evidência.
4. Abra o PR com `.github/pull_request_template.md`: resumo, tipo, escopo, checklists
   (arquitetura, tokens/design, acessibilidade, segurança/LGPD, banco), como foi testado,
   evidências e rollback.
5. Peça revisão ao mantenedor. Mudanças sensíveis (auth, sessão, permissões, RLS, LGPD, segredos,
   CI/deploy, migração destrutiva) exigem segunda revisão.
6. Merge com CI verde e aprovação registrada; squash e branch apagada.

**Tamanho:** PRs pequenos e reversíveis; separe refatoração de comportamento; em mudanças grandes,
explique a sequência e considere PRs empilhados.

## 7. Regras de segurança e privacidade

- Nunca versione `.env.local`, tokens, senhas, chaves ou dumps.
- Não registre PII em log nem em auditoria (use `customerId` e campos alterados).
- Informe vulnerabilidades em privado (`SECURITY.md`); nunca em issue pública.
- DDL/ migração no Supabase publicado é executada pelo dono; o runtime usa `lavo_app`.
- Toda exportação/consulta de dados pessoais passa por permissão e escopo de tenant.

## 8. Definition of Done

- [ ] Critério de aceite atendido e rastreável.
- [ ] `npm run verify` e `npm run build` verdes.
- [ ] Testes novos/atualizados; E2E quando houver fluxo de UI.
- [ ] QA de telas sem erro de console e sem overflow em 390/768/1440.
- [ ] Acessibilidade AA verificada e checklists de segurança/LGPD revisados.
- [ ] Documentação afetada e `CHANGELOG.md` atualizados.
- [ ] PR preenchido com evidências e plano de rollback.

## 9. Dúvidas

Issue com a label `question` ou contato com o mantenedor. Assunto confidencial: `SECURITY.md`.
