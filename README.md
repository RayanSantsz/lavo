<div align="center">

<img src="public/brand/lavo-mark.png" width="76" alt="Lavô" />

# Lavô

**Gestão para quem cuida de estofados e ar-condicionado.**

Do primeiro orçamento ao pagamento final: clientes, agenda, ordens de serviço, fotos, estoque e financeiro em uma única base.

**App:** [lavo-six.vercel.app](https://lavo-six.vercel.app) · acesso por conta própria em `/cadastro`

[![Fase 1](https://img.shields.io/badge/fase-1%20%C2%B7%20MVP-47d7b8?style=flat-square)](#-fase-1-do-projeto)
[![Next.js](https://img.shields.io/badge/Next.js-16.5-000000?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19.3-087ea4?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Testes](https://img.shields.io/badge/testes-354-6e9f18?style=flat-square&logo=vitest&logoColor=white)](#-qualidade-e-testes)

</div>

---

## 📌 Visão geral

O **Lavô** é um SaaS multiempresa (multi-tenant) para empresas de **higienização e reforma de estofados** e de **manutenção de ar-condicionado**. O produto resolve o problema de operações que ainda vivem em caderno, WhatsApp e planilhas paralelas: cada peça precisa de orçamento, aprovação, agenda, execução, fotos, materiais, entrega e cobrança — e tudo isso precisa continuar na mesma história.

A plataforma conecta essa jornada em uma base só:

- **Comercial:** clientes, catálogo de serviços, orçamento com deslocamento, desconto, PDF e link público de aprovação.
- **Operação:** ordens de serviço para higienização/reforma de estofados e para climatização, com etapas, checklist técnico, fotos antes/depois e assinatura.
- **Climatização:** cadastro de equipamentos por cliente/local, histórico, contratos preventivos, visitas previstas e relatório PMOC.
- **Agenda:** visão por dia/semana, equipe, janela de atendimento e rota.
- **Gestão:** estoque com baixa por OS, financeiro, relatórios, margem e ticket médio.
- **Experiência:** landing pública com direção de arte própria e telas de acesso no mesmo padrão visual.

> **Produção:** o Lavô opera com dados reais no PostgreSQL do Supabase (`LAVO_DB_PROVIDER=postgres`, `DATABASE_URL`), sem conta ou seed de demonstração. A conta é criada em `/cadastro`; storage de fotos e integrações externas seguem na fila.

---

## 🚧 Fase 1 do projeto

### O que esta fase entrega

| Frente | Entrega |
| :--- | :--- |
| **Autenticação** | Login, cadastro de empresa (novo tenant) e sessão JWT em cookie `httpOnly`. A recuperação de senha ainda não envia e-mail (informado na própria tela). |
| **Painel** | KPIs do dia, faturamento, agenda, pendências e últimas ordens. |
| **Clientes** | Lista, busca, criação, edição, detalhe, histórico e consentimento LGPD. |
| **Orçamentos** | Catálogo, deslocamento ida/volta, desconto, validade, PDF e link público de aprovação. |
| **Ordens de serviço** | Fluxo de higienização/reforma e climatização, checklist técnico, fotos e status macro por item. |
| **Climatização** | Equipamentos por cliente/local, histórico, contratos preventivos, PMOC e geração de visitas. |
| **Agenda e entregas** | Semana por técnico, janelas de atendimento e fila de entrega com rota. |
| **Estoque e financeiro** | Saldo, mínimo, consumo por OS, recebíveis, despesas, margem e relatórios. |
| **Landing** | Página pública em `/site` com hero de pêndulo para estofados e ar-condicionado, galeria, módulos, planos, histórias e contato. |
| **Acesso** | Login, cadastro e recuperação redesenhados no mesmo padrão da landing. |

### O que fica para a fase 2

- Cutover do schema relacional `0002` (24 tabelas de negócio + 4 de controle, RLS por tenant, harness 39/39 em staging) do provider `lavo_state` para `relational`.
- Upload de fotos em object storage com URL assinada (Supabase Storage).
- Integrações reais de e-mail (inclusive recuperação de senha), cobrança e WhatsApp.
- Observabilidade de produção com dashboards, SLO e alertas externos (log estruturado e webhook já existem).
- Endurecimento final de LGPD, auditoria para o cliente e rate limit distribuído.

---

## 🖥️ Telas

<table>
  <tr>
    <td width="50%"><img src="public/landing/app-dashboard.png" alt="Painel do Lavô" /></td>
    <td width="50%"><img src="public/landing/app-agenda.png" alt="Agenda e rotas do Lavô" /></td>
  </tr>
  <tr>
    <td><img src="public/landing/app-orcamento.png" alt="Editor de orçamento do Lavô" /></td>
    <td><img src="public/landing/app-financeiro.png" alt="Financeiro do Lavô" /></td>
  </tr>
</table>

A landing pública usa capturas reais do app e fica em [`app/site`](app/site) — visitantes sem sessão são encaminhados para ela pelo [`proxy.ts`](proxy.ts).

---

## 🏗️ Arquitetura

O projeto segue uma separação explícita entre **domínio**, **aplicação**, **interface** e **infraestrutura**:

```text
Navegador
   │
   ├── Server Component (app/) ──► requireUser() ──► queries.ts ──► store.ts ──► .data/db.json
   │
   └── Server Action ──► requireActionUser() + assertCan() ──► mutateDb() + AuditLog
```

- **`domain/`** concentra regras puras: permissões, planos, status de OS, cálculo de orçamento e validações.
- **`server/`** contém a aplicação: server actions, sessão, consultas com escopo de tenant, store e storage.
- **`app/`** expõe as rotas e os Server Components; **`components/`** guarda UI e componentes de domínio.
- **`styles/tokens.css`** é a fonte única de cor, tipografia, raio, sombra, movimento e espaçamento; **`styles/effects.css`** concentra ripple, espuma, skeleton, toasts, modal/gaveta, sidebar e `prefers-reduced-motion`.
- O `tenantId` vem **somente da sessão**; nunca do corpo da requisição.
- Toda ação segue `requireActionUser()` → `assertCan(role, action)` → `mutateDb()` → `AuditLog`.

**Persistência na fase 1:** por padrão, repositório JSON com escrita atômica em `.data/db.json`. Para uso real, a fase 1.5 permite trocar a mesma camada de domínio para **Supabase/Postgres** com `LAVO_DB_PROVIDER=postgres` e `DATABASE_URL`; o documento fica em uma linha `jsonb` na tabela `lavo_state`, com transação e `SELECT ... FOR UPDATE` por operação. O schema normalizado e as policies de RLS continuam preparados em [`prisma/`](prisma/) para a fase 2.

```bash
# Supabase/Postgres durável (fase 1.5)
# .env.local
LAVO_DB_PROVIDER="postgres"
DATABASE_URL="postgresql://lavo_app.<ref>:<senha>@aws-0-<region>.pooler.supabase.com:5432/postgres"
LAVO_DB_SSL="require"

npm run db:check   # valida conexão e confere lavo_state/main (somente leitura)
npm run db:backup  # exporta lavo_state cifrado (.json.enc) e confere o JSON restaurado
npm run db:dump    # dump completo do Postgres cifrado (AES-256-GCM) + ensaio de restauração
```

> A ponte durável evita o `/tmp` efêmero da Vercel e já permite operação real. Ela **não** substitui a fase 2: o modelo relacional, RLS por `tenant_id`, índices e triggers ainda precisam ser ligados ao runtime para isolamento no nível do banco.

---

## 🧱 Stack

| Camada | Tecnologia |
| :--- | :--- |
| **Framework** | Next.js 16.5 (App Router, Server Components, Server Actions, Proxy) |
| **UI** | React 19.3, Tailwind CSS 4, Radix UI, Lucide Icons |
| **Linguagem** | TypeScript 6.0 (`strict`, `noUncheckedIndexedAccess`) |
| **Formulários** | React Hook Form 7 + Zod 4 |
| **Sessão** | JWT HS256 com `jose` em cookie `httpOnly` |
| **Senha** | `scrypt` nativo do Node + `timingSafeEqual` |
| **Dados** | PostgreSQL 17 via Supabase (`lavo_state` jsonb em produção; provider `relational` pronto atrás de flag) |
| **Qualidade** | ESLint 10, Vitest 5.1, Playwright 1.66, `tsc --noEmit` e `check:tokens` |
| **SPA (em migração)** | `web/`: Vite 8 + React Router 7 + TanStack Query + Supabase Auth, com CI próprio; ainda não publicada |
| **Deploy** | Vercel (Next.js em produção) |

---

## 📁 Estrutura

```text
app/
  (app)/                 área autenticada: painel, clientes, orçamentos, ordens, agenda, equipamentos, contratos, entregas
  (auth)/                entrar, cadastro e recuperação
  (print)/               versão para impressão/PDF do orçamento
  orcamento/[token]/     aprovação pública do orçamento (sem sessão)
  api/                   rotas auxiliares: search, CEP, CNPJ, fotos, relatórios CSV
  site/                  landing pública (rota /site; visitante vê em / via proxy.ts)
  design-system/         catálogo visual do design system
components/
  ui/                    primitivos e design system
  feature/               shell, auth, dashboard, clientes, orçamentos, ordens, agenda, entregas
  landing/               navegação, motion e formulários da landing
domain/                  regras puras: entidades, permissões, planos, OS e orçamento
lib/                     formatadores, máscaras, validadores, schemas Zod, i18n e navegação
messages/                textos de interface em pt-BR
server/
  actions/               server actions (auth, clientes, orçamentos, ordens, agenda, financeiro, estoque, equipamentos, contratos)
  auth/                  sessão JWT/cookie e hash de senha
  data/queries.ts        consultas com escopo de tenant
  db/store.ts            readDb / mutateDb / resetDb sobre o JSON
  db/seed.ts             fixture local de testes/QA (nunca carregado pelo runtime)
  storage/local.ts       uploads locais (fase 1)
  services/              regras de aplicação compartilhadas
styles/                  tokens e CSS global (Tailwind 4)
tests/                   Vitest: unit, contracts, integration, a11y
tests/e2e/               Playwright
prisma/                  schema.prisma + migração SQL (alvo da fase 2)
public/brand/            marca Lavô (símbolo, wordmark e lockup)
public/landing/          capturas reais do app e fotos da landing
docs/                    arquitetura, contratos, domínio, operações e segurança
```

---

## 🚀 Rodando localmente

### Requisitos

- **Node.js >= 20.9** (recomendado: Node 22 LTS)
- **npm** com `package-lock.json` (`npm ci` em CI)
- Para desenvolvimento/QA: `npm run db:seed` cria o fixture explícito em `.data/db.json`; produção usa Supabase/Postgres

### Passo a passo

```bash
# 1. Clone o repositório
git clone https://github.com/<seu-usuario>/lavo.git
cd lavo

# 2. Instale as dependências
npm install

# 3. (Opcional) variáveis locais
cp .env.example .env.local   # macOS/Linux
copy .env.example .env.local # Windows

# 4. Sem .env.local apontando para Postgres, crie o fixture local explícito
npm run db:seed

# 5. Suba o servidor
npm run dev -- --port 3001
```

Abra **http://localhost:3001**.

Com `LAVO_DB_PROVIDER=file` (ou sem `.env.local`), `npm run db:seed` é obrigatório: o runtime não cria seed sozinho. Se o `.env.local` apontar para o Supabase (`LAVO_DB_PROVIDER=postgres` + `DATABASE_URL`), o app usa o banco real e o fixture local não é lido.

| Campo | Valor (somente fixture local de dev/QA) |
| :--- | :--- |
| E-mail | `marcos@lavo.com.br` |
| Senha | `lavo1234` |

O fixture também traz `rafael@lavo.com.br` (técnico), `ana@lavo.com.br` (atendente) e outros perfis para QA; **essas contas não existem em produção** e o login não oferece botão de demonstração. Em produção, a conta é criada em `/cadastro` e a senha da conta existente é definida com `scripts/set-password.mjs`.

> A porta padrão do projeto local é **3001** para não conflitar com outros apps. Em produção, use a porta fornecida pela plataforma.

### Criar uma conta nova

A rota [`/cadastro`](app/(auth)/cadastro/page.tsx) cria uma empresa (tenant) nova, com dono, trial de 14 dias e catálogo inicial de serviços. Os dados entram no mesmo banco JSON.

---

## 🔐 Variáveis de ambiente

Copie [`.env.example`](.env.example) para `.env.local` em desenvolvimento e configure as variáveis no provedor em produção.

| Variável | Obrigatória | Descrição |
| :--- | :--- | :--- |
| `AUTH_SECRET` | **Sim em produção** | Segredo de assinatura do cookie de sessão (32 bytes em hex). Gere com `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. |
| `NEXT_PUBLIC_APP_URL` | Não | URL pública do app. |
| `LAVO_DATA_DIR` | Não | Diretório do banco JSON. Padrão: `./.data`. Em Vercel, use `/tmp/lavo-data`. |
| `LAVO_DB_PROVIDER` | **Sim com `DATABASE_URL` em produção** | `file` (padrão local), `postgres` (documento `lavo_state`) ou `relational` (tabelas + RLS). Em produção com `DATABASE_URL`, omitir é erro de boot. |
| `DATABASE_URL` | Fase 1.5 | String do Supabase/Postgres para a persistência durável. |
| `LAVO_DB_SSL` | Não | `require` (padrão) ou `disable` para Postgres local sem TLS. |
| `LAVO_UPLOAD_DIR` | Não | Diretório dos uploads. Padrão: `./storage/uploads`. Em Vercel, use `/tmp/lavo-uploads`. |
| `LAVO_BACKUP_DIR` | Não | Onde ficam a chave (`keys/lavo-backup.key`) e os dumps cifrados. Padrão: `D:/Lavo-backups`. |
| `RESEND_API_KEY` | Não | E-mail transacional (fase 2; recuperação de senha ainda não envia e-mail). |
| `ASAAS_API_KEY` | Não | Cobrança (fase 2). |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Não | Chave do Google Maps para o mapa no perfil do cliente. Ver [GOOGLE-MAPS](docs/GOOGLE-MAPS.md). |
| `WHATSAPP_PROVIDER` | Não | `link` (padrão): abre o WhatsApp por link, sem API. |

> Em desenvolvimento, sem `AUTH_SECRET`, a sessão usa um segredo local fixo e inseguro (por design). Em produção o app se recusa a criar sessão sem a variável.

---

## 🧪 Qualidade e testes

```bash
npm run verify        # lint + typecheck + check:tokens + testes (gate principal)
npm run build         # build de produção
npm run qa:telas      # QA somente leitura de todas as rotas em 390/768/1440
npm run test          # Vitest (unitários e integração)
npm run test:watch    # Vitest em watch
npm run test:coverage # cobertura
npm run test:e2e      # Playwright em servidor/banco isolado (porta 3101)
npm run lint          # ESLint 10
npm run typecheck     # tsc --noEmit
npm run check:tokens  # guardião do design system
```

**Estado atual:** `verify` verde com **395 testes** (7 skipped de integração relational sem staging), `build` de produção concluído e catálogo visual protegido por `check:tokens`. A suíte E2E roda em servidor/banco isolado e cobre o fluxo crítico (login, cliente, orçamento, link público, OS, entrega e financeiro) em desktop e mobile, além do escopo do técnico. O `qa:telas` percorre todas as rotas em 390/768/1440 e grava o relatório em `docs/auditoria/QA-EXECUCAO.md`; o login segue a referência `docs/reference/login-referencia.png`. A SPA em `web/` tem lint, typecheck, testes de UI/guardas e build no CI. Performance: uma leitura por página e `npm run perf:smoke` para medir. LGPD: `/termos`, `/privacidade`, exportação do titular e `scripts/lgpd-expurgo.mjs`; observabilidade em `instrumentation.ts` + `docs/RUNBOOK.md`.

### O que é testado

- Regras de orçamento, status de OS, contratos preventivos, checklists de climatização, planos, permissões e formatadores.
- Contratos de contraste e acessibilidade estática.
- Isolamento entre tenants.
- Segurança de sessão, senha e controles.
- Renderização de componentes críticos.

---

## ☁️ Deploy na Vercel

O projeto é um app Next.js padrão e pode ser publicado na Vercel com o preset **Next.js**.

1. Importe o repositório na Vercel.
2. Configure `AUTH_SECRET` (obrigatório) nas *Environment Variables*.
3. Para o preview da fase 1, configure:
   - `LAVO_DATA_DIR=/tmp/lavo-data`
   - `LAVO_UPLOAD_DIR=/tmp/lavo-uploads`
4. Faça o deploy.

> **Produção:** o banco é o PostgreSQL do Supabase (`LAVO_DB_PROVIDER=postgres` + `DATABASE_URL`), com falha fechada se o registro `lavo_state/main` sumir. Uploads de fotos ainda vivem no filesystem efêmero da instância — o Supabase Storage entra na próxima fase.

---

## 🗺️ Roadmap

| Fase | Escopo | Status |
| :--- | :--- | :--- |
| **Fase 1** | MVP funcional, landing, autenticação, fluxo comercial e operacional, climatização, financeiro e relatórios | ✅ Entregue |
| **Fase 2** | PostgreSQL + Prisma + RLS, object storage, integrações de e-mail/cobrança/WhatsApp, observabilidade | 🚧 Planejada |
| **Fase 3** | Aplicativo de campo offline-first, automações, benchmark e expansão comercial | 🔭 Visão |

---

## 🛡️ Segurança e LGPD

- Senhas com `scrypt` + salt por usuário e comparação `timingSafeEqual`.
- Sessão JWT HS256 em cookie `httpOnly`, `sameSite=lax` e `secure` em produção.
- Cabeçalhos de segurança em [`next.config.ts`](next.config.ts): CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` e `Permissions-Policy`.
- Multi-tenant: `tenantId` exclusivamente da sessão.
- `.env`, `.env.local`, `.data/` e `storage/uploads/` fora do Git.
- Dados reais exigem o plano de LGPD, retenção, expurgo e resposta a incidente descrito em [`docs/OPERATIONS.md`](docs/OPERATIONS.md) e nos textos de [`/privacidade`](app/legal/privacidade/page.tsx).

---

## 📚 Documentação

- [GOVERNANCE](GOVERNANCE.md) — decisões, mudanças, releases, segurança e dependências
- [CONTRIBUTING](CONTRIBUTING.md) — ambiente, padrões, testes e processo de PR
- [CHANGELOG](CHANGELOG.md) — mudanças por versão
- [RUNBOOK](docs/RUNBOOK.md) — operação, incidentes, LGPD e cutover
- [BACKUP-RESTORE](docs/BACKUP-RESTORE.md) — backup cifrado, restauração e drill
- [WASHO-BENCHMARK](docs/auditoria/WASHO-BENCHMARK.md) — benchmark de stack/governança e plano de alinhamento
- [PERFORMANCE](docs/auditoria/PERFORMANCE.md) — causa e correção da lentidão (leituras por requisição)
- [BASELINE](docs/auditoria/BASELINE.md) — estado verificado das fases 0 a 6
- [IMPORTACAO](docs/auditoria/IMPORTACAO.md) — importador idempotente, checksums e rollback
- [AGENT-BRIEF](docs/AGENT-BRIEF.md) — regras de trabalho no repositório
- [ARCHITECTURE](docs/ARCHITECTURE.md) — camadas, fronteiras e arquitetura-alvo
- [CONTRACTS](docs/CONTRACTS.md) — contratos de actions e consultas
- [DOMAIN](docs/DOMAIN.md) — regras de negócio
- [DATA-MODEL](docs/DATA-MODEL.md) — modelo de dados
- [DECISIONS](docs/DECISIONS.md) — decisões de arquitetura (ADRs)
- [OPERATIONS](docs/OPERATIONS.md) — SLO, deploy, backup, LGPD e incidentes
- [SECURITY](docs/SECURITY.md) — controles e parecer de segurança
- [STACK](docs/STACK.md) — stack e compatibilidade
- [SUPABASE](docs/SUPABASE.md) — ponte durável, setup e limites da fase 1.5
- [PLANO-DESENVOLVIMENTO](docs/PLANO-DESENVOLVIMENTO.md) — fases até produção
- [PROMPT-OPENCODE](docs/PROMPT-OPENCODE.md) — prompt estruturado por fase
- [PROMPTS-IMAGENS](docs/PROMPTS-IMAGENS.md) — direção de arte e prompts das fotos
- [GOOGLE-MAPS](docs/GOOGLE-MAPS.md) — como ligar o mapa no sistema
- [prisma/README.md](prisma/README.md) — modelo de produção, RLS e migrações

---

## 🤝 Contribuindo

1. Leia [`AGENTS.md`](AGENTS.md), [`GOVERNANCE.md`](GOVERNANCE.md) e [`CONTRIBUTING.md`](CONTRIBUTING.md) antes de abrir branch/PR. O herói da landing está congelado.
2. Use branches `feat/…`, `fix/…`, `docs/…`, `chore/…` e Conventional Commits em pt-BR; abra PRs pequenos no template oficial.
3. Não use cor, raio, sombra, fonte ou espaçamento fora de [`styles/tokens.css`](styles/tokens.css).
4. Mantenha **pt-BR** na interface, BRL para dinheiro, datas `dd/MM/yyyy`, fuso `America/Sao_Paulo` e valores em **centavos inteiros**.
5. Toda leitura/escrita filtra o `tenantId` da sessão; toda action passa por `assertCan()` e grava `AuditLog`.
6. Antes do PR: `npm run verify` e `npm run build`; para UI, `npm run qa:telas`; para fluxo crítico, `npm run test:e2e`.

---

<div align="center">

**Lavô** · Feito no Brasil para quem cuida de estofados e ar-condicionado.

© 2026 Lavô. Todos os direitos reservados.

</div>
