# Benchmark — Washô × Lavô (stack, governança e modelo de PR)

**Data:** 21/12/2026
**Fonte Washô:** `https://github.com/felipevenas/webapp-washo` (clone local `D:\Lavo-tools\washo`, `main` em `b343d2e`).
**Fonte Lavô:** branch `chore/alinhamento-washo` (base `feat/banco-relacional` em `c077b90`).

> **Licença do Washô:** repositório público para leitura, mas **proprietário** (`LICENSE` —
> Lei 9.609/98 e 9.610/98). Copiar, adaptar ou criar obra derivada exige autorização escrita do
> titular. O alinhamento abaixo usa **as mesmas stacks e padrões open source**, com implementação
> própria do Lavô — nenhum arquivo, texto, SQL, CSS ou componente do Washô foi copiado.

---

## 1. Stack do Washô (verificada)

| Camada | Escolha | Versões / detalhes |
| --- | --- | --- |
| Build/runtime | **Vite SPA** | `vite` 8.4.2, `@vitejs/plugin-react` 6.3.1, `target: es2022`, porta 5173 |
| UI | **React 19 + React Router DOM 7** | `react` 19.3.1, `react-router-dom` 7.18.7; rotas lazy; guards; layouts |
| Linguagem | **TypeScript 6** | 6.0.3, strict + `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `verbatimModuleSyntax`; Node `>=22` (`.nvmrc` 22) |
| Dados/Auth/Storage | **Supabase** | `@supabase/supabase-js` 2.120.0, Supabase CLI 3.7 (local via Docker); Auth (e-mail/senha, recuperação, convites), Postgres com RLS por `lava_jato_id`, RPCs `security definer set search_path = ''`, bucket privado de fotos; **sem `service_role` no app** |
| Cache de servidor | **TanStack Query** | 5.108.8 (`staleTime` 30 s, retry 1, sem refetch on focus, invalidação por mutation) |
| Formulários | **React Hook Form + Zod** | RHF 7.93.0, `@hookform/resolvers` 7.0.22, zod 4.6.7 |
| Estilo | **CSS próprio (Design System)** | `tokens.json` → `tokens.css` por script (`npm run tokens`); classes `ws-*`/`app-*`; wrappers React em `shared/ui`; ícones próprios (`Icone`); **sem Tailwind, Radix ou MUI** |
| Qualidade | ESLint 10 + Prettier + Vitest + Playwright | ESLint 10.17 flat com **regras de fronteira de camada** (`no-restricted-imports`); Prettier 3.10 (`semi:false`, aspas simples, 100 col); Vitest 5.1 (jsdom, 31 arquivos de teste); Playwright 1.66.1 declarado (sem config/spec no repo) |
| Arquitetura | **Feature-Based + Clean Architecture** | `src/app` (shell/rotas/guards/layouts), `src/shared` (api/design-system/ui/contexts/hooks/utils), `src/features/<feature>/{domain,services,hooks,components,pages}` |
| Deploy | **Vercel estático** | `framework: vite`, `outputDirectory: dist`, rewrite SPA, região `gru1`, CSP/headers e cache no `vercel.json` |

**Banco (13 migrações SQL forward-only em `supabase/migrations/`):** RLS por tenant em todas as
tabelas, FKs compostas por tenant, grants explícitos, `anon` restrito a RPCs públicas nomeadas
(`acompanhar_lavagem`, `ver_convite`, `portal_*`), testes SQL em `supabase/tests/*.sql` rodados
com `psql -v ON_ERROR_STOP=1` em transação desfeita. Seed intencionalmente vazio.

**Tamanho:** ~17,5 mil linhas TS/TSX, 18 páginas (`Pagina*.tsx`), 3 services, 245 arquivos em
`src/`, `supabase/` e `tests/`.

**Regras de arquitetura (impostas por ESLint):**
`shared` não importa `features`/`app`; `features/*/domain` é TypeScript puro (sem React, Router,
TanStack, Supabase, UI ou hooks); `services` é o único lugar que toca o banco e não importa UI;
`hooks` orquestram TanStack Query sobre a interface do repositório; uma feature não importa outra
(exceção documentada `convites → autenticacao`); página → componentes/hooks → services → domain.

---

## 2. Governança do Washô

| Área | Modelo adotado |
| --- | --- |
| Documentos | `GOVERNANCE.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `PRIVACY.md`, `CHANGELOG.md`, `AGENTS.md`, `README.md`, `docs/ARQUITETURA.md`, `docs/HANDOFF.md`, `docs/design-system/` |
| Repositório | público somente leitura (proprietário), issues com templates oficiais (em branco desabilitada), Projects/Wiki desabilitados, `main` protegida (PR obrigatório, checks obrigatórios, conversas resolvidas, sem force push/exclusão), auto-merge habilitado, secret scanning/push protection, private vulnerability reporting |
| Direitos de decisão | Product owner (escopo/prioridade), mantenedor (arquitetura/segurança/CI), aprovação escrita do PO para segurança, privacidade ou obrigação legal |
| Mudança | issue → triagem → branch a partir de `main` → implementação → testes → documentação → PR no template → revisão (1 mantenedor; 2 em sensível) → merge → release |
| Branches | `feat/`, `fix/`, `docs/`, `refactor/`, `test/`, `chore/`, `security/`, `db/`, `ci/` + descrição curta em kebab-case pt-BR |
| Commits | Conventional Commits em pt-BR (`feat(agenda): ...`, `fix(convites): ...`); commits focados, sem misturar refatoração e comportamento |
| PRs | template oficial com 15 seções: Resumo, Tipo de mudança (11 tipos), Escopo, Checklist de arquitetura, SOLID/SRP, Organização e nomes, Design System/UI, Acessibilidade, Responsividade, Segurança/LGPD, Banco, Como foi testado, Documentação/commits, Evidências, Plano de rollback, Notas para revisão; PRs pequenos, revisão ideal em até 2 dias úteis |
| Documentação obrigatória | comportamento → README/CHANGELOG; arquitetura → ARQUITETURA; banco/RLS/RPC → migração + ARQUITETURA (+SECURITY); dado pessoal → PRIVACY; design system → docs/design-system; processo → GOVERNANCE/CONTRIBUTING/AGENTS |
| Dependências | Dependabot semanal (npm + Actions), grupo minor/patch, limite de PRs, auto-merge squash de minor/patch após checks verdes, major manual, `npm ci` + `npm audit --omit=dev --audit-level=high` no CI |
| Labels | sincronizadas por workflow (`labels.yml`): tipos (feature, bug, security, privacy, database, ci/cd, governance, design, accessibility, multi-tenant, breaking-change…), prioridade (`critical`…`low`), `needs-info`, `question`, `duplicate`, `invalid`, `wontfix` |
| CI (`.github/workflows/ci.yml`) | `push main` + PRs: job **quality** em matriz Node 22/24 (npm ci, audit de produção, lint, typecheck, test, build com env fictício); job **database** (Supabase CLI sobe Postgres local com migrações/seed e roda os testes SQL via `psql`); `concurrency` cancela execuções antigas; permissões `contents: read` |
| Segurança/privacidade | regras para segredos, logs sem PII, dados reais fora de dev/testes, links públicos sem PII, revisão obrigatória de autenticação/convite/permissão/RLS/headers; reporte privado em `SECURITY.md` |

---

## 3. Stack atual do Lavô (para comparação)

| Camada | Lavô hoje |
| --- | --- |
| Build/runtime | **Next.js 16.5.1** (App Router, RSC, Server Actions, `proxy.ts`, Route Handlers), Node `>=20.9`, deploy Vercel |
| UI | React 19.3.1, Radix UI (dialog/dropdown/tooltip), Lucide, `clsx`/`tailwind-merge`; fontes Baloo 2 + Onest via `next/font`; Tailwind CSS 4 + `styles/landing.css` + tokens (`scripts/check-tokens.mjs`) |
| Linguagem | TypeScript 5.9.3 (strict, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`) |
| Dados | `server/db/store.ts` com providers `file`/`postgres`/`relational` (`pg` 8.23) sobre Supabase/Postgres; Fase 6 com 28 tabelas, RLS e funções `app_*` (0002) |
| Auth/sessão | JWT próprio em cookie httpOnly (`jose`), scrypt, `sessionVersion` para revogação; RBAC por papel (`domain/permissions.ts`) |
| Formulários/validação | React Hook Form 7.93 + resolvers + Zod 4.6.7 |
| Testes | Vitest 5.1 (343 testes), Testing Library, jsdom; Playwright 1.66 (22 E2E isolados); QA de telas (107 rotas); perf smoke |
| Estilo/Design System | Tailwind 4 + tokens próprios no CSS; `check:tokens` bloqueia cor/fonte/raio fora do sistema |
| Estrutura | `app/`, `components/`, `domain/`, `server/`, `lib/`, `styles/`; 38 páginas, 8 route handlers, 12 server actions, 69 componentes, ~32,4 mil linhas TS/TSX; 105 arquivos importam `next/*` |
| Governança | `AGENTS.md`, `README.md`, `docs/` (extenso), `.github/workflows/ci.yml` desatualizado; **sem** GOVERNANCE/CONTRIBUTING/CODE_OF_CONDUCT/CHANGELOG, sem template de PR/issue, CODEOWNERS, Dependabot, labels ou `vercel.json` |

---

## 4. Lacunas e o que cada alinhamento custa

| Dimensão | Washô | Lavô | Lacuna / impacto |
| --- | --- | --- | --- |
| Framework | Vite + React Router (SPA) | Next 16 (RSC/SSR) | Reescrita de 38 páginas e 105 imports `next/*`; perde RSC/SSR/SEO da landing; ganha SPA simples |
| Auth | Supabase Auth | JWT próprio (jose) + scrypt | Troca de sessão, onboarding, convites, recuperação; parte do trabalho da Fase 6 (funções `app_*`, `sessionVersion`) seria substituída |
| Dados | Supabase JS + RLS/RPC | `pg` no servidor + RLS 0002 | Migrar consultas/ações para o cliente Supabase ou manter RPC; RLS 0002 já está desenhada para isso |
| Storage | Supabase Storage (service role no servidor) | `local`/`/tmp` + rota autenticada | Precisa `SUPABASE_SERVICE_ROLE_KEY` (server-side) e bucket; migração de fotos |
| Estilo | CSS próprio (`ws-*` + tokens gerados) | Tailwind 4 + tokens | Converter 69 componentes para classes próprias OU manter Tailwind (não seria “mesma stack” de estilo) |
| Estado/cache | TanStack Query | RSC + cache de requisição | Adotar TanStack só faz sentido após a SPA; em Next é opcional |
| Ferramentas | TS 6, ESLint 10, Prettier, Node 22 | TS 5.9, ESLint 9, Prettier, Node 20.9+ | Upgrade viável de testar; lint com regras de fronteira pode entrar já |
| Governança/PR/CI | completa | parcial | **Alinhável agora, sem tocar no runtime** |

---

## 5. Plano de alinhamento (proposto)

### Fase A — Governança, PR e automação (executada neste branch)
Baixo risco; vale para o Lavô com ou sem troca de framework:
`GOVERNANCE.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `PRIVACY.md`,
`CHANGELOG.md`, `.github/pull_request_template.md`, templates de issue, `CODEOWNERS`,
`dependabot.yml`, `labels.yml`, `dependabot-auto-merge.yml`, CI modernizado (matriz Node 22/24,
audit, lint, typecheck, tokens, testes, build + job de banco com o harness 0002), `.nvmrc` 22,
`.editorconfig`, `.prettierrc` (estilo atual do Lavô, sem reformatar em massa).
Todos os textos escritos para o Lavô — nada copiado do Washô.

### Fase B — Fundação SPA (decisão do dono; branch próprio)
Vite 8 + React Router 7 + TS 6 + ESLint 10 com fronteiras + TanStack Query + RHF/Zod +
`@supabase/supabase-js`/Auth + design system próprio (tokens do Lavô → CSS gerado, fontes Baloo 2
e Onest preservadas) + guards/layouts + Supabase local (CLI). Sem tocar na produção.

### Fase C — Domínio e dados
Mover `domain/entities`, schemas e regras para `domain/` puro por feature; repositórios Supabase
(ou RPCs sobre as tabelas da 0002); adaptar RLS/RPC/auth; testes de domínio e SQL.

### Fase D — Telas por módulo (mantendo design, fontes e o herói congelado)
auth/onboarding → painel → clientes → orçamentos → ordens → agenda/entregas → equipamentos/contratos
→ estoque → financeiro → relatórios → configurações/assinatura → ajuda/legal → público (link do
orçamento, landing). Cada módulo migra com paridade visual (QA 390/768/1440) e testes.

### Fase E — APIs e cutover
Fotos (Storage/URL assinada), busca, CEP/CNPJ, CSV/PDF, exportação LGPD e `/api/health` → RPC,
Supabase Edge/Storage ou cliente; `vercel.json` com CSP/headers; cutover com rollback (manter deploy
Next anterior).

**Estimativa:** Fase A ~0,5 dia (feita). Fases B–E: **3 a 6 semanas** de um dev, com risco alto na
D (paridade visual/regressão) e na C/E (auth + dados). O cutover relacional (0002) deve ser decidido
antes: se adotarmos Supabase Auth, parte do desenho de sessão/roles da 0002 muda.

---

## 6. Recomendação

1. **Fase A já está entregue** (governança/PR/CI/ferramentas) — sem risco para o app.
2. Para B–E, decisão explícita do dono entre:
   - **Reescrita em fases** (branch dedicado, paridade módulo a módulo, cutover separado); ou
   - **Manter Next** e adotar só padrões não-estruturais (governança, TS/ESLint, TanStack quando
     fizer sentido, design tokens). 
3. Não copiar código do Washô (licença proprietária); replicar stacks e padrões com código próprio.
