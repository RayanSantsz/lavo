# Produção real no Supabase, sem demonstração

**Data:** 21/12/2026 · **Branch:** `chore/alinhamento-washo`

## O que mudou

- **Demonstração removida do produto:** botão/action de demo no login do Next e na SPA, flag
  `LAVO_ENABLE_DEMO`, seed automático no runtime, imagens e textos de demonstração nas telas
  (painel, ordem, cliente, agenda, orçamento, assinatura, landing fora do herói congelado).
- **Login real:** o acesso é só por conta criada em `/cadastro`; a senha pública do fixture é
  recusada em cadastro e em login de banco persistente (Supabase/Postgres/relacional).
- **Runtime falha fechado:** `store.ts` não cria mais seed quando o arquivo ou `lavo_state/main`
  falta; `resetDb()` só atua no provider `file` (dev/testes) e `/api/dev/reset` só existe em
  desenvolvimento com provider `file`.
- **Fixture local explícito:** `scripts/seed.ts` (`npm run db:seed`) grava `.data/db.json`; E2E e QA
  usam esse fixture isolado, nunca o Supabase.
- **Limpeza dos dados sintéticos no Supabase:** `scripts/clean-demo-data.mjs` (dry-run por padrão,
  `--apply` altera) removeu 11 tenants de seed/QA e preservou a conta real `ATENTO`. Backup local
  gerado antes (`npm run db:backup`, 220 KB, JSON validado).
- **Senha própria para a conta existente:** `scripts/set-password.mjs` (senha via
  `LAVO_NEW_PASSWORD`, mínimo 12 caracteres) para o dono trocar a senha pública da conta `ATENTO`.
- **Formulários da landing:** contato e newsletter não fingem mais sucesso; abrem o e-mail do
  usuário pré-preenchido para `contato@lavoservicos.com.br`.

## Evidências (21/12/2026)

| Verificação | Resultado |
| --- | --- |
| `npm run qa:telas` (servidor local, fixture `.data/qa`) | **107/107 rotas verdes** em 390/768/1440; 0 erros de console; 0 overflow; login com 1 `<h1>` e input 16 px; menu mobile e 404s ok |
| `npm run perf:smoke` (build de produção em `:3301`, fixture) | login 515 ms; rotas de 66 a 401 ms (pior: `/clientes/cus_12` 401 ms; `/site` 144 ms) |
| `npm run test:e2e` | **22/22 em 1,4 min** (login real via formulário; rate limit do servidor de teste sobrescrito por env, produção mantém 8/min) |
| `npm run verify` | lint 0 erros; typecheck ok; 344 testes verdes (7 skipped) |
| `npm run build` | build de produção ok |
| Supabase `lavo_state/main` após limpeza | 1 tenant (`ATENTO`), 1 usuário, 6 itens de catálogo, 2 logs de auditoria; 0 clientes/OS/orçamentos de demo |
| `web/` (SPA) | lint 0 erros/0 warnings; typecheck ok; 141 testes; build ok |

## Pendências que dependem do dono / próxima fase

- **Senha da conta `ATENTO`:** rodar `scripts/set-password.mjs` com `LAVO_EMAIL` e
  `LAVO_NEW_PASSWORD` (enquanto isso o login dela com a senha pública fica recusado por segurança).
- **Vercel:** confirmar `LAVO_DB_PROVIDER=postgres`, `DATABASE_URL`, `LAVO_DB_SSL=require`,
  `AUTH_SECRET`, `NEXT_PUBLIC_APP_URL`; remover `LAVO_ENABLE_DEMO` (não é mais lida) e republicar.
- **0002 relacional/RLS:** DDL continua em espera de decisão do dono (expand seguro vs janela) e
  precisa da revisão de auth (ADR-017). O runtime atual persiste em `lavo_state` (jsonb) no Supabase.
- **Fotos:** upload ainda no filesystem efêmero; Supabase Storage na Fase E.
- **SPA (`web/`):** fundação + domínio; telas e dados reais entram nas Fases C–D (não é o app em
  produção).
