-- =============================================================================
-- Lavô — 0001_init
-- PostgreSQL 15+ · schema multi-tenant com Row Level Security
-- =============================================================================
--
-- COMO O ISOLAMENTO FUNCIONA
-- --------------------------
-- A aplicação NUNCA consulta o banco sem antes abrir uma transação e executar:
--
--     SET LOCAL app.tenant_id = '<uuid-do-tenant-da-sessao>';
--
-- `SET LOCAL` vale só até o fim da transação. Toda tabela de negócio tem
-- `ENABLE` + `FORCE ROW LEVEL SECURITY` e uma policy `tenant_isolation` que
-- compara a coluna `tenant_id` com `current_setting('app.tenant_id', true)`.
-- Sem a variável definida, a expressão vira NULL e nenhuma linha é visível
-- (falha fechada). Com FORCE, nem o dono da tabela ignora a policy — por isso
-- o id do tenant precisa ser definido também em seeds e scripts.
--
-- O role da aplicação NÃO deve ter BYPASSRLS nem ser superusuário. O role de
-- migração (dono das tabelas) roda apenas DDL. Ver prisma/README.md.
--
-- Esta migração é a FONTE DA VERDADE de tudo que o Prisma não modela:
-- CHECK constraints, índices GIN/trigram, policies e triggers. Não rode
-- `prisma migrate dev` contra banco com dados — use `prisma migrate deploy`.
--
-- Convenções: dinheiro em centavos (INTEGER); quantidades em NUMERIC(12,3);
-- timestamps com fuso em TIMESTAMPTZ(3); soft delete em `deleted_at`.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid() em PG < 13
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- busca por similaridade de nome/telefone

-- -----------------------------------------------------------------------------
-- Tipos enumerados — mesmos literais de domain/entities.ts e
-- domain/work-order/status.ts. Não crie um segundo vocabulário de status.
-- -----------------------------------------------------------------------------

CREATE TYPE "Role" AS ENUM ('owner', 'manager', 'attendant', 'technician');
CREATE TYPE "CustomerType" AS ENUM ('PF', 'PJ');
CREATE TYPE "ServiceCategory" AS ENUM ('lavagem', 'reforma', 'impermeabilizacao', 'outro');
CREATE TYPE "QuoteStatus" AS ENUM ('rascunho', 'enviado', 'aprovado', 'recusado', 'expirado');
CREATE TYPE "WorkOrderStatus" AS ENUM ('orcada', 'aprovada', 'em_lavagem', 'em_reforma', 'pronta', 'entregue', 'cancelada');
CREATE TYPE "WorkOrderStage" AS ENUM ('recebido', 'higienizacao', 'reforma', 'secagem', 'entrega');
CREATE TYPE "PhotoKind" AS ENUM ('antes', 'depois', 'detalhe');
CREATE TYPE "PaymentMethod" AS ENUM ('pix', 'cartao', 'dinheiro', 'boleto');
CREATE TYPE "PaymentStatus" AS ENUM ('pendente', 'pago', 'estornado');
CREATE TYPE "AppointmentType" AS ENUM ('coleta', 'servico', 'entrega');
CREATE TYPE "StockMovementType" AS ENUM ('entrada', 'saida', 'ajuste');
CREATE TYPE "PlanCode" AS ENUM ('essencial', 'profissional', 'escala');
CREATE TYPE "SubscriptionStatus" AS ENUM ('trial', 'ativa', 'inadimplente', 'cancelada');
CREATE TYPE "BillingProvider" AS ENUM ('asaas', 'stripe', 'manual');
CREATE TYPE "InvoiceStatus" AS ENUM ('paga', 'aberta', 'vencida');

-- -----------------------------------------------------------------------------
-- Raiz do multi-tenant
-- -----------------------------------------------------------------------------

CREATE TABLE "tenants" (
    "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
    "name"       VARCHAR(160) NOT NULL,
    "document"   VARCHAR(20) NOT NULL,
    "phone"      VARCHAR(20) NOT NULL,
    "email"      VARCHAR(160) NOT NULL,
    "plan"       "PlanCode" NOT NULL DEFAULT 'essencial',
    "logo_url"   TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tenants_document_key" UNIQUE ("document"),
    CONSTRAINT "tenants_name_not_blank" CHECK (char_length(btrim("name")) > 0)
);

-- -----------------------------------------------------------------------------
-- Usuários e assinatura
-- -----------------------------------------------------------------------------

CREATE TABLE "users" (
    "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"     UUID NOT NULL,
    "name"          VARCHAR(120) NOT NULL,
    "email"         VARCHAR(160) NOT NULL,
    "role"          "Role" NOT NULL DEFAULT 'attendant',
    "phone"         VARCHAR(20),
    "password_hash" TEXT NOT NULL,
    "active"        BOOLEAN NOT NULL DEFAULT true,
    "created_by"    UUID,
    "created_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"    TIMESTAMPTZ(3),
    CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "users_email_key" UNIQUE ("email"),
    CONSTRAINT "users_email_lowercase" CHECK ("email" = lower(btrim("email"))),
    CONSTRAINT "users_name_not_blank" CHECK (char_length(btrim("name")) > 0),
    CONSTRAINT "users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "users_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "subscriptions" (
    "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"   UUID NOT NULL,
    "plan"        "PlanCode" NOT NULL,
    "status"      "SubscriptionStatus" NOT NULL DEFAULT 'trial',
    "cycle_start" TIMESTAMPTZ(3) NOT NULL,
    "cycle_end"   TIMESTAMPTZ(3) NOT NULL,
    "provider"    "BillingProvider" NOT NULL DEFAULT 'manual',
    "external_id" VARCHAR(120),
    "created_at"  TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"  TIMESTAMPTZ(3),
    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscriptions_tenant_id_key" UNIQUE ("tenant_id"),
    CONSTRAINT "subscriptions_cycle_order" CHECK ("cycle_end" > "cycle_start"),
    CONSTRAINT "subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "subscription_invoices" (
    "id"              UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"       UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "amount_cents"    INTEGER NOT NULL,
    "status"          "InvoiceStatus" NOT NULL DEFAULT 'aberta',
    "due_date"        TIMESTAMPTZ(3) NOT NULL,
    "paid_at"         TIMESTAMPTZ(3),
    "external_id"     VARCHAR(120),
    "created_at"      TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"      TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"      TIMESTAMPTZ(3),
    CONSTRAINT "subscription_invoices_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscription_invoices_amount_positive" CHECK ("amount_cents" > 0),
    CONSTRAINT "subscription_invoices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "subscription_invoices_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- -----------------------------------------------------------------------------
-- Clientes e endereços
-- -----------------------------------------------------------------------------

CREATE TABLE "customers" (
    "id"              UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"       UUID NOT NULL,
    "type"            "CustomerType" NOT NULL DEFAULT 'PF',
    "name"            VARCHAR(160) NOT NULL,
    "document"        VARCHAR(20),
    "phone"           VARCHAR(20) NOT NULL,
    "email"           VARCHAR(160),
    "consent_granted" BOOLEAN NOT NULL DEFAULT false,
    "consent_at"      TIMESTAMPTZ(3),
    "consent_source"  VARCHAR(80),
    "origin"          VARCHAR(80),
    "notes"           TEXT,
    "created_by"      UUID NOT NULL,
    "created_at"      TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"      TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"      TIMESTAMPTZ(3),
    CONSTRAINT "customers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customers_tenant_id_document_key" UNIQUE ("tenant_id", "document"),
    CONSTRAINT "customers_name_not_blank" CHECK (char_length(btrim("name")) > 0),
    CONSTRAINT "customers_phone_not_blank" CHECK (char_length(btrim("phone")) > 0),
    CONSTRAINT "customers_consent_at_required" CHECK ("consent_granted" = false OR "consent_at" IS NOT NULL),
    CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "customers_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

COMMENT ON COLUMN "customers"."document" IS 'CPF/CNPJ. Normalizar para dígitos na aplicação antes de gravar.';
COMMENT ON COLUMN "customers"."consent_granted" IS 'LGPD: base legal/consentimento para comunicação. Nunca inferir como true.';

CREATE TABLE "addresses" (
    "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"   UUID NOT NULL,
    "customer_id" UUID,
    "cep"         VARCHAR(9) NOT NULL,
    "street"      VARCHAR(160) NOT NULL,
    "number"      VARCHAR(20) NOT NULL,
    "complement"  VARCHAR(80),
    "district"    VARCHAR(80) NOT NULL,
    "city"        VARCHAR(80) NOT NULL,
    "state"       CHAR(2) NOT NULL,
    "latitude"    DOUBLE PRECISION,
    "longitude"   DOUBLE PRECISION,
    "created_at"  TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"  TIMESTAMPTZ(3),
    CONSTRAINT "addresses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "addresses_state_uf" CHECK ("state" ~ '^[A-Z]{2}$'),
    CONSTRAINT "addresses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "addresses_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

COMMENT ON COLUMN "addresses"."customer_id" IS
  'NULL = snapshot imutável criado junto com a OS (o histórico não acompanha a edição do cadastro).';

-- -----------------------------------------------------------------------------
-- Catálogo de serviços
-- -----------------------------------------------------------------------------

CREATE TABLE "service_catalog" (
    "id"                UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"         UUID NOT NULL,
    "name"              VARCHAR(160) NOT NULL,
    "category"          "ServiceCategory" NOT NULL,
    "base_price_cents"  INTEGER NOT NULL,
    "unit"              VARCHAR(24) NOT NULL,
    "estimated_minutes" INTEGER NOT NULL,
    "active"            BOOLEAN NOT NULL DEFAULT true,
    "created_by"        UUID,
    "created_at"        TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"        TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"        TIMESTAMPTZ(3),
    CONSTRAINT "service_catalog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "service_catalog_price_nonnegative" CHECK ("base_price_cents" >= 0),
    CONSTRAINT "service_catalog_minutes_positive" CHECK ("estimated_minutes" > 0),
    CONSTRAINT "service_catalog_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "service_catalog_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- -----------------------------------------------------------------------------
-- Orçamentos
-- -----------------------------------------------------------------------------

CREATE TABLE "quotes" (
    "id"             UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"      UUID NOT NULL,
    "number"         INTEGER NOT NULL,
    "customer_id"    UUID NOT NULL,
    "status"         "QuoteStatus" NOT NULL DEFAULT 'rascunho',
    "discount_cents" INTEGER NOT NULL DEFAULT 0,
    "total_cents"    INTEGER NOT NULL DEFAULT 0,
    "valid_until"    TIMESTAMPTZ(3) NOT NULL,
    "notes"          TEXT,
    "public_token"   VARCHAR(64) NOT NULL,
    "sent_at"        TIMESTAMPTZ(3),
    "approved_at"    TIMESTAMPTZ(3),
    "created_by"     UUID NOT NULL,
    "created_at"     TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"     TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"     TIMESTAMPTZ(3),
    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "quotes_tenant_id_number_key" UNIQUE ("tenant_id", "number"),
    CONSTRAINT "quotes_public_token_key" UNIQUE ("public_token"),
    CONSTRAINT "quotes_number_positive" CHECK ("number" > 0),
    CONSTRAINT "quotes_discount_nonnegative" CHECK ("discount_cents" >= 0),
    CONSTRAINT "quotes_total_nonnegative" CHECK ("total_cents" >= 0),
    CONSTRAINT "quotes_approved_at_requires_status" CHECK ("approved_at" IS NULL OR "status" = 'aprovado'),
    CONSTRAINT "quotes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "quotes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "quotes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

COMMENT ON COLUMN "quotes"."public_token" IS
  'Segredo de link público. Não indexar em log, não expor em listagem, rotacionar se vazar.';

CREATE TABLE "quote_items" (
    "id"               UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"        UUID NOT NULL,
    "quote_id"         UUID NOT NULL,
    "position"         INTEGER NOT NULL DEFAULT 0,
    "description"      VARCHAR(200) NOT NULL,
    "service_id"       UUID,
    "category"         "ServiceCategory" NOT NULL,
    "quantity"         INTEGER NOT NULL,
    "unit_price_cents" INTEGER NOT NULL,
    "created_at"       TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"       TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"       TIMESTAMPTZ(3),
    CONSTRAINT "quote_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "quote_items_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "quote_items_unit_price_nonnegative" CHECK ("unit_price_cents" >= 0),
    CONSTRAINT "quote_items_position_nonnegative" CHECK ("position" >= 0),
    CONSTRAINT "quote_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "quote_items_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "quote_items_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "service_catalog" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- -----------------------------------------------------------------------------
-- Ordens de serviço
-- -----------------------------------------------------------------------------

CREATE TABLE "work_orders" (
    "id"             UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"      UUID NOT NULL,
    "number"         INTEGER NOT NULL,
    "customer_id"    UUID NOT NULL,
    "quote_id"       UUID,
    "status"         "WorkOrderStatus" NOT NULL DEFAULT 'orcada',
    "deadline"       TIMESTAMPTZ(3) NOT NULL,
    "scheduled_at"   TIMESTAMPTZ(3),
    "address_id"     UUID,
    "total_cents"    INTEGER NOT NULL DEFAULT 0,
    "notes"          TEXT,
    "internal_notes" TEXT,
    "assignee_id"    UUID,
    "delivered_at"   TIMESTAMPTZ(3),
    "canceled_at"    TIMESTAMPTZ(3),
    "cancel_reason"  VARCHAR(280),
    "created_by"     UUID NOT NULL,
    "created_at"     TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"     TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"     TIMESTAMPTZ(3),
    CONSTRAINT "work_orders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "work_orders_tenant_id_number_key" UNIQUE ("tenant_id", "number"),
    CONSTRAINT "work_orders_number_positive" CHECK ("number" > 0),
    CONSTRAINT "work_orders_total_nonnegative" CHECK ("total_cents" >= 0),
    CONSTRAINT "work_orders_cancel_consistent" CHECK (
        "canceled_at" IS NULL
        OR ("cancel_reason" IS NOT NULL AND char_length(btrim("cancel_reason")) >= 4)
    ),
    CONSTRAINT "work_orders_delivered_requires_status" CHECK ("delivered_at" IS NULL OR "status" = 'entregue'),
    CONSTRAINT "work_orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "work_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "work_orders_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "work_orders_address_id_fkey" FOREIGN KEY ("address_id") REFERENCES "addresses" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "work_orders_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "work_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

COMMENT ON COLUMN "work_orders"."internal_notes" IS
  'Uso interno: nunca serializar no link público de orçamento/OS nem em e-mail ao cliente.';

CREATE TABLE "work_order_items" (
    "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"     UUID NOT NULL,
    "work_order_id" UUID NOT NULL,
    "position"      INTEGER NOT NULL DEFAULT 0,
    "piece"         VARCHAR(120) NOT NULL,
    "services"      "ServiceCategory"[] NOT NULL DEFAULT ARRAY[]::"ServiceCategory"[],
    "stage"         "WorkOrderStage" NOT NULL DEFAULT 'recebido',
    "price_cents"   INTEGER NOT NULL,
    "assignee_id"   UUID,
    "created_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"    TIMESTAMPTZ(3),
    CONSTRAINT "work_order_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "work_order_items_piece_not_blank" CHECK (char_length(btrim("piece")) > 0),
    CONSTRAINT "work_order_items_price_nonnegative" CHECK ("price_cents" >= 0),
    CONSTRAINT "work_order_items_services_not_empty" CHECK (cardinality("services") > 0),
    CONSTRAINT "work_order_items_position_nonnegative" CHECK ("position" >= 0),
    CONSTRAINT "work_order_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "work_order_items_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "work_order_items_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "work_order_stage_history" (
    "id"                 UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"          UUID NOT NULL,
    "work_order_item_id" UUID NOT NULL,
    "stage"              "WorkOrderStage" NOT NULL,
    "actor_id"           UUID,
    "created_at"         TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "work_order_stage_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "work_order_stage_history_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "work_order_stage_history_work_order_item_id_fkey" FOREIGN KEY ("work_order_item_id") REFERENCES "work_order_items" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "work_order_stage_history_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

COMMENT ON TABLE "work_order_stage_history" IS
  'Append-only. Uma linha por avanço de etapa; created_at é o instante do evento.';

-- -----------------------------------------------------------------------------
-- Fotos
-- -----------------------------------------------------------------------------

CREATE TABLE "photos" (
    "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"     UUID NOT NULL,
    "work_order_id" UUID,
    "quote_id"      UUID,
    "kind"          "PhotoKind" NOT NULL,
    "key"           VARCHAR(320) NOT NULL,
    "content_type"  VARCHAR(80) NOT NULL,
    "size"          INTEGER NOT NULL,
    "created_by"    UUID NOT NULL,
    "created_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"    TIMESTAMPTZ(3),
    CONSTRAINT "photos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "photos_key_key" UNIQUE ("key"),
    CONSTRAINT "photos_one_parent" CHECK (("work_order_id" IS NOT NULL) <> ("quote_id" IS NOT NULL)),
    CONSTRAINT "photos_size_positive" CHECK ("size" >= 0),
    CONSTRAINT "photos_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "photos_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "photos_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "photos_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

COMMENT ON COLUMN "photos"."key" IS
  'Chave no object storage. O bucket é privado; acesso só por URL assinada de curta duração.';

-- -----------------------------------------------------------------------------
-- Financeiro
-- -----------------------------------------------------------------------------

CREATE TABLE "payments" (
    "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"     UUID NOT NULL,
    "work_order_id" UUID NOT NULL,
    "amount_cents"  INTEGER NOT NULL,
    "method"        "PaymentMethod" NOT NULL,
    "status"        "PaymentStatus" NOT NULL DEFAULT 'pendente',
    "due_date"      TIMESTAMPTZ(3) NOT NULL,
    "paid_at"       TIMESTAMPTZ(3),
    "created_by"    UUID,
    "created_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"    TIMESTAMPTZ(3),
    CONSTRAINT "payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payments_amount_positive" CHECK ("amount_cents" > 0),
    CONSTRAINT "payments_paid_at_requires_status" CHECK ("paid_at" IS NULL OR "status" IN ('pago', 'estornado')),
    CONSTRAINT "payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "payments_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- -----------------------------------------------------------------------------
-- Agenda
-- -----------------------------------------------------------------------------

CREATE TABLE "appointments" (
    "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"     UUID NOT NULL,
    "work_order_id" UUID NOT NULL,
    "type"          "AppointmentType" NOT NULL,
    "starts_at"     TIMESTAMPTZ(3) NOT NULL,
    "ends_at"       TIMESTAMPTZ(3) NOT NULL,
    "assignee_id"   UUID,
    "notes"         TEXT,
    "created_by"    UUID,
    "created_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"    TIMESTAMPTZ(3),
    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "appointments_time_order" CHECK ("ends_at" > "starts_at"),
    CONSTRAINT "appointments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "appointments_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "appointments_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "appointments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Impede choque de agenda do mesmo responsável dentro do tenant.
-- A constraint de exclusão exige btree_gist para misturar igualdade (UUID) e
-- sobreposição de intervalo (tsrange).
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "appointments"
    ADD CONSTRAINT "appointments_assignee_no_overlap"
    EXCLUDE USING gist (
        "tenant_id" WITH =,
        "assignee_id" WITH =,
        tstzrange("starts_at", "ends_at", '[)') WITH &&
    )
    WHERE ("deleted_at" IS NULL AND "assignee_id" IS NOT NULL);

-- -----------------------------------------------------------------------------
-- Estoque
-- -----------------------------------------------------------------------------

CREATE TABLE "stock_items" (
    "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"  UUID NOT NULL,
    "name"       VARCHAR(120) NOT NULL,
    "unit"       VARCHAR(16) NOT NULL,
    "balance"    NUMERIC(12, 3) NOT NULL DEFAULT 0,
    "minimum"    NUMERIC(12, 3) NOT NULL DEFAULT 0,
    "cost_cents" INTEGER NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "stock_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_items_tenant_id_name_unit_key" UNIQUE ("tenant_id", "name", "unit"),
    CONSTRAINT "stock_items_balance_nonnegative" CHECK ("balance" >= 0),
    CONSTRAINT "stock_items_minimum_nonnegative" CHECK ("minimum" >= 0),
    CONSTRAINT "stock_items_cost_nonnegative" CHECK ("cost_cents" >= 0),
    CONSTRAINT "stock_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_items_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "stock_movements" (
    "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"     UUID NOT NULL,
    "stock_item_id" UUID NOT NULL,
    "type"          "StockMovementType" NOT NULL,
    "quantity"      NUMERIC(12, 3) NOT NULL,
    "reason"        VARCHAR(200),
    "work_order_id" UUID,
    "created_by"    UUID NOT NULL,
    "created_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_movements_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "stock_movements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_movements_stock_item_id_fkey" FOREIGN KEY ("stock_item_id") REFERENCES "stock_items" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    -- RESTRICT (não SET NULL): o livro-razão é imutável; UPDATE disparado por
    -- cascade seria bloqueado pelo trigger de imutabilidade.
    CONSTRAINT "stock_movements_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_movements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

COMMENT ON TABLE "stock_movements" IS
  'Livro-razão append-only. Correção de saldo é um novo movimento "ajuste", nunca UPDATE.';

-- -----------------------------------------------------------------------------
-- Auditoria
-- -----------------------------------------------------------------------------

CREATE TABLE "audit_logs" (
    "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"  UUID NOT NULL,
    "actor_id"   UUID NOT NULL,
    "action"     VARCHAR(80) NOT NULL,
    "entity"     VARCHAR(40) NOT NULL,
    "entity_id"  VARCHAR(64) NOT NULL,
    "before"     JSONB,
    "after"      JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

COMMENT ON TABLE "audit_logs" IS
  'Append-only. before/after guardam só o diff relevante — proibido senha, hash, token público ou PII desnecessária.';

-- -----------------------------------------------------------------------------
-- Índices de consulta (os de unicidade já foram criados com as tabelas)
-- -----------------------------------------------------------------------------

CREATE INDEX "users_tenant_id_role_idx" ON "users" ("tenant_id", "role");
CREATE INDEX "users_tenant_id_active_idx" ON "users" ("tenant_id", "active");
CREATE INDEX "users_tenant_id_deleted_at_idx" ON "users" ("tenant_id", "deleted_at");
CREATE INDEX "users_created_by_idx" ON "users" ("created_by");

CREATE INDEX "subscription_invoices_tenant_id_status_due_date_idx" ON "subscription_invoices" ("tenant_id", "status", "due_date");
CREATE INDEX "subscription_invoices_subscription_id_idx" ON "subscription_invoices" ("subscription_id");

CREATE INDEX "customers_tenant_id_name_idx" ON "customers" ("tenant_id", "name");
CREATE INDEX "customers_tenant_id_created_at_idx" ON "customers" ("tenant_id", "created_at");
CREATE INDEX "customers_tenant_id_deleted_at_idx" ON "customers" ("tenant_id", "deleted_at");
CREATE INDEX "customers_created_by_idx" ON "customers" ("created_by");
-- Busca "contém" (ILIKE '%termo%') usada em clientes: trigram, não btree.
CREATE INDEX "customers_name_trgm_idx" ON "customers" USING gin ("name" gin_trgm_ops);
CREATE INDEX "customers_phone_trgm_idx" ON "customers" USING gin ("phone" gin_trgm_ops);
-- Observação: com > ~200 mil clientes, avaliar btree_gin para incluir tenant_id
-- no índice GIN e evitar varredura entre tenants.

CREATE INDEX "addresses_tenant_id_customer_id_idx" ON "addresses" ("tenant_id", "customer_id");
CREATE INDEX "addresses_customer_id_idx" ON "addresses" ("customer_id");
CREATE INDEX "addresses_tenant_id_cep_idx" ON "addresses" ("tenant_id", "cep");

CREATE INDEX "service_catalog_tenant_id_active_idx" ON "service_catalog" ("tenant_id", "active");
CREATE INDEX "service_catalog_tenant_id_category_idx" ON "service_catalog" ("tenant_id", "category");

CREATE INDEX "quotes_tenant_id_status_idx" ON "quotes" ("tenant_id", "status");
CREATE INDEX "quotes_tenant_id_customer_id_idx" ON "quotes" ("tenant_id", "customer_id");
CREATE INDEX "quotes_tenant_id_valid_until_idx" ON "quotes" ("tenant_id", "valid_until");
CREATE INDEX "quotes_tenant_id_deleted_at_idx" ON "quotes" ("tenant_id", "deleted_at");
CREATE INDEX "quotes_created_by_idx" ON "quotes" ("created_by");

CREATE INDEX "quote_items_quote_id_position_idx" ON "quote_items" ("quote_id", "position");
CREATE INDEX "quote_items_tenant_id_service_id_idx" ON "quote_items" ("tenant_id", "service_id");

CREATE INDEX "work_orders_tenant_id_status_idx" ON "work_orders" ("tenant_id", "status");
CREATE INDEX "work_orders_tenant_id_customer_id_idx" ON "work_orders" ("tenant_id", "customer_id");
CREATE INDEX "work_orders_tenant_id_deadline_idx" ON "work_orders" ("tenant_id", "deadline");
CREATE INDEX "work_orders_tenant_id_scheduled_at_idx" ON "work_orders" ("tenant_id", "scheduled_at");
CREATE INDEX "work_orders_tenant_id_assignee_id_status_idx" ON "work_orders" ("tenant_id", "assignee_id", "status");
CREATE INDEX "work_orders_tenant_id_deleted_at_idx" ON "work_orders" ("tenant_id", "deleted_at");
CREATE INDEX "work_orders_quote_id_idx" ON "work_orders" ("quote_id");
CREATE INDEX "work_orders_created_by_idx" ON "work_orders" ("created_by");
-- "Atrasadas" e fila de produção: status fora de pronta/entregue/cancelada.
CREATE INDEX "work_orders_tenant_id_deadline_open_idx"
    ON "work_orders" ("tenant_id", "deadline")
    WHERE "status" NOT IN ('pronta', 'entregue', 'cancelada') AND "deleted_at" IS NULL;

CREATE INDEX "work_order_items_work_order_id_position_idx" ON "work_order_items" ("work_order_id", "position");
CREATE INDEX "work_order_items_tenant_id_stage_idx" ON "work_order_items" ("tenant_id", "stage");
CREATE INDEX "work_order_items_tenant_id_assignee_id_idx" ON "work_order_items" ("tenant_id", "assignee_id");

CREATE INDEX "work_order_stage_history_work_order_item_id_created_at_idx"
    ON "work_order_stage_history" ("work_order_item_id", "created_at");
CREATE INDEX "work_order_stage_history_tenant_id_stage_idx" ON "work_order_stage_history" ("tenant_id", "stage");

CREATE INDEX "photos_tenant_id_work_order_id_idx" ON "photos" ("tenant_id", "work_order_id");
CREATE INDEX "photos_tenant_id_quote_id_idx" ON "photos" ("tenant_id", "quote_id");
CREATE INDEX "photos_tenant_id_kind_idx" ON "photos" ("tenant_id", "kind");
CREATE INDEX "photos_created_by_idx" ON "photos" ("created_by");

CREATE INDEX "payments_tenant_id_status_due_date_idx" ON "payments" ("tenant_id", "status", "due_date");
CREATE INDEX "payments_work_order_id_idx" ON "payments" ("work_order_id");
CREATE INDEX "payments_tenant_id_paid_at_idx" ON "payments" ("tenant_id", "paid_at");

CREATE INDEX "appointments_tenant_id_starts_at_idx" ON "appointments" ("tenant_id", "starts_at");
CREATE INDEX "appointments_tenant_id_assignee_id_starts_at_idx" ON "appointments" ("tenant_id", "assignee_id", "starts_at");
CREATE INDEX "appointments_work_order_id_idx" ON "appointments" ("work_order_id");

CREATE INDEX "stock_items_tenant_id_deleted_at_idx" ON "stock_items" ("tenant_id", "deleted_at");
CREATE INDEX "stock_movements_tenant_id_stock_item_id_created_at_idx"
    ON "stock_movements" ("tenant_id", "stock_item_id", "created_at");
CREATE INDEX "stock_movements_work_order_id_idx" ON "stock_movements" ("work_order_id");

CREATE INDEX "audit_logs_tenant_id_created_at_idx" ON "audit_logs" ("tenant_id", "created_at");
CREATE INDEX "audit_logs_tenant_id_entity_entity_id_idx" ON "audit_logs" ("tenant_id", "entity", "entity_id");
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs" ("actor_id", "created_at");

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------

-- updated_at sempre coerente, inclusive para escrita via SQL puro.
CREATE OR REPLACE FUNCTION "set_updated_at"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW."updated_at" := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'tenants', 'users', 'subscriptions', 'subscription_invoices', 'customers',
        'addresses', 'service_catalog', 'quotes', 'quote_items', 'work_orders',
        'work_order_items', 'photos', 'payments', 'appointments', 'stock_items'
    ]
    LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION "set_updated_at"()',
            t || '_set_updated_at', t
        );
    END LOOP;
END;
$$;

-- Imutabilidade: auditoria, histórico de etapas e razão de estoque não aceitam
-- UPDATE nem DELETE pela aplicação. Exceção única e auditável: o role dono das
-- tabelas (`lavo_migrator`) pode DELETE para cumprir o prazo de retenção —
-- nunca UPDATE. Cascades de exclusão física também só funcionam para esse role;
-- a aplicação só faz soft delete.
CREATE OR REPLACE FUNCTION "forbid_mutation"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND current_user IN ('lavo_migrator', 'postgres') THEN
        RETURN OLD;
    END IF;

    RAISE EXCEPTION '% é append-only; corrija com um novo registro', TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER "audit_logs_immutable"
    BEFORE UPDATE OR DELETE ON "audit_logs"
    FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"();

CREATE TRIGGER "work_order_stage_history_immutable"
    BEFORE UPDATE OR DELETE ON "work_order_stage_history"
    FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"();

CREATE TRIGGER "stock_movements_immutable"
    BEFORE UPDATE OR DELETE ON "stock_movements"
    FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"();

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
--
-- Toda tabela: ENABLE + FORCE. FORCE faz a policy valer até para o dono da
-- tabela, então nem script administrativo lê sem `SET LOCAL app.tenant_id`.
-- Sem a variável, `nullif(current_setting(...), '')::uuid` é NULL: nenhuma
-- linha passa (falha fechada) e não há erro de cast.

ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenants" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "tenants"
    FOR ALL
    USING ("id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "users"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "subscriptions"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "subscription_invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscription_invoices" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "subscription_invoices"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "customers"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "addresses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "addresses" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "addresses"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "service_catalog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_catalog" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "service_catalog"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "quotes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quotes" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "quotes"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "quote_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quote_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "quote_items"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "work_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_orders" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "work_orders"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "work_order_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_order_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "work_order_items"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "work_order_stage_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_order_stage_history" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "work_order_stage_history"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "photos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "photos" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "photos"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payments" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "payments"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "appointments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "appointments" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "appointments"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "stock_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "stock_items"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "stock_movements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_movements" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "stock_movements"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "audit_logs"
    FOR ALL
    USING ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
    WITH CHECK ("tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- -----------------------------------------------------------------------------
-- Verificação rápida pós-migração (rode como dono, sem app.tenant_id):
--   SELECT count(*) FROM tenants;  -- deve retornar 0, não erro
-- -----------------------------------------------------------------------------
