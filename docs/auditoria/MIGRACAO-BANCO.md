# Migração para banco relacional, RLS e Storage

**Projeto da Fase 6 · 13/12/2026 · Atlas (arquiteto)**
**Status:** proposta. Nada foi executado: sem DDL, sem SQL no Supabase, sem deploy, sem leitura de credenciais.

> **Numeração.** O pedido chama esta frente de **Fase 6**. No `docs/PLANO-DESENVOLVIMENTO.md:177` o mesmo escopo aparece como **Fase 5**. Este documento trata do mesmo trabalho; a numeração não muda o conteúdo.
>
> **Regra de leitura.** **Fato** = verificado em arquivo ou no backup local de 13/12/2026. **Inferência** = conclusão sustentada por fato, sem execução do fluxo completo. **Suposição** = precisa de confirmação do dono; o custo de errar está declarado.
>
> **Base de evidência.** Além do código, usei o backup local `.data/backups/lavo-state-2026-12-13T13-33-43-226Z.json` (220.876 bytes, somente leitura) e a auditoria da Base em `docs/auditoria/BANCO-DADOS.md` (13/12/2026). A suíte E2E foi isolada em `.data/e2e` nesta rodada; a fotografia do banco publicada continua sendo a do backup declarado.

---

## 0. Sumário executivo

**Veredito: viável, mas não é “ligar o Prisma e rodar”.** É uma migração de persistência com reescrita do store, criação de 24 tabelas de negócio + 4 de controle, RLS por comando, três funções de bootstrap e troca de storage. Estimativa: **12 a 18 dias de um desenvolvedor**, 2 a 4 semanas de calendário com revisão e ensaio.

### 0.1 As cinco decisões que definem o desenho

| # | Decisão | Alternativa descartada | Por quê |
|---|---------|------------------------|---------|
| **D1** | **IDs continuam `TEXT`**; ids legados preservados; novos seguem `<prefixo>_<uuid>` | Converter tudo para `UUID` com `uuid_generate_v5` | **Fato:** 0 UUID nos ids das 18 coleções de negócio; só `audit_logs.id` tem 66/69 em UUID. No resto há `tnt_nimbus`, `usr_marcos`, `os_2101` e hex de 24 caracteres. `audit_logs.entity_id` guarda ids antigos e `photos.key` embute `workOrderId`; testes e2e navegam para `cus_09`/`os_`. Converter é um passeio de reescrita de FKs sem benefício visível. Reversão: baixa. |
| **D2** | **`tenant_id` em toda tabela de negócio** + FK composta `(parent_id, tenant_id)` | Filha sem `tenant_id` com `EXISTS` no pai | Policy mais barata, índice direto e a FK composta impede vínculo cruzado mesmo se a aplicação errar (M-05 do Sentinela). `EXISTS` fica documentado para tabela que realmente não puder ter `tenant_id` (§3.3). |
| **D3** | **Store mantém o contrato `DatabaseShape`**: leitura por snapshot do tenant (1 round trip) e escrita por diff transacional | Reescrever as ~30 consultas de `queries.ts` para SQL agora | Preserva `queries.ts`, actions e testes; reduz o risco de regressão funcional. A otimização para SQL por consulta vira fase posterior, com contrato já estável. |
| **D4** | **Três funções `SECURITY DEFINER`** (login, token público, signup) donas de `lavo_auth` (BYPASSRLS, NOLOGIN) | Afrouxar a policy quando `app.tenant_id` é nulo | A policy “nula libera” abre a tabela inteira. As funções são estreitas, sem SQL dinâmico e com retorno mínimo. |
| **D5** | **Espelho por tenant** (`lavo_state_tenant`) escrito na mesma transação, não “dual-write” de duas fontes | Manter as duas fontes independentes | Rollback instantâneo por flag, sem perda: o espelho tem exatamente o último commit. O `lavo_state/main` global só é remontado no rollback. |

### 0.2 Por que snapshot + diff, e não reescrever as consultas agora

| Critério | **A · snapshot + diff (escolhida)** | B · reescrever `queries.ts` para SQL |
|----------|--------------------------------------|--------------------------------------|
| Esforço | ~8–10 dias (store + flags + testes) | ~15–20 dias (30 consultas + relatórios + PDF) |
| Superfície de regressão | store e call sites de bootstrap | toda a camada de leitura, dashboard, relatórios e PDF |
| Reversibilidade | alta: flag volta ao jsonb | média: duas implementações para manter |
| Latência | 1 RT de leitura; 2–4 RTs de escrita | potencialmente 1 RT por consulta, mas N consultas por página |
| Teto de escala | confortável até ~10 mutações/s por tenant; leitura de dezenas de KB | melhor para tabelas grandes e agregações |
| Prazo até cutover | 2–3 semanas | 4–6 semanas |
| Risco de contrato | baixo (mesmo `DatabaseShape`) | alto (muda o shape e os testes) |
| Quando revisitar | se p95 > 800 ms ou tenant > 50 mil linhas | fase seguinte, com contrato já estável |

O snapshot não é “jsonb disfarçado”: ele é um **read model** montado por SQL a partir das tabelas, com RLS aplicada. A fonte da verdade são as tabelas. O diff é a camada de escrita transitória; cada consulta quente pode migrar para SQL depois sem mudar o domínio.

### 0.3 O que já existe e o que está podre

| Item | Estado | Evidência |
|------|--------|-----------|
| `prisma/schema.prisma` | 24 models, 23 enums, índices e relações | `prisma/schema.prisma` |
| `0001_init/migration.sql` | 18 tabelas, 15 enums, 48 FKs, RLS `FORCE` em 18/18 | `prisma/migrations/0001_init/migration.sql:672-796` |
| Drift schema × migração | Faltam 6 tabelas, 8 enums, 11 valores e colunas em 10 tabelas | `docs/auditoria/BANCO-DADOS.md:349-388` |
| Drift schema × domínio | Faltam `Expense`, `session_version`, `onboarding_completed`, `Quote.travel`, `WorkOrder.travel`, `actor_type`, `storage_provider`; sobra `Address` como tabela | `domain/entities.ts:405-426`, `prisma/schema.prisma` |
| IDs | **0 UUID** nos ids de negócio (só `audit_logs.id`: 66/69 UUID); formatos mistos | Backup local; `BANCO-DADOS.md:394` |
| Ator `"public"` | 3 OS, 6 logs de auditoria e **3 eventos de etapa** com `by: "public"` | Backup local |
| Tenants | 11, sendo 9 resíduos de teste com `document` vazio | Backup local; `BANCO-DADOS.md:27` |
| Fotos | 10 metadados `seed/...`, `size: 0`, **0 objetos** no bucket e nenhum arquivo local | Backup local; `BANCO-DADOS.md:446-450` |
| RLS real | `lavo_state` pertence a `lavo_app`, RLS sem `FORCE` e sem policy | `BANCO-DADOS.md:25` |
| Backup | Plano Free sem backup automático/PITR | `BANCO-DADOS.md:29`; confirmar no dia |
| Latência | ~188 ms de RTT Brasil → `us-west-2`; pooler de sessão limitado a 15 | `BANCO-DADOS.md:64-86` |

### 0.4 Achado bloqueante que não está nos documentos anteriores

**A-00 · `dbCache` global vaza tenant quando o snapshot passa a ser por tenant.**

`server/data/queries.ts:139-153` mantém `let dbCache` no escopo do módulo. `withDb` grava ali o banco lido, e `buildQuoteRows`, `buildWorkOrderRows` e `buildScheduleItems` chamam `readDbSync()` (`queries.ts:197-223,306-349,475-521`). Hoje isso é “seguro” porque o documento é global. Em modo relacional, o snapshot é de **um** tenant: duas requisições concorrentes de tenants diferentes podem fazer a segunda ler o cache da primeira. É vazamento entre organizações, não lentidão.

**Correção obrigatória antes de qualquer cutover:** remover `dbCache`/`readDbSync` e passar o snapshot explicitamente a essas funções (ou usar um `AsyncLocalStorage` por requisição). Teste de concorrência A/B é critério de aceite (§7).

### 0.5 O que não fazer

- Rodar `prisma migrate dev` contra banco com dados. O Prisma CLI nem está instalado (`package.json`); a migração SQL é a fonte da verdade.
- Usar `postgres`, `service_role` ou qualquer role com `BYPASSRLS` na conexão do runtime.
- Relaxar a policy quando `app.tenant_id` for nulo.
- Dar `DELETE` ao runtime. Soft delete é regra; retenção é do `lavo_migrator`.
- Subir `SUPABASE_SERVICE_ROLE_KEY` para o cliente ou para `NEXT_PUBLIC_*`.
- Apontar E2E para o projeto Supabase publicado. **Fato:** a Base viu testes E2E gravando no banco de produção (`BANCO-DADOS.md:27`).

---

## 1. Modelo alvo

### 1.1 Convenções

| Tema | Regra |
|------|-------|
| IDs | `TEXT` (até 64). Legados preservados. Novos: `tnt_`, `usr_`, `cus_`, `site_`, `eqp_`, `svc_`, `qte_`, `os_`, `ctr_`, `mvi_`, `cinv_`, `pho_`, `pay_`, `apt_`, `stk_`, `mov_`, `exp_`, `aud_` + UUID. |
| Tenant | `tenant_id TEXT NOT NULL` em toda tabela de negócio; FK para `tenants(id)`; RLS. |
| Dinheiro | `INTEGER` em centavos; nunca `float`/`numeric`. |
| Quantidade | `NUMERIC(12,3)` para estoque e movimentos; `INTEGER` para quantidade de item de orçamento (o Zod exige inteiro). |
| Data/hora | `TIMESTAMPTZ(3)`. **Fato:** todos os campos do backup são instantes (ex.: `2026-12-12T21:00:00.000Z`), nenhum é data pura. Serializar com `toISOString()` para manter o contrato de string. |
| Enums | Tipos Postgres com os mesmos literais do domínio (minúsculo/snake_case). Sem camada de tradução. |
| Soft delete | `deleted_at TIMESTAMPTZ(3)`. O snapshot filtra `deleted_at IS NULL`; o espelho preserva a linha. |
| `updated_at` | Sem trigger cego. O store envia o valor do domínio. Trigger só preenche quando o caller não mudou: `if new.updated_at is not distinct from old.updated_at then new.updated_at := now()`. Sem isso, o snapshot não faz round-trip e a validação por checksum falha. |
| Imutabilidade | `audit_logs`, `work_order_stage_history` e `stock_movements` recusam `UPDATE`; `DELETE` só para `lavo_migrator`/`postgres` (trigger da 0001, mantido). |
| `Address` | Value object embutido: colunas `address_*` em `customers`, `sites` e `work_orders` (snapshot da OS). **Não** criar tabela `addresses`: não tem vida própria no domínio e economiza 3 joins. |
| `checklist` / `measurements` | `JSONB` no item da OS. São formulários com chaves variáveis, exibidos, não consultados por chave. Se relatório por item de checklist virar requisito, criar tabela própria (gatilho declarado em §1.5). |
| `travel` | 7 colunas `travel_*` em `quotes` e `work_orders`, porque `travel.total_cents` é somado em relatório. |

### 1.2 Inventário de tabelas

**24 tabelas de negócio + 4 de controle.** Todas as de negócio, exceto a raiz `tenants`, têm `tenant_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY` e policy por comando.

| Tabela | PK | FKs principais | Índices | Constraints |
|--------|----|----------------|---------|-------------|
| `tenants` | `id` | — | `document` parcial único | `document <> ''` único; `name` não vazio |
| `users` | `id` | `tenant_id → tenants` | `lower(email)` único; `(tenant_id, role)`, `(tenant_id, active)`, `(tenant_id, deleted_at)` | `email = lower(email)` |
| `subscriptions` | `id` | `tenant_id` | `tenant_id` único | 1 assinatura por tenant |
| `subscription_invoices` | `id` | `(subscription_id, tenant_id)` | `(tenant_id, status, due_date)`, `(subscription_id)` | `amount_cents >= 0` |
| `customers` | `id` | `tenant_id`, `(created_by, tenant_id) → users` | `(tenant_id, document)` parcial; `(tenant_id, name)`, `(tenant_id, created_at)`, `(tenant_id, deleted_at)` | `consent_granted → consent_at` |
| `sites` | `id` | `(customer_id, tenant_id)` | `(tenant_id, customer_id)`; primário único parcial | 1 `is_primary` por cliente |
| `equipment` | `id` | `(customer_id, tenant_id)`, `(site_id, tenant_id)`, `(created_by, tenant_id)` | `(tenant_id, customer_id)`, `(tenant_id, site_id)`, `(tenant_id, status)`; `tag` único parcial | `btu > 0` |
| `service_catalog` | `id` | `tenant_id` | `(tenant_id, active)`, `(tenant_id, category)` | `base_price_cents >= 0` |
| `quotes` | `id` | `(customer_id, tenant_id)`, `(site_id, tenant_id)`, `(created_by, tenant_id)` | `(tenant_id, number)` único; `public_token` único; `(tenant_id, status)`, `(tenant_id, customer_id)`, `(tenant_id, valid_until)`, `(tenant_id, deleted_at)` | `discount_cents >= 0`; `total_cents >= 0`; travel tudo-ou-nada |
| `quote_items` | `id` | `(quote_id, tenant_id)`, `(service_id, tenant_id)`, `(equipment_id, tenant_id)` | `(quote_id, position)`, `(tenant_id, service_id)` | `quantity > 0`; `unit_price_cents >= 0` |
| `work_orders` | `id` | `(customer_id, tenant_id)`, `(quote_id, tenant_id)`, `(site_id, tenant_id)`, `(contract_id, tenant_id)`, `(assignee_id, tenant_id)`, `(created_by, tenant_id)` opcional | `(tenant_id, number)` único; `(tenant_id, status)`, `(tenant_id, customer_id)`, `(tenant_id, deadline)`, `(tenant_id, scheduled_at)`, `(tenant_id, assignee_id, status)`, `(tenant_id, deleted_at)`, `(quote_id)`, `(contract_id)` | `status='entregue' → delivered_at`; `status='cancelada' → canceled_at` e motivo ≥ 4; `created_via='user' → created_by NOT NULL` |
| `work_order_items` | `id` | `(work_order_id, tenant_id)`, `(equipment_id, tenant_id)`, `(assignee_id, tenant_id)` | `(work_order_id, position)`, `(tenant_id, stage)`, `(tenant_id, assignee_id)`, **GIN** `(services)` | `price_cents >= 0`; `jsonb_typeof(checklist)='array'`; `measurements` objeto |
| `work_order_stage_history` | `id` | `(work_order_item_id, tenant_id)`, `(actor_id, tenant_id)` opcional | `(work_order_item_id, created_at)`, `(tenant_id, stage)` | append-only |
| `maintenance_contracts` | `id` | `(customer_id, tenant_id)`, `(site_id, tenant_id)`, `(assignee_id, tenant_id)`, `(created_by, tenant_id)` | `(tenant_id, code)` único; `(tenant_id, status)`, `(tenant_id, customer_id)`, `(tenant_id, next_visit_at)` | `end_date >= start_date`; valores ≥ 0 |
| `maintenance_contract_equipment` | `(contract_id, equipment_id)` | `(contract_id, tenant_id)`, `(equipment_id, tenant_id)` | `(tenant_id, equipment_id)` | `deleted_at` (soft delete do vínculo; a PK não muda) |
| `maintenance_visits` | `id` | `(contract_id, tenant_id)`, `(work_order_id, tenant_id)`, `(appointment_id, tenant_id)` | `(contract_id, period_key)` único; `(tenant_id, status, due_date)` | `period_key ~ '^\d{4}-\d{2}$'` |
| `contract_invoices` | `id` | `(contract_id, tenant_id)` | `(tenant_id, status, due_date)`, `(contract_id)` | `amount_cents >= 0`; `status='paga' → paid_at` |
| `photos` | `id` | `(work_order_id, tenant_id)`, `(quote_id, tenant_id)`, `(equipment_id, tenant_id)`, `(created_by, tenant_id)` | `key` único; `(tenant_id, work_order_id)`, `(tenant_id, quote_id)`, `(tenant_id, kind)` | exatamente 1 pai (`num_nonnulls = 1`); `size >= 0` |
| `payments` | `id` | `(work_order_id, tenant_id)` | `(tenant_id, status, due_date)`, `(work_order_id)`, `(tenant_id, paid_at)` | `amount_cents >= 0`; `status='pago' → paid_at` |
| `appointments` | `id` | `(work_order_id, tenant_id)`, `(assignee_id, tenant_id)`, `(contract_id, tenant_id)` | `(tenant_id, starts_at)`, `(tenant_id, assignee_id, starts_at)`, `(work_order_id)` | `ends_at > starts_at`; **sem** `EXCLUDE` de sobreposição (o domínio exibe conflito, não proíbe) |
| `stock_items` | `id` | `tenant_id` | `(tenant_id, name, unit)` único; `(tenant_id, deleted_at)` | `balance >= 0`, `minimum >= 0`, `cost_cents >= 0` |
| `stock_movements` | `id` | `(stock_item_id, tenant_id)`, `(work_order_id, tenant_id)`, `(equipment_id, tenant_id)`, `(created_by, tenant_id)` | `(tenant_id, stock_item_id, created_at)`, `(work_order_id)` | `type='ajuste' OR quantity > 0`; append-only |
| `expenses` | `id` | `tenant_id` | `(tenant_id, status, due_date)`, `(tenant_id, paid_at)` | `amount_cents >= 0` |
| `audit_logs` | `id` | `(actor_id, tenant_id)` opcional | `(tenant_id, created_at)`, `(tenant_id, entity, entity_id)`, `(actor_id, created_at)` | `actor_type='user' → actor_id NOT NULL`; append-only |
| `lavo_meta` *(controle)* | `key` | — | — | só SELECT para o app |
| `lavo_state_tenant` *(controle)* | `tenant_id` | `tenant_id → tenants` | — | espelho de rollback; RLS por tenant |
| `lavo_migration_runs` *(controle)* | `id` | — | `started_at` | sem acesso do app |
| `lavo_state` *(legado)* | `id` | — | — | congelado após a virada; só `lavo_migrator` |

> **Sobre `Address`:** o schema Prisma atual tem `Address` como tabela. O domínio trata endereço como value object (`domain/entities.ts:55-65`). Embutir reduz joins e preserva o snapshot da OS naturalmente. Atualizar `schema.prisma` no mesmo PR da 0002 para não deixar a documentação mentindo.

### 1.3 Mapa campo → coluna

Campos comuns (omitidos nas tabelas seguintes). `createdBy` só existe nas entidades em que o domínio o declara (`Customer`, `Equipment`, `Quote`, `WorkOrder`, `Photo`, `StockMovement`, `MaintenanceContract`); nas demais, a autoria fica no `audit_logs`.

| Domínio | Coluna | Tipo | Regra |
|---------|--------|------|-------|
| `id` | `id` | `TEXT` | PK; legado preservado |
| `tenantId` | `tenant_id` | `TEXT` | `NOT NULL`, FK, RLS |
| `createdAt` | `created_at` | `TIMESTAMPTZ(3)` | `NOT NULL DEFAULT now()` |
| `updatedAt` | `updated_at` | `TIMESTAMPTZ(3)` | `NOT NULL DEFAULT now()`; trigger condicional |
| `deletedAt` | `deleted_at` | `TIMESTAMPTZ(3)` | soft delete |
| `createdBy` | `created_by` | `TEXT` | FK composta; **nullable** só em `work_orders` (ator `public`) |

#### `tenants` (raiz)

| Campo | Coluna | Tipo | Observação |
|-------|--------|------|------------|
| `name` | `name` | `VARCHAR(160)` | não vazio |
| `document` | `document` | `VARCHAR(20)` | `NOT NULL DEFAULT ''`; único parcial `WHERE document <> ''` (9 tenants atuais têm vazio) |
| `phone` | `phone` | `VARCHAR(20)` | |
| `email` | `email` | `VARCHAR(160)` | |
| `plan` | `plan` | `plan_code` | |
| `logoUrl` | `logo_url` | `TEXT` | |
| `segments` | `segments` | `service_line[]` | `NOT NULL DEFAULT '{estofados}'`; `{}` é intencional no signup |
| `onboardingCompleted` | `onboarding_completed` | `BOOLEAN` | `NOT NULL DEFAULT true`; signup grava `false` |
| `technicalResponsibleName/Document`, `artNumber` | `technical_responsible_name/document`, `art_number` | `VARCHAR` | PMOC |
| — | `deleted_at` | `TIMESTAMPTZ(3)` | o domínio não expõe, mas o schema prevê |

#### `users`

| Campo | Coluna | Tipo | Observação |
|-------|--------|------|------------|
| `name` | `name` | `VARCHAR(120)` | |
| `email` | `email` | `VARCHAR(160)` | único global em `lower(email)`; login global |
| `role` | `role` | `role` | `owner/manager/attendant/technician` |
| `phone` | `phone` | `VARCHAR(20)` | |
| `passwordHash` | `password_hash` | `TEXT` | scrypt; nunca serializar |
| `active` | `active` | `BOOLEAN` | `NOT NULL DEFAULT true` |
| `sessionVersion` | `session_version` | `INTEGER` | `NOT NULL DEFAULT 0`; backfill 0 (14 usuários sem o campo) |

#### `customers`

| Campo | Coluna | Tipo | Observação |
|-------|--------|------|------------|
| `type` | `type` | `customer_type` | `PF/PJ` |
| `name` | `name` | `VARCHAR(160)` | |
| `document` | `document` | `VARCHAR(20)` | único por tenant, parcial (ignora nulo/vazio) |
| `phone` | `phone` | `VARCHAR(20)` | |
| `email` | `email` | `VARCHAR(160)` | |
| `address` | `address_cep`, `address_street`, `address_number`, `address_complement`, `address_district`, `address_city`, `address_state`, `address_latitude`, `address_longitude` | `VARCHAR`/`CHAR(2)`/`DOUBLE PRECISION` | todas nullable; o app valida o conjunto |
| `consent.granted/at/source` | `consent_granted`, `consent_at`, `consent_source` | `BOOLEAN`/`TIMESTAMPTZ`/`VARCHAR(80)` | `granted → at` |
| `origin` | `origin` | `VARCHAR(80)` | |
| `notes` | `notes` | `TEXT` | |

#### `sites`, `equipment`, `service_catalog`

| Entidade | Campo | Coluna | Tipo |
|----------|-------|--------|------|
| `sites` | `customerId` | `customer_id` | `TEXT` FK composta |
| | `label` | `label` | `VARCHAR(120)` |
| | `address` | `address_*` | mesmo mapa de `customers` |
| | `accessNotes` | `access_notes` | `TEXT` |
| | `isPrimary` | `is_primary` | `BOOLEAN NOT NULL DEFAULT true`; único parcial por cliente |
| `equipment` | `customerId`, `siteId` | `customer_id`, `site_id` | FK compostas |
| | `type` | `type` | `equipment_type` |
| | `brand`, `model` | `brand`, `model` | `VARCHAR(80/120)` |
| | `serial` | `serial` | `VARCHAR(120)` |
| | `btu` | `btu` | `INTEGER CHECK (btu > 0)` |
| | `voltage`, `environment`, `indoorUnit`, `outdoorUnit` | `voltage`, `environment`, `indoor_unit`, `outdoor_unit` | `VARCHAR` |
| | `installedAt`, `warrantyUntil` | `installed_at`, `warranty_until` | `TIMESTAMPTZ(3)` |
| | `status` | `status` | `equipment_status` |
| | `notes`, `tag` | `notes`, `tag` | `TEXT`/`VARCHAR(40)`; tag único parcial |
| `service_catalog` | `name` | `name` | `VARCHAR(160)` |
| | `line` | `line` | `service_line` **nullable** (domínio opcional; não aplicar default) |
| | `category` | `category` | `service_category` |
| | `basePriceCents` | `base_price_cents` | `INTEGER >= 0` |
| | `unit` | `unit` | `VARCHAR(24)` |
| | `estimatedMinutes` | `estimated_minutes` | `INTEGER >= 0` |
| | `active` | `active` | `BOOLEAN` |

#### `quotes` + `quote_items` + `QuoteTravel`

| Campo | Coluna | Tipo | Observação |
|-------|--------|------|------------|
| `number` | `number` | `INTEGER` | único por tenant; advisory lock na criação |
| `customerId` | `customer_id` | `TEXT` | FK composta |
| `line` | `line` | `service_line` | nullable |
| `siteId` | `site_id` | `TEXT` | FK composta |
| `status` | `status` | `quote_status` | “expirado” é calculado no app; não materializar |
| `discountCents` | `discount_cents` | `INTEGER` | `>= 0` |
| `totalCents` | `total_cents` | `INTEGER` | `>= 0`; soma dos itens − desconto validada por job (§4.5) |
| `validUntil` | `valid_until` | `TIMESTAMPTZ(3)` | |
| `notes` | `notes` | `TEXT` | |
| `travel.*` | `travel_origin_label`, `travel_destination_label`, `travel_distance_km`, `travel_billable_km`, `travel_rate_cents_per_km`, `travel_total_cents`, `travel_round_trip` | `VARCHAR`/`NUMERIC(10,2)`/`INTEGER`/`BOOLEAN` | tudo-ou-nada |
| `publicToken` | `public_token` | `VARCHAR(64)` | único global; bearer |
| `sentAt`, `approvedAt` | `sent_at`, `approved_at` | `TIMESTAMPTZ(3)` | |
| `items[].description` | `quote_items.description` | `VARCHAR(200)` | |
| `items[].serviceId` | `service_id` | `TEXT` | FK composta, opcional |
| `items[].line` | `line` | `service_line` | nullable |
| `items[].category` | `category` | `service_category` | |
| `items[].equipmentId` | `equipment_id` | `TEXT` | FK composta, opcional |
| `items[].quantity` | `quantity` | `INTEGER > 0` | Zod exige inteiro |
| `items[].unitPriceCents` | `unit_price_cents` | `INTEGER >= 0` | |
| — | `position` | `INTEGER` | ordem do array; campo novo, não existe no domínio |

#### `work_orders` + `work_order_items` + etapas

| Campo | Coluna | Tipo | Observação |
|-------|--------|------|------------|
| `number` | `number` | `INTEGER` | único por tenant |
| `customerId` | `customer_id` | `TEXT` | FK composta |
| `quoteId` | `quote_id` | `TEXT` | FK composta |
| `line` | `line` | `service_line` | nullable |
| `siteId` | `site_id` | `TEXT` | FK composta |
| `contractId` | `contract_id` | `TEXT` | FK composta |
| `status` | `status` | `work_order_status` | inclui `em_manutencao` |
| `deadline` | `deadline` | `TIMESTAMPTZ(3)` | |
| `scheduledAt` | `scheduled_at` | `TIMESTAMPTZ(3)` | |
| `addressId` | — | — | **não criar**: nunca é atribuído no código; `WorkOrder.address` é snapshot |
| `address` | `address_*` | mesmas colunas | snapshot imutável da OS |
| `totalCents` | `total_cents` | `INTEGER` | `>= 0` |
| `travel.*` | `travel_*` | idem orçamento | copiado do orçamento |
| `notes`, `internalNotes` | `notes`, `internal_notes` | `TEXT` | `internal_notes` nunca vai ao público |
| `assigneeId` | `assignee_id` | `TEXT` | FK composta |
| `deliveredAt`, `canceledAt`, `cancelReason` | `delivered_at`, `canceled_at`, `cancel_reason` | `TIMESTAMPTZ(3)`/`VARCHAR(280)` | CHECKs de consistência |
| `createdBy` | `created_by` | `TEXT` **nullable** | `created_via='user' → NOT NULL`; `public` vira `NULL` + `created_via='public'`; na leitura, `createdBy = coalesce(created_by, 'public')` |
| — | `created_via` | `VARCHAR(16)` | `user/public/system`; campo novo |
| `items[].piece` | `work_order_items.piece` | `VARCHAR(120)` | |
| `items[].line` | `line` | `service_line` | nullable |
| `items[].services` | `services` | `service_category[]` | GIN; ordem do array preservada |
| `items[].equipmentId` | `equipment_id` | `TEXT` | FK composta |
| `items[].checklist` | `checklist` | `JSONB` | array de `ChecklistEntry` |
| `items[].measurements` | `measurements` | `JSONB` | objeto chave→string |
| `items[].stage` | `stage` | `work_order_stage` | 8 valores |
| `items[].priceCents` | `price_cents` | `INTEGER` | `>= 0` |
| `items[].assigneeId` | `assignee_id` | `TEXT` | FK composta |
| `items[].stageHistory[]` | `work_order_stage_history` | tabela | `(item_id, stage, at, by)`; `at → created_at`; `by → actor_id` ou `public`; na leitura, `by = coalesce(actor_id, 'public')` |
| — | `position` | `INTEGER` | ordem do array |

`ChecklistEntry` fica em JSONB:

| Campo | Chave JSON | Tipo |
|-------|------------|------|
| `key` | `key` | string |
| `label` | `label` | string |
| `done` | `done` | boolean |
| `note` | `note` | string? |
| `value` | `value` | string? |

#### Contratos, visitas e faturas

| Campo | Coluna | Tipo |
|-------|--------|------|
| `customerId`, `siteId` | `customer_id`, `site_id` | `TEXT` FK composta |
| `code` | `code` | `VARCHAR(20)` único por tenant |
| `status` | `status` | `maintenance_contract_status` |
| `frequency` | `frequency` | `maintenance_frequency` |
| `billingMode` | `billing_mode` | `maintenance_billing_mode` |
| `startDate`, `endDate` | `start_date`, `end_date` | `TIMESTAMPTZ(3)`; `end >= start` |
| `monthlyValueCents`, `perVisitValueCents` | `monthly_value_cents`, `per_visit_value_cents` | `INTEGER >= 0` |
| `nextVisitAt` | `next_visit_at` | `TIMESTAMPTZ(3)` |
| `assigneeId`, `pmocEnabled`, `technicalResponsible*`, `artNumber`, `notes` | idem | |
| `MaintenanceContractEquipment` | `(contract_id, equipment_id)` | PK composta + `tenant_id` |
| `MaintenanceVisit.periodKey` | `period_key` | `VARCHAR(7)`; único por contrato |
| `MaintenanceVisit.status` | `status` | `maintenance_visit_status` |
| `workOrderId`, `appointmentId`, `completedAt` | idem | FK compostas |
| `ContractInvoice.periodKey/amountCents/dueDate/status/paidAt` | idem | `amount >= 0`; `paga → paid_at` |

#### Fotos, pagamentos, agenda, estoque, despesas, auditoria

| Entidade | Campo | Coluna | Tipo |
|----------|-------|--------|------|
| `photos` | `workOrderId`, `quoteId`, `equipmentId` | idem | `TEXT` nullable; XOR |
| | `kind` | `kind` | `photo_kind` |
| | `key` | `key` | `VARCHAR(320)` único |
| | `contentType` | `content_type` | `VARCHAR(80)` |
| | `size` | `size` | `INTEGER >= 0` |
| | — | `storage_provider` | `storage_provider` (`local/supabase/seed/missing`); campo novo |
| | — | `checksum` | `CHAR(64)`; SHA-256 do objeto; campo novo |
| `payments` | `workOrderId` | `work_order_id` | FK composta |
| | `amountCents` | `amount_cents` | `INTEGER >= 0` |
| | `method`, `status` | idem | enums |
| | `dueDate`, `paidAt` | idem | `TIMESTAMPTZ(3)` |
| `appointments` | `workOrderId`, `contractId`, `assigneeId` | idem | FK compostas |
| | `type` | `type` | `appointment_type` (inclui `manutencao`) |
| | `startsAt`, `endsAt` | `starts_at`, `ends_at` | `TIMESTAMPTZ(3)`; `ends > starts` |
| | `notes` | `notes` | `TEXT` |
| `stock_items` | `name`, `category`, `unit` | idem | `VARCHAR` |
| | `balance`, `minimum` | idem | `NUMERIC(12,3) >= 0` |
| | `costCents` | `cost_cents` | `INTEGER >= 0` |
| `stock_movements` | `stockItemId` | `stock_item_id` | FK composta |
| | `type` | `type` | `stock_movement_type` |
| | `quantity` | `quantity` | `NUMERIC(12,3)`; positiva exceto `ajuste` |
| | `reason`, `workOrderId`, `equipmentId` | idem | |
| `expenses` | `description`, `category` | idem | |
| | `amountCents`, `dueDate`, `paidAt`, `status` | idem | |
| `audit_logs` | `actorId` | `actor_id` | **nullable** |
| | — | `actor_type` | `actor_type` (`user/system/public`); campo novo |
| | `action`, `entity`, `entityId` | idem | `VARCHAR(80/40/64)` |
| | `before`, `after` | idem | `JSONB` |
| `subscriptions` | `plan`, `status`, `cycleStart`, `cycleEnd`, `provider`, `externalId` | idem | |
| | `invoices[]` | `subscription_invoices` | tabela |

### 1.4 Divergências a corrigir no `schema.prisma` e na 0001

| Item | Correção |
|------|----------|
| `schema.prisma` com `@db.Uuid` | Trocar para `String @id @db.VarChar(64)` e FKs `@db.VarChar(64)`. Sem isso, o próximo agente reintroduz UUID. |
| `Address` como model | Remover; endereço inline. |
| `Expense` ausente | Adicionar model `Expense`. |
| `Quote.travel`, `WorkOrder.travel` ausentes | Adicionar as 7 colunas em cada. |
| `Tenant.onboardingCompleted` ausente | Adicionar `onboarding_completed`. |
| `User.sessionVersion` ausente | Adicionar `session_version`. |
| `audit_logs.actor_id` NOT NULL | `NULL` + `actor_type`; `work_order_stage_history.actor_id` idem. |
| `work_orders.created_by` NOT NULL | `NULL` + `created_via`; mapear `public` para `NULL`. |
| `tenants.document` único global | Índice único parcial `WHERE document <> ''`. |
| `photos` sem provider/checksum | Adicionar `storage_provider`, `checksum`. |
| `0001` com `WorkOrderStatus` sem `em_manutencao`, etc. | **Não editar a 0001.** Criar `0002_relacional` como baseline autoritativo; aplicar só em banco onde `to_regclass('public.customers') IS NULL`. Registrar a supersessão no `prisma/README.md`. |
| `0001` com policies `::uuid` | A 0002 recria as policies comparando `TEXT` com `TEXT` (`app_current_tenant()`); o cast `::uuid` quebra com `tnt_nimbus`. |
| `set_updated_at` da 0001 | Recriar com a regra condicional (§1.1); sem isso, o round-trip do snapshot falha. |
| `EXCLUDE` de agenda | **Não criar.** O domínio mostra `conflict: true` em vez de proibir; um `EXCLUDE` mudaria o comportamento. |
| Fatura de assinatura com valor 0 | `amount_cents >= 0` (não `> 0`). |
| Estoque “reconstruir do ledger” | **Não reconstruir.** O ledger atual só tem `entrada`/`saida`; não há movimento de abertura. Reconstruir zeraria o saldo inicial. Importar `balance` como está e validar `>= 0`. As 3 divergências são fixture de seed. |

### 1.5 Invariantes: banco versus aplicação

| Invariante | Onde vive | Por quê |
|-----------|-----------|---------|
| `quote.total = Σ itens − desconto` | Job de validação + aplicação | CHECK não referencia outra tabela. |
| OS sem item | Job de validação | idem. |
| Uma foto com exatamente um pai | CHECK `num_nonnulls(...) = 1` | Dado atual passa (10 fotos, só `work_order_id`). |
| Agenda sem sobreposição | **Aplicação** | Produto quer sinalizar conflito, não bloquear. |
| Estoque negativo | CHECK + aplicação | CHECK é a última barreira. |
| `paid → paid_at`, `delivered → delivered_at`, `cancelada → motivo` | CHECK | Dados atuais 100% consistentes. |
| Auditoria/histórico imutáveis | Trigger + ausência de grant | Defesa em profundidade. |
| Consentimento | CHECK `granted → at` | LGPD. |
| Tenant cruzado | FK composta + RLS | Duas camadas; FK pega o bug de escrita, RLS pega o de leitura. |

**Gatilho para promover `checklist` a tabela:** relatório que precise contar itens `done` por tipo em SQL. Hoje nenhuma consulta faz isso; o dashboard só lê o array em memória.

---

## 2. Roles, grants e injeção de tenant

### 2.1 Roles

| Role | Login | Atributos | Uso |
|------|-------|-----------|-----|
| `lavo_app` | sim (já existe) | `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`; sem membership em `postgres`/`service_role` | Runtime Next.js, via pooler |
| `lavo_migrator` | **não** | `NOLOGIN BYPASSRLS`; dono das tabelas | DDL, import, validação, retenção. Entra por `SET ROLE` a partir do admin |
| `lavo_auth` | **não** | `NOLOGIN BYPASSRLS`; dono das funções de bootstrap | Somente funções `SECURITY DEFINER` |
| `postgres` | sim | superuser do projeto | Só administração; nunca no app |
| `anon`, `authenticated` | sim | Supabase/PostgREST | **Zero grants** nas tabelas/funções do Lavô |

**Fato:** a auditoria da Base encontrou `lavo_state` **pertencente a `lavo_app`**, com RLS habilitada, sem `FORCE` e sem policy (`BANCO-DADOS.md:25`). Dono de tabela sem `FORCE` ignora RLS. A 0002 transfere a posse para `lavo_migrator` e força a policy.

**Fato:** `lavo_migrator` ainda não existe no banco (`BANCO-DADOS.md:413`). Criar como `postgres` exige superusuário; a instrução fica com o dono/Piloto, não com o runtime.

### 2.2 Grants

```sql
-- Executar como postgres (admin do projeto). Não usar a conexão do app.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'lavo_migrator') then
    create role lavo_migrator nologin nosuperuser nocreatedb nocreaterole bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'lavo_auth') then
    create role lavo_auth nologin nosuperuser nocreatedb nocreaterole bypassrls;
  end if;
end $$;

alter role lavo_app nosuperuser nocreatedb nocreaterole nobypassrls;
-- Conferir memberships: se lavo_app herdar de postgres/service_role, revogar.
revoke create on schema public from public;
revoke all on schema public from anon, authenticated;
grant usage, create on schema public to lavo_migrator;
grant usage on schema public to lavo_app, lavo_auth;
```

Depois do DDL (executado como `set role lavo_migrator`):

```sql
-- O app lê e escreve, mas nunca apaga.
-- `tenants` não entra no INSERT: criar tenant é só pela função app_signup.
grant select, update on tenants to lavo_app;

grant select, insert, update on
  users, subscriptions, subscription_invoices, customers, sites,
  equipment, service_catalog, quotes, quote_items, work_orders,
  work_order_items, maintenance_contracts, maintenance_contract_equipment,
  maintenance_visits, contract_invoices, photos, payments, appointments,
  stock_items, expenses, lavo_state_tenant
to lavo_app;

-- Append-only: sem UPDATE.
grant select, insert on audit_logs, work_order_stage_history, stock_movements to lavo_app;

-- Metadados globais: leitura.
grant select on lavo_meta to lavo_app;

-- Nenhum DELETE em nenhuma tabela para o app.
revoke delete on all tables in schema public from lavo_app;

-- Funções: o default é EXECUTE para PUBLIC; revogar sempre.
revoke all on function app_current_tenant() from public;
revoke all on function app_tenant_snapshot() from public;
revoke all on function app_login_lookup(text) from public;
revoke all on function app_quote_tenant_by_token(text) from public;
revoke all on function app_signup(text,text,text,text,text,text,text,text,text,text) from public;

grant execute on function app_current_tenant() to lavo_app;
grant execute on function app_tenant_snapshot() to lavo_app;
grant execute on function app_login_lookup(text) to lavo_app;
grant execute on function app_quote_tenant_by_token(text) to lavo_app;
grant execute on function app_signup(text,text,text,text,text,text,text,text,text,text) to lavo_app;

-- O definer precisa alcançar as tabelas que usa, e só elas.
grant select on users, quotes to lavo_auth;
grant insert on tenants, users, subscriptions, audit_logs to lavo_auth;
```

```sql
-- Privilégios padrão: tabela nova criada por lavo_migrator não nasce aberta.
alter default privileges for role lavo_migrator in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role lavo_migrator in schema public
  revoke all on functions from public;
```

**Regra de revisão:** toda tabela nova entra na lista de grants e no bloco de policies da §3.2. Tabela criada fora do bloco nasce sem policy; com `FORCE`, ninguém lê. O sintoma é “lista vazia”, não erro — por isso o teste §7.1 varre o catálogo e falha se encontrar tabela de negócio sem policy.

### 2.3 Como o runtime define `app.tenant_id`

Contrato único, sem exceção:

```text
withTenant(tenantId, fn):
  1. valida tenantId: string, 1..64, /^[A-Za-z0-9_-]+$/
  2. client = pool.connect()
  3. BEGIN
  4. SELECT set_config('app.tenant_id', $1, true)   -- true = escopo da transação
  5. result = fn(client)
  6. COMMIT
  7. em erro: ROLLBACK
  8. finally: RESET app.tenant_id (defensivo) e client.release()
```

Regras que o código precisa respeitar:

| Regra | Motivo |
|-------|--------|
| **Só `set_config(..., true)` / `SET LOCAL`** | `SET` sem `LOCAL` sobrevive ao commit e, no pooler, pode vazar para a próxima requisição. |
| Nunca aceitar `tenantId` do payload HTTP | Sempre da sessão assinada (`getSessionUser`). |
| Nenhuma query fora de `withTenant` | Sem GUC, RLS devolve 0 linhas. O erro seria silencioso. |
| `search_path=pg_catalog,public` na conexão | Evita shadowing por schema malicioso. |
| `statement_timeout=15s`, `lock_timeout=3s`, `idle_in_transaction_session_timeout=10s` | Uma transação presa não derruba o pool. |
| `application_name=lavo-web` | Diagnóstico no `pg_stat_activity`. |
| Pool `max: 2–3` por instância + porta **6543** (transaction mode) | A Base mediu 15 conexões de sessão esgotadas (`BANCO-DADOS.md:24,84`). |
| `RESET` no release | Defesa contra um `SET` acidental futuro. |
| Advisory lock por tenant na criação de OS/orçamento | `pg_advisory_xact_lock(hashtext($tenant))` antes de `max(number)+1`; o lock morre no commit. |

**Pitfall do pooler:** `SET LOCAL` é seguro em transaction pooling; `SET` de sessão, `LISTEN` e advisory lock de sessão não são. Prepared statements nomeados exigem cuidado; o `pg` usa statement sem nome por default. Não usar `pg_advisory_lock` (sem `_xact_`).

### 2.4 Guardas de inicialização

Na primeira conexão do pool, rodar uma vez e **falhar o boot** se:

```sql
select current_user,
       r.rolsuper,
       r.rolbypassrls,
       current_setting('row_security')
from pg_roles r
where r.rolname = current_user;
```

- `rolsuper = true` ou `rolbypassrls = true` → recusar iniciar (a RLS seria decorativa).
- `current_user <> 'lavo_app'` em produção → recusar (flag `LAVO_REQUIRE_RLS_ROLE=1`).
- `row_security = off` → recusar.
- `to_regclass('public.tenants') is null` → recusar (schema não aplicado).

Também verificar `pg_auth_members` para garantir que `lavo_app` não é membro de `postgres`/`service_role`. Memberships herdadas anulam `NOBYPASSRLS` na prática.

---

## 3. RLS

### 3.1 Modelo da policy

Uma policy por **comando** (não `FOR ALL`), com `TO lavo_app`, predicado único:

```sql
create or replace function app_current_tenant()
returns text
language sql
stable
parallel safe
security invoker
set search_path = pg_catalog, public
as $$
  select nullif(current_setting('app.tenant_id', true), '')
$$;
```

- `SECURITY INVOKER` (default). Não lê tabela. Não tem `search_path` mutável.
- `nullif` transforma GUC ausente/vazia em `NULL`: `tenant_id = NULL` é `NULL`, nenhuma linha passa. **Falha fechada, sem erro de cast** (o cast `::uuid` da 0001 quebraria com `tnt_nimbus`).
- A função é referenciada como `public.app_current_tenant()` nas policies para não depender do `search_path`.
- **Custo:** função SQL com `SET search_path` não é inlinable pelo planejador; em tabela grande, o predicado vira uma chamada por linha. Com 34 OS é irrelevante. Se uma tabela passar de ~1 milhão de linhas, medir com `EXPLAIN (ANALYZE)` e, se necessário, inlinear `nullif(current_setting('app.tenant_id', true), '')` na policy daquela tabela.

Padrão para tabela com `tenant_id`:

```sql
alter table customers enable row level security;
alter table customers force row level security;

create policy customers_select on customers
  for select to lavo_app
  using (tenant_id = public.app_current_tenant());

create policy customers_insert on customers
  for insert to lavo_app
  with check (tenant_id = public.app_current_tenant());

create policy customers_update on customers
  for update to lavo_app
  using (tenant_id = public.app_current_tenant())
  with check (tenant_id = public.app_current_tenant());

-- Existe para o caso de alguém conceder DELETE por engano; o grant já nega.
create policy customers_delete on customers
  for delete to lavo_app
  using (false);
```

`tenants` fica fora do bloco: o predicado é `id = public.app_current_tenant()`. O app tem SELECT e UPDATE; não há policy de INSERT (o grant também não existe; signup é definer).

```sql
alter table tenants enable row level security;
alter table tenants force row level security;

create policy tenants_select on tenants
  for select to lavo_app
  using (id = public.app_current_tenant());

create policy tenants_update on tenants
  for update to lavo_app
  using (id = public.app_current_tenant())
  with check (id = public.app_current_tenant());

create policy tenants_delete on tenants
  for delete to lavo_app
  using (false);
```

Bloco de geração (esboço; a lista precisa bater com o inventário §1.2):

```sql
do $$
declare
  t text;
  tabelas text[] := array[
    'users','subscriptions','subscription_invoices','customers','sites','equipment',
    'service_catalog','quotes','quote_items','work_orders','work_order_items',
    'work_order_stage_history','maintenance_contracts','maintenance_contract_equipment',
    'maintenance_visits','contract_invoices','photos','payments','appointments',
    'stock_items','stock_movements','expenses','audit_logs','lavo_state_tenant'
  ];
begin
  foreach t in array tabelas loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format(
      'create policy %I_select on %I for select to lavo_app using (tenant_id = public.app_current_tenant())',
      t, t);
    execute format(
      'create policy %I_insert on %I for insert to lavo_app with check (tenant_id = public.app_current_tenant())',
      t, t);
    execute format(
      'create policy %I_update on %I for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant())',
      t, t);
    execute format(
      'create policy %I_delete on %I for delete to lavo_app using (false)', t, t);
  end loop;
end $$;
```

`lavo_state` (legado) fica com `ENABLE` + `FORCE` + **nenhuma policy** e **nenhum grant** para `lavo_app`: ninguém além de `lavo_migrator` lê o documento global. `lavo_meta` não tem RLS (não há dado de tenant); só `SELECT` para o app.

### 3.2 Por que por comando e não `FOR ALL`

`FOR ALL` com um único `WITH CHECK` libera INSERT/UPDATE/DELETE juntos se o grant existir. Separar permite:

- `tenants`: SELECT + UPDATE (dados da própria empresa); **sem INSERT** — criar tenant é só pela função definer.
- `audit_logs`, `work_order_stage_history`, `stock_movements`: sem UPDATE.
- Nenhuma tabela com DELETE.
- Uma policy `delete using (false)` documenta a intenção mesmo que um grant futuro escape.

### 3.3 Tabela filha sem `tenant_id`: o padrão `EXISTS`

O desenho adota `tenant_id` em toda filha. Se uma tabela futura realmente não puder tê-lo (ex.: vínculo N:N sem coluna própria, ou dado legado importado), a policy é:

```sql
create policy work_order_photos_select on work_order_photos
  for select to lavo_app
  using (
    exists (
      select 1
      from work_orders o
      where o.id = work_order_photos.work_order_id
        and o.tenant_id = public.app_current_tenant()
    )
  );

create policy work_order_photos_insert on work_order_photos
  for insert to lavo_app
  with check (
    exists (
      select 1 from work_orders o
      where o.id = work_order_photos.work_order_id
        and o.tenant_id = public.app_current_tenant()
    )
  );
```

Custo e riscos:

- Um subplano por linha; com 34 OS é irrelevante, com 100 mil linhas exige índice em `work_orders(id, tenant_id)` e `EXPLAIN` obrigatório.
- O `WITH CHECK` não impede gravar `work_order_id` de outro tenant se o EXISTS for omitido no INSERT; é fácil esquecer uma das policies.
- O pai também tem RLS; a subquery precisa passar na policy dele. Como o predicado já filtra o tenant, passa.
- `ON DELETE CASCADE` continua sujeito à policy da filha; soft delete evita o problema.

**Regra:** só usar `EXISTS` com justificativa escrita e teste negativo. O default é desnormalizar `tenant_id` e adicionar FK composta.

### 3.4 `SECURITY DEFINER`: riscos e contrato de revisão

As três funções de bootstrap são a **única** porta fora da RLS. Riscos reais:

| Risco | Como se manifesta | Mitigação obrigatória |
|-------|-------------------|-----------------------|
| Dono errado | Função criada por `postgres` ou `lavo_migrator`; se um dia `FORCE` deixar de valer, vira leitura global | `ALTER FUNCTION ... OWNER TO lavo_auth` explícito; `lavo_auth` tem `BYPASSRLS` e `NOLOGIN` |
| `search_path` sequestrado | Chamador cria `public.users` ou um schema antes no path | `SET search_path = pg_catalog, public` fixo; nomes qualificados quando possível |
| Superfície larga | `SELECT *`, retorno com PII, aceitar `tenant_id` do chamador | Retorno mínimo; nunca aceitar tenant; `LIMIT 1`; sem SQL dinâmico |
| `EXECUTE` público | Default do Postgres concede a `PUBLIC` | `REVOKE ALL ... FROM PUBLIC` + `GRANT EXECUTE` só a `lavo_app` |
| Função como oráculo | `app_login_lookup` devolve hash; enumeração de e-mail | Rate limit na aplicação; nunca logar o retorno; mensagem genérica |
| Escrita global | `app_signup` insere tenant/usuário/assinatura/audit | Uma transação, validação de e-mail único, IDs gerados no app; sem parâmetro de role (sempre `owner`) |
| `row_security = off` | Alguém “resolve” um erro desligando RLS dentro da função | Proibido; com `FORCE`, não funciona para role sem bypass e gera erro |

Contrato das funções:

```sql
-- 1) Login: única leitura global por e-mail. Devolve o mínimo.
create or replace function app_login_lookup(p_email text)
returns table (
  id text, tenant_id text, role "Role", password_hash text,
  active boolean, session_version integer
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select u.id, u.tenant_id, u.role, u.password_hash, u.active, u.session_version
  from users u
  where u.email = lower(btrim(p_email))
    and u.deleted_at is null
  limit 1
$$;

-- 2) Token público: devolve SÓ o tenant dono do token.
create or replace function app_quote_tenant_by_token(p_token text)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select q.tenant_id
  from quotes q
  where q.public_token = p_token
    and q.deleted_at is null
  limit 1
$$;

-- 3) Signup: cria tenant + owner + assinatura + audit atomicamente.
--    Não recebe senha em texto; recebe o hash já calculado no app.
create or replace function app_signup(
  p_tenant_id text, p_user_id text, p_subscription_id text, p_audit_id text,
  p_company text, p_document text, p_phone text, p_name text,
  p_email text, p_password_hash text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_email text := lower(btrim(p_email));
begin
  if exists (select 1 from users where email = v_email and deleted_at is null) then
    raise exception 'email_exists' using errcode = '23505';
  end if;

  insert into tenants (id, name, document, phone, email, plan, segments,
                       onboarding_completed, created_at, updated_at)
  values (p_tenant_id, p_company, coalesce(p_document, ''), p_phone, v_email,
          'essencial', '{}'::service_line[], false, now(), now());

  insert into users (id, tenant_id, name, email, role, phone, password_hash,
                     active, session_version, created_at, updated_at)
  values (p_user_id, p_tenant_id, p_name, v_email, 'owner', p_phone,
          p_password_hash, true, 0, now(), now());

  insert into subscriptions (id, tenant_id, plan, status, cycle_start, cycle_end,
                             provider, created_at, updated_at)
  values (p_subscription_id, p_tenant_id, 'essencial', 'trial', now(),
          now() + interval '14 days', 'manual', now(), now());

  insert into audit_logs (id, tenant_id, actor_type, actor_id, action, entity,
                          entity_id, after, created_at)
  values (p_audit_id, p_tenant_id, 'user', p_user_id, 'tenant.created', 'Tenant',
          p_tenant_id, jsonb_build_object('company', p_company, 'consent', true), now());

  return p_tenant_id;
end $$;

alter function app_login_lookup(text) owner to lavo_auth;
alter function app_quote_tenant_by_token(text) owner to lavo_auth;
alter function app_signup(text,text,text,text,text,text,text,text,text,text) owner to lavo_auth;
```

Depois de cada criação: `revoke all ... from public; grant execute ... to lavo_app`.

**Função nova só entra com:** dono `lavo_auth`, `search_path` fixo, sem SQL dinâmico, retorno mínimo, `EXECUTE` restrito e um teste negativo com dois tenants. Se precisar de tenant do chamador, use a GUC — nunca um argumento.

### 3.5 Queries “fora do escopo” e vazamentos que a RLS não cobre

| Caminho | Risco | Controle |
|---------|-------|----------|
| Job/cron/script | Roda sem GUC e acha que “não há dados”; ou roda com um tenant fixo e escreve no lugar errado | Iterar tenants e abrir uma transação por tenant; nunca `SELECT` global com `lavo_app` |
| Suporte/admin | `postgres`/`lavo_auth` leem tudo | Acesso nominal, auditado, fora do produto; não criar tela de suporte no MVP |
| Supabase Studio/MCP | `postgres` ignora RLS | Restringir quem tem o token; tratar como insider |
| PostgREST/anon key | Default grants do Supabase em `public` | `REVOKE ALL` + `ALTER DEFAULT PRIVILEGES`; bucket privado |
| Backups (`pg_dump`) | Contêm todos os tenants | Criptografar, acesso restrito, mesmo prazo de descarte |
| Pooler | `SET` de sessão vaza tenant entre clientes | Só `SET LOCAL`; `RESET` defensivo |
| Função definer | Vira leitura global | §3.4 |
| `dbCache` global | Snapshot de A servido a B | **A-00**: remover antes do cutover |
| `localStorage`/client | Metadados de foto e PII serializados | `SessionUser` mínimo; nunca enviar `User` inteiro |
| Storage | Chave de A acessível por B | Path por tenant + checagem na rota + URL assinada curta |

**A RLS não protege contra FK.** A checagem de FK não aplica RLS. Por isso a FK composta `(parent_id, tenant_id)` em todas as relações (§3.6): um bug que tente gravar filho de A apontando para pai de B falha com `23503`, mesmo antes da policy.

### 3.6 FKs compostas (fecha M-05)

```sql
-- Pais ganham a chave composta que a FK exige.
alter table customers add constraint customers_id_tenant_key unique (id, tenant_id);
alter table quotes    add constraint quotes_id_tenant_key    unique (id, tenant_id);
-- ... repetir para users, sites, equipment, work_orders, contracts, appointments,
--     subscriptions, stock_items, service_catalog.

-- Filhas usam a composta.
alter table work_orders
  add constraint work_orders_customer_tenant_fkey
  foreign key (customer_id, tenant_id) references customers (id, tenant_id);

alter table quote_items
  add constraint quote_items_quote_tenant_fkey
  foreign key (quote_id, tenant_id) references quotes (id, tenant_id);
```

Regras:

- Toda FK de negócio é composta por `(id_do_pai, tenant_id)`. `tenant_id` também tem FK simples para `tenants(id)`.
- `ON DELETE` é `RESTRICT` para autoria/financeiro e `CASCADE` só para filhas owned (itens, vínculos). O app não usa DELETE.
- `MATCH SIMPLE` (default) permite `created_by NULL` em `work_orders` público.
- Custo: um índice único extra por pai; com 34 OS é irrelevante e paga em integridade.

---

## 4. Plano de migração

### 4.1 Estratégia expand → migrate → contract

| Fase | Duração | Leitura | Escrita | Objetivo |
|------|---------|---------|---------|----------|
| **E0 · Preparação** | 1 d | jsonb | jsonb | Backup, restore drill, branch/staging, roles, `0002` aplicada em staging |
| **E1 · Espelho** | 1 d | jsonb | jsonb + tabelas (savepoint) | Import + validação por checksum; app intocado |
| **S1 · Shadow** | 2–3 d | jsonb | jsonb + tabelas (não estrito) | Comparador roda a cada 15 min; divergência = 0 |
| **C1 · Cutover** | 15–30 min | **tabelas** | tabelas + espelho `lavo_state_tenant` | Janela de manutenção; smoke; flag `relational` |
| **C2 · Observação** | 7–30 d | tabelas | tabelas + espelho | p95, erros, RLS denials, comparador |
| **C3 · Contract** | posterior | tabelas | tabelas | Congelar/revogar `lavo_state`; remover mirror após 30 d |

### 4.2 SQL de referência

> **Esboço, não executável como está.** A ordem e os nomes importam; o DDL final sai do mapa de campos e passa por revisão de Base + Sentinela. Nada aqui foi rodado.

**Baseline e meta**

```sql
-- 0002_relacional.sql — aplicar só se a 0001 nunca foi aplicada.
-- Verificação: select to_regclass('public.customers'); -- deve ser NULL.
-- Se não for NULL, PARAR: há 0001 aplicada e o caminho é outro.

create extension if not exists pg_trgm;

create table lavo_meta (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz(3) not null default now()
);

insert into lavo_meta (key, value) values
  ('schema_version', '3'::jsonb),
  ('seeded_at', to_jsonb('2026-12-12T23:43:46.349Z'::text))
on conflict (key) do nothing;
```

**Tipos**

```sql
create type "Role" as enum ('owner','manager','attendant','technician');
create type customer_type as enum ('PF','PJ');
create type service_line as enum ('estofados','climatizacao');
create type service_category as enum (
  'lavagem','reforma','impermeabilizacao','outro',
  'diagnostico_ar','higienizacao_ar','manutencao_ar','reparo_ar',
  'recarga_gas','instalacao_ar'
);
create type quote_status as enum ('rascunho','enviado','aprovado','recusado','expirado');
create type work_order_status as enum (
  'orcada','aprovada','em_lavagem','em_reforma','em_manutencao',
  'pronta','entregue','cancelada'
);
create type work_order_stage as enum (
  'recebido','higienizacao','reforma','secagem','entrega',
  'diagnostico','execucao','teste'
);
create type photo_kind as enum ('antes','depois','detalhe');
create type payment_method as enum ('pix','cartao','dinheiro','boleto');
create type payment_status as enum ('pendente','pago','estornado');
create type appointment_type as enum ('coleta','servico','entrega','manutencao');
create type equipment_type as enum (
  'split_hi_wall','split_piso_teto','cassete','janela',
  'multi_split','portatil','outro'
);
create type equipment_status as enum ('ativo','manutencao','inativo');
create type maintenance_frequency as enum ('mensal','bimestral','trimestral','semestral','anual');
create type maintenance_contract_status as enum ('ativa','suspensa','encerrada');
create type maintenance_billing_mode as enum ('mensal','por_visita','anual');
create type maintenance_visit_status as enum ('prevista','agendada','concluida','atrasada','cancelada');
create type contract_invoice_status as enum ('aberta','paga','vencida');
create type plan_code as enum ('essencial','profissional','escala');
create type subscription_status as enum ('trial','ativa','inadimplente','cancelada');
create type billing_provider as enum ('asaas','stripe','manual');
create type invoice_status as enum ('paga','aberta','vencida');
create type stock_movement_type as enum ('entrada','saida','ajuste');
create type actor_type as enum ('user','system','public');
create type storage_provider as enum ('local','supabase','seed','missing');
```

**Tabelas centrais (recorte)**

```sql
create table tenants (
  id text primary key,
  name varchar(160) not null check (btrim(name) <> ''),
  document varchar(20) not null default '',
  phone varchar(20) not null,
  email varchar(160) not null,
  plan plan_code not null default 'essencial',
  logo_url text,
  segments service_line[] not null default '{estofados}',
  onboarding_completed boolean not null default true,
  technical_responsible_name varchar(120),
  technical_responsible_document varchar(60),
  art_number varchar(60),
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3)
);
create unique index tenants_document_unique
  on tenants (document) where document <> '';

create table users (
  id text primary key,
  tenant_id text not null references tenants (id),
  name varchar(120) not null,
  email varchar(160) not null,
  role "Role" not null default 'attendant',
  phone varchar(20),
  password_hash text not null,
  active boolean not null default true,
  session_version integer not null default 0,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  unique (id, tenant_id),
  check (email = lower(email))
);
create unique index users_email_unique on users (lower(email));

create table customers (
  id text primary key,
  tenant_id text not null references tenants (id),
  type customer_type not null default 'PF',
  name varchar(160) not null,
  document varchar(20),
  phone varchar(20) not null,
  email varchar(160),
  consent_granted boolean not null default false,
  consent_at timestamptz(3),
  consent_source varchar(80),
  origin varchar(80),
  notes text,
  address_cep varchar(9),
  address_street varchar(160),
  address_number varchar(20),
  address_complement varchar(80),
  address_district varchar(80),
  address_city varchar(80),
  address_state char(2),
  address_latitude double precision,
  address_longitude double precision,
  created_by text not null,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  unique (id, tenant_id),
  check (not consent_granted or consent_at is not null)
);
create unique index customers_document_unique
  on customers (tenant_id, document)
  where document is not null and document <> '';

create table quotes (
  id text primary key,
  tenant_id text not null references tenants (id),
  number integer not null,
  customer_id text not null,
  line service_line,
  site_id text,
  status quote_status not null default 'rascunho',
  discount_cents integer not null default 0 check (discount_cents >= 0),
  total_cents integer not null default 0 check (total_cents >= 0),
  valid_until timestamptz(3) not null,
  notes text,
  travel_origin_label varchar(160),
  travel_destination_label varchar(160),
  travel_distance_km numeric(10,2),
  travel_billable_km numeric(10,2),
  travel_rate_cents_per_km integer,
  travel_total_cents integer,
  travel_round_trip boolean,
  public_token varchar(64) not null,
  sent_at timestamptz(3),
  approved_at timestamptz(3),
  created_by text not null,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  unique (id, tenant_id),
  unique (tenant_id, number),
  unique (public_token),
  check (
    (travel_total_cents is null and travel_origin_label is null
     and travel_destination_label is null and travel_distance_km is null
     and travel_billable_km is null and travel_rate_cents_per_km is null
     and travel_round_trip is null)
    or (travel_total_cents is not null and travel_origin_label is not null
     and travel_destination_label is not null and travel_distance_km is not null
     and travel_billable_km is not null and travel_rate_cents_per_km is not null
     and travel_round_trip is not null)
  )
);

create table work_orders (
  id text primary key,
  tenant_id text not null references tenants (id),
  number integer not null,
  customer_id text not null,
  quote_id text,
  line service_line,
  site_id text,
  contract_id text,
  status work_order_status not null default 'orcada',
  deadline timestamptz(3) not null,
  scheduled_at timestamptz(3),
  total_cents integer not null default 0 check (total_cents >= 0),
  notes text,
  internal_notes text,
  assignee_id text,
  delivered_at timestamptz(3),
  canceled_at timestamptz(3),
  cancel_reason varchar(280),
  created_by text,
  created_via varchar(16) not null default 'user',
  address_cep varchar(9),
  address_street varchar(160),
  address_number varchar(20),
  address_complement varchar(80),
  address_district varchar(80),
  address_city varchar(80),
  address_state char(2),
  address_latitude double precision,
  address_longitude double precision,
  travel_origin_label varchar(160),
  travel_destination_label varchar(160),
  travel_distance_km numeric(10,2),
  travel_billable_km numeric(10,2),
  travel_rate_cents_per_km integer,
  travel_total_cents integer,
  travel_round_trip boolean,
  -- mesma CHECK tudo-ou-nada de travel do orçamento
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  unique (id, tenant_id),
  unique (tenant_id, number),
  check (created_via in ('user','public','system')),
  check (created_via <> 'user' or created_by is not null),
  check (status <> 'entregue' or delivered_at is not null),
  check (status <> 'cancelada' or (canceled_at is not null and cancel_reason is not null and char_length(btrim(cancel_reason)) >= 4))
);

create table photos (
  id text primary key,
  tenant_id text not null references tenants (id),
  work_order_id text,
  quote_id text,
  equipment_id text,
  kind photo_kind not null,
  key varchar(320) not null unique,
  content_type varchar(80) not null,
  size integer not null check (size >= 0),
  storage_provider storage_provider not null default 'local',
  checksum char(64),
  created_by text not null,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  unique (id, tenant_id),
  check (num_nonnulls(work_order_id, quote_id, equipment_id) = 1)
);

create table audit_logs (
  id text primary key,
  tenant_id text not null references tenants (id),
  actor_type actor_type not null default 'user',
  actor_id text,
  action varchar(80) not null,
  entity varchar(40) not null,
  entity_id varchar(64) not null,
  before jsonb,
  after jsonb,
  created_at timestamptz(3) not null default now(),
  check (actor_type <> 'user' or actor_id is not null)
);
```

As demais tabelas seguem o inventário da §1.2 e o mapa da §1.3. O DDL final deve ser gerado a partir de uma lista única (tabela → colunas → constraints) para não divergir do `schema.prisma`.

**FKs compostas, depois de todas as tabelas criadas**

```sql
alter table customers add constraint customers_tenant_fkey
  foreign key (tenant_id) references tenants (id);
alter table customers add constraint customers_created_by_fkey
  foreign key (created_by, tenant_id) references users (id, tenant_id);
alter table quotes add constraint quotes_customer_fkey
  foreign key (customer_id, tenant_id) references customers (id, tenant_id);
alter table quotes add constraint quotes_site_fkey
  foreign key (site_id, tenant_id) references sites (id, tenant_id);
alter table work_orders add constraint work_orders_customer_fkey
  foreign key (customer_id, tenant_id) references customers (id, tenant_id);
alter table work_orders add constraint work_orders_quote_fkey
  foreign key (quote_id, tenant_id) references quotes (id, tenant_id);
alter table photos add constraint photos_work_order_fkey
  foreign key (work_order_id, tenant_id) references work_orders (id, tenant_id);
-- Repetir para todas as relações do inventário. Sem exceção.
```

**Snapshot por tenant (1 round trip)**

```sql
create or replace function app_tenant_snapshot()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  with t as (
    select * from tenants where id = public.app_current_tenant()
  )
  select jsonb_build_object(
    'version', coalesce((select value::int from lavo_meta where key = 'schema_version'), 3),
    'seededAt', coalesce((select value #>> '{}' from lavo_meta where key = 'seeded_at'), ''),
    'tenants', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'document', t.document, 'phone', t.phone,
        'email', t.email, 'plan', t.plan, 'logoUrl', t.logo_url,
        'segments', t.segments, 'onboardingCompleted', t.onboarding_completed,
        'technicalResponsibleName', t.technical_responsible_name,
        'technicalResponsibleDocument', t.technical_responsible_document,
        'artNumber', t.art_number,
        'createdAt', to_char(t.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      )) from t), '[]'::jsonb),
    'customers', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'tenantId', c.tenant_id, 'type', c.type, 'name', c.name,
        'document', c.document, 'phone', c.phone, 'email', c.email,
        'address', case when c.address_cep is null then null else jsonb_build_object(
          'cep', c.address_cep, 'street', c.address_street, 'number', c.address_number,
          'complement', c.address_complement, 'district', c.address_district,
          'city', c.address_city, 'state', c.address_state,
          'latitude', c.address_latitude, 'longitude', c.address_longitude
        ) end,
        'consent', jsonb_build_object('granted', c.consent_granted,
          'at', to_char(c.consent_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'source', c.consent_source),
        'origin', c.origin, 'notes', c.notes,
        'createdAt', to_char(c.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'updatedAt', to_char(c.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'createdBy', c.created_by
      ) order by c.created_at, c.id) from customers c
      where c.tenant_id = public.app_current_tenant() and c.deleted_at is null), '[]'::jsonb)
    -- ... uma chave por coleção do DatabaseShape, sempre com o filtro de tenant
  )
$$;
```

Regras do snapshot:

- **Sem argumento de tenant.** O tenant vem da GUC; um chamador não consegue pedir outro.
- `SECURITY INVOKER`: a RLS se aplica a cada subquery.
- Filtrar `deleted_at IS NULL` em toda coleção que tem soft delete.
- Ordenar arrays (`created_at, id`; itens por `position, id`; histórico por `created_at, id`) para o contrato ser determinístico.
- Datas com `to_char(..., '...MS"Z"')` para bater com `toISOString()`.
- `NUMERIC` vira número JSON; o parser do `pg` já entrega objeto.
- O app valida `jsonb_array_length(tenants) = 1`; zero significa GUC errada/tenant inexistente → erro, não lista vazia.

**Leitura no app**

```text
readTenantSnapshot(tenantId):
  withTenant(tenantId, client =>
    client.query('select app_tenant_snapshot() as data')
  ) -> data
```

Uma ida ao banco (~188 ms de RTT) + parse. O snapshot de um tenant tem dezenas de KB, não os 47 KB globais.

**Escrita por diff (contrato, não implementação)**

```text
mutateTenant(tenantId, mutator):
  before = structuredClone(snapshot)
  result = mutator(snapshot)
  diff = computeDiff(before, snapshot)          // por coleção, chave id ou composta
  withTenant(tenantId, client => {
    if (diff.length === 0) return result
    for (table of diff.orderByDependency)
      applyUpsertsOrSoftDeletes(client, table, diff[table])
  })
  return result
```

Regras do diff:

- Comparar por `id` (ou `(contractId, equipmentId)` no vínculo). `JSON.stringify` por linha é suficiente no volume atual.
- Linha nova → INSERT. Linha existente diferente → UPDATE (inclui `deleted_at`).
- Linha que sumiu do array → `UPDATE ... SET deleted_at = now()` (nunca DELETE).
- `quote_items`/`work_order_items` que sumiram → soft delete; o snapshot filtra. Não hard delete: o trigger de imutabilidade bloquearia o cascade do histórico.
- `work_order_stage_history`, `audit_logs`, `stock_movements` → só INSERT de ids novos; nunca UPDATE/DELETE.
- `maintenance_contract_equipment` → INSERT do que falta; soft delete do que saiu (adicionar `deleted_at` à tabela; a PK composta continua).
- Ordem: pais antes de filhas no INSERT; filhas antes de pais no soft delete (não há FK que impeça soft delete, mas a ordem mantém o diff previsível).
- Um `SAVEPOINT` por tabela não é necessário no modo canônico; no modo shadow, o espelho inteiro roda em um savepoint (§4.6).

### 4.3 Ordem de carga

1. `tenants`
2. `users`
3. `customers`
4. `sites`
5. `equipment`
6. `service_catalog`
7. `maintenance_contracts`
8. `maintenance_contract_equipment`
9. `quotes`
10. `quote_items`
11. `work_orders`
12. `work_order_items`
13. `work_order_stage_history`
14. `subscriptions`
15. `subscription_invoices`
16. `photos`
17. `payments`
18. `appointments`
19. `maintenance_visits` (depende de `appointments`)
20. `contract_invoices`
21. `stock_items`
22. `stock_movements`
23. `expenses`
24. `audit_logs`
25. `lavo_state_tenant` (populado a partir do JSON, um por tenant)

Por tenant, em uma transação. `SET LOCAL app.tenant_id` antes das escritas, mesmo com o migrator tendo bypass: o import ensaia o mesmo caminho do runtime e pega policy errada.

### 4.4 Idempotência

O DDL é one-shot. O **import** é idempotente e pode rodar N vezes:

```sql
-- Mutável: atualiza só o que mudou.
insert into customers (id, tenant_id, name, /* ... */)
values ($1, $2, $3, /* ... */)
on conflict (id) do update set
  name = excluded.name,
  phone = excluded.phone,
  updated_at = excluded.updated_at
where (customers.name, customers.phone, customers.updated_at)
  is distinct from (excluded.name, excluded.phone, excluded.updated_at);

-- Append-only: nunca sobrescreve.
insert into audit_logs (id, tenant_id, actor_type, actor_id, action, entity, entity_id, before, after, created_at)
values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
on conflict (id) do nothing;

-- Vínculo com PK composta.
insert into maintenance_contract_equipment (contract_id, equipment_id, tenant_id, created_at)
values ($1, $2, $3, $4)
on conflict (contract_id, equipment_id) do nothing;
```

IDs gerados no import para entidades sem id no domínio:

- `work_order_stage_history.id = 'sth_' || md5(item_id || ':' || position || ':' || at)`. Estável entre execuções.
- `maintenance_contract_equipment` não tem id; PK composta.
- `subscription_invoices.id` já existe no JSON (`invoices[].id`), mas pode colidir entre assinaturas; prefixar `'subinv_' || subscription_id || ':' || id` e guardar o id original em uma coluna `legacy_id`? **Não**: o domínio expõe `invoices[].id` na UI. Melhor manter o valor original e validar unicidade global antes. Se houver colisão, falhar e pedir decisão. (O backup atual tem 3 faturas, sendo 1 com valor zero; não há colisão de id.)

Cada execução grava em `lavo_migration_runs`:

```sql
insert into lavo_migration_runs (id, started_at, finished_at, source_sha256, counts, status, notes)
values ($1, now(), now(), $2, $3::jsonb, 'ok', $4);
```

`source_sha256` = SHA-256 do JSON de `lavo_state/main` lido no início. Se o hash mudar entre execuções, o import recusa: houve escrita concorrente; congele e repita.

### 4.5 Validação

**Camada 1 — contagem por tabela/tenant**

```sql
select 'customers' as tabela, tenant_id, count(*) from customers group by tenant_id
union all
select 'work_orders', tenant_id, count(*) from work_orders group by tenant_id
union all
select 'photos', tenant_id, count(*) from photos group by tenant_id;
-- comparar com o JSON (22/34/10 no snapshot de 13/12)
```

**Camada 2 — soma de dinheiro**

```sql
select tenant_id, sum(amount_cents) from payments group by tenant_id;
select tenant_id, sum(amount_cents) from contract_invoices group by tenant_id;
select tenant_id, sum(amount_cents) from expenses group by tenant_id;
```

**Camada 3 — equivalência de snapshot (a que vale)**

Para cada tenant:

```text
source = canonicalTenantSlice(json, tenantId)   // filtra deleted, ordena, normaliza null/undefined
db     = canonicalSnapshot(await app_tenant_snapshot(tenantId))
assert sha256(source) === sha256(db)
```

- 34 OS e 14 orçamentos cabem em comparação integral, campo a campo. Não é amostragem.
- Divergência → o script mostra o caminho (`workOrders[3].items[0].services[1]`) e aborta sem commit.
- O canonicalizador é o mesmo dos testes; se ele “consertar” demais, o teste perde valor. Revisão obrigatória.

**Camada 4 — invariantes**

```sql
-- Deve retornar 0.
select q.id from quotes q
join (select quote_id, sum(quantity * unit_price_cents) s from quote_items
      where deleted_at is null group by quote_id) i on i.quote_id = q.id
where q.deleted_at is null and q.total_cents <> i.s - q.discount_cents;

select o.id from work_orders o
where not exists (select 1 from work_order_items i
                  where i.work_order_id = o.id and i.deleted_at is null);

select id from stock_items where balance < 0;
select id from customers where consent_granted and consent_at is null;
select id from work_orders where status = 'entregue' and delivered_at is null;
select id from photos where num_nonnulls(work_order_id, quote_id, equipment_id) <> 1;

-- Vínculo cruzado (deve retornar 0; a FK composta já impede).
select i.id from quote_items i join quotes q on q.id = i.quote_id
where i.tenant_id <> q.tenant_id;
```

**Camada 5 — catálogo**

```sql
-- Toda tabela de negócio precisa de RLS + FORCE + policy.
select c.relname, c.relrowsecurity, c.relforcerowsecurity,
       (select count(*) from pg_policies p where p.tablename = c.relname) as policies
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
  and c.relname not in ('lavo_meta','lavo_migration_runs','lavo_state');
-- esperado: relrowsecurity=true, relforcerowsecurity=true,
-- policies=4 nas tabelas com tenant_id; 3 em tenants; 0 em lavo_meta

-- Grants indevidos.
select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon','authenticated');
-- esperado: 0 linhas
```

### 4.6 Espelho e feature flags

**Modo shadow (`postgres` + `LAVO_RELATIONAL_SHADOW=1`)**

1. O store atual lê e escreve `lavo_state/main` como hoje.
2. Na mesma transação, depois do UPDATE do jsonb, aplica o diff nas tabelas dentro de um `SAVEPOINT`.
3. Em erro: `ROLLBACK TO SAVEPOINT`, registra `console.error` com contagem (sem PII), marca a execução como `shadow_error` e deixa o jsonb commitar. Em `LAVO_RELATIONAL_STRICT=1` (staging/CI), o erro derruba a transação — é assim que o bug aparece antes da produção.
4. Um comparador offline lê o jsonb, monta o slice de cada tenant e compara com `app_tenant_snapshot`. Divergência > 0 por dois ciclos seguidos bloqueia o cutover.

**Modo canônico (`relational`)**

1. Lê `app_tenant_snapshot`.
2. Escreve o diff nas tabelas.
3. Na mesma transação, faz upsert do espelho:

```sql
insert into lavo_state_tenant (tenant_id, data, updated_at)
values ($1, $2, now())
on conflict (tenant_id) do update
set data = excluded.data, updated_at = now();
```

`$2` é o snapshot **completo** (inclui linhas soft-deleted), montado em memória a partir do `after` do mutator — não do `app_tenant_snapshot`, que filtra deletados.

4. Commit. Se qualquer passo falhar, nada é gravado.

**Call sites que precisam mudar (lista mínima):**

| Arquivo | Hoje | Depois |
|---------|------|--------|
| `server/data/queries.ts` | `withDb(fn)` e `dbCache` global | `withDb(tenantId, fn)`; `build*` recebem o snapshot; sem cache de módulo (A-00) |
| `server/auth/session.ts:85-96` | `readDb()` e procura usuário | `readDbForTenant(session.tenantId)` ou `SELECT` pontual por id |
| `server/actions/auth.ts:155-209` | `readDb()` global para checar e-mail; `mutateDb` para criar tenant | `app_signup` (definer); tratar `23505` como “e-mail já existe”; sem leitura global |
| `server/actions/quotes.ts:486-507` | `readDb()`/`mutateDb` globais no link público | resolver tenant por `app_quote_tenant_by_token` e usar `readDbForTenant`/`mutateDbForTenant` |
| `server/data/queries.ts:271-280` | `getQuoteByToken` varre todos os tenants | resolver o tenant pelo token e ler o snapshot dele |
| `server/db/store.ts:134-158` | DDL `create table if not exists` | verificar `to_regclass`; DDL só no migrator |
| `scripts/db-check.mjs` | DDL idempotente | somente leitura |

**Flags**

| Flag | Valores | Default | Função |
|------|---------|---------|--------|
| `LAVO_DB_PROVIDER` | `file`, `postgres`, `relational` | `file` em test, `postgres` em prod | `postgres` = jsonb legado; `relational` = tabelas |
| `LAVO_RELATIONAL_SHADOW` | `0/1` | `0` | Em `postgres`, espelha escrita nas tabelas |
| `LAVO_RELATIONAL_STRICT` | `0/1` | `1` em staging/CI, `0` em prod | Falha do espelho derruba a transação |
| `LAVO_STORAGE_PROVIDER` | `local`, `supabase` | `local` | Upload/leitura de foto |
| `LAVO_REQUIRE_RLS_ROLE` | `0/1` | `1` em prod | Exige `lavo_app` sem bypass |
| `LAVO_ALLOW_E2E_DB` | `0/1` | `0` | Impede E2E contra o projeto publicado |

**Mudança necessária em `store.ts`:** hoje `PROVIDER` força `file` quando `NODE_ENV === "test"` (`store.ts:18-21`). Para testar `relational` de verdade, a condição precisa aceitar `LAVO_DB_PROVIDER=relational` com um `LAVO_TEST_DB=1` explícito. Sem isso, a suíte de RLS nunca roda no CI.

**Mudança necessária no rollback:** `ensurePostgresSchema` faz DDL (`create table if not exists`) na primeira conexão (`store.ts:134-158`). Depois que `lavo_app` perder `CREATE`, esse caminho quebra. Trocar por verificação (`select to_regclass('public.lavo_state')`) antes do cutover. O `scripts/db-check.mjs` também faz `CREATE TABLE IF NOT EXISTS` (`BANCO-DADOS.md:50`) e precisa virar somente leitura.

### 4.7 Runbook de cutover

| # | Passo | Responsável | Evidência |
|---|-------|-------------|-----------|
| 1 | Avisar janela de 30 min; ativar modo manutenção para escrita | Piloto | Página/flag |
| 2 | Confirmar `lavo_state` congelado (sem writes, hash estável) | Base | `updated_at` + SHA-256 |
| 3 | Rodar import final idempotente | Base | `lavo_migration_runs.status='ok'` |
| 4 | Rodar validação §4.5 (5 camadas) | Base + Veritas | Relatório com 0 divergências |
| 5 | Popular `lavo_state_tenant` para **todos os tenants presentes no banco** | Base | N linhas = N tenants |
| 6 | Deploy com `LAVO_DB_PROVIDER=relational` | Piloto | Deploy ID |
| 7 | Smoke: login, dashboard, lista/detalhe de OS, orçamento, link público, upload de foto | Veritas | Checklist + screenshots |
| 8 | Teste A/B: usuário de A abre id de B → 404 | Veritas | Evidência |
| 9 | Desativar manutenção | Piloto | — |
| 10 | Monitorar 2 h: 5xx, p95, pooler, `shadow_error`, RLS denials | Piloto | Dashboard |
| 11 | Comparador de espelho a cada 15 min por 7 dias | Piloto | 0 divergências |

**Janela:** 15–30 min de escrita bloqueada. Leitura pode continuar no jsonb até o passo 6.

---

## 5. Rollback

**O que preservar, sempre:**

| Artefato | Onde | Retenção |
|----------|------|----------|
| `lavo_state/main` original | Banco + backup local/seguro | 30 dias após o cutover |
| Snapshot JSON pré-cutover | Arquivo com SHA-256 em evidência | 90 dias |
| `lavo_state_tenant` | Banco | 30 dias após o cutover |
| `0002_relacional.sql` + hash | Repo + `lavo_migration_runs` | permanente |
| Logs de import/validação (sem PII) | `EVIDENCIAS/` | 90 dias |
| Objetos de storage originais | Cópia antes da migração | até validação |

**Como voltar o provider:**

1. **Congelar escrita** (modo manutenção). Sem isso, o rollback perde o que entrar entre a leitura e a troca.
2. Rodar `npm run db:rollback -- --file <snapshot.json.enc>` (dry-run) e depois com `--apply` (`scripts/rollback-relational.mjs`):
   - lê todos os `lavo_state_tenant`;
   - monta o documento global `DatabaseShape` (merge por tenant);
   - confere contagens e SHA-256 contra o snapshot conhecido (`--file`; divergência aborta salvo `--allow-divergence`);
   - grava `lavo_state/main`, desliga RLS/FORCE em `lavo_state` e devolve SELECT/INSERT/UPDATE ao `lavo_app` (anon/authenticated sem grant), tudo em uma transação com verificação pós-escrita antes do commit.
3. Deploy com `LAVO_DB_PROVIDER=postgres` (jsonb). O código antigo lê `lavo_state/main` como `lavo_app`.
4. Smoke: login, dashboard, OS, link público.
5. Desativar manutenção.
6. **Não dropar as tabelas.** Elas ficam para forense e para uma segunda tentativa. Revogar escrita do app nelas, se necessário.

**Critérios de abortar (antes do cutover):**

- Qualquer divergência de checksum em dois ciclos do comparador.
- `shadow_error` > 0 em produção por 24 h.
- p95 de leitura > 1,5 s ou erro de pooler > 0,1%.
- Restore drill falhou.
- Teste A/B encontrou leitura cruzada.

**Critérios de rollback (depois do cutover):**

- Qualquer leitura cruzada entre tenants (P1).
- Divergência de espelho em um tenant (P1).
- Login/signup quebrado (P1).
- Taxa de erro de mutação > 1% por 10 min ou p95 > 2 s (P2).
- Esgotamento do pooler (P1).

**Custo de reversão:** baixo durante 30 dias (espelho quente). Depois do contrato, alto — o `lavo_state` congelado vira histórico, não fonte.

---

## 6. Storage

### 6.1 Desenho

| Item | Decisão |
|------|---------|
| Bucket | `lavo-photos`, **privado**, mesma região do banco |
| Limite | 8 MB por objeto (`file_size_limit = 8388608`) |
| Tipos | `image/jpeg`, `image/png`, `image/webp` |
| Caminho | `<tenant_id>/<entidade>/<entidade_id>/<photo_id>.<ext>`; entidade ∈ `work-orders`, `quotes`, `equipment`; seed usa `<tenant_id>/seed/<photo_id>.<ext>` |
| Metadados | `photos.key`, `content_type`, `size`, `storage_provider`, `checksum` |
| Leitura | `GET /api/fotos/[id]` valida sessão + tenant + linha e **redireciona 302** para URL assinada de **120 s** |
| Escrita | Server-side, após magic bytes + remoção de EXIF; nunca upload direto do browser no MVP |
| Chave | `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` **server-only**; nunca `NEXT_PUBLIC_` |
| Cliente | `fetch` para 3 endpoints (upload, sign, delete); sem nova dependência |
| Cache | Redirect `private, no-store`; URL assinada curta; `Referrer-Policy: no-referrer` |
| Retenção | 30 dias após soft delete: apagar objeto, marcar `storage_provider='missing'` e `deleted_at`; se o delete falhar, manter a linha e reenfileirar |

**Por que 302 e não proxy:** o proxy mantém os headers atuais, mas coloca a banda da foto no servidor Next (egress + função). O 302 entrega a URL assinada ao usuário já autorizado e deixa o Storage servir. A URL expira em 120 s e não é indexável. Para o MVP, é o melhor custo/benefício. Se o dono preferir esconder a URL, o proxy é a alternativa — decisão registrada em §8.3.

**Por que não usar RLS de `storage.objects` com `auth.jwt()`:** o app não usa Supabase Auth; o JWT é próprio. Criar uma policy baseada em claim que não existe seria teatro. O acesso é server-side com `service_role`; o bucket é privado e não tem policy para `anon`/`authenticated`.

### 6.2 Bucket e políticas

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lavo-photos', 'lavo-photos', false, 8388608,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Nenhuma policy para anon/authenticated neste bucket.
-- O servidor usa service_role; o browser nunca fala com o Storage diretamente.
```

### 6.3 Fluxo de upload

```text
1. Sessão + can("orders:write") + OS do tenant.
2. FormData file; file.size <= 8 MB.
3. Content-Type na allowlist; magic bytes conferem; EXIF/XMP removido (código atual).
4. photoId = "pho_" + randomUUID(); key = `${tenant}/work-orders/${orderId}/${photoId}.${ext}`.
5. PUT /storage/v1/object/lavo-photos/{key} (service role, x-upsert: false).
6. INSERT photos (... storage_provider='supabase', checksum=sha256(bytes)).
7. Audit "photo.uploaded".
8. Se o INSERT falhar: DELETE do objeto; se o DELETE falhar, registrar órfão para o job.
```

Limites que continuam valendo: 8 MB, 3 tipos, EXIF removido, id limitado, 404 para outro tenant. O que muda: durabilidade e leitura por URL assinada.

### 6.4 Migração das fotos existentes e fallback `seed/`

**Fato:** as 10 fotos do backup são metadados de seed (`key='seed/...'`, `size=0`), não há objeto no bucket e não há arquivo em `storage/uploads` (diretório ausente). Hoje a rota devolve 404 porque `isUploadKeyForTenant` exige o primeiro segmento igual ao tenant (`server/storage/local.ts:100-111`).

Plano:

1. Para cada linha de `photos`:
   - se houver arquivo local em `LAVO_UPLOAD_DIR`/`storage/uploads`, subir para `<tenant>/<entidade>/<id>/<photo_id>.<ext>`, conferir SHA-256, atualizar `key`, `storage_provider='supabase'`, `size`, `checksum`;
   - se `key` começar com `seed/`, marcar `storage_provider='seed'` e **não** tentar subir (não existe arquivo);
   - se esperava arquivo e não achou, marcar `storage_provider='missing'` e registrar.
2. **Fallback `seed/`:** a rota devolve um placeholder estático de `/public` com `X-Lavo-Placeholder: 1` e `Cache-Control: private, max-age=60`, ou 404 com estado vazio na UI. Recomendação: gerar 10 imagens demo reais no bucket (`<tenant>/seed/<photo_id>.jpg`) **se o dono quiser demo completo**; caso contrário, apagar as 10 linhas e deixar a UI mostrar “sem fotos”. Não fingir que um placeholder é a foto do cliente.
3. Para uploads reais perdidos em `/tmp`, não há o que migrar: marcar `missing` e comunicar. A Base já registrou que o storage atual é efêmero.
4. A rota passa a decidir por `storage_provider`, não por adivinhação na chave. `isUploadKeyForTenant` é atualizado para 3–5 segmentos, com allowlist de entidade e regex por segmento.

### 6.5 Custo e limites

| Item | Valor | Observação |
|------|-------|------------|
| Storage Free | 1 GB | 8 MB × 125 fotos = 1 GB; aperta rápido |
| Storage Pro | 100 GB | mínimo confortável para operação real |
| Egress | 250 GB/mês no Pro | URL assinada transfere do Storage, não do Next |
| Estimativa | 100 fotos/dia × 1 MB × 30 = 3 GB/mês | dentro do Pro |
| Custo incremental | ~US$ 25–45/mês (Pro + storage) | **estimativa**; confirmar a tabela vigente no dia |

---

## 7. Testes

### 7.1 Isolamento no banco (obrigatório, roda como `lavo_app`)

| Cenário | Esperado |
|---------|----------|
| Sem `app.tenant_id` | `count(*) = 0` em **todas** as 24 tabelas, sem erro |
| Tenant A lê | `count(distinct tenant_id) = 1` por tabela |
| A insere com `tenant_id = B` | `new row violates row-level security policy` |
| A atualiza linha de B por id | 0 linhas afetadas |
| A deleta linha de B | 0 linhas (grant nega antes da policy) |
| `UPDATE audit_logs` / `DELETE` como app | erro `append-only` ou grant negado |
| `app_tenant_snapshot()` sem GUC | arrays vazios; app lança erro |
| `app_tenant_snapshot()` com GUC de A | snapshot só de A; SHA-256 igual ao slice |
| `app_login_lookup` | devolve 1 linha para e-mail existente; 0 para inexistente; não vaza outro tenant |
| `app_quote_tenant_by_token` | devolve o tenant do token; token inválido → 0 |
| Catálogo | toda tabela de negócio com RLS+FORCE e policies por comando (4 nas que têm `tenant_id`, 3 em `tenants`); 0 grants a `anon`/`authenticated` |

Rodar contra um Postgres descartável (Docker ou branch Supabase), **nunca** contra o projeto publicado. O teste deve falhar se `DATABASE_URL` contiver o ref de produção.

### 7.2 Isolamento na aplicação

| Teste | Esperado |
|-------|----------|
| A abre `/ordens/{idB}` | 404 (não 403) |
| A abre `/clientes/{idB}` | 404 |
| A abre `/api/fotos/{idB}` | 404 |
| A envia formulário com `tenantId=B` | ignorado; grava em A |
| Técnico de A em OS de B | 404; em OS não atribuída, conforme decisão de produto (A-02) |
| Duas requisições concorrentes A/B | nenhum snapshot compartilhado (teste do A-00) |

### 7.3 Consultas sem `tenant_id`

- Script de análise estática: falhar se `readDb()` ou `mutateDb(` aparecerem em `server/**` no modo relacional. A lista de exceções é explícita: `auth` (função definer), `getQuoteByToken` (resolve o tenant antes), `seed`/`reset` (teste).
- Teste de integração que importa cada módulo e verifica que `readDbForTenant` exige tenant não vazio.
- Revisão manual das 30 consultas de `queries.ts` com uma tabela “tenant vem de onde?”.

### 7.4 Carga leve

| Cenário | Meta |
|---------|------|
| 10 criações concorrentes de OS no mesmo tenant | 10 números únicos, 0 deadlock, 0 lost update |
| 50 leituras/s por 5 min (dashboard + lista) | p95 ≤ 800 ms; erro < 0,1% |
| 10 mutações/s por 1 min | p95 ≤ 1,2 s; pool < 3 conexões/instância |
| Pooler | 0 `EMAXCONNSESSION`; porta 6543 |
| Snapshot | payload ≤ 100 KB no maior tenant; parse ≤ 20 ms |

Metas calibradas com o RTT medido de 188 ms (`BANCO-DADOS.md:67`). Se o p95 estourar, a primeira alavanca é **região** (ver §8.2), não micro-otimização.

### 7.5 Backup e restauração

| Teste | Critério |
|-------|----------|
| Dump diário | arquivo íntegro, criptografado, fora do projeto |
| Restore em branch | contagens e checksums iguais ao snapshot |
| RPO | ≤ 24 h no dump; ≤ 15 min só com PITR (Pro) |
| RTO | ≤ 1 h, cronometrado |
| Restore drill | trimestral, com registro |

**Bloqueio:** o plano Free não tem backup automático/PITR (`BANCO-DADOS.md:29,289-307`). Sem upgrade ou dump próprio, o critério de aceite “backup diário automático e restauração testada” **não é atendido**.

### 7.6 Storage

| Teste | Esperado |
|-------|----------|
| Upload 8 MB | aceito |
| Upload 8 MB + 1 byte | recusado antes de ler |
| `image/gif` renomeado para `.jpg` | recusado por magic bytes |
| JPEG com GPS EXIF | objeto sem EXIF; checksum do sanitizado |
| URL assinada após 120 s | 400/403 |
| A tenta ler chave de B | 404 na rota; URL direta sem assinatura → 403 |
| Redeploy | foto continua acessível |
| `seed/` | placeholder ou 404 amigável, nunca 500 |

### 7.7 Rollback

- Ensaio em staging: cutover → 20 mutações → rollback → conferir que as 20 estão no jsonb.
- Ensaio de falha: derrubar o espelho no meio; garantir `ROLLBACK` total e erro claro.
- Ensaio de restore do dump antes do cutover.

---

## 8. Riscos, suposições, perguntas, estimativa e aceite

### 8.1 Riscos

| # | Risco | Prob. | Impacto | Mitigação | Dono |
|---|-------|-------|---------|-----------|------|
| R1 | Bug no diff-writer grava estado parcial ou perde linha | Média | **Crítico** | Espelho transacional + validação por snapshot + testes golden + staging estrito | Base/Forge |
| R2 | RLS decorativa: app conecta como owner/bypass ou grants vazam | Média | **Crítico** | Guarda de boot (§2.4) + catálogo (§7.1) + `FORCE` + revokes | Base/Sentinela |
| R3 | `dbCache` global serve snapshot de A para B | **Alta se não corrigir** | **Crítico** | A-00 antes do cutover + teste concorrente | Forge |
| R4 | Latência/pooler: 188 ms de RTT + limite de 15 sessões | Alta | Alto | Porta 6543, `max` 2–3, 1 RT de leitura, cache por requisição, região | Piloto/Atlas |
| R5 | Sem backup no plano Free | Certa | **Crítico** | Pro/PITR ou dump diário + restore drill | Dono |
| R6 | Credenciais demo e 9 tenants de teste migrados | Certa | Alto | Exportar/quarentenar T3–T11; forçar troca de senha | Dono/Sentinela |
| R7 | Vazamento da `service_role` key | Baixa | **Crítico** | Server-only, rotação, sem log, sem `NEXT_PUBLIC` | Sentinela/Piloto |
| R8 | Função definer vira oráculo cross-tenant | Média | Alto | Contrato §3.4 + revisão + teste | Sentinela |
| R9 | Snapshot vira gargalo de manutenção (SQL grande) | Média | Médio | Teste de contrato por campo; migrar consultas quentes para SQL depois | Atlas/Forge |
| R10 | Divergência texto/UUID no `schema.prisma` | Certa | Baixo | Atualizar schema/docs na mesma entrega (D1) | Atlas |
| R11 | PII e retenção: audit copia nome/telefone | Alta | Médio | Reduzir PII no audit; job de expurgo; 2 anos | Sentinela/Base |
| R12 | E2E escreve no banco publicado | Alta | Alto | `LAVO_ALLOW_E2E_DB=0`, provider `file` no E2E, projeto de teste | Veritas/Piloto |
| R13 | Estoque “reconstruído” zera saldo | Média | Médio | Importar `balance` como está (§1.4) | Base |
| R14 | Fotos de seed fingem ser reais | Média | Baixo | `storage_provider='seed'` + UI honesta | Íris/Forge |

### 8.2 Suposições

| # | Suposição | Custo de errar |
|---|-----------|----------------|
| S1 | O admin do Supabase pode criar roles/functions/extensions | Sem `lavo_migrator`/`lavo_auth`, a RLS não separa runtime de DDL; plano B é `SET ROLE` a partir de `postgres` e funções donas de `postgres` (pior) |
| S2 | É possível congelar escrita por 15–30 min | Sem janela, o import final corre com escrita e o checksum nunca fecha |
| S3 | Nenhum integrador externo depende dos ids atuais | Se depender, texto preserva; UUID quebraria |
| S4 | O plano Supabase será Pro (backup/PITR) | Sem isso, RPO de 24 h e aceite de backup não fecha |
| S5 | O bucket pode ser criado na mesma região | Região diferente adiciona latência e egress |
| S6 | `lavo_app` não herda `postgres`/`service_role` | Herança anula `NOBYPASSRLS`; a guarda de boot pega |
| S7 | O volume atual (≤ 220 KB) cabe em import/validação integral | Se crescer 10×, a validação vira amostragem e o risco sobe |
| S8 | A região `us-west-2` é aceitável para o piloto | Se não, mover o projeto para `sa-east-1` antes do cutover (não depois) |

### 8.3 Perguntas para o dono (decisão, não descoberta)

1. **Tenants de teste:** posso exportar e remover T3–T11 (9 tenants, `document` vazio, senha demo) antes da migração? Sem isso, eles vão para produção.
2. **IDs:** aprova manter `TEXT` (D1) e atualizar `schema.prisma`/docs, em vez de converter para UUID?
3. **Backup:** aprova upgrade para Supabase Pro (ou dump diário próprio)? Sem isso, o critério “backup diário e restauração testada” não fecha.
4. **Senhas:** forçar troca de senha de todos os 15 usuários no cutover? Hoje 15/15 validam contra a senha demo (`BANCO-DADOS.md:28`).
5. **Fotos de seed:** gerar 10 imagens demo reais, apagar as linhas ou servir placeholder? (Recomendo apagar ou gerar; não fingir.)
6. **Leitura de foto:** 302 para URL assinada de 120 s (recomendado) ou proxy server-side?
7. **Janela:** qual data/horário para os 15–30 min de escrita bloqueada? Quem aprova o rollback?
8. **Região:** manter `us-west-2` (188 ms) ou mover para `sa-east-1` antes do cutover? Mover depois é uma segunda migração.
9. **Retenção:** confirma 30 dias após soft delete, 2 anos de auditoria e 5 anos de financeiro?
10. **Custo:** teto mensal para Pro + Storage (estimativa US$ 25–45/mês)?

### 8.4 Estimativa

| Etapa | Dias (1 dev) | Dependência |
|-------|--------------|-------------|
| Backup, restore drill, roles, staging | 1,0 | Dono (S4) |
| `0002`: tipos, tabelas, FKs compostas, índices, CHECKs | 2,5 | Base |
| Policies, funções definer, snapshot, grants | 1,5 | Sentinela |
| Store: `withTenant`, snapshot, diff-writer, flags | 3,5 | Forge/Base |
| A-00 + call sites + bootstrap (login/signup/token) | 2,0 | Forge |
| Import idempotente + validação 5 camadas | 2,0 | Base/Veritas |
| Storage (bucket, upload, leitura, migração/seed) | 1,5 | Forge/Piloto |
| Testes de isolamento, carga, rollback drill | 2,0 | Veritas/Piloto |
| **Total** | **~16** | **2–4 semanas de calendário** |

Não inclui: mover região, job de retenção LGPD, MFA/reset de senha, otimização de consultas para SQL. Todos são fases seguintes.

### 8.5 Checklist de aceite

- [ ] `0002` aplicada em staging e produção; `lavo_migrator` é dono; `lavo_app` não é owner nem bypass.
- [ ] Guarda de boot recusa superuser/bypass/role errado.
- [ ] 24 tabelas de negócio com RLS + FORCE e policies por comando (4 nas que têm `tenant_id`, 3 em `tenants`); 0 grants a `anon`/`authenticated`.
- [ ] Teste §7.1 verde em banco descartável, nunca no publicado.
- [ ] A-00 corrigido; teste concorrente A/B verde.
- [ ] Nenhuma chamada `readDb()`/`mutateDb(` em modo relacional fora das exceções documentadas.
- [ ] Snapshot SHA-256 igual ao slice do JSON para os 11 tenants (ou 2, se os testes forem removidos).
- [ ] Invariantes §4.5 com 0 violações.
- [ ] Smoke completo: login, dashboard, OS, orçamento, link público, foto.
- [ ] A/B: 404 em OS, cliente e foto de outro tenant.
- [ ] Carga: p95 ≤ 800 ms; 0 `EMAXCONNSESSION`; 10 OS concorrentes com números únicos.
- [ ] Backup diário + restore drill com RPO/RTO medidos.
- [ ] Rollback ensaiado; 20 mutações preservadas.
- [ ] Fotos: upload sobrevive a redeploy; URL expira; `seed/` tem estado honesto.
- [ ] `lavo_state` congelado, sem grant para o app, retenção de 30 dias definida.
- [ ] `schema.prisma`, `docs/DATA-MODEL.md` e `prisma/README.md` atualizados (IDs texto, `Expense`, travel, actor, storage).
- [ ] Riscos residuais declarados com dono e prazo.
- [ ] Parecer de Sentinela e Veritas anexado.

---

## 9. Anexo — decisões que viram ADR

| ADR | Título | Status |
|-----|--------|--------|
| ADR-015 | IDs de negócio permanecem `TEXT` | proposto |
| ADR-016 | Store transitório por snapshot + diff transacional | proposto |
| ADR-017 | `tenant_id` em toda filha + FK composta | proposto |
| ADR-018 | `actor_type` para ator público/sistema | proposto |
| ADR-019 | `lavo_state_tenant` como espelho de rollback | proposto |
| ADR-020 | Storage privado com URL assinada de 120 s | proposto |
| ADR-021 | `lavo_state` congelado e `0001` supersedida pela `0002` | proposto |

**Sinais de revisão:**

- p95 de leitura > 800 ms por 3 dias → mover região antes de otimizar código.
- Tenant com > 50 mil linhas em OS/itens → pushdown de consultas para SQL deixa de ser opcional.
- Necessidade de relatório por item de checklist → promover JSONB a tabela.
- Integrador externo exigir UUID → migração dedicada, com mapeamento e janela próprios.
- Volume de fotos > 50 GB ou egress > 200 GB/mês → revisar plano/bucket e miniaturas.
