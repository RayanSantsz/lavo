# Lavô — modelo de dados

**Versão:** 1.0 · 10/12/2026 · PostgreSQL 15+ · Prisma
**Fonte:** `prisma/schema.prisma` (modelo) + `prisma/migrations/0001_init/migration.sql` (DDL autoritativo)
**Domínio:** `domain/entities.ts`, `domain/work-order/status.ts`, `domain/plans.ts`, `domain/quote.ts`

> **Estado:** este é o modelo de **produção**. O runtime atual (demo) persiste em
> `.data/db.json` via `server/db/store.ts`. Enquanto a troca não acontece, este documento
> descreve o alvo — não o que está rodando.

---

## 1. Princípios

1. **Multi-tenant por coluna + RLS.** `tenant_id` em toda tabela de negócio; isolamento
   garantido pelo banco, não só pelo `WHERE` da aplicação.
2. **Constraint é documentação executável.** `NOT NULL`, `UNIQUE`, `CHECK`, `FK` e
   `EXCLUDE` cobrem as invariantes que o domínio já assume.
3. **Dinheiro em centavos (`INTEGER`)**, quantidade em `NUMERIC(12,3)`, tempo em
   `TIMESTAMPTZ(3)`.
4. **Soft delete.** Nenhuma linha de negócio é apagada fisicamente; `deleted_at` marca e
   a purga é um job com prazo.
5. **Append-only onde a história importa.** Auditoria, histórico de etapas e movimentos de
   estoque não aceitam `UPDATE`/`DELETE` (trigger).
6. **Um único vocabulário de status.** Os enums repetem os literais do domínio; não existe
   tabela de status paralela.

---

## 2. Diagrama de entidades

```mermaid
erDiagram
    tenants ||--o{ users : "tem"
    tenants ||--o| subscriptions : "assina"
    subscriptions ||--o{ subscription_invoices : "fatura"
    tenants ||--o{ customers : "atende"
    tenants ||--o{ addresses : "possui"
    customers ||--o{ addresses : "mora em"
    tenants ||--o{ service_catalog : "cataloga"

    customers ||--o{ quotes : "recebe"
    quotes ||--o{ quote_items : "contém"
    service_catalog ||--o{ quote_items : "origina"
    quotes ||--o{ work_orders : "converte em"

    customers ||--o{ work_orders : "tem"
    addresses ||--o{ work_orders : "usado por (snapshot)"
    work_orders ||--o{ work_order_items : "contém"
    work_order_items ||--o{ work_order_stage_history : "registra"
    work_orders ||--o{ photos : "documenta"
    quotes ||--o{ photos : "ilustra"
    work_orders ||--o{ payments : "cobra"
    work_orders ||--o{ appointments : "agenda"

    tenants ||--o{ stock_items : "estoca"
    stock_items ||--o{ stock_movements : "movimenta"
    work_orders ||--o{ stock_movements : "consome"

    users ||--o{ work_orders : "responsável"
    users ||--o{ audit_logs : "autor"
```

### Cardinalidades

| Relação | Card. | Regra |
|---------|-------|-------|
| Tenant → User | 1:N | Usuário pertence a um único tenant; e-mail é único global (login). |
| Tenant → Subscription | 1:0..1 | Uma assinatura ativa por tenant (`UNIQUE tenant_id`). |
| Tenant → Customer | 1:N | Cliente nunca cruza tenant. |
| Customer → Address | 1:N | Endereços do cadastro; `customer_id` NULL = snapshot de OS. |
| Customer → Quote | 1:N | Vários orçamentos por cliente. |
| Quote → QuoteItem | 1:N | Itens ordenados por `position`; cascata na exclusão física (nunca usada em produção). |
| Quote → WorkOrder | 1:N | Um orçamento pode gerar mais de uma OS se a anterior for cancelada. |
| WorkOrder → WorkOrderItem | 1:N | Uma linha por peça. |
| WorkOrderItem → StageHistory | 1:N | Append-only; uma linha por avanço. |
| WorkOrder → Photo | 1:N | XOR com `quote_id` (foto pertence à OS **ou** ao orçamento). |
| WorkOrder → Payment | 1:N | Financeiro sobrevive à OS (FK `RESTRICT`). |
| WorkOrder → Appointment | 1:N | Coleta, serviço ou entrega. |
| StockItem → StockMovement | 1:N | Livro-razão; saldo é derivado/atualizado na mesma transação. |

---

## 3. Dicionário resumido

### Exceções deliberadas de colunas

- `tenants` não tem `tenant_id` nem `created_by`: é a raiz do isolamento.
- `audit_logs`, `work_order_stage_history` e `stock_movements` são **append-only**: têm
  `created_at` (instante do evento), mas não `updated_at`/`deleted_at`. Corrigir = novo
  registro; remover = só expurgo por prazo, pelo role dono.
- `subscription_invoices` não tem `created_by`: a fatura nasce do provedor, não de um
  usuário.

### `tenants` — raiz do isolamento
`id`, `name`, `document` (CNPJ, único), `phone`, `email`, `plan` (`PlanCode`), `logo_url`,
timestamps, `deleted_at`.

- **Não tem `tenant_id`**: é a própria raiz. A policy usa `id = current_setting(...)`.
- `plan` espelha `subscriptions.plan`; as duas colunas são atualizadas na mesma transação
  (`changePlanAction`). Divergência é bug, não estado válido.

### `users`
`tenant_id`, `name`, `email` (único global, minúsculo — CHECK), `role` (`Role`),
`phone`, `password_hash` (scrypt), `active`, `created_by` (convidador), `deleted_at`.

- Usuário nunca é apagado: `active=false` ou `deleted_at`. A autoria principal (`Customer`,
  `Quote`, `WorkOrder`, `Photo`, `StockMovement`, `AuditLog`) é `RESTRICT` — o histórico não
  perde autor; vínculos acessórios opcionais (`created_by` de catálogo, pagamento, agenda)
  são `SET NULL`.
- `password_hash` nunca aparece em `AuditLog`, log, resposta de API ou seed versionado.

### `subscriptions` / `subscription_invoices`
`tenant_id` (único), `plan`, `status` (`SubscriptionStatus`), `cycle_start`, `cycle_end`,
`provider` (`BillingProvider`), `external_id`. Faturas normalizadas em tabela própria
(antes eram um array JSON): `amount_cents`, `status` (`InvoiceStatus`), `due_date`,
`paid_at`.

### `customers`
`type` (`PF`/`PJ`), `name`, `document` (único por tenant quando informado), `phone`,
`email`, `consent_granted` / `consent_at` / `consent_source` (LGPD), `origin`, `notes`,
`created_by`, timestamps, `deleted_at`.

- `UNIQUE (tenant_id, document)`: CPF/CNPJ repetido no mesmo tenant é erro de cadastro.
  `NULL` não colide — cliente sem documento é permitido.
- Telefone e nome são **dado pessoal**: aparecem mascarados em exportações não essenciais.

### `addresses`
`tenant_id`, `customer_id` (nullable), CEP, logradouro, número, complemento, bairro,
cidade, UF (`CHAR(2)`), lat/long.

- **Snapshot:** ao criar OS, o endereço é copiado para uma linha nova com
  `customer_id = NULL` e referenciado por `work_orders.address_id`. Editar o cadastro do
  cliente não reescreve o endereço histórico da OS.

### `service_catalog`
`category` (`ServiceCategory`), `base_price_cents`, `unit`, `estimated_minutes`, `active`.
Preço base é referência; o valor vendido vive em `quote_items.unit_price_cents`.

### `quotes` / `quote_items`
`number` sequencial por tenant (`UNIQUE (tenant_id, number)`), `status` (`QuoteStatus`),
`discount_cents`, `total_cents`, `valid_until`, `public_token` (único, segredo),
`sent_at`, `approved_at`, `created_by`.

- `quote_items`: `description`, `service_id` (nullable, catálogo pode sair), `category`,
  `quantity > 0`, `unit_price_cents >= 0`, `position`.
- **Invariante:** `total_cents = sum(quantity × unit_price_cents) − discount_cents`
  (desconto limitado ao subtotal). Ver query de conferência na seção 6.
- `expirado` é **derivado** (`validUntil < now` com status `enviado`), assim como
  `atrasada` na OS. Não são gravados por rotina; evite gravá-los para não duplicar verdade.

### `work_orders`
`number` sequencial por tenant, `customer_id`, `quote_id`, `status` (`WorkOrderStatus`),
`deadline`, `scheduled_at`, `address_id`, `total_cents`, `notes`, `internal_notes`,
`assignee_id`, `delivered_at`, `canceled_at`, `cancel_reason`, `created_by`.

- Transições válidas vivem em `domain/work-order/status.ts`; o banco não tenta reproduzir
  a máquina de estados (CHECKs cobrem apenas coerência local: cancelamento com motivo,
  entrega com `delivered_at`).
- `internal_notes` **nunca** vai para o cliente nem para o link público.
- `cancel_reason` exige ≥ 4 caracteres quando `canceled_at` está preenchido.

### `work_order_items` / `work_order_stage_history`
Item: `piece`, `services` (array do enum), `stage` (`WorkOrderStage`), `price_cents`,
`assignee_id`, `position`.

- `services` dirige a sequência de etapas (`stageSequenceFor`): só percorre higienização
  quem contratou lavagem/impermeabilização; só percorre reforma quem contratou reforma.
- `stage_history` é append-only: `stage`, `actor_id`, `created_at` (instante do evento).
  O estado atual fica no item; o histórico conta como chegou lá.

### `photos`
`work_order_id` XOR `quote_id`, `kind` (`PhotoKind`), `key` (caminho único no bucket),
`content_type`, `size`, `created_by`.

- CHECK `photos_one_parent`: exatamente um dos dois pais.
- `key` é `<tenant_id>/<uuid>.<ext>`; bucket privado, acesso só por URL assinada curta.
- Excluir foto (soft) não apaga o arquivo imediatamente: o job de retenção remove o objeto
  após a janela.

### `payments`
`work_order_id` (`RESTRICT`), `amount_cents > 0`, `method`, `status`, `due_date`, `paid_at`.

- `pago → estornado` mantém `paid_at` (histórico do estorno); CHECK permite ambos.
- Pagamento nunca desaparece: mesma regra de retenção do financeiro (5 anos).

### `appointments`
`work_order_id`, `type` (`coleta`/`servico`/`entrega`), `starts_at`, `ends_at`,
`assignee_id`, `notes`.

- CHECK `ends_at > starts_at`.
- `EXCLUDE` de sobreposição por `(tenant_id, assignee_id)` em `[starts_at, ends_at)`:
  o mesmo técnico não atende dois compromissos ao mesmo tempo. O app valida antes para dar
  erro amigável; o banco é a última linha.

### `stock_items` / `stock_movements`
Item: `name`, `unit`, `balance`, `minimum`, `cost_cents` — `UNIQUE (tenant_id, name, unit)`.
Movimento: `type` (`entrada`/`saida`/`ajuste`), `quantity > 0`, `reason`, `work_order_id`,
`created_by`.

- Saldo (`balance`) é cache do razão; atualizado na mesma transação do movimento.
  `ajuste` define o saldo; `entrada`/`saida` somam/subtraem.
- Movimento é imutável: correção = novo movimento. Trigger bloqueia `UPDATE` e `DELETE`
  pela aplicação; `DELETE` só pelo role dono, para expurgo por prazo.
- `balance >= 0` no banco: saldo negativo é sempre erro de processo.

### `audit_logs`
`tenant_id`, `actor_id`, `action`, `entity`, `entity_id`, `before` (JSONB), `after`
(JSONB), `created_at`.

- Append-only (trigger). Sem `UPDATE`, sem `DELETE`.
- `before`/`after` guardam **diff mínimo**: `{ "status": "aprovada" }`, não o registro
  inteiro. Nunca hash de senha, token público, telefone ou documento completo.
- Índices: `(tenant_id, created_at)` para a linha do tempo e
  `(tenant_id, entity, entity_id)` para “o que aconteceu com esta OS”.

---

## 4. Índices e por que existem

| Índice | Consulta que justifica |
|--------|------------------------|
| `(tenant_id, status)` em `quotes`, `work_orders` | Listas filtradas por status, colunas do board. |
| `(tenant_id, customer_id)` | Ficha do cliente, histórico, “OS deste cliente”. |
| `(tenant_id, deadline)` + parcial `status NOT IN (pronta, entregue, cancelada)` | Fila de produção e cálculo de atraso. |
| `(tenant_id, scheduled_at)` | Agenda do dia, entregas. |
| `(tenant_id, assignee_id, status)` | “Minhas OS” do técnico. |
| `(tenant_id, assignee_id, starts_at)` | Agenda por responsável. |
| `(tenant_id, valid_until)` | Orçamentos vencendo/expirados. |
| `(tenant_id, status, due_date)` em `payments` | Contas a receber e inadimplência. |
| `(tenant_id, entity, entity_id)` | Auditoria de uma entidade. |
| `GIN (name gin_trgm_ops)` e `GIN (phone gin_trgm_ops)` | Busca “contém” em clientes (`ILIKE '%termo%'`). B-tree não serve para isso. |
| `EXCLUDE (tenant_id =, assignee_id =, tstzrange &&)` | Choque de agenda (integridade, não performance). |
| `(tenant_id, name)` em `customers` | Ordenação alfabética da lista. |
| `UNIQUE (tenant_id, number)` em `quotes`/`work_orders` | Numeração sequencial por tenant. |
| `UNIQUE (public_token)` | Resolução do link público; também impede colisão. |

**Ausência deliberada:** não há índice em `deleted_at` sozinho; ele entra como segunda
coluna quando a consulta filtra tenant. Índice em tudo “por garantia” custa escrita e
confunde o planner.

---

## 5. RLS — matriz de isolamento

Todas as 18 tabelas têm `ENABLE` + `FORCE ROW LEVEL SECURITY` e a policy
`tenant_isolation` (`FOR ALL USING ... WITH CHECK ...`).

| Tabela | Predicado da policy |
|--------|---------------------|
| `tenants` | `id = app.tenant_id` |
| `users`, `subscriptions`, `subscription_invoices`, `customers`, `addresses`, `service_catalog`, `quotes`, `quote_items`, `work_orders`, `work_order_items`, `work_order_stage_history`, `photos`, `payments`, `appointments`, `stock_items`, `stock_movements`, `audit_logs` | `tenant_id = app.tenant_id` |

`app.tenant_id` vem de `SET LOCAL app.tenant_id = '<uuid>'` (ou
`set_config('app.tenant_id', $1, true)`) na transação. Sem a variável, a expressão é
`NULL` e nenhuma linha passa — falha fechada, sem erro de cast.

**Matriz de teste mínima** (executada como `lavo_app`, dois tenants):

| Cenário | Esperado |
|---------|----------|
| Sem `app.tenant_id` | 0 linhas, sem erro. |
| Tenant A lê | Só linhas de A (`count(distinct tenant_id) = 1`). |
| A insere com `tenant_id = B` | `ERROR: new row violates row-level security policy`. |
| A tenta `UPDATE ... WHERE tenant_id = B` | 0 linhas afetadas. |
| A tenta `DELETE` de cliente de B pelo id | 0 linhas afetadas. |
| `UPDATE audit_logs` / `DELETE` | `ERROR: append-only`. |
| Técnico de A em OS de B | 0 linhas (a checagem de papel é da aplicação). |

Risco residual: o Postgres **não aplica RLS na verificação de FK**. Um bug que grave
`quote_id` de B com `tenant_id` de A passaria na FK. Mitigação em duas camadas: RLS impede
a leitura de B e o `tenant_id` sempre vem da sessão. Endurecimento planejado: `UNIQUE (id,
tenant_id)` nos pais + FK composta `(tenant_id, parent_id)`.

**Exceção obrigatória — antes de o tenant existir:** login (busca por e-mail) e link
público (busca por `public_token`) precisam ler antes de definir `app.tenant_id`. Essas
duas consultas passam por funções `SECURITY DEFINER` estreitas, com `search_path` fixo e
retorno mínimo, donas de um role dedicado com `BYPASSRLS`. Nunca relaxe a policy geral nem
use esse role na conexão da aplicação. Ver `prisma/README.md` §5.1.

---

## 6. Invariantes e conferência

| Invariante | Onde vive |
|-----------|-----------|
| Total do orçamento = itens − desconto | Aplicação + query abaixo |
| `quantity > 0` e preço ≥ 0 | CHECK |
| OS cancelada tem motivo ≥ 4 chars | CHECK |
| OS entregue tem `delivered_at` | CHECK |
| Foto tem exatamente um pai | CHECK |
| Agenda não sobrepõe por responsável | EXCLUDE |
| Estoque não fica negativo | CHECK |
| `ends_at > starts_at` | CHECK |
| Usuário/tenant nunca é apagado em cascata | FKs `RESTRICT` |

```sql
-- Deve retornar 0 linhas. Rode por tenant (com app.tenant_id definido).
SELECT q.id, q.total_cents, i.subtotal - q.discount_cents AS esperado
FROM quotes q
JOIN (
  SELECT quote_id, sum(quantity * unit_price_cents) AS subtotal
  FROM quote_items
  GROUP BY quote_id
) i ON i.quote_id = q.id
WHERE q.total_cents <> i.subtotal - q.discount_cents;

-- OS sem item (deve retornar 0)
SELECT o.id FROM work_orders o
WHERE NOT EXISTS (SELECT 1 FROM work_order_items i WHERE i.work_order_id = o.id);

-- Item cuja etapa não pertence à sequência contratada
SELECT i.id, i.services, i.stage FROM work_order_items i
WHERE i.stage = 'higienizacao'
  AND NOT ('lavagem' = ANY(i.services) OR 'impermeabilizacao' = ANY(i.services));
```

---

## 7. Retenção e privacidade

| Dado | Retenção | Ação ao vencer |
|------|----------|----------------|
| Cliente, endereço, orçamento, OS | enquanto a conta existir; após soft delete, **30 dias** | pseudonimizar PII (nome → “Cliente removido”, telefone → placeholder, e-mail/documento → NULL) e manter o histórico financeiro |
| Fotos (antes/depois/detalhe) | 30 dias após soft delete | apagar o objeto no bucket; manter a linha como tombstone ou remover |
| Financeiro (pagamentos, faturas) | **5 anos** (obrigação fiscal) | manter; PII já minimizada |
| Auditoria | **2 anos** (ou 5 se ligada a financeiro) | expurgo por lote, preservando agregados |
| Log de aplicação | 30–90 dias | rotação; sem PII estruturada |
| Backup | 30 dias (diário) + 12 meses (mensal) | expiração automática no storage |

Regras:

- **Minimização:** só coletar o necessário. `customers.notes` não deve virar depósito de
  dado sensível (saúde, financeiro). Auditoria não grava PII completa.
- **Direito ao esquecimento:** apagar = soft delete + purga em 30 dias. Enquanto o prazo
  corre, o registro sai de todas as listas e buscas (`deleted_at IS NULL`).
- **Consentimento:** `consent_granted` nunca é inferido; sem `consent_at`, o CHECK recusa
  “granted = true”.
- **Fotos:** bucket privado, URL assinada com validade curta (≤ 5 min), `Content-Type`
  explícito, sem listagem pública. Foto de interior de residência é dado pessoal.
- **Acesso:** suporte só entra com `app.tenant_id` definido e ação registrada em auditoria.
- **Expurgo:** auditoria, histórico de etapas e movimentos de estoque são imutáveis para a
  aplicação; `DELETE` só é permitido ao role dono (`lavo_migrator`), por tenant e por prazo.
- **Backup é dado pessoal:** criptografado, acesso restrito, mesmo prazo de descarte.

---

## 8. Decisões de modelagem

| # | Decisão | Alternativa descartada | Motivo |
|---|---------|------------------------|--------|
| 1 | Enum com literais do domínio (minúsculo/snake_case) | Enum em MAIÚSCULA + `@map` | Evita tradução e divergência entre app e banco. |
| 2 | `WorkOrderStageHistory` como tabela | JSON `stageHistory` no item | Histórico consultável, auditável e imutável. O nome evita colisão com o enum `WorkOrderStage`. |
| 3 | `SubscriptionInvoice` como tabela | JSON `invoices` na assinatura | Consulta de inadimplência e conciliação sem varrer JSON. |
| 4 | `Address` com snapshot (`customer_id NULL`) | Copiar colunas de endereço na OS | Menos duplicação de schema; o snapshot preserva o histórico. |
| 5 | IDs UUID v4 | `bigint` sequencial | Não vaza volume por tenant e facilita sync/importação. Custo: índice maior. |
| 6 | Centavos em `INTEGER` | `NUMERIC`/`float` | Exato, comparável e já é o formato do domínio. |
| 7 | Números sequenciais por tenant com advisory lock | Sequence global | `ORC-0001` por tenant é requisito de produto; sequence global vazaria numeração entre clientes. |
| 8 | Append-only com trigger | Confiar na aplicação | Auditoria e razão de estoque valem mais que a conveniência de `UPDATE`. |
| 9 | `RESTRICT` em autoria e financeiro | `CASCADE` | Histórico não pode sumir porque um usuário foi removido. |
| 10 | Exclusão de agenda no banco (`EXCLUDE`) | Só validação no app | Corrida entre duas requisições é exatamente o caso que o app não cobre. |

---

## 9. Pendências

1. Ligar o runtime ao Postgres (Forge) com `withTenant()` e testes de isolamento.
2. Seed idempotente para Postgres (hoje só existe o JSON).
3. FKs compostas `(tenant_id, id)` para fechar o risco residual da seção 5.
4. Object storage e URL assinada para `photos`.
5. Role/função dedicada ao link público de orçamento (sem sessão), com parecer do Sentinela.
6. Funções de bootstrap de login e de resolução de token (`SECURITY DEFINER` + role
   `lavo_auth` com `BYPASSRLS`), com teste de enumeração e rate limit.
7. Job de retenção/purga (30 dias) e de expurgo de auditoria, com métrica e alerta.
8. `EXPLAIN (ANALYZE, BUFFERS)` das consultas críticas com volume representativo, para
   confirmar os índices da seção 4 — hoje são justificados por padrão de acesso, não por
   medição.


---

## Climatização e contratos (fase 1.1)

Tabelas adicionadas ao modelo de produção:

| Tabela | Função |
|---|---|
| `sites` | Local de atendimento do cliente, com endereço e acesso. |
| `equipment` | Equipamento de ar-condicionado por cliente/local. |
| `maintenance_contracts` | Contrato preventivo, frequência, valores e PMOC. |
| `maintenance_contract_equipment` | Equipamentos cobertos pelo contrato. |
| `maintenance_visits` | Visitas previstas, status e vínculo com OS/agendamento. |
| `contract_invoices` | Faturas recorrentes do contrato. |

Campos novos em tabelas existentes: `tenants.segments`, `service_catalog.line`, `quotes.line/site_id`, `quote_items.line/equipment_id`, `work_orders.line/site_id/contract_id`, `work_order_items.line/equipment_id/checklist/measurements`, `photos.equipment_id`, `appointments.contract_id`, `stock_items.category`, `stock_movements.equipment_id`.

O runtime da fase 1 continua no repositório JSON; o schema Prisma é o alvo da fase 2.
