# Auditoria de Banco de Dados — Lavô

**Autora:** Base (Camila Rocha)  
**Data:** 13/12/2026  
**Escopo:** auditoria **somente leitura** do banco Postgres/Supabase do projeto Lavô (`D:\Lavô`), com foco em conexão, estrutura da `lavo_state`, integridade do JSON, multiempresa, backup, fase 2 (Prisma/SQL), storage e performance.  
**Banco auditado:** projeto Supabase **Lavô** (`sgbknhfbjwupczpdrwym`), região `us-west-2`, PostgreSQL **17.12**.  
**Ambiente:** aplicação em `http://localhost:3100`; o mesmo banco é usado pela aplicação local e pelos testes E2E; há forte indício de que o demo publicado também use este banco (ver 5.1).  
**Modo:** nenhum `INSERT`, `UPDATE`, `DELETE`, migração, DDL de negócio ou rotação de senha foi executado. O único DDL foi o `CREATE TABLE IF NOT EXISTS` idempotente do `npm run db:check`; a tabela já existia. O teste de contenção usou `SELECT ... FOR UPDATE NOWAIT` + `ROLLBACK`, sem gravar.

> **Regra de leitura.** **Fato** = verificado em execução ou em fonte primária. **Inferência** = conclusão provável sustentada por fatos. **Suposição** = precisa de confirmação. Este relatório complementa `docs/auditoria/SEGURANCA.md` (Sentinela, 12/12/2026); não substitui a auditoria de aplicação e não repete todos os achados de auth/UI.

> **Aviso de snapshot.** O banco estava sendo escrito por testes E2E durante a auditoria. As contagens abaixo são de **2026-12-13T01:59:55Z** (`updated_at` da linha: `2026-12-13T01:59:46.820Z`). Em 5 minutos, as contagens mudaram de 13 para 14 orçamentos, 33 para 34 ordens e 59 para 68 logs. Números podem variar; a fotografia é declarada.

**Método:** conexão via driver `pg` com o role `lavo_app` (portas 5432 e 6543) e via ferramenta de SQL do MCP Supabase; `SELECT`s de catálogo, `pg_stat_*`, `EXPLAIN (ANALYZE, BUFFERS)` e leitura do JSON; revisão estática de `server/db/store.ts`, `server/data/queries.ts`, `server/storage/local.ts`, `server/actions/*`, `prisma/schema.prisma` e `prisma/migrations/0001_init/migration.sql`. Nenhuma escrita persistente, migração ou alteração de schema de negócio.

---

## 1. Resumo executivo

**Status:** conexão e integridade referencial do JSON estão saudáveis; **operação e migração não estão prontas**. O banco atual é uma ponte de documento único (`lavo_state`, uma linha JSONB) com isolamento multiempresa apenas na aplicação, sem backup restaurável no plano atual e com o pooler de sessão esgotado no momento da auditoria.

**Fatos mais importantes:**

1. **Conexão OK, mas o pooler está saturado.** PostgreSQL 17.12, TLS 1.3 entre cliente e Supavisor, latência de ~188 ms por ida e volta. A URL usa a porta **5432 (session mode)**, cujo limite é **15 clientes**; observei **15 conexões `lavo_app` idle** e recebi `EMAXCONNSESSION: max clients reached in session mode - max clients are limited to pool_size: 15`. A porta **6543 (transaction mode)** funciona e foi usada para a fotografia final.
2. **A `lavo_state` é uma única linha de 47 KB.** Owner `lavo_app`, RLS habilitada mas **não forçada**, **zero policies**, apenas a PK como constraint/índice, sem triggers e sem grants para `anon`/`authenticated`. O RLS atual não protege a aplicação: o owner bypassa e o app lê o documento inteiro.
3. **O JSON está íntegro nos pontos básicos.** 0 IDs duplicados, 0 violações de unicidade de negócio, 0 referências cruzadas entre tenants, 0 datas inválidas, 0 valores negativos, totais de orçamento/OS consistentes (14/14 e 34/34) e 0 pagamentos acima do total. As exceções são `createdBy: "public"` em 3 ordens e 6 logs, 3 divergências de estoque do seed, 10 fotos de seed quebradas e 1 fatura de assinatura com valor zero.
4. **O documento tem 11 tenants, não 2.** T1 (`tnt_nimbus`) e T2 (`tnt_higieniza`) são o seed; **T3–T11 são resíduos de teste criados entre 00:22 e 01:40 de 13/12** (inferência forte: timestamps, 1 usuário cada, 8 itens de catálogo e o teste E2E de onboarding que cria tenants), com 9 usuários, 64 itens de catálogo, 5 clientes e 22 logs. Os testes E2E estão gravando no banco publicado.
5. **Credenciais demo estão ativas em todos os usuários.** 15/15 usuários têm hash que valida contra a senha demo do seed; há 10 hashes únicos (6 usuários do seed compartilham um hash e 9 usuários de teste têm sais próprios, mas a mesma senha). O botão "Explorar demonstração" é renderizado incondicionalmente na página de login; a ação de demo só autentica se `demoLoginEnabled()` for verdadeiro. O `docs/auditoria/SEGURANCA.md` registrou **login demo bem-sucedido no demo público em 12/12/2026**, o que indica `LAVO_ENABLE_DEMO=1` naquele momento. **Não reexecutei login e não li o valor atual da flag**; o fato do banco é que a senha demo vale para todos os 15 usuários.
6. **Backup atual: nenhum garantido.** A organização está no **plano Free** (verificado via API do Supabase). A documentação oficial diz que Free não tem backup automático nem PITR; há WAL archiving de plataforma (`archive_mode=on`, WAL-G, 18 segmentos, 0 falhas), mas isso não é um ponto de restauração acessível ao cliente. **RPO/RTO atuais: indefinidos**.
7. **Se a linha sumir, o app recria o seed demo.** `readPostgres()` e `mutatePostgres()` inserem `createSeedDatabase()` quando `lavo_state/main` não existe (`server/db/store.ts:156-167, 186-195`). Um delete/corrupção não gera erro: gera dados demo com senha conhecida, sem os tenants reais.
8. **A fase 2 está desenhada, mas a migração está incompleta.** `schema.prisma` tem **24 models e 23 enums**; `0001_init/migration.sql` tem **18 tabelas e 15 enums**. Faltam 6 tabelas (sites, equipment, contracts, contract-equipment, visits, contract-invoices), 8 enums inteiros, 11 valores de enum e colunas em 10 tabelas. Além disso, todos os IDs de negócio são legados (`tnt_`, `usr_`, `os_`), não UUID, e 3 ordens/6 logs usam o ator `"public"`, que não é UUID nem usuário.
9. **Storage ainda é local.** Não há bucket no Supabase Storage (`storage.buckets` vazio, `storage.objects` vazio). O código grava em `storage/uploads` ou em `LAVO_UPLOAD_DIR` (a chave existe em produção/preview como `sensitive`; a API não devolve o valor). Na Vercel, `/tmp` é efêmero e por instância; as 10 fotos do banco são placeholders de seed com `size: 0` e chave `seed/...`.
10. **Performance: o gargalo é a rede e o documento único.** A execução no servidor é sub-milissegundo (`EXPLAIN`: 0,038 ms), mas a leitura completa leva ~202 ms (p50); a transação vazia de 3 round trips leva 560 ms e uma mutação real (4–5 RTs) é estimada em ~750–950 ms. Cada escrita reescreve 47 KB e cada leitura transfere 47 KB; todas as mutações disputam a mesma linha com `SELECT ... FOR UPDATE`.

**Recomendação:** antes de qualquer go-live com dado real, tratar os 5 riscos críticos (demo/credenciais, backup, auto-seed, pooler, testes no banco publicado) e só então iniciar a fase 2. Para o estado atual de demonstração, a integridade do JSON é boa; o que impede produção é operação, isolamento e migração.

---

## 2. Conexão

### 2.1 `npm run db:check`

```text
Postgres OK
database: postgres
server: PostgreSQL 17.12 on aarch64-unknown-linux-gnu
lavo_state/main: existe (2026-12-13T01:40:54.967Z)
```

**Fato:** o comando conecta, lê a versão e confirma a linha. Ele **não é somente SELECT**: `scripts/db-check.mjs:37-43` executa `CREATE TABLE IF NOT EXISTS lavo_state` e o `store.ts` também faz DDL no primeiro acesso (`ensurePostgresSchema`). No estado atual nada mudou porque a tabela existia, mas o comando exige privilégio de DDL.

### 2.2 Parâmetros reais observados

| Item | Valor observado | Comentário |
|------|------------------|------------|
| Host | `aws-0-us-west-2.pooler.supabase.com` | Pooler IPv4; projeto em `us-west-2` |
| Porta | `5432` | **Session mode** (não a 6543 de transaction mode) |
| Usuário | `lavo_app` | Role de aplicação; não é superuser |
| Banco | `postgres` | Banco único do projeto |
| Versão | PostgreSQL 17.12 | `aarch64-unknown-linux-gnu` |
| Timezone do servidor | `UTC` | App converte para America/Sao_Paulo na borda |
| `max_connections` | 60 | Postgres direto; o limite prático do pooler é menor |
| TLS cliente → pooler | TLSv1.3, `TLS_AES_256_GCM_SHA384`, certificado presente | **Fato** via socket do `pg` |
| TLS pooler → Postgres | `pg_stat_ssl.ssl = false` | Hop interno do Supavisor; **não** significa que o cliente não usa TLS |
| Verificação de certificado | `rejectUnauthorized: false` | `server/db/store.ts:35`; ver risco M-06 |
| Conexão inicial | ~1.186 ms | Handshake TLS + pooler |
| Latência `select 1` | p50 188,5 ms · média 190,4 ms · máx 202,4 ms | Medido da máquina desta auditoria (Brasil) para `us-west-2` |
| Leitura completa | p50 202 ms · média 273 ms · máx 787,9 ms | `select data from lavo_state` |
| Parse do JSON | p50 0,7 ms | O custo é rede, não CPU de parse |
| Transação vazia | p50 560,2 ms | `BEGIN; SELECT 1; ROLLBACK` (3 round trips) |
| Lock + leitura + rollback | p50 577,8 ms | `BEGIN; SELECT ... FOR UPDATE NOWAIT; ROLLBACK` |
| `EXPLAIN (ANALYZE, BUFFERS)` | Index Scan, 2 shared hits, execução 0,038 ms | Execução no servidor é trivial |

**Fato:** a porta **6543** respondeu com `current_user = lavo_app` e foi usada para a fotografia final sem consumir slot de sessão. Isso confirma que a recomendação de transaction mode é viável.

### 2.3 Pooler saturado

Durante a auditoria, uma nova conexão pela 5432 falhou com:

```text
error: (EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15
```

`pg_stat_activity` mostrava **15 backends `lavo_app` via Supavisor, todos idle**, com queries `select data from lavo_state where id = 'main'`. O `max: 5` do Pool em `store.ts` por processo, multiplicado por instâncias do Next/dev/E2E, é compatível com 3 pools de 5 = 15; o limite foi atingido. **Isto é um risco de disponibilidade**, não apenas de performance: novas requisições podem falhar ao conectar.

**Recomendação:** usar `:6543` (transaction mode), reduzir `max` para 1–3 por instância serverless, reutilizar o Pool em `globalThis` no dev (hot reload) e monitorar `pg_stat_activity`/`EMAXCONNSESSION`. Se o app usar Prisma no futuro, acrescentar `pgbouncer=true&connection_limit=...`.

---

## 3. Estrutura da `lavo_state`

### 3.1 Metadados

| Item | Valor |
|------|-------|
| Tabela | `public.lavo_state` |
| Owner | `lavo_app` |
| Colunas | `id text NOT NULL`, `data jsonb NOT NULL`, `updated_at timestamptz NOT NULL DEFAULT now()` |
| PK | `lavo_state_pkey (id)` |
| Outras constraints | **Nenhuma** |
| Índices | **Apenas a PK** |
| Triggers | **Nenhum** |
| RLS | `relrowsecurity = true`, `relforcerowsecurity = false` |
| Policies | **Zero** |
| Grants | Apenas `lavo_app` (`arwdDxtm`, com grant option); `anon`/`authenticated` sem SELECT/INSERT/UPDATE/DELETE |
| ACL | `{lavo_app=arwdDxtm/lavo_app}` |
| Comentários | Nenhum |
| Tamanho da tabela | 408 kB total · heap 8 kB · índices 16 kB · TOAST 384 kB |
| Tamanho da linha | 47.061 bytes JSONB · 164.679 bytes em texto |
| Banco | 11 MB |
| Linhas | 1 (`id = 'main'`) |
| Versão do documento | `version = 2`; `seededAt = 2026-12-12T23:43:46.349Z` |
| Chaves de topo | 22 |

**Fato:** o RLS está “ligado” apenas no catálogo. Como `lavo_app` é owner e `FORCE` está desligado, o owner não é filtrado; e não há policy para ninguém. O Supabase Advisor classifica como `rls_enabled_no_policy` (INFO). A proteção real contra PostgREST é a **ausência de grants** para `anon`/`authenticated`, não o RLS.

**Fato:** `lavo_app` tem `arwdDxtm` (inclui `TRUNCATE`, `REFERENCES`, `TRIGGER`) e `CREATE` no schema `public`. A aplicação não precisa de DDL, `TRUNCATE` nem `DELETE` em produção. Isto viola menor privilégio: qualquer SQL injection/credencial vazada pode apagar ou alterar a tabela inteira.

### 3.2 Privilégios padrão do schema

O `pg_default_acl` do role `postgres` no schema `public` concede `arwdDxtm` a **`anon` e `authenticated`** para tabelas criadas por `postgres`. A `lavo_state` é de propriedade de `lavo_app`, não tem default ACL para `lavo_app` e não tem grants para `anon`/`authenticated`. **Risco de fase 2:** se as tabelas normalizadas forem criadas pelo SQL Editor/MCP como `postgres`, elas nascem com DML para `anon`/`authenticated`; o RLS precisa estar correto e, ainda assim, os grants devem ser revogados explicitamente.

O schema `public` dá `USAGE` a `anon`/`authenticated` (sem `CREATE`) e `USAGE, CREATE` a `lavo_app`. O `CREATE` do app é o que permite o `ensurePostgresSchema` em runtime — e é exatamente o que deve sair na fase 2.

---

## 4. Integridade dos dados

### 4.1 Contagens do snapshot

Fotografia: **2026-12-13T01:59:55Z**.

| Coleção | Registros |
|---------|-----------|
| tenants | 11 |
| users | 15 |
| customers | 22 |
| sites | 19 |
| equipment | 9 |
| catalog | 84 |
| quotes | 14 |
| quote items | 21 |
| work orders | 34 |
| work order items | 39 |
| stage history | 118 |
| maintenance contracts | 3 |
| contract-equipment links | 6 |
| maintenance visits | 6 |
| contract invoices | 5 |
| photos | 10 |
| payments | 22 |
| appointments | 13 |
| stock items | 11 |
| stock movements | 5 |
| expenses | 6 |
| subscriptions | 11 |
| subscription invoices | 3 |
| audit logs | 68 |

### 4.2 Integridade referencial e unicidade

| Verificação | Resultado |
|-------------|-----------|
| IDs duplicados em qualquer coleção | **0** |
| E-mail de usuário duplicado | 0 |
| Documento de tenant duplicado (normalizado) | 0 (mas 9 tenants com documento vazio; ver 4.5) |
| Número de orçamento duplicado por tenant | 0 |
| Número de OS duplicado por tenant | 0 |
| Código de contrato duplicado por tenant | 0 |
| Par contrato+equipamento duplicado | 0 |
| Período de visita duplicado por contrato | 0 |
| Nome+unidade de estoque duplicado por tenant | 0 |
| Documento de cliente duplicado por tenant | 0 |
| `publicToken` duplicado | 0 (14 tokens, 32 caracteres base64url) |
| Chave de foto duplicada | 0 |
| Referências cruzadas entre tenants | **0** em todas as relações verificadas |
| Órfãos | **3 ordens** com `createdBy: "public"` e **6 logs** com `actorId: "public"`; todas as demais referências existem |

**Fato:** o ator `"public"` é intencional no fluxo de aprovação pública (`server/actions/quotes.ts:540, 558, 632`): a aprovação por link cria a OS e o log sem usuário autenticado. No JSON isso é aceitável; na fase 2, `work_orders.created_by` e `audit_logs.actor_id` são `UUID NOT NULL` com FK para `users`, então **`"public"` não passa**. É preciso um usuário de sistema, um ator nullable com tipo, ou uma coluna `actor_type`.

### 4.3 Datas, valores e invariantes

| Verificação | Resultado |
|-------------|-----------|
| Datas inválidas (`new Date` inválido) | 0 |
| Datas fora de 2000–2100 | 0 |
| `endsAt <= startsAt` em compromissos | 0 |
| `endDate < startDate` em contratos | 0 |
| `deliveredAt`/`canceledAt`/`paidAt`/`completedAt` antes de `createdAt` | 0 |
| Histórico de etapas fora de ordem | 0 |
| Valores negativos (dinheiro, quantidade, BTU, size) | 0 |
| Total de orçamento = itens − desconto + deslocamento | 14/14 conferem |
| Total de OS = soma dos itens (+ deslocamento) | 34/34 conferem |
| Pagamentos acima do total da OS | 0 |
| OS com pagamento / sem pagamento | 22 / 12 |
| Itens de orçamento/OS vazios | 0 |
| Orçamentos/OS com total zero | 0 |
| Tenants sem usuário/assinatura | 0 |

### 4.4 Estoque: 3 divergências de seed

O saldo gravado não é derivado dos movimentos em 3 dos 11 itens:

| Item | Movimentos | Saldo replay | Saldo gravado |
|------|------------|--------------|---------------|
| `stk_2` | 1 saída | −1,8 | 4,2 |
| `stk_3` | 1 saída | −3,0 | 22,0 |
| `stk_6` | 1 entrada | 200,0 | 140,0 |

**Fato:** os 3 casos são compatíveis com seed que cria movimento de exemplo sem saldo inicial. A action `createStockMovementAction` mantém o saldo corretamente (`entrada` soma, `saida` subtrai, `ajuste` define). **Risco:** existem duas fontes de verdade (saldo na linha e livro-razão) sem constraint/trigger que garanta a soma; na fase 2 o `balance` pode divergir do ledger. Recomendação: reconstruir o saldo a partir dos movimentos no backfill e criar um teste/trigger de reconciliação.

### 4.5 Fotos, faturas e tenants

| Achado | Números | Impacto |
|--------|---------|---------|
| Fotos de seed | 10/10 com `size: 0`, chave `seed/...` | Nenhuma foto real; `GET /api/fotos/[id]` rejeita todas porque a chave não começa pelo `tenantId` (`isUploadKeyForTenant`) |
| Faturas de assinatura com valor ≤ 0 | 1 (`sub_nimbus` / `inv_2026_03`, status `paga`, valor 0) | O `CHECK amount_cents > 0` da fase 2 falharia |
| Tenants com documento vazio | 9 (T3–T11) | `tenants.document UNIQUE` da fase 2 falharia com 9 strings vazias |
| Clientes com consentimento | 21/22 com consentimento; 0 sem data | 0 inconsistentes |
| Clientes soft-deleted | 0 | — |
| Usuários com telefone | 14/15 | — |
| Equipamentos com serial | 9/9 | — |

### 4.6 PII e auditoria

- **22 clientes** com e-mail, **4** com documento, **21** com consentimento. **19** têm endereço embutido; **19** sites têm endereço.
- **68 logs** de auditoria. **10** contêm `name`/`phone` e **2** contêm `email` no `before/after`; as ações são `customer.created` (8) e `tenant.updated` (2).
- **Fato:** `docs/DATA-MODEL.md` diz que auditoria nunca deve guardar telefone/documento completo. O JSON atual guarda nome/telefone/e-mail em diffs de cliente. Isso é achado de privacidade (LGPD), não de integridade; a correção é reduzir o diff a `customerId` + campos alterados ou mascarar PII.

---

## 5. Multiempresa e isolamento

### 5.1 O documento tem 11 tenants

| Tenant | Origem | Usuários | Clientes | Sites | Equip. | Orç. | OS | Catálogo | Contratos | Logs |
|--------|--------|----------|----------|-------|--------|------|----|----------|-----------|------|
| T1 `tnt_nimbus` | seed | 5 | 15 | 12 | 8 | 14 | 33 | 20 | 3 | 46 |
| T2 `tnt_higieniza` | seed | 1 | 2 | 2 | 1 | 0 | 1 | 0 | 0 | 0 |
| T3–T11 | teste (00:22–01:40 de 13/12) | 9 | 5 | 5 | 0 | 0 | 0 | 64 | 0 | 22 |

**Fato:** T3–T11 foram criados entre `2026-12-13T00:22:49Z` e `2026-12-13T01:40:47Z`; os logs têm `tenant.created` 9 vezes e `tenant.onboarding_completed` 8. T3 está com onboarding incompleto e catálogo 0; T4–T11 têm 8 itens de catálogo cada. **Inferência forte:** são resíduos de teste no banco publicado, não dado de cliente; o formato (1 owner, 8 itens de catálogo, onboarding) é o que `tests/e2e/onboarding-flow.spec.ts` cria. Não inspecionei nomes/e-mails para confirmar.

**Inferência forte:** os testes E2E (`tests/e2e/onboarding-flow.spec.ts`) criam tenants por `cadastro`/`onboarding`; o `playwright.config.ts` aponta para `localhost:3001` ou `PLAYWRIGHT_BASE_URL`, e o banco usado é o mesmo (`.env.local` com `LAVO_DB_PROVIDER=postgres`). O `data/db.json` local existe, mas não é o provider ativo.

### 5.2 As queries filtram por tenant?

**Fato (revisão estática de `server/data/queries.ts`):**

- **30 consultas** recebem `tenantId` e filtram a coleção principal por `entry.tenantId === tenantId`.
- **1 consulta** é pública por token (`getQuoteByToken`), sem `tenantId` por desenho; ela resolve o tenant pelo token e valida o cliente com `entry.tenantId === quote.tenantId`.
- **1 consulta** é global (`getPlans`), sem dado de tenant.
- **3 builders** (`buildQuoteRows`, `buildWorkOrderRows`, `buildScheduleItems`) recebem listas já filtradas e um `tenantId`; **1 helper** (`withDb`).

**Não encontrei vazamento entre tenants nos dados atuais**: todas as referências cruzadas deram 0. **Mas há 15 lookups secundários por ID que não repetem o filtro de tenant**, confiando no pai já filtrado:

| Linha | Lookup | Risco se o pai for corrompido |
|-------|--------|-------------------------------|
| 339 | `db.users.find(... order.assigneeId)` | nome de usuário de outro tenant na lista de OS |
| 431 | `db.users.find(... order.assigneeId)` | nome de usuário de outro tenant no detalhe |
| 445 | `db.users.find(... log.actorId)` | nome no histórico de auditoria |
| 494 | `db.users.find(... appointment.assigneeId)` | nome na agenda |
| 554 | `db.workOrders.find(... item.workOrderId)` | número de OS de outro tenant |
| 681 | `db.maintenanceContracts.find(... visit.contractId)` | contrato de outro tenant |
| 813 | `db.workOrders.find(... payment.workOrderId)` | número de OS no financeiro |
| 878 | `db.maintenanceContracts.find(... invoice.contractId)` | contrato no financeiro |
| 1039 | `db.workOrders.find(... movement.workOrderId)` | número de OS no estoque |
| 1136, 1144, 1187 | `db.sites.find(... entry.siteId)` | rótulo de local de outro tenant |
| 1296 | `db.sites.find(... contract.siteId)` | local de contrato |
| 1374 | `db.workOrders.find(... visit.workOrderId)` | OS de outro tenant |
| 1415 | `db.maintenanceContracts.find(... visit.contractId)` | contrato de outro tenant |

**Recomendação (defesa em profundidade):** repetir `tenantId` em todas as buscas por ID, mesmo quando o pai já foi filtrado. O custo é zero e elimina a dependência de integridade referencial que a ponte JSON não garante.

### 5.3 O RLS atual não isola tenants

**Fato:** `lavo_state` tem RLS habilitada, `FORCE` desligado, zero policies e owner `lavo_app`. O app lê a linha inteira (`select data ...`) e filtra em memória. **Não existe isolamento no banco**: se uma query esquecer o filtro, o documento inteiro está disponível. O RLS atual é cosmético; a barreira real é o grant ausente para `anon`/`authenticated`.

**Fato:** o `dbCache` global (`queries.ts:145-151`) guarda o documento completo por processo; qualquer helper futuro que use `readDbSync()` sem filtro pode vazar todos os tenants. Hoje os builders filtram, mas o desenho é frágil.

**Fato:** a mesma linha contém todos os `users.passwordHash` e todos os `quotes.publicToken`. Um vazamento da linha não é só vazamento de PII: é compromisso de credenciais (mesmo com scrypt) e de todos os links públicos de orçamento. O grant ausente para `anon`/`authenticated` é o que impede isso hoje via PostgREST.

**Positivo:** o token público tem 32 caracteres base64url, é único e há rate limit nas ações de aprovação/recusa (`publicQuoteRateLimited`). Não encontrei token previsível.

---

## 6. Backup, RPO e RTO

### 6.1 Situação atual

| Item | Estado |
|------|--------|
| Plano da organização | **Free** (verificado via API do Supabase) |
| Backup automático do Supabase | **Não** (documentação oficial: Free não tem backup diário) |
| PITR | **Não** (add-on pago, disponível em Pro/Team/Enterprise) |
| WAL archiving | `archive_mode = on`, `archive_command` WAL-G, 18 segmentos arquivados, 0 falhas, último `2026-12-13T01:42:14Z` |
| Rotina de backup no repositório | **Nenhuma** (não há workflow/cron de dump; `pg_dump` não está instalado nesta máquina) |
| `pg_cron`/jobs acessíveis ao app | Não; `cron.job` não é acessível (42P01) |
| RPO atual | **Indefinido / sem garantia** |
| RTO atual | **Indefinido / sem garantia** |
| Retenção | Não definida |
| Teste de restauração | **Nunca executado** |

**Fato:** o WAL archiving de plataforma está ativo, mas a documentação do Supabase diz que backup/PITR são recursos de planos pagos. O archiver não é um ponto de restauração que o cliente possa escolher; não confunda “WAL arquivado” com “backup restaurável”.

**Fato:** o projeto foi criado em `2026-12-12T21:59:01Z` e está no Free; projetos Free são pausados após uma semana de inatividade. Isso é risco de disponibilidade (RTO), além do risco de perda.

### 6.2 O que acontece se a linha for corrompida

1. `readPostgres()` executa `select data from lavo_state where id = 'main'`.
2. Se `data` estiver ausente, o código insere `createSeedDatabase()` e devolve o seed **sem erro**.
3. Se `data` existir mas não for um objeto válido, `normalizeDb()` pode lançar `TypeError` (`db.tenants` indefinido) e a página retorna 500.
4. Se `data` for um objeto válido com dados errados, o app aceita; não há `CHECK`, validação de schema no banco, versão ou histórico.
5. Os `auditLogs` estão **dentro do mesmo JSON**; uma corrupção da linha perde também a trilha de auditoria.
6. Um `DELETE` da linha (por `resetDb`, `POST /api/dev/reset` em `NODE_ENV=development` ou SQL) seguido de leitura recria o seed demo com senha conhecida, **substituindo todos os tenants**. O dev server local em `localhost:3100` roda em `development` e usa este mesmo banco; um POST local nessa rota apaga os dados compartilhados.

**Conclusão:** hoje não há como restaurar um estado anterior sem backup externo. O cenário “linha corrompida” é perda total, não degradação.

### 6.3 Recomendação de backup

| Camada | Frequência | Retenção | Onde | RPO |
|--------|------------|----------|------|-----|
| Snapshot JSON da linha (`select data, updated_at`) comprimido | a cada 5 min | 30 dias | bucket S3/R2/B2 externo, criptografado | ≤ 5 min |
| Dump lógico `pg_dump -Fc` do schema/DB | diário | 30 dias + 12 mensais | bucket externo | ≤ 24 h |
| PITR do Supabase | contínuo | 7 dias | Supabase (Pro + add-on) | ~2 min |

**Recomendação pragmática:** para uma linha de 47 KB, o snapshot JSON a cada 5 minutos é barato e atende RPO ≤ 15 min sem PITR. O dump diário cobre o schema e a restauração completa. Se houver cliente real e o RPO de 15 min for contratual, subir para Pro + PITR 7 dias (~US$ 100/mês) e manter o snapshot como cópia off-site.

**Meta de RTO:** ≤ 1 h, com runbook escrito e ensaio. O snapshot de 47 KB restaura em minutos; o tempo real depende de provisionar o ambiente, aplicar o schema e validar. Sem ensaio, não há RTO — há esperança.

**Teste de restauração obrigatório:** criar um projeto/banco separado, restaurar o dump, rodar contagens e checksum de `tenants`, `users`, `customers`, `work_orders` e `payments`, comparar com a produção e medir o tempo. Registrar o resultado em `docs/auditoria/RESTORE-DRILL.md`. Sem isso, backup é hipótese.

**Alerta:** storage de fotos não entra em backup de banco. Quando o bucket existir, versionar/objetos e copiar para outro bucket.

---

## 7. Fase 2 — `schema.prisma` x migração SQL

### 7.1 O que está no repositório

| Artefato | Estado |
|----------|--------|
| `prisma/schema.prisma` | 24 models, 23 enums, 56 `@@index`, 7 `@@unique`, relações e índices; **Prisma CLI não instalado** |
| `prisma/migrations/0001_init/migration.sql` | 18 tabelas, 15 enums, 48 FKs, 35 CHECKs, 54 índices explícitos, 18 tabelas com RLS/`FORCE`/policy |
| `prisma/README.md` | Diz “18 tabelas, 15 enums”; está desatualizado em relação ao schema |
| Banco auditado | **Somente `lavo_state`**; nenhuma tabela de fase 2 aplicada; sem `supabase_migrations.schema_migrations` |
| Runtime | `server/db/store.ts` ponte JSONB; nenhum código lê as tabelas normalizadas |

### 7.2 Diferenças concretas

**Tabelas ausentes na migração (6):** `sites`, `equipment`, `maintenance_contracts`, `maintenance_contract_equipment`, `maintenance_visits`, `contract_invoices`.

**Enums ausentes na migração (8):** `ServiceLine`, `EquipmentType`, `EquipmentStatus`, `MaintenanceFrequency`, `MaintenanceContractStatus`, `MaintenanceBillingMode`, `MaintenanceVisitStatus`, `ContractInvoiceStatus`.

**Valores ausentes em enums existentes:**

- `ServiceCategory`: faltam `diagnostico_ar`, `higienizacao_ar`, `manutencao_ar`, `reparo_ar`, `recarga_gas`, `instalacao_ar`.
- `WorkOrderStatus`: falta `em_manutencao`.
- `WorkOrderStage`: faltam `diagnostico`, `execucao`, `teste`.
- `AppointmentType`: falta `manutencao`.

**Colunas ausentes em tabelas existentes (10 tabelas):**

| Tabela | Colunas ausentes |
|--------|------------------|
| `tenants` | `segments` (existe no Prisma, não no SQL); `onboarding_completed` não existe em nenhum dos dois |
| `service_catalog` | `line` |
| `quotes` | `line`, `site_id` |
| `quote_items` | `line`, `equipment_id` |
| `work_orders` | `line`, `site_id`, `contract_id` |
| `work_order_items` | `line`, `equipment_id`, `checklist`, `measurements` |
| `photos` | `equipment_id` |
| `appointments` | `contract_id` |
| `stock_items` | `category` |
| `stock_movements` | `equipment_id` |

**Modelo ausente:** `Expense` (6 registros no JSON) não existe no `schema.prisma` nem na migração. **Campos de domínio sem modelo:** `Tenant.onboardingCompleted`, `Quote.travel`, `WorkOrder.travel`.

**Prova de incompatibilidade com os dados atuais:**

- 84 itens de catálogo; **72** usam categorias de climatização que o enum SQL não tem.
- 39 itens de OS; as categorias de climatização aparecem **11 vezes** nos serviços desses itens (`higienizacao_ar` 5, `manutencao_ar` 3, `diagnostico_ar` 1, `reparo_ar` 1, `recarga_gas` 1), e o enum SQL não tem nenhuma delas.
- 34 OS; **2** estão `em_manutencao`; 39 itens; **4** estão em `diagnostico`/`execucao`/`teste`.
- 13 compromissos; **1** é `manutencao`.
- 4 OS têm `line: "climatizacao"`; o SQL não tem a coluna `line`.
- 6 itens de OS têm `equipmentId`/`checklist`; o SQL não tem essas colunas.
- 9 equipamentos, 19 sites, 3 contratos, 6 visitas e 5 faturas de contrato não têm tabela.
- 6 despesas não têm tabela.

### 7.3 IDs, atores e constraints que quebram a migração

| Bloqueio | Evidência | Correção |
|----------|-----------|----------|
| IDs não são UUID | 11 tenants, 15 users, 22 customers, 19 sites, 9 equipment, 84 catalog, 14 quotes, 34 orders, 3 contracts, 6 visits, 5 invoices, 10 photos, 22 payments, 13 appointments, 11 stock items, 5 movements, 6 expenses, 11 subscriptions: **0 UUID** (exceto 65/68 audit logs) | Gerar UUID determinístico (`uuid_generate_v5`) ou tabela de mapeamento; atualizar todas as FKs |
| `createdBy: "public"` | 3 ordens, 6 logs | Usuário de sistema, ator nullable/tipo, ou `created_by` nullable |
| `tenants.document` vazio | 9 tenants de teste | Remover tenants de teste ou tornar `document` nullable/partial unique |
| Fatura zero | 1 `subscription_invoice` com valor 0 | Corrigir dado ou relaxar `CHECK` para `>= 0` |
| Estoque divergente | 3 itens | Reconstruir saldo do ledger no backfill |
| Fotos de seed | 10 com `size: 0`, chave `seed/...` | Apagar placeholders ou substituir por objetos reais |
| Endereços embutidos | 19 clientes + 19 sites | Criar linhas em `addresses` e ligar `address_id`/`site_id` |
| `photos` com parent XOR | 10 com `workOrderId` apenas | OK para o dado atual; decidir se foto só de equipamento é permitida |
| `appointments` sem sobreposição | 0 sobreposições atuais | OK; o app já bloqueia conflito ao reagendar (`server/actions/schedule.ts:57-78`), mas validar criação/importação antes de ligar o `EXCLUDE` |
| `tenants.segments` | T1 tem `estofados,climatizacao`; SQL não tem coluna | Adicionar coluna/enum antes do backfill |

### 7.4 RLS e bootstrap

**Positivo:** as 18 tabelas existentes na migração têm `ENABLE` + `FORCE ROW LEVEL SECURITY` + policy `tenant_isolation` (18/18). Isso é o desenho certo.

**O que falta:**

1. As 6 tabelas ausentes não têm RLS/policy.
2. As funções de bootstrap de login e link público (`SECURITY DEFINER` com `search_path` fixo) estão descritas no `prisma/README.md`, mas **não estão na migração**. Com RLS fail-closed, login por e-mail global e `getQuoteByToken` retornam zero linhas.
3. O role `lavo_app` atual é **owner** da tabela, não um role DML separado; o plano de fase 2 exige `lavo_migrator` (DDL) e `lavo_app` (DML, `NOBYPASSRLS`). O banco atual não tem `lavo_migrator`.
4. Os default privileges do Supabase concedem DML a `anon`/`authenticated` para tabelas criadas por `postgres`; a migração precisa `REVOKE ALL ... FROM anon, authenticated` e `ALTER DEFAULT PRIVILEGES`.
5. O `0001_init` não tem `CREATE EXTENSION uuid-ossp` (necessário se usar `uuid_generate_v5`); tem `pgcrypto`, `pg_trgm`, `btree_gist`.
6. A migração não tem job de retenção/expurgo de auditoria (o README descreve, mas não implementa).
7. `prisma/README.md` está desatualizado (18 tabelas vs 24 models); quem for aplicar vai subestimar o escopo.

### 7.5 O que falta para ligar no runtime

1. Completar a migração (6 tabelas, enums, colunas, `Expense`, `segments`, `onboardingCompleted`, travel).
2. Resolver IDs legados → UUID e atores `"public"`.
3. Limpar tenants de teste, fotos de seed, fatura zero e divergências de estoque.
4. Criar roles `lavo_migrator`/`lavo_app`, revogar grants padrão e aplicar `FORCE RLS`.
5. Implementar `withTenant` (`set_config('app.tenant_id', ..., true)`) e migrar as 30 consultas para SQL/Prisma.
6. Implementar as funções de bootstrap de login e link público, com rate limit.
7. Fazer dual-write/dual-read e validar contagem/checksum por tenant.
8. Só então remover `lavo_state` (contract) depois de uma janela de observação.

**Não é um projeto de “ligar Prisma e rodar”: é uma migração de dados com reescrita de persistência.** O esforço estimado é de 2–4 semanas de trabalho focado, com ensaio em branch e janela.

---

## 8. Storage de fotos

### 8.1 Situação atual

| Item | Estado |
|------|--------|
| Buckets Supabase Storage | **0** (`storage.buckets` vazio) |
| Objetos | **0** (`storage.objects` vazio) |
| Código | `server/storage/local.ts` grava em `storage/uploads` ou `LAVO_UPLOAD_DIR` |
| Default | `path.join(process.cwd(), "storage", "uploads")` |
| Vercel | `process.cwd()` é somente leitura; o README manda usar `/tmp/lavo-uploads` |
| Env de produção | `LAVO_UPLOAD_DIR` existe em production/preview, tipo `sensitive`; a API retorna `decrypted:false`, então o valor não é legível |
| Fotos no banco | 10, `size: 0`, chave `seed/...`; nenhuma real |
| Leitura | `GET /api/fotos/[id]` lê do disco local, com checagem de tenant e `no-store` |
| Backup | Storage não entra em backup de banco |

**Fato:** não há bucket nem objeto. **Inferência forte:** os uploads em produção vão para `/tmp` (ou para um diretório efêmero equivalente), porque não há provider de object storage no código e o README instrui `/tmp`. Em Vercel, `/tmp` é por instância: a foto enviada em uma instância pode não existir na outra, e some no cold start/redeploy. As 10 fotos atuais são placeholders de seed e todas seriam 404 na rota de leitura, pois a chave `seed/...` não começa pelo `tenantId`.

### 8.2 Migração proposta para Supabase Storage

1. Criar bucket **privado** `lavo-photos` na mesma região do banco (`us-west-2`), com limite de 8 MB e MIME allowlist `image/jpeg,image/png,image/webp`.
2. Adicionar env server-only: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (nunca `NEXT_PUBLIC_`).
3. Trocar `saveUploadFile` por `saveUploadObject`: upload para `${tenantId}/${uuid}.${ext}`, `contentType`, `cacheControl: 31536000`, `upsert: false`.
4. Trocar `readUploadFile` por URL assinada de 60 s ou proxy server-side. Como `GET /api/fotos/[id]` já valida sessão/tenant, o proxy é o caminho mais simples; a URL assinada reduz banda do servidor.
5. Manter `isUploadKeyForTenant` como defesa em profundidade; nunca confiar no path do cliente.
6. Se o upload for direto do browser, usar URL assinada de upload e policy em `storage.objects` por `(storage.foldername(name))[1] = auth.jwt()->>'tenant_id'`. No MVP, prefira upload server-side com service role.
7. Migrar/limpar as 10 fotos de seed: como são placeholders de 0 byte, apagar ou substituir por imagens demo reais no bucket. Não migrar referências quebradas.
8. Definir retenção: foto de OS soft-deleted por 30 dias, depois apagar; manter metadados financeiros. Copiar objetos para bucket de backup/versionamento.

**Custo/limite:** Free tem 1 GB de storage; 8 MB × 125 fotos = 1 GB. Para operação real, Pro (100 GB) é o mínimo confortável.

---

## 9. Performance e contenção

### 9.1 Números medidos

| Medida | Valor |
|--------|-------|
| Documento | 47.061 bytes JSONB / 164.679 bytes texto |
| Tabela | 408 kB total (TOAST 384 kB) |
| Leitura completa | p50 202 ms · média 273 ms · máx 787,9 ms |
| Round trip vazio | p50 188,5 ms |
| Transação vazia (3 RTs) | p50 560 ms |
| Lock + leitura + rollback (3 RTs) | p50 577,8 ms |
| Execução no servidor (`EXPLAIN`) | 0,038 ms |
| Parse JSON | 0,7 ms |
| `pg_stat_user_tables` (01:53) | 2 seq scans · 2.618 index scans · 1 insert · 36 updates · 36 HOT · 1 live · 36 dead · 0 vacuum/analyze |

**Fato:** o servidor é rápido; o custo é a distância até `us-west-2` e a quantidade de round trips. A leitura completa já é ~200 ms; páginas que chamam várias queries (`getDashboard`, `getFinance`, etc.) fazem múltiplas leituras de 47 KB, porque `readDb()` não tem cache para o provider Postgres. O caminho de mutação tem `BEGIN` + `SELECT ... FOR UPDATE` + `UPDATE` + `COMMIT` = 4–5 RTs. A transação vazia de 3 RTs levou 560 ms; uma escrita real fica na ordem de **~750–950 ms** (inferência a partir dos round trips, não medição do `UPDATE` completo).

### 9.2 Contenção

**Fato:** todas as mutações fazem `SELECT ... FOR UPDATE` na mesma linha `id='main'` (`store.ts:181-183`). Isso serializa **todos os tenants** em uma única fila. Não há deadlock (0 em `pg_stat_database`), mas há espera: uma escrita lenta bloqueia as demais. Com 15 conexões de sessão, o pooler já está no limite.

**Fato:** cada `UPDATE` reescreve o documento inteiro (47 KB) e gera WAL; cada leitura transfere o documento inteiro. O `pg_stat_user_tables` mostra 36 updates e 36 dead tuples, sem vacuum/analyze. A tabela tem 408 kB para uma linha de 47 kB (~8,7× de overhead, incluindo TOAST/índices). O autovacuum só dispara por volta de 50 dead tuples em uma tabela de 1 linha; quando disparar, cada ciclo vai lidar com versões de 47 KB.

### 9.3 Projeção de crescimento

Projeção linear grosseira (inferência, não medição):

| Volume | Tamanho estimado do documento | Leitura por request |
|--------|-------------------------------|---------------------|
| Hoje (34 OS, 22 clientes, 68 logs) | ~47 KB | ~200 ms |
| 1.000 OS, 500 clientes, 2.000 logs | ~2,3–2,5 MB | ~200 ms + transferência de 2,5 MB |
| 10.000 OS, 5.000 clientes, 20.000 logs | ~11–12 MB | inviável para cada request |

Os maiores blocos atuais: `workOrders` 38.357 bytes, `catalog` 24.622, `auditLogs` 25.074, `customers` 10.655, `quotes` 10.229. O `workOrders` cresce ~1,1 KB por OS; `auditLogs` ~0,37 KB por log.

**Recomendação:** não esperar a fase 2 para mitigar. Usar transaction pooler, cachear leitura por request (não global), limitar `auditLogs` no documento ou separar logs, e planejar a migração antes de ~500 OS. Para o tamanho atual, a ponte funciona; para 10× o volume, não.

---

## 10. Riscos priorizados

> **IDs deste relatório.** `C` = crítico, `A` = alto, `M` = médio, `B` = baixo. Onde existe achado equivalente no `SEGURANCA.md`, ele é citado.

### 10.1 Críticos

| ID | Risco | Evidência | Impacto | Ação |
|----|-------|-----------|---------|------|
| **C-01** | Credencial demo compartilhada por todos os usuários; demo público já autenticou com ela | 15/15 usuários validam contra a senha demo; 10 hashes únicos; `SEGURANCA.md` registrou login demo OK no demo público em 12/12/2026; `LAVO_ENABLE_DEMO` existe em production; `actions/auth.ts:87-91` só bloqueia a senha demo quando a flag está off | Se a flag estiver ligada (como no teste de 12/12), qualquer pessoa entra como owner de T1 e acessa todos os dados do tenant; se houver dado real, é takeover. Se o ambiente for estritamente demo, rebaixar para alto; a condição de crítico é existir dado real ou a flag ligada | Desligar demo em produção (`LAVO_ENABLE_DEMO` ausente/0), remover o botão, forçar troca de senha de todos os usuários, desativar/remover tenants de teste |
| **C-02** | Sem backup/PITR garantido | Org plan Free; docs oficiais; nenhuma rotina no repo; `pg_stat_archiver` é plataforma | Perda total em corrupção, delete ou incidente; RPO/RTO indefinidos | Snapshot JSON a cada 5 min + dump diário + teste de restauração; Pro/PITR se RPO ≤ 15 min for requisito |
| **C-03** | Auto-seed quando a linha some | `store.ts:156-167` e `186-195` inserem seed se `lavo_state/main` não existe; `POST /api/dev/reset` em `NODE_ENV=development` apaga a linha e o dev local usa este banco | Um delete/corrupção recria demo com senha conhecida e apaga os tenants reais silenciosamente; um POST local de reset faz o mesmo | Em produção, falhar fechado e alertar; seed só por comando explícito; remover/proteger a rota de reset mesmo em dev |
| **C-04** | Pooler de sessão esgotado | 15 conexões `lavo_app` idle; `EMAXCONNSESSION`; URL :5432; pool `max: 5` | Novas requisições falham; indisponibilidade intermitente | Usar :6543, reduzir pool, singleton no dev, monitorar |
| **C-05** | Testes E2E gravam no banco publicado | 9 tenants criados em 1h30; contagens mudaram durante a auditoria; `tenant.created` 9× | Poluição, dados falsos, risco de reset/delete, impossibilidade de auditar produção | Banco/projeto separado para teste; `LAVO_DB_PROVIDER=file` ou branch; bloquear CI contra produção |

### 10.2 Altos

| ID | Risco | Evidência | Impacto | Ação |
|----|-------|-----------|---------|------|
| **A-01** | Fase 2 incompleta | 24 models/23 enums vs 18 tabelas/15 enums; 6 tabelas, 8 enums, 11 valores e 10 grupos de colunas ausentes | Migração falha ou perde climatização, contratos, equipamentos, despesas | Completar migração antes de aplicar; testar em branch |
| **A-02** | IDs legados e atores `"public"` | 0 UUID nos IDs de negócio; 3 ordens/6 logs com `"public"` | FKs UUID não aceitam; migração exige mapeamento e decisão de ator | `uuid_generate_v5` + tabela de mapeamento; usuário de sistema/atributo `actor_type` |
| **A-03** | `lavo_app` é owner com DDL/TRUNCATE/DELETE; RLS não forçado | `relacl arwdDxtm`; `CREATE` no schema; `FORCE` off; 0 policies | Qualquer SQL injection/credencial vazada apaga/alter tabela; RLS não protege | Separar `lavo_migrator`/`lavo_app`; remover DDL/TRUNCATE/DELETE; `FORCE RLS` |
| **A-04** | Isolamento multiempresa só na aplicação | 1 linha JSONB com 11 tenants; 15 lookups sem tenant; `dbCache` global | Um filtro esquecido vaza todos os tenants | Fase 2 com RLS + revisão dos 15 lookups; tratar falta de filtro como incidente |
| **A-05** | Default privileges do Supabase para `anon`/`authenticated` | `pg_default_acl`: `anon=arwdDxtm`, `authenticated=arwdDxtm` para tabelas criadas por `postgres` | Tabelas de fase 2 podem nascer expostas ao PostgREST | `REVOKE ALL` + `ALTER DEFAULT PRIVILEGES`; criar como `lavo_migrator` |
| **A-06** | Uploads em `/tmp` sem bucket | `storage.buckets` vazio; código local; README `/tmp`; 10 fotos seed 0 byte | Fotos somem entre instâncias/deploys; clientes perdem prova do serviço | Supabase Storage privado + URL assinada/proxy + backup de objetos |
| **A-07** | 9 tenants de teste com documento vazio | T3–T11; `tenants.document UNIQUE` | Migração falha; lixo no banco publicado | Remover tenants de teste (com aprovação) ou marcar `is_test`; limpar antes do backfill |
| **A-08** | PII em auditoria | 10 logs com nome/telefone; 2 com e-mail; `customer.created`/`tenant.updated` | LGPD: retenção/expurgo e minimização; logs podem vazar PII | Reduzir diff a IDs/campos; mascarar; prazo de retenção |

### 10.3 Médios

| ID | Risco | Evidência | Impacto | Ação |
|----|-------|-----------|---------|------|
| **M-01** | Leitura/escrita amplificadas e linha única | 47 KB por read/write; 4–5 RTs por mutação; `FOR UPDATE` global | Latência cresce com volume; escrita serializada | Pooler 6543, cache por request, migrar antes de 500 OS |
| **M-02** | Sem CHECK/trigger/histórico na `lavo_state` | Só PK; sem validação de JSON; sem versão | JSON inválido/errado é aceito; sem volta | `CHECK (jsonb_typeof(data)='object')`, `version`, histórico/snapshot |
| **M-03** | Estoque divergente | 3/11 itens com saldo ≠ ledger | Relatório de estoque errado; fase 2 sem reconciliação | Rebuild no backfill; teste/trigger de soma |
| **M-04** | Fatura de assinatura zero | `inv_2026_03` valor 0 | `CHECK > 0` falha; cobrança inconsistente | Corrigir dado ou relaxar constraint |
| **M-05** | TLS sem verificação de certificado | `rejectUnauthorized: false` | MITM em rede comprometida | CA do Supabase + `rejectUnauthorized: true` |
| **M-06** | Observabilidade limitada | `pg_stat_statements` em `extensions` sem acesso a `lavo_app`; sem slow query no app | Diagnóstico lento; sem alerta de contenção | Exportar métricas via role de leitura; log de queries lentas |
| **M-07** | Documentação de fase 2 desatualizada | README 18 tabelas vs 24 models; Prisma CLI ausente | Subestimação de escopo; drift | Atualizar README/schema; `prisma validate` no CI |
| **M-08** | Bloat/autovacuum | 36 dead tuples / 1 live; 0 vacuum/analyze; 408 kB para 47 kB | Crescimento de TOAST/WAL; I/O | Monitorar `n_dead_tup`, autovacuum, `pg_repack` se necessário |

### 10.4 Baixos

| ID | Risco | Evidência | Ação |
|----|-------|-----------|------|
| **B-01** | `db:check` faz DDL | `CREATE TABLE IF NOT EXISTS` | Separar verificação read-only de bootstrap |
| **B-02** | `lavo_state` sem comentário/created_at | Metadados | Comentar e registrar data de criação |
| **B-03** | Fotos de seed quebradas | 10 chaves `seed/...`, size 0 | Remover ou substituir no demo |
| **B-04** | Free pausa após 1 semana | Plano Free | Monitorar inatividade ou subir para Pro |
| **B-05** | `dbCache` global | `queries.ts:145-151` | Cache por request/tenant; nunca reutilizar entre requests |
| **B-06** | Sem `ANALYZE` | `reltuples = -1`; 0 analyze | Rodar `ANALYZE` após carga; autovacuum já cobre |

---

## 11. Recomendações

### 11.1 Imediatas (hoje/esta semana)

1. **Desligar o demo em produção.** Remover `LAVO_ENABLE_DEMO=1`, tirar o botão da página de login e forçar redefinição de senha de todos os usuários. Se o banco contiver qualquer dado real, tratar como incidente de credencial.
2. **Separar teste de produção.** Apontar Playwright/CI para um projeto Supabase de teste ou para o provider `file`; nunca para o banco publicado. Limpar T3–T11 com aprovação do dono.
3. **Corrigir o pooler.** Trocar a URL para `:6543`, reduzir `max` para 1–3, reutilizar o Pool em `globalThis` no dev e monitorar `EMAXCONNSESSION`.
4. **Backup já.** Criar job de snapshot JSON a cada 5 min + dump diário, com retenção e teste de restauração. Sem isso, qualquer incidente é perda total.
5. **Fail-closed no seed.** Em produção, se `lavo_state/main` não existir, lançar erro e alertar; nunca criar seed demo automaticamente.

### 11.2 Curto prazo (1–2 semanas)

6. **Endurecer roles/grants.** `lavo_app` sem DDL, sem `TRUNCATE`/`DELETE`, sem `CREATE` no schema; `FORCE RLS`; `REVOKE ALL` de `anon`/`authenticated`; `ALTER DEFAULT PRIVILEGES`.
7. **Adicionar validação na ponte.** `CHECK (jsonb_typeof(data) = 'object')`, `CHECK (data ? 'tenants')`, coluna `version` e histórico/snapshot.
8. **Corrigir dados de seed.** Rebuild de estoque, fatura zero, fotos placeholders, tenants de teste e documento vazio.
9. **Revisar os 15 lookups sem tenant** e adicionar o filtro.
10. **Storage.** Criar bucket privado, migrar `saveUploadFile`/`readUploadFile`, limpar placeholders.

### 11.3 Fase 2 (2–4 semanas)

11. **Completar a migração** (6 tabelas, enums, colunas, `Expense`, `segments`, `onboardingCompleted`, travel) e ensaiar em branch.
12. **Mapear IDs** para UUID e resolver atores `"public"`.
13. **Implementar `withTenant` + RLS** e migrar as consultas em fatias, com dual-read/dual-write, contagem e checksum por tenant.
14. **Testar isolamento** com duas organizações e role anônima; teste negativo de escrita cruzada; teste de `SECURITY DEFINER`.
15. **Só então** desligar `lavo_state` (contract) depois de uma janela de observação; manter backup e feature flag de volta.

---

## 12. Plano de migração resumido

| Fase | O que fazer | Duração | Reversão |
|------|-------------|---------|----------|
| 0. Preparação | Backup + restore drill; branch Supabase/Docker; congelar escritas ou janela | 0,5–1 dia | Restaurar dump |
| 1. Limpeza | Remover T3–T11, fotos seed, fatura zero; decidir dados demo vs reais | 0,5 dia | Backup/flag |
| 2. Schema | Completar `0001_init`/nova migração; enums, tabelas, colunas, `Expense`, `segments`, `onboardingCompleted`; validar em branch | 2–3 dias | Branch descartável |
| 3. Backfill | Mapear IDs para UUID; criar endereços/sites/equipamentos/contratos; backfill em lotes por tenant; validar contagens/checksum | 1–2 dias | `lavo_state` intacto |
| 4. Runtime | `withTenant` + RLS + queries; dual-read comparando JSON x tabelas; corrigir divergências | 2–3 dias | Feature flag para JSON |
| 5. Cutover | Trocar leitura; manter escrita dupla por uma janela; monitorar erros/latência | 0,5 dia | Voltar flag |
| 6. Contract | Parar escrita no JSON; manter `lavo_state` congelado; remover após 30 dias | posterior | Backup |
| 7. Storage | Bucket, upload/leitura, migração de placeholders, backup de objetos | paralelo | Manter local em dev |

**Regra de ouro:** `lavo_state` só é removido depois de uma janela com dados normalizados conferidos e backup testado. Nunca no mesmo deploy que muda a leitura.

---

## 13. Evidências SQL (sem segredos)

As consultas abaixo foram executadas com o driver `pg` (role `lavo_app`) e com a ferramenta de SQL do MCP Supabase (role administrativa), sempre em modo leitura. `DATABASE_URL`, senha, tokens e hashes não são reproduzidos.

### 13.1 Conexão e versão

```sql
select version(),
       current_database(),
       current_user,
       session_user,
       inet_server_addr()::text,
       inet_server_port(),
       current_setting('TimeZone');
```

```sql
select ssl, version, cipher, bits
from pg_stat_ssl
where pid = pg_backend_pid();
```

### 13.2 Estrutura, RLS, grants e índices

```sql
select c.relname,
       pg_get_userbyid(c.relowner) as owner,
       c.relrowsecurity,
       c.relforcerowsecurity,
       pg_total_relation_size(c.oid) as total_bytes,
       pg_relation_size(c.oid) as heap_bytes,
       pg_indexes_size(c.oid) as index_bytes,
       pg_total_relation_size(c.reltoastrelid) as toast_bytes,
       obj_description(c.oid, 'pg_class') as comment
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'lavo_state';
```

```sql
select grantee, privilege_type, is_grantable
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'lavo_state';
```

```sql
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'lavo_state';
```

```sql
select con.conname, con.contype, pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'lavo_state';

select indexname, indexdef
from pg_indexes
where schemaname = 'public' and tablename = 'lavo_state';

select tg.tgname, pg_get_triggerdef(tg.oid) as definition
from pg_trigger tg
join pg_class c on c.oid = tg.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'lavo_state' and not tg.tgisinternal;
```

### 13.3 Tamanho e conteúdo

```sql
select id,
       updated_at,
       pg_column_size(data) as jsonb_bytes,
       octet_length(data::text) as text_bytes,
       jsonb_typeof(data) as jsonb_type,
       (select count(*) from jsonb_object_keys(data)) as top_level_keys
from lavo_state
where id = 'main';
```

```sql
select jsonb_array_length(data->'tenants')   as tenants,
       jsonb_array_length(data->'users')     as users,
       jsonb_array_length(data->'customers') as customers,
       jsonb_array_length(data->'quotes')    as quotes,
       jsonb_array_length(data->'workOrders') as orders,
       jsonb_array_length(data->'auditLogs') as logs
from lavo_state
where id = 'main';
```

### 13.4 Performance

```sql
explain (analyze, buffers, format text)
select data from lavo_state where id = 'main';
```

```sql
select relname, seq_scan, idx_scan, n_tup_ins, n_tup_upd, n_tup_hot_upd,
       n_live_tup, n_dead_tup, last_vacuum, last_autovacuum,
       last_analyze, last_autoanalyze
from pg_stat_user_tables
where relname = 'lavo_state';
```

```sql
select application_name, state, count(*) as n
from pg_stat_activity
where datname = current_database()
group by application_name, state
order by n desc;
```

### 13.5 Backup e privilégios padrão

```sql
select name, setting
from pg_settings
where name in ('wal_level','archive_mode','archive_command','max_connections','data_checksums');

select * from pg_stat_archiver;
```

```sql
select defaclrole::regrole::text as role,
       defaclnamespace::regnamespace::text as schema,
       defaclobjtype as objtype,
       defaclacl::text as acl
from pg_default_acl
order by 1,2,3;
```

```sql
select nspname, nspacl::text
from pg_namespace
where nspname = 'public';
```

### 13.6 Storage

```sql
select id, name, public, file_size_limit, allowed_mime_types, created_at
from storage.buckets
order by created_at;

select bucket_id, count(*) as objects,
       coalesce(sum((metadata->>'size')::bigint), 0) as bytes
from storage.objects
group by bucket_id;
```

Resultado: **0 buckets, 0 objetos**.

### 13.7 Fontes consultadas

- Supabase, **Database Backups** — `https://supabase.com/docs/guides/platform/backups` — acesso em 13/12/2026 (Free sem backup/PITR; Pro 7 dias; PITR add-on).
- Supabase Management API via MCP — projeto `sgbknhfbjwupczpdrwym` e organização `rayanSant` — acesso em 13/12/2026 (plano Free, região us-west-2, versão 17.12).
- PostgreSQL 17 — documentação de `pg_stat_ssl`, `pg_stat_archiver`, `pg_stat_activity`, `pg_default_acl`, `pg_class` e `EXPLAIN` — acesso em 13/12/2026.
- Código do projeto — `server/db/store.ts`, `server/data/queries.ts`, `server/storage/local.ts`, `server/actions/auth.ts`, `server/actions/quotes.ts`, `server/actions/schedule.ts`, `server/db/seed.ts`, `server/auth/demo.ts`, `prisma/schema.prisma`, `prisma/migrations/0001_init/migration.sql`, `prisma/README.md`, `docs/SUPABASE.md`, `docs/auditoria/SEGURANCA.md`.

---

## 14. O que foi verificado de fato x recomendação

| Tema | Verificado de fato | Não verificado / recomendação |
|------|--------------------|-------------------------------|
| Conexão | Versão 17.12, host/porta, TLS 1.3, latência, pooler 5432 e 6543, `EMAXCONNSESSION` | Latência a partir da Vercel (medida local); não testei carga concorrente |
| Estrutura | Owner, tamanho, RLS, grants, policies, índices, constraints, triggers, colunas | Não inspecionei páginas de dados corrompidas; não executei `ANALYZE` |
| Integridade | Contagens, duplicidades, órfãos, cross-tenant, datas, negativos, invariantes, estoque, fotos, PII | Não validei semanticamente cada campo; não há histórico anterior para comparar |
| Multiempresa | 11 tenants, T3–T11 de teste, filtros nas 30 consultas, 15 lookups sem tenant | Não executei teste dinâmico A↔B nesta auditoria; `SEGURANCA.md` já fez |
| Backup | Plano Free via API; docs oficiais; WAL archiver; ausência de rotina | **Não executei restore**; retenção/PITR interno não acessível; valor de env não lido |
| Fase 2 | Diff estático schema x SQL, contagens, enums, colunas, IDs, constraints | **Não apliquei a migração**; não rodei `prisma validate` (CLI ausente) |
| Storage | 0 buckets/objetos; código local; 10 fotos seed | `LAVO_UPLOAD_DIR` é `sensitive`/`decrypted:false` (valor não legível); arquivos em `/tmp` da Vercel não inspecionados |
| Performance | Medições de latência, `EXPLAIN`, stats, tamanho, dead tuples | Projeção de crescimento é inferência linear; não houve teste de carga |
| Demo/credenciais | 15/15 hashes validam senha demo; `SEGURANCA.md` registrou login demo no demo público em 12/12/2026 | **Não reexecutei login**; não li o valor atual de `LAVO_ENABLE_DEMO` |
| Dados em movimento | Contagens mudaram durante a auditoria; timestamps de tenants | Não sei se os testes continuam rodando após o snapshot |

---

## 15. Arquivos criados

**No projeto:**

- `D:\Lavô\docs\auditoria\BANCO-DADOS.md` — este relatório.

**Scripts temporários de auditoria (fora do repositório, não versionados):**

- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\inspect-schema.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\inspect-data.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\inspect-tenants.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\inspect-perf.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\inspect-compat.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\inspect-bad.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\inspect-limits.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\schema-diff.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\final-snapshot.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\snapshot.json`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\counts.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\test-6543.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\final-size.mjs`
- `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-audit\check-tables.mjs`

> O diretório `lavo-audit` contém outros arquivos de auditorias anteriores (screenshots, `audit*.js`, `report*.json`); eles não foram criados por esta auditoria.

**Nenhum arquivo de código, configuração, seed ou ambiente do projeto foi alterado.** O `docs/auditoria/SEGURANCA.md` existente foi apenas lido e referenciado.

---

## 16. Fechamento

**O que está bom:** a integridade referencial do JSON, a consistência de totais, a ausência de cross-tenant nos dados atuais, o token público de 192 bits, o TLS 1.3 e a existência de um desenho de fase 2 com RLS/CHECKs bem pensado. O projeto já sabe qual é o alvo.

**O que impede produção:** credenciais demo ativas, ausência de backup restaurável, auto-seed em produção, pooler de sessão esgotado, testes gravando no banco publicado e uma migração de fase 2 incompleta. Nenhum desses é um detalhe de acabamento; todos são de operação e integridade.

**Próximo passo recomendado:** tratar C-01 a C-05 nesta semana; só depois abrir a fase 2. Se o dono decidir que o ambiente é apenas demonstração, registrar essa decisão, isolar o demo do banco de produção e manter o backup mesmo assim — demo sem backup também vira incidente.

> "Dado sem constraint é boato. Dado sem backup é lembrança." Hoje o Lavô tem um JSON bem formado e uma boa intenção de schema; falta a constraint no banco e o backup fora dele.
