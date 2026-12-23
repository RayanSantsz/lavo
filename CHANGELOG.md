# Changelog

Todas as mudanças relevantes do Lavô ficam registradas aqui. O formato segue o
[Keep a Changelog (pt-BR)](https://keepachangelog.com/pt-BR/1.1.0/) e o
[Versionamento Semântico](https://semver.org/lang/pt-BR/). Versões abaixo de `1.0.0` são
pré-produção.

Cada PR adiciona sua entrada em `[Não lançado]`, na seção certa (`Adicionado`, `Alterado`,
`Corrigido`, `Removido`, `Segurança`). No lançamento, a seção vira uma versão com data.

## [Não lançado]

### Adicionado

- Sistema de movimento e efeitos do Design System (referência README-LAVO): `styles/effects.css`
  com ripple de água nos botões (delegado em `RippleProvider`), espuma de carregamento, skeleton
  "rodo", selos de status animados (gota em lavagem, anel, losango, ✓/×), toasts com brilho/barra
  e pausa no hover, modal/gaveta com entrada própria, ondas e recolhimento animado da sidebar e
  cartão de autenticação com banner, ondas, bolhas e entrada em cascata; `prefers-reduced-motion`
  desliga animações e transições.
- Governança do repositório: `GOVERNANCE.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
  `SECURITY.md`, `PRIVACY.md`, `CHANGELOG.md`, `.github/` (template de PR, templates de issue,
  CODEOWNERS, Dependabot, workflows de CI, auto-merge e labels), `.editorconfig`, `.nvmrc` e
  `.prettierrc`.
- Benchmark da stack/governança do Washô e plano de alinhamento em
  `docs/auditoria/WASHO-BENCHMARK.md`.
- CI com matriz Node 22/24 (audit de produção, lint, tipos, tokens, testes e build) e job de
  banco com o harness da 0002 (RLS, funções e teste A/B).
- Páginas públicas `/termos` e `/privacidade`; exportação LGPD do titular em JSON; revogação de
  consentimento; auditoria de cliente sem PII; `scripts/lgpd-expurgo.mjs`.
- Observabilidade: `instrumentation.ts` (`onRequestError`) com log JSON sem PII e alerta opcional
  por webhook (`LAVO_ALERT_WEBHOOK_URL`); `docs/RUNBOOK.md`.
- Performance: memoização por requisição das leituras (1 leitura por página em vez de 4–8) e
  `scripts/perf-smoke.mjs`.
- Fase 6 (banco relacional): `prisma/migrations/0002_relacional/migration.sql`, harness
  `scripts/stage-relacional.mjs`, importador idempotente com checksum por tenant, backup cifrado
  diário com ensaio de restauração e store relacional atrás de flag.
- Financeiro: lançamento de conta a receber no financeiro e no detalhe da OS, com baixa e
  auditoria.
- 404 real nas rotas de detalhe inexistentes; E2E isolado em `.data/e2e` com 22 testes.
- Fase B do alinhamento de stack: fundação da SPA em `web/` (Vite 8 + React Router 7 +
  TypeScript 6 + TanStack Query + Supabase Auth + CSS próprio do Lavô), com `/entrar` no design
  aprovado e guards de sessão; o Next segue em produção até a paridade.
- Fase C (fatia 1): domínio puro da SPA portado para `web/src/features/*/domain` e
  `web/src/shared/domain` (serviços, máscaras, validadores, permissões, planos, orçamento, OS,
  checklists, contratos, agenda, estoque, financeiro, auditoria) com 141 testes; ADR-017
  (Supabase Auth) e `docs/auditoria/SPA-MIGRACAO.md`.
- Produção real sem demonstração: login demo removido (Next e SPA), `LAVO_ENABLE_DEMO` e seed
  automático eliminados, runtime falha fechado sem `lavo_state/main`, fixture explícito
  `scripts/seed.ts`, limpeza dos 11 tenants sintéticos no Supabase preservando `ATENTO`,
  `scripts/clean-demo-data.mjs` e `scripts/set-password.mjs`; QA 107/107 rotas, perf smoke e E2E
  22/22 em `docs/auditoria/PRODUCAO-REAL.md`.

### Alterado

- Paleta de marca atualizada para o verde `#00CEC8` (ação primária, destaque e landing), com tons
  escuros acessíveis para texto e foco nos dois temas e contrato de contraste preservado.
- Navegação mobile com "Mais" para abrir o menu completo e sidebar desktop recolhível (72 px ↔ 236 px)
  com estado persistido.
- Sidebar desktop compacta e sem scrollbar visível em qualquer altura de tela; topbar fixa durante o
  scroll e menu mobile devolvendo o foco ao gatilho.
- Login e cadastro preservam os dados digitados quando há erro, apontando a mensagem apenas no campo
  inválido (e-mail já cadastrado inclusive).

### Removido

- Conta e botão de demonstração (`demoSignInAction`, `server/auth/demo.ts`), imagens `/demo` nas
  telas do app e sucesso simulado nos formulários da landing (agora abrem o e-mail).

### Corrigido

- Removido o `loading.tsx` do segmento autenticado que transformava o 404 real em HTTP 200.
- Logout agora invalida o token (versão de sessão); técnico não acessa financeiro nem exportação.
- Cache do provider de arquivo invalida por `mtime` entre bundles.
- Consentimento de cliente só aceita `"on"` e passa a registrar revogação.

### Segurança

- Sessão com `sessionVersion`, exportação de dados com permissão e isolamento por tenant,
  auditoria de cliente sem PII, remoção do `dbCache` global nas consultas.
- Backup AES-256-GCM com chave fora do projeto; restauração testada (RTO medido).

## [0.1.0] — 2026-12-10

- Primeira base funcional: login, clientes, orçamentos, link público, ordens, agenda, entregas,
  estoque, financeiro, climatização e contratos preventivos.
