# Bloqueios do PR #12 — correções e evidências

**Data:** 22/12/2026 · **Branch:** `chore/alinhamento-washo` (sem reset, sem commit, sem deploy)  
**Escopo:** bloqueadores de go-live e ajustes recomendados pelo parecer independente (Oracle) do PR #12.

## Bloqueadores

| # | Bloqueador | Correção | Evidência |
| --- | --- | --- | --- |
| 1 | Token público acessível ao técnico via PDF e botão de PDF | `/orcamentos/[id]/pdf` exige `quotes:send` (404 sem permissão); `QuoteActions` só mostra PDF com `canSend`; orçamento de OS alheia responde 404; URL pública usa `NEXT_PUBLIC_APP_URL` em vez de `Host`/`X-Forwarded-Proto` | E2E `session-and-permissions`: técnico abre `qte_1001` sem link público/botão PDF, `qte_1004` e `/pdf` dão 404 |
| 2 | `orders:read:own` inócuo; técnico lê OS, clientes, fotos e valores de todos | `TECHNICIAN` perde `orders:read` e mantém `orders:read:own`; `orderReadScope()` filtra `listWorkOrders`, `getWorkOrderDetail`, `listCustomers`, `getCustomerDetail`, `listQuotes`, `getQuoteDetail`, `getDashboard`, `listDeliveries`, `/api/search` e `/api/fotos/[id]`; painel/OS escondem valores e "Contas a receber"; agenda do técnico só mostra a própria equipe; entregas só as próprias OS | 4 testes novos em `tests/integration/permissions-scope.test.ts`; testes de permissão raiz/SPA atualizados; E2E do técnico (2 projetos) verde |
| 3 | Financeiro sem saldo, idempotência ou status confiável | `createPendingPayment()` (serviço puro) rejeita valor acima do saldo, OS cancelada/inexistente, devolve a mesma conta em retry idempotente (nunca duplica) e **sempre** cria `pendente`; formulário não envia mais status e a baixa continua em `markPaymentPaidAction`; "Já recebido" removido do diálogo | 4 testes novos em `tests/integration/payment-orders.test.ts` (saldo, retry, status/auditoria, inválidos); E2E do fluxo crítico (lançar + marcar como pago) verde |
| 4 | Rollback do relacional inexistente e checksum após commit | `scripts/rollback-relational.mjs` (dry-run por padrão, `--apply`): lê `lavo_state_tenant`, remonta o `DatabaseShape`, compara checksums por tenant com `--file`, grava `lavo_state/main` na mesma transação, desliga RLS/FORCE, devolve DML ao `lavo_app` e verifica a leitura antes do commit. `import-jsonb.mjs` verifica o checksum canônico **dentro da transação** (rollback total em divergência). `package.json`: `db:rollback` | Cluster local: 0002 aplicada em `lavo_rollback_test`, import do backup cifrado 11/11, comparador 11/11, rollback `--file` + `--apply` OK, `db:check` como `lavo_app` OK; `test:relational` 7/7; harness 0002 39/39 |
| 5 | Ações do dono (senha ATENTO e variáveis Vercel) | Vercel confirmado (somente leitura): `LAVO_DB_PROVIDER=postgres`, `DATABASE_URL` (secret), `LAVO_DB_SSL=require`, `NEXT_PUBLIC_APP_URL`, `AUTH_SECRET` (secret), `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` em Production/Preview. Conta `ATENTO` em produção: 1 tenant, 1 owner ativo e a senha atual **não** é a senha pública (`lavo1234`) — não foi alterada | `filter_project_envs` (sem decrypt); leitura de `lavo_state` testando só booleano de senha; `npm run db:check` somente leitura OK |

> `LAVO_ENABLE_DEMO` continua definido em Production/Preview na Vercel, mas não é mais lido pelo código; pode ser removido no próximo deploy.

## Ajustes recomendados

| Item | Correção |
| --- | --- |
| Log/webhook gravando token público | `requestPathname()` redige `/orcamento/<token>` para `/orcamento/[token]`; teste em `observability.test.ts` |
| `lgpd-expurgo --file` apagando uploads e provider relational | Uploads só são apagados ao aplicar no banco ativo (`postgres`/`.data/db.json`); `--file` (JSON ou `.json.enc`) não toca em `storage/uploads`; provider `relational` falha explicitamente no banco ativo; testado com upload falso preservado e backup re-cifrado |
| Onboarding sem permissão e reexecutável | `completeOnboardingAction` exige `settings:write` e recusa tenant já concluído; E2E de onboarding verde |
| Retenção LGPD sem `approver`/`reason` e fotos por `equipmentId` | `PII_KEYS` ampliado e fotos vinculadas por `equipmentId` entram no expurgo; teste unitário ampliado |
| Consentimento nasce marcado | `customer-form.tsx`: padrão `false` |
| CI sem `web/`, E2E e Dependabot só na raiz | CI ganhou jobs `web` (lint, typecheck, testes, build) e `e2e` (Playwright + artefato em falha); `.github/dependabot.yml` cobre `/web` |
| Config relacional caindo em `file` | `resolveDbProvider`: produção com `DATABASE_URL` e provider omitido/ inválido falha no boot; teste atualizado |
| README e e-mails divergentes | Quick start com `npm run db:seed`, credenciais marcadas como fixture, versões/contagens atualizadas (354 testes raiz, 150 SPA); contato unificado em `contato@lavoservicos.com.br` em ajuda, termos, privacidade e `PRIVACY.md` |
| Backup JSON sem cifra; manifesto expondo `keyFile`/fingerprint | `db:backup` grava `.json.enc` AES-256-GCM (mesma chave do dump) e valida round-trip; importador, comparador, `db:decrypt` e `lgpd-expurgo --file` leem `.json.enc`; manifesto do `db:dump` sem `keyFile`/`keyFingerprint` |
| `/recuperar` simulando envio de e-mail | Tela informa que a recuperação automática ainda não envia e-mail e orienta pedir redefinição ao proprietário/gerente; `recoverAction` devolve erro explícito em vez de mensagem de sucesso falsa |
| Olho da senha desalinhado | Markup com `.lv-auth__pass-control` e CSS `top: 50%` + `translateY(-50%)`, alvo 44×44; medido no Chromium: centro Y igual ao do input (delta 0) em 390 e 1440 px |
| SPA sem testes de UI/guardas e bundle acima do orçamento | 9 testes novos (5 guardas + 4 login/olho/validação/erro); rotas lazy: chunk inicial caiu de 634 kB/186 kB gzip para 507 kB/147 kB gzip (login em chunk separado de 37,8 kB gzip) |

## Verificações executadas

| Verificação | Resultado |
| --- | --- |
| `npm run verify` | lint 0 erros; typecheck ok; tokens ok; **354 passed, 7 skipped** |
| `npm run build` | build de produção Next ok |
| `npm run test:e2e` | **24/24** (desktop + mobile) em 2,8 min na reexecução; primeira rodada teve 22/24 por cold compile do Next dev (2 timeouts de compilação fria, sem regressão de produto) |
| `npm run qa:telas` (servidor local, fixture `.data/qa`) | **107/107 rotas verdes** em 390/768/1440; 0 erros de console; 0 overflow; login com 1 `<h1>` e input 16 px; menu mobile ok; 404s ok |
| `web/` | lint ok; typecheck ok; **150 testes**; build ok (index 147,15 kB gzip) |
| Harness 0002 (`stage-relacional.mjs --reset`) | **39/39** |
| Postgres local `lavo_rollback_test` | 0002 aplicada; import `.json.enc` com checksum em transação 11/11; comparador 11/11; rollback `--apply` + `db:check` como `lavo_app` OK; `test:relational` **7/7** |
| Produção (somente leitura) | `db:check` OK (PostgreSQL 17.12, `lavo_state/main` presente); Vercel envs obrigatórias presentes; senha pública recusada na conta ATENTO |

## O que ficou fora / pendências

- **Sem deploy e sem commit:** o site publicado continua no build anterior; a publicação depende de autorização do dono. O branch local segue com as alterações no working tree.
- **0002 no Supabase publicado:** nenhum DDL foi aplicado; o cutover continua condicionado à janela, backup cifrado pré-cutover e ensaio de rollback no projeto real.
- **Recuperação de senha por e-mail:** falta provedor transacional (Resend) e fluxo de token; a tela agora é honesta sobre a indisponibilidade.
- **Backups JSON antigos em texto claro:** os arquivos `lavo-state-*.json` já existentes em `.data/backups` não foram apagados nem migrados; novos backups saem cifrados. Recomenda-se removê-los/migrá-los quando o dono autorizar.
- **Fotos em produção:** seguem em filesystem efêmero; Supabase Storage fica para a Fase E.
