-- =============================================================================
-- Lavô · 0002_relacional — baseline relacional autoritativo (Fase 6)
-- =============================================================================
--
-- APLICAR EM BANCO NOVO. Se public.customers existir, PARAR — com uma exceção:
--   * customers com id uuid  => a 0001_init já foi aplicada. NÃO aplicar esta
--     migração; o caminho é outro (ver docs/auditoria/MIGRACAO-BANCO.md §1.4).
--   * customers com id text  => é esta própria migração; reaplicar é idempotente.
-- O bloco de guarda logo abaixo verifica o tipo da coluna e falha com mensagem
-- explícita no primeiro caso.
--
-- Executar como administrador do projeto (postgres). Criar roles (lavo_app,
-- lavo_migrator, lavo_auth), extensão e transferir posse exige esse nível.
-- NENHUMA senha é criada aqui: a credencial de login do lavo_app é definida
-- fora deste arquivo, pelo dono/Piloto, e não é versionada.
--
-- O que este arquivo NÃO faz:
--   * não importa o jsonb legado (import é script separado, §4.4);
--   * não cria bucket, policy de storage nem objeto (§6);
--   * não concede nada a anon/authenticated (revoga, inclusive);
--   * não cria índice trigram (pg_trgm fica disponível para a fase de busca).
--
-- Decisões registradas (documento omisso; fonte: prisma/schema.prisma +
-- domain/entities.ts + backup local de 13/12/2026):
--   1. IDs TEXT sem default: o app gera `<prefixo>_<uuid>`; o import preserva
--      ids legados.
--   2. `Address` é value object embutido (address_*), não tabela (§1.1).
--   3. `created_by` só existe onde o domínio declara (§1.3): customers,
--      equipment, quotes, work_orders, photos, stock_movements,
--      maintenance_contracts. payments/appointments/stock_items/service_catalog
--      não têm autoria própria; ela fica em audit_logs.
--   4. appointments/photos/payments têm updated_at/deleted_at conforme
--      schema.prisma; o domínio não os expõe, mas o diff-writer precisa do
--      soft delete (§1.1) e o snapshot filtra deleted_at.
--   5. expenses não tem model no schema.prisma: description/category livres,
--      status derivado de domain/entities.ts (pago|pendente). created_at e
--      deleted_at existem para auditoria e soft delete; o snapshot não expõe
--      created_at/deleted_at porque o tipo Expense não os declara.
--   6. maintenance_visits e contract_invoices NÃO têm deleted_at: o schema não
--      prevê e o domínio resolve remoção por status (cancelada) / retenção
--      financeira. Não há hard delete do app.
--   7. FKs compostas usam RESTRICT nas referências opcionais e CASCADE apenas
--      em filhas owned (itens, vínculos, visitas/faturas do contrato). SET NULL
--      zeraria tenant_id (NOT NULL) e é incompatível com a chave composta.
--   8. `photos` usa exatamente 1 pai (num_nonnulls = 1). FK para work_order,
--      quote e equipment é RESTRICT para não esvaziar o XOR.
--   9. `app_current_tenant()` e as funções de bootstrap usam
--      `set search_path = pg_catalog, public, pg_temp`: builtins primeiro,
--      schema do projeto depois e pg_temp explícito por último.
--  10. `lavo_meta.schema_version` nasce com 2, que é a versão do DatabaseShape
--      no backup de 13/12/2026. O 3 do esboço §4.2 quebraria o round-trip do
--      snapshot (§4.5). O import pode atualizar via upsert.
--  11. `lavo_state` (jsonb global) é criada só para o rollback futuro, sem
--      grant para o app, com RLS + FORCE e sem policy.
--  12. Nenhum EXCLUDE de agenda: o produto mostra conflito, não proíbe (§1.4).
--  13. Estoque: `balance` é importado como está; não se reconstrói do ledger
--      (§1.4). `stock_movements.quantity` é positiva exceto em `ajuste`.
--
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. Guarda de baseline: 0001 aplicada? parar.
-- -----------------------------------------------------------------------------

do $$
declare
  v_type text;
begin
  if to_regclass('public.customers') is not null then
    select format_type(a.atttypid, a.atttypmod)
      into v_type
      from pg_attribute a
     where a.attrelid = 'public.customers'::regclass
       and a.attname = 'id'
       and not a.attisdropped;

    if v_type is distinct from 'text' then
      raise exception using
        errcode = 'object_not_in_prerequisite_state',
        message = '0002_relacional exige banco novo: public.customers existe com id ' || coalesce(v_type, '?') || ' (0001_init aplicada).',
        hint = 'Não aplique a 0002 sobre um banco com a 0001. Use um banco novo ou siga o runbook de migração.';
    end if;
  end if;
end $$;


-- -----------------------------------------------------------------------------
-- 1. Roles
--    lavo_app: login, sem superuser/bypass (runtime).
--    lavo_migrator: nologin, bypass (DDL/import/retenção, dono das tabelas).
--    lavo_auth: nologin, bypass (somente funções SECURITY DEFINER).
--    Sem senha, sem membership de lavo_app nas roles privilegiadas.
-- -----------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'lavo_app') then
    execute 'create role lavo_app login nosuperuser nocreatedb nocreaterole nobypassrls';
  end if;
  execute 'alter role lavo_app login nosuperuser nocreatedb nocreaterole nobypassrls';

  if not exists (select 1 from pg_roles where rolname = 'lavo_migrator') then
    execute 'create role lavo_migrator nologin nosuperuser nocreatedb nocreaterole bypassrls';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'lavo_auth') then
    execute 'create role lavo_auth nologin nosuperuser nocreatedb nocreaterole bypassrls';
  end if;

  -- Necessário para ALTER ... OWNER TO nas seções finais. Concede apenas ao
  -- executor (admin), nunca a lavo_app.
  if current_user not in ('lavo_migrator', 'lavo_auth') then
    execute format('grant lavo_migrator to %I', current_user);
    execute format('grant lavo_auth to %I', current_user);
  end if;
end $$;


-- -----------------------------------------------------------------------------
-- 2. Schema
-- -----------------------------------------------------------------------------

revoke create on schema public from public;
revoke all on schema public from public;
grant usage, create on schema public to lavo_migrator;
grant usage on schema public to lavo_app, lavo_auth;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema public from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on schema public from authenticated';
  end if;
end $$;


-- -----------------------------------------------------------------------------
-- 3. Extensões
--    pg_trgm fica disponível para a busca por nome/telefone (fase posterior).
--    Nenhum índice trigram é criado agora: índice nasce de consulta real.
-- -----------------------------------------------------------------------------

create extension if not exists pg_trgm;


-- -----------------------------------------------------------------------------
-- 4. Tipos (enums com os mesmos literais do domínio)
-- -----------------------------------------------------------------------------

do $$
begin
  if to_regtype('public."Role"') is null then
    execute 'create type "Role" as enum (''owner'',''manager'',''attendant'',''technician'')';
  end if;
  if to_regtype('public.customer_type') is null then
    execute 'create type customer_type as enum (''PF'',''PJ'')';
  end if;
  if to_regtype('public.service_line') is null then
    execute 'create type service_line as enum (''estofados'',''climatizacao'')';
  end if;
  if to_regtype('public.service_category') is null then
    execute 'create type service_category as enum (''lavagem'',''reforma'',''impermeabilizacao'',''outro'',''diagnostico_ar'',''higienizacao_ar'',''manutencao_ar'',''reparo_ar'',''recarga_gas'',''instalacao_ar'')';
  end if;
  if to_regtype('public.quote_status') is null then
    execute 'create type quote_status as enum (''rascunho'',''enviado'',''aprovado'',''recusado'',''expirado'')';
  end if;
  if to_regtype('public.work_order_status') is null then
    execute 'create type work_order_status as enum (''orcada'',''aprovada'',''em_lavagem'',''em_reforma'',''em_manutencao'',''pronta'',''entregue'',''cancelada'')';
  end if;
  if to_regtype('public.work_order_stage') is null then
    execute 'create type work_order_stage as enum (''recebido'',''higienizacao'',''reforma'',''secagem'',''entrega'',''diagnostico'',''execucao'',''teste'')';
  end if;
  if to_regtype('public.photo_kind') is null then
    execute 'create type photo_kind as enum (''antes'',''depois'',''detalhe'')';
  end if;
  if to_regtype('public.payment_method') is null then
    execute 'create type payment_method as enum (''pix'',''cartao'',''dinheiro'',''boleto'')';
  end if;
  if to_regtype('public.payment_status') is null then
    execute 'create type payment_status as enum (''pendente'',''pago'',''estornado'')';
  end if;
  if to_regtype('public.appointment_type') is null then
    execute 'create type appointment_type as enum (''coleta'',''servico'',''entrega'',''manutencao'')';
  end if;
  if to_regtype('public.equipment_type') is null then
    execute 'create type equipment_type as enum (''split_hi_wall'',''split_piso_teto'',''cassete'',''janela'',''multi_split'',''portatil'',''outro'')';
  end if;
  if to_regtype('public.equipment_status') is null then
    execute 'create type equipment_status as enum (''ativo'',''manutencao'',''inativo'')';
  end if;
  if to_regtype('public.maintenance_frequency') is null then
    execute 'create type maintenance_frequency as enum (''mensal'',''bimestral'',''trimestral'',''semestral'',''anual'')';
  end if;
  if to_regtype('public.maintenance_contract_status') is null then
    execute 'create type maintenance_contract_status as enum (''ativa'',''suspensa'',''encerrada'')';
  end if;
  if to_regtype('public.maintenance_billing_mode') is null then
    execute 'create type maintenance_billing_mode as enum (''mensal'',''por_visita'',''anual'')';
  end if;
  if to_regtype('public.maintenance_visit_status') is null then
    execute 'create type maintenance_visit_status as enum (''prevista'',''agendada'',''concluida'',''atrasada'',''cancelada'')';
  end if;
  if to_regtype('public.contract_invoice_status') is null then
    execute 'create type contract_invoice_status as enum (''aberta'',''paga'',''vencida'')';
  end if;
  if to_regtype('public.plan_code') is null then
    execute 'create type plan_code as enum (''essencial'',''profissional'',''escala'')';
  end if;
  if to_regtype('public.subscription_status') is null then
    execute 'create type subscription_status as enum (''trial'',''ativa'',''inadimplente'',''cancelada'')';
  end if;
  if to_regtype('public.billing_provider') is null then
    execute 'create type billing_provider as enum (''asaas'',''stripe'',''manual'')';
  end if;
  if to_regtype('public.invoice_status') is null then
    execute 'create type invoice_status as enum (''paga'',''aberta'',''vencida'')';
  end if;
  if to_regtype('public.stock_movement_type') is null then
    execute 'create type stock_movement_type as enum (''entrada'',''saida'',''ajuste'')';
  end if;
  if to_regtype('public.actor_type') is null then
    execute 'create type actor_type as enum (''user'',''system'',''public'')';
  end if;
  if to_regtype('public.storage_provider') is null then
    execute 'create type storage_provider as enum (''local'',''supabase'',''seed'',''missing'')';
  end if;
  -- Expense.status: domain/entities.ts:413 usa apenas pago|pendente.
  -- payment_status inclui estornado e não representa despesa.
  if to_regtype('public.expense_status') is null then
    execute 'create type expense_status as enum (''pendente'',''pago'')';
  end if;
end $$;


-- -----------------------------------------------------------------------------
-- 5. Tabelas de negócio (24). Ordem topológica para as FKs inline.
-- -----------------------------------------------------------------------------

-- 5.1 Raiz -------------------------------------------------------------------

create table if not exists tenants (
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

-- 5.2 Pessoas e acesso -------------------------------------------------------

create table if not exists users (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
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
  constraint users_id_tenant_key unique (id, tenant_id),
  constraint users_email_lower_check check (email = lower(email))
);

create table if not exists subscriptions (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  plan plan_code not null,
  status subscription_status not null default 'trial',
  cycle_start timestamptz(3) not null,
  cycle_end timestamptz(3) not null,
  provider billing_provider not null default 'manual',
  external_id varchar(120),
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint subscriptions_tenant_key unique (tenant_id),
  constraint subscriptions_id_tenant_key unique (id, tenant_id)
);

create table if not exists subscription_invoices (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  subscription_id text not null,
  amount_cents integer not null check (amount_cents >= 0),
  status invoice_status not null default 'aberta',
  due_date timestamptz(3) not null,
  paid_at timestamptz(3),
  external_id varchar(120),
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint subscription_invoices_subscription_fkey
    foreign key (subscription_id, tenant_id)
    references subscriptions (id, tenant_id) on delete restrict
);

-- 5.3 Clientes e locais ------------------------------------------------------

create table if not exists customers (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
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
  constraint customers_id_tenant_key unique (id, tenant_id),
  constraint customers_created_by_fkey
    foreign key (created_by, tenant_id)
    references users (id, tenant_id) on delete restrict,
  constraint customers_consent_check check (not consent_granted or consent_at is not null)
);

create table if not exists sites (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  customer_id text not null,
  label varchar(120) not null,
  address_cep varchar(9),
  address_street varchar(160),
  address_number varchar(20),
  address_complement varchar(80),
  address_district varchar(80),
  address_city varchar(80),
  address_state char(2),
  address_latitude double precision,
  address_longitude double precision,
  access_notes text,
  is_primary boolean not null default true,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint sites_id_tenant_key unique (id, tenant_id),
  constraint sites_customer_fkey
    foreign key (customer_id, tenant_id)
    references customers (id, tenant_id) on delete restrict
);

create table if not exists equipment (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  customer_id text not null,
  site_id text not null,
  type equipment_type not null,
  brand varchar(80) not null,
  model varchar(120) not null,
  serial varchar(120),
  btu integer not null check (btu > 0),
  voltage varchar(20),
  environment varchar(120),
  indoor_unit varchar(120),
  outdoor_unit varchar(120),
  installed_at timestamptz(3),
  warranty_until timestamptz(3),
  status equipment_status not null default 'ativo',
  notes text,
  tag varchar(40),
  created_by text not null,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint equipment_id_tenant_key unique (id, tenant_id),
  constraint equipment_customer_fkey
    foreign key (customer_id, tenant_id)
    references customers (id, tenant_id) on delete restrict,
  constraint equipment_site_fkey
    foreign key (site_id, tenant_id)
    references sites (id, tenant_id) on delete restrict,
  constraint equipment_created_by_fkey
    foreign key (created_by, tenant_id)
    references users (id, tenant_id) on delete restrict
);

-- 5.4 Catálogo ---------------------------------------------------------------

create table if not exists service_catalog (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  name varchar(160) not null,
  line service_line,
  category service_category not null,
  base_price_cents integer not null check (base_price_cents >= 0),
  unit varchar(24) not null,
  estimated_minutes integer not null check (estimated_minutes >= 0),
  active boolean not null default true,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint service_catalog_id_tenant_key unique (id, tenant_id)
);

-- 5.5 Contratos de manutenção ------------------------------------------------

create table if not exists maintenance_contracts (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  customer_id text not null,
  site_id text not null,
  code varchar(20) not null,
  status maintenance_contract_status not null default 'ativa',
  frequency maintenance_frequency not null,
  billing_mode maintenance_billing_mode not null,
  start_date timestamptz(3) not null,
  end_date timestamptz(3),
  monthly_value_cents integer check (monthly_value_cents >= 0),
  per_visit_value_cents integer check (per_visit_value_cents >= 0),
  next_visit_at timestamptz(3),
  assignee_id text,
  pmoc_enabled boolean not null default false,
  technical_responsible_name varchar(120),
  technical_responsible_document varchar(60),
  art_number varchar(60),
  notes text,
  created_by text not null,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint maintenance_contracts_id_tenant_key unique (id, tenant_id),
  constraint maintenance_contracts_code_key unique (tenant_id, code),
  constraint maintenance_contracts_customer_fkey
    foreign key (customer_id, tenant_id)
    references customers (id, tenant_id) on delete restrict,
  constraint maintenance_contracts_site_fkey
    foreign key (site_id, tenant_id)
    references sites (id, tenant_id) on delete restrict,
  constraint maintenance_contracts_assignee_fkey
    foreign key (assignee_id, tenant_id)
    references users (id, tenant_id) on delete restrict,
  constraint maintenance_contracts_created_by_fkey
    foreign key (created_by, tenant_id)
    references users (id, tenant_id) on delete restrict,
  constraint maintenance_contracts_period_check check (end_date is null or end_date >= start_date)
);

create table if not exists maintenance_contract_equipment (
  contract_id text not null,
  equipment_id text not null,
  tenant_id text not null references tenants (id) on delete restrict,
  created_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  primary key (contract_id, equipment_id),
  constraint maintenance_contract_equipment_contract_fkey
    foreign key (contract_id, tenant_id)
    references maintenance_contracts (id, tenant_id) on delete cascade,
  constraint maintenance_contract_equipment_equipment_fkey
    foreign key (equipment_id, tenant_id)
    references equipment (id, tenant_id) on delete restrict
);

-- 5.6 Orçamentos -------------------------------------------------------------

create table if not exists quotes (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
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
  constraint quotes_id_tenant_key unique (id, tenant_id),
  constraint quotes_number_key unique (tenant_id, number),
  constraint quotes_public_token_key unique (public_token),
  constraint quotes_customer_fkey
    foreign key (customer_id, tenant_id)
    references customers (id, tenant_id) on delete restrict,
  constraint quotes_site_fkey
    foreign key (site_id, tenant_id)
    references sites (id, tenant_id) on delete restrict,
  constraint quotes_created_by_fkey
    foreign key (created_by, tenant_id)
    references users (id, tenant_id) on delete restrict,
  constraint quotes_travel_all_or_nothing_check check (
    (travel_total_cents is null
      and travel_origin_label is null
      and travel_destination_label is null
      and travel_distance_km is null
      and travel_billable_km is null
      and travel_rate_cents_per_km is null
      and travel_round_trip is null)
    or
    (travel_total_cents is not null
      and travel_origin_label is not null
      and travel_destination_label is not null
      and travel_distance_km is not null
      and travel_billable_km is not null
      and travel_rate_cents_per_km is not null
      and travel_round_trip is not null)
  )
);

create table if not exists quote_items (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  quote_id text not null,
  position integer not null default 0,
  description varchar(200) not null,
  service_id text,
  line service_line,
  category service_category not null,
  equipment_id text,
  quantity integer not null check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0),
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint quote_items_quote_fkey
    foreign key (quote_id, tenant_id)
    references quotes (id, tenant_id) on delete cascade,
  constraint quote_items_service_fkey
    foreign key (service_id, tenant_id)
    references service_catalog (id, tenant_id) on delete restrict,
  constraint quote_items_equipment_fkey
    foreign key (equipment_id, tenant_id)
    references equipment (id, tenant_id) on delete restrict
);

-- 5.7 Ordens de serviço ------------------------------------------------------

create table if not exists work_orders (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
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
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint work_orders_id_tenant_key unique (id, tenant_id),
  constraint work_orders_number_key unique (tenant_id, number),
  constraint work_orders_customer_fkey
    foreign key (customer_id, tenant_id)
    references customers (id, tenant_id) on delete restrict,
  constraint work_orders_quote_fkey
    foreign key (quote_id, tenant_id)
    references quotes (id, tenant_id) on delete restrict,
  constraint work_orders_site_fkey
    foreign key (site_id, tenant_id)
    references sites (id, tenant_id) on delete restrict,
  constraint work_orders_contract_fkey
    foreign key (contract_id, tenant_id)
    references maintenance_contracts (id, tenant_id) on delete restrict,
  constraint work_orders_assignee_fkey
    foreign key (assignee_id, tenant_id)
    references users (id, tenant_id) on delete restrict,
  constraint work_orders_created_by_fkey
    foreign key (created_by, tenant_id)
    references users (id, tenant_id) on delete restrict,
  constraint work_orders_created_via_check check (created_via in ('user', 'public', 'system')),
  constraint work_orders_created_via_user_check check (created_via <> 'user' or created_by is not null),
  constraint work_orders_delivered_check check (status <> 'entregue' or delivered_at is not null),
  constraint work_orders_canceled_check check (
    status <> 'cancelada'
    or (canceled_at is not null and cancel_reason is not null and char_length(btrim(cancel_reason)) >= 4)
  ),
  constraint work_orders_travel_all_or_nothing_check check (
    (travel_total_cents is null
      and travel_origin_label is null
      and travel_destination_label is null
      and travel_distance_km is null
      and travel_billable_km is null
      and travel_rate_cents_per_km is null
      and travel_round_trip is null)
    or
    (travel_total_cents is not null
      and travel_origin_label is not null
      and travel_destination_label is not null
      and travel_distance_km is not null
      and travel_billable_km is not null
      and travel_rate_cents_per_km is not null
      and travel_round_trip is not null)
  )
);

create table if not exists work_order_items (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  work_order_id text not null,
  position integer not null default 0,
  piece varchar(120) not null,
  line service_line,
  services service_category[] not null default '{}',
  equipment_id text,
  checklist jsonb,
  measurements jsonb,
  stage work_order_stage not null default 'recebido',
  price_cents integer not null check (price_cents >= 0),
  assignee_id text,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint work_order_items_id_tenant_key unique (id, tenant_id),
  constraint work_order_items_work_order_fkey
    foreign key (work_order_id, tenant_id)
    references work_orders (id, tenant_id) on delete cascade,
  constraint work_order_items_equipment_fkey
    foreign key (equipment_id, tenant_id)
    references equipment (id, tenant_id) on delete restrict,
  constraint work_order_items_assignee_fkey
    foreign key (assignee_id, tenant_id)
    references users (id, tenant_id) on delete restrict,
  constraint work_order_items_checklist_check check (checklist is null or jsonb_typeof(checklist) = 'array'),
  constraint work_order_items_measurements_check check (measurements is null or jsonb_typeof(measurements) = 'object')
);

create table if not exists work_order_stage_history (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  work_order_item_id text not null,
  stage work_order_stage not null,
  actor_id text,
  created_at timestamptz(3) not null default now(),
  constraint work_order_stage_history_item_fkey
    foreign key (work_order_item_id, tenant_id)
    references work_order_items (id, tenant_id) on delete cascade,
  constraint work_order_stage_history_actor_fkey
    foreign key (actor_id, tenant_id)
    references users (id, tenant_id) on delete restrict
);

-- 5.8 Financeiro, agenda, fotos e estoque ------------------------------------

create table if not exists contract_invoices (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  contract_id text not null,
  period_key varchar(7) not null,
  amount_cents integer not null check (amount_cents >= 0),
  due_date timestamptz(3) not null,
  status contract_invoice_status not null default 'aberta',
  paid_at timestamptz(3),
  created_at timestamptz(3) not null default now(),
  constraint contract_invoices_contract_fkey
    foreign key (contract_id, tenant_id)
    references maintenance_contracts (id, tenant_id) on delete cascade,
  constraint contract_invoices_paid_check check (status <> 'paga' or paid_at is not null)
);

create table if not exists photos (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  work_order_id text,
  quote_id text,
  equipment_id text,
  kind photo_kind not null,
  key varchar(320) not null,
  content_type varchar(80) not null,
  size integer not null check (size >= 0),
  storage_provider storage_provider not null default 'local',
  checksum char(64),
  created_by text not null,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint photos_key_key unique (key),
  constraint photos_work_order_fkey
    foreign key (work_order_id, tenant_id)
    references work_orders (id, tenant_id) on delete restrict,
  constraint photos_quote_fkey
    foreign key (quote_id, tenant_id)
    references quotes (id, tenant_id) on delete restrict,
  constraint photos_equipment_fkey
    foreign key (equipment_id, tenant_id)
    references equipment (id, tenant_id) on delete restrict,
  constraint photos_created_by_fkey
    foreign key (created_by, tenant_id)
    references users (id, tenant_id) on delete restrict,
  constraint photos_one_parent_check check (num_nonnulls(work_order_id, quote_id, equipment_id) = 1)
);

create table if not exists payments (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  work_order_id text not null,
  amount_cents integer not null check (amount_cents >= 0),
  method payment_method not null,
  status payment_status not null default 'pendente',
  due_date timestamptz(3) not null,
  paid_at timestamptz(3),
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint payments_work_order_fkey
    foreign key (work_order_id, tenant_id)
    references work_orders (id, tenant_id) on delete restrict,
  constraint payments_paid_check check (status <> 'pago' or paid_at is not null)
);

create table if not exists appointments (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  work_order_id text not null,
  type appointment_type not null,
  starts_at timestamptz(3) not null,
  ends_at timestamptz(3) not null,
  assignee_id text,
  contract_id text,
  notes text,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint appointments_id_tenant_key unique (id, tenant_id),
  constraint appointments_work_order_fkey
    foreign key (work_order_id, tenant_id)
    references work_orders (id, tenant_id) on delete cascade,
  constraint appointments_assignee_fkey
    foreign key (assignee_id, tenant_id)
    references users (id, tenant_id) on delete restrict,
  constraint appointments_contract_fkey
    foreign key (contract_id, tenant_id)
    references maintenance_contracts (id, tenant_id) on delete restrict,
  constraint appointments_period_check check (ends_at > starts_at)
);

create table if not exists maintenance_visits (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  contract_id text not null,
  period_key varchar(7) not null,
  due_date timestamptz(3) not null,
  status maintenance_visit_status not null default 'prevista',
  work_order_id text,
  appointment_id text,
  completed_at timestamptz(3),
  created_at timestamptz(3) not null default now(),
  constraint maintenance_visits_contract_period_key unique (contract_id, period_key),
  constraint maintenance_visits_contract_fkey
    foreign key (contract_id, tenant_id)
    references maintenance_contracts (id, tenant_id) on delete cascade,
  constraint maintenance_visits_work_order_fkey
    foreign key (work_order_id, tenant_id)
    references work_orders (id, tenant_id) on delete restrict,
  constraint maintenance_visits_appointment_fkey
    foreign key (appointment_id, tenant_id)
    references appointments (id, tenant_id) on delete restrict,
  constraint maintenance_visits_period_key_check check (period_key ~ '^[0-9]{4}-[0-9]{2}$')
);

create table if not exists stock_items (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  name varchar(120) not null,
  category varchar(24),
  unit varchar(16) not null,
  balance numeric(12,3) not null default 0 check (balance >= 0),
  minimum numeric(12,3) not null default 0 check (minimum >= 0),
  cost_cents integer not null check (cost_cents >= 0),
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint stock_items_id_tenant_key unique (id, tenant_id),
  constraint stock_items_name_unit_key unique (tenant_id, name, unit),
  constraint stock_items_category_check check (
    category is null or category in ('insumo', 'peca', 'gas', 'epi', 'outro')
  )
);

create table if not exists stock_movements (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  stock_item_id text not null,
  type stock_movement_type not null,
  quantity numeric(12,3) not null,
  reason varchar(200),
  work_order_id text,
  equipment_id text,
  created_by text not null,
  created_at timestamptz(3) not null default now(),
  constraint stock_movements_stock_item_fkey
    foreign key (stock_item_id, tenant_id)
    references stock_items (id, tenant_id) on delete restrict,
  constraint stock_movements_work_order_fkey
    foreign key (work_order_id, tenant_id)
    references work_orders (id, tenant_id) on delete restrict,
  constraint stock_movements_equipment_fkey
    foreign key (equipment_id, tenant_id)
    references equipment (id, tenant_id) on delete restrict,
  constraint stock_movements_created_by_fkey
    foreign key (created_by, tenant_id)
    references users (id, tenant_id) on delete restrict,
  constraint stock_movements_quantity_check check (type = 'ajuste' or quantity > 0)
);

create table if not exists expenses (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  description varchar(200) not null,
  category varchar(80) not null,
  amount_cents integer not null check (amount_cents >= 0),
  due_date timestamptz(3) not null,
  paid_at timestamptz(3),
  status expense_status not null default 'pendente',
  created_at timestamptz(3) not null default now(),
  deleted_at timestamptz(3),
  constraint expenses_paid_check check (status <> 'pago' or paid_at is not null)
);

create table if not exists audit_logs (
  id text primary key,
  tenant_id text not null references tenants (id) on delete restrict,
  actor_type actor_type not null default 'user',
  actor_id text,
  action varchar(80) not null,
  entity varchar(40) not null,
  entity_id varchar(64) not null,
  before jsonb,
  after jsonb,
  created_at timestamptz(3) not null default now(),
  constraint audit_logs_actor_fkey
    foreign key (actor_id, tenant_id)
    references users (id, tenant_id) on delete restrict,
  constraint audit_logs_actor_type_check check (actor_type <> 'user' or actor_id is not null)
);


-- -----------------------------------------------------------------------------
-- 6. Tabelas de controle (4)
-- -----------------------------------------------------------------------------

create table if not exists lavo_meta (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz(3) not null default now()
);

create table if not exists lavo_state_tenant (
  tenant_id text primary key references tenants (id) on delete restrict,
  data jsonb not null,
  updated_at timestamptz(3) not null default now()
);

create table if not exists lavo_migration_runs (
  id text primary key,
  started_at timestamptz(3) not null default now(),
  finished_at timestamptz(3),
  source_sha256 char(64),
  counts jsonb,
  status varchar(16) not null default 'running',
  notes text,
  constraint lavo_migration_runs_status_check check (status in ('running', 'ok', 'failed', 'shadow_error'))
);

-- Legado: documento jsonb global. Congelado após o cutover; só o migrator
-- alcança. Sem grant e sem policy para o app (§3.1/§5).
create table if not exists lavo_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz(3) not null default now()
);


-- -----------------------------------------------------------------------------
-- 7. Índices
--    Um por consulta real do inventário §1.2. Todo tenant_id tem índice com
--    essa coluna na frente (o teste estático verifica).
-- -----------------------------------------------------------------------------

-- tenants
create unique index if not exists tenants_document_unique
  on tenants (document) where document <> '';

-- users
create unique index if not exists users_email_unique on users (lower(email));
create index if not exists users_tenant_role_idx on users (tenant_id, role);
create index if not exists users_tenant_active_idx on users (tenant_id, active);
create index if not exists users_tenant_deleted_idx on users (tenant_id, deleted_at);

-- subscriptions (unique (tenant_id) já cria índice)
-- subscription_invoices
create index if not exists subscription_invoices_tenant_status_due_idx
  on subscription_invoices (tenant_id, status, due_date);
create index if not exists subscription_invoices_subscription_idx
  on subscription_invoices (subscription_id);

-- customers
create unique index if not exists customers_document_unique
  on customers (tenant_id, document)
  where document is not null and document <> '';
create index if not exists customers_tenant_name_idx on customers (tenant_id, name);
create index if not exists customers_tenant_created_idx on customers (tenant_id, created_at);
create index if not exists customers_tenant_deleted_idx on customers (tenant_id, deleted_at);

-- sites
create index if not exists sites_tenant_customer_idx on sites (tenant_id, customer_id);
create unique index if not exists sites_primary_unique
  on sites (tenant_id, customer_id)
  where is_primary and deleted_at is null;

-- equipment
create index if not exists equipment_tenant_customer_idx on equipment (tenant_id, customer_id);
create index if not exists equipment_tenant_site_idx on equipment (tenant_id, site_id);
create index if not exists equipment_tenant_status_idx on equipment (tenant_id, status);
create unique index if not exists equipment_tag_unique
  on equipment (tenant_id, tag)
  where tag is not null and tag <> '';

-- service_catalog
create index if not exists service_catalog_tenant_active_idx on service_catalog (tenant_id, active);
create index if not exists service_catalog_tenant_category_idx on service_catalog (tenant_id, category);

-- quotes
create index if not exists quotes_tenant_status_idx on quotes (tenant_id, status);
create index if not exists quotes_tenant_customer_idx on quotes (tenant_id, customer_id);
create index if not exists quotes_tenant_valid_until_idx on quotes (tenant_id, valid_until);
create index if not exists quotes_tenant_deleted_idx on quotes (tenant_id, deleted_at);

-- quote_items
create index if not exists quote_items_quote_position_idx on quote_items (quote_id, position);
create index if not exists quote_items_tenant_service_idx on quote_items (tenant_id, service_id);

-- work_orders
create index if not exists work_orders_tenant_status_idx on work_orders (tenant_id, status);
create index if not exists work_orders_tenant_customer_idx on work_orders (tenant_id, customer_id);
create index if not exists work_orders_tenant_deadline_idx on work_orders (tenant_id, deadline);
create index if not exists work_orders_tenant_scheduled_idx on work_orders (tenant_id, scheduled_at);
create index if not exists work_orders_tenant_assignee_status_idx on work_orders (tenant_id, assignee_id, status);
create index if not exists work_orders_tenant_deleted_idx on work_orders (tenant_id, deleted_at);
create index if not exists work_orders_quote_idx on work_orders (quote_id);
create index if not exists work_orders_contract_idx on work_orders (contract_id);

-- work_order_items
create index if not exists work_order_items_order_position_idx on work_order_items (work_order_id, position);
create index if not exists work_order_items_tenant_stage_idx on work_order_items (tenant_id, stage);
create index if not exists work_order_items_tenant_assignee_idx on work_order_items (tenant_id, assignee_id);
create index if not exists work_order_items_services_gin on work_order_items using gin (services);

-- work_order_stage_history
create index if not exists work_order_stage_history_item_created_idx
  on work_order_stage_history (work_order_item_id, created_at);
create index if not exists work_order_stage_history_tenant_stage_idx
  on work_order_stage_history (tenant_id, stage);

-- maintenance_contracts
create index if not exists maintenance_contracts_tenant_status_idx
  on maintenance_contracts (tenant_id, status);
create index if not exists maintenance_contracts_tenant_customer_idx
  on maintenance_contracts (tenant_id, customer_id);
create index if not exists maintenance_contracts_tenant_next_visit_idx
  on maintenance_contracts (tenant_id, next_visit_at);

-- maintenance_contract_equipment
create index if not exists maintenance_contract_equipment_tenant_equipment_idx
  on maintenance_contract_equipment (tenant_id, equipment_id);

-- maintenance_visits
create index if not exists maintenance_visits_tenant_status_due_idx
  on maintenance_visits (tenant_id, status, due_date);

-- contract_invoices
create index if not exists contract_invoices_tenant_status_due_idx
  on contract_invoices (tenant_id, status, due_date);
create index if not exists contract_invoices_contract_idx
  on contract_invoices (contract_id);

-- photos
create index if not exists photos_tenant_work_order_idx on photos (tenant_id, work_order_id);
create index if not exists photos_tenant_quote_idx on photos (tenant_id, quote_id);
create index if not exists photos_tenant_kind_idx on photos (tenant_id, kind);

-- payments
create index if not exists payments_tenant_status_due_idx on payments (tenant_id, status, due_date);
create index if not exists payments_work_order_idx on payments (work_order_id);
create index if not exists payments_tenant_paid_idx on payments (tenant_id, paid_at);

-- appointments
create index if not exists appointments_tenant_starts_idx on appointments (tenant_id, starts_at);
create index if not exists appointments_tenant_assignee_starts_idx
  on appointments (tenant_id, assignee_id, starts_at);
create index if not exists appointments_work_order_idx on appointments (work_order_id);

-- stock_items
create index if not exists stock_items_tenant_deleted_idx on stock_items (tenant_id, deleted_at);

-- stock_movements
create index if not exists stock_movements_tenant_item_created_idx
  on stock_movements (tenant_id, stock_item_id, created_at);
create index if not exists stock_movements_work_order_idx on stock_movements (work_order_id);

-- expenses
create index if not exists expenses_tenant_status_due_idx on expenses (tenant_id, status, due_date);
create index if not exists expenses_tenant_paid_idx on expenses (tenant_id, paid_at);

-- audit_logs
create index if not exists audit_logs_tenant_created_idx on audit_logs (tenant_id, created_at);
create index if not exists audit_logs_tenant_entity_idx on audit_logs (tenant_id, entity, entity_id);
create index if not exists audit_logs_actor_created_idx on audit_logs (actor_id, created_at);

-- lavo_migration_runs
create index if not exists lavo_migration_runs_started_idx on lavo_migration_runs (started_at);


-- -----------------------------------------------------------------------------
-- 8. Metadados globais
--    schema_version = 2: mesma versão do DatabaseShape do backup de 13/12.
--    seeded_at preserva o contrato de string ISO; o import atualiza no cutover.
-- -----------------------------------------------------------------------------

insert into lavo_meta (key, value)
values
  ('schema_version', to_jsonb(2)),
  ('seeded_at', to_jsonb('2026-12-12T23:43:46.349Z'::text))
on conflict (key) do nothing;


-- -----------------------------------------------------------------------------
-- 9. Triggers
-- -----------------------------------------------------------------------------

-- updated_at condicional: se o chamador não mudou o valor, o banco preenche.
-- Se mudou (round-trip do domínio), o valor do domínio é preservado — sem isso
-- o checksum do snapshot nunca fecha (§1.1).
create or replace function set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if new.updated_at is not distinct from old.updated_at then
    new.updated_at := now();
  end if;
  return new;
end $$;

do $$
declare
  t text;
  tabelas text[] := array[
    'tenants', 'users', 'subscriptions', 'subscription_invoices', 'customers',
    'sites', 'equipment', 'service_catalog', 'quotes', 'quote_items',
    'work_orders', 'work_order_items', 'maintenance_contracts', 'photos',
    'payments', 'appointments', 'stock_items'
  ];
begin
  foreach t in array tabelas loop
    execute format('drop trigger if exists %I on %I', t || '_set_updated_at', t);
    execute format(
      'create trigger %I before update on %I for each row execute function set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end $$;

-- Imutabilidade: auditoria, histórico de etapas e razão de estoque recusam
-- UPDATE; DELETE só para o migrator/postgres (retenção). A aplicação só faz
-- INSERT nesses três (e não recebe UPDATE/DELETE nos grants).
create or replace function forbid_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'DELETE' and current_user in ('lavo_migrator', 'postgres') then
    return old;
  end if;

  raise exception '% é append-only; corrija com um novo registro', tg_table_name
    using errcode = 'restrict_violation';
end $$;

do $$
declare
  t text;
  tabelas text[] := array['audit_logs', 'work_order_stage_history', 'stock_movements'];
begin
  foreach t in array tabelas loop
    execute format('drop trigger if exists %I on %I', t || '_immutable', t);
    execute format(
      'create trigger %I before update or delete on %I for each row execute function forbid_mutation()',
      t || '_immutable', t
    );
  end loop;
end $$;


-- -----------------------------------------------------------------------------
-- 10. Funções de RLS e bootstrap
-- -----------------------------------------------------------------------------

-- GUC ausente/vazia => NULL => nenhuma linha passa (falha fechada, sem cast).
create or replace function app_current_tenant()
returns text
language sql
stable
parallel safe
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
  select nullif(current_setting('app.tenant_id', true), '')
$$;

-- Login: única leitura global por e-mail. Devolve o mínimo necessário.
create or replace function app_login_lookup(p_email text)
returns table (
  id text,
  tenant_id text,
  role "Role",
  password_hash text,
  active boolean,
  session_version integer
)
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select u.id, u.tenant_id, u.role, u.password_hash, u.active, u.session_version
  from users u
  where u.email = lower(btrim(p_email))
    and u.deleted_at is null
  limit 1
$$;

-- Token público do orçamento: resolve apenas o tenant dono.
create or replace function app_quote_tenant_by_token(p_token text)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select q.tenant_id
  from quotes q
  where q.public_token = p_token
    and q.deleted_at is null
  limit 1
$$;

-- Signup: tenant + owner + assinatura + auditoria em uma transação.
-- Recebe o hash já calculado no app; nunca uma senha em texto.
create or replace function app_signup(
  p_tenant_id text,
  p_user_id text,
  p_subscription_id text,
  p_audit_id text,
  p_company text,
  p_document text,
  p_phone text,
  p_name text,
  p_email text,
  p_password_hash text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_email text := lower(btrim(p_email));
begin
  if exists (select 1 from users where email = v_email and deleted_at is null) then
    raise exception 'email_exists' using errcode = '23505';
  end if;

  insert into tenants (
    id, name, document, phone, email, plan, segments,
    onboarding_completed, created_at, updated_at
  )
  values (
    p_tenant_id, p_company, coalesce(p_document, ''), p_phone, v_email,
    'essencial', '{}'::service_line[], false, now(), now()
  );

  insert into users (
    id, tenant_id, name, email, role, phone, password_hash,
    active, session_version, created_at, updated_at
  )
  values (
    p_user_id, p_tenant_id, p_name, v_email, 'owner', p_phone,
    p_password_hash, true, 0, now(), now()
  );

  insert into subscriptions (
    id, tenant_id, plan, status, cycle_start, cycle_end, provider, created_at, updated_at
  )
  values (
    p_subscription_id, p_tenant_id, 'essencial', 'trial', now(),
    now() + interval '14 days', 'manual', now(), now()
  );

  insert into audit_logs (
    id, tenant_id, actor_type, actor_id, action, entity, entity_id, after, created_at
  )
  values (
    p_audit_id, p_tenant_id, 'user', p_user_id, 'tenant.created', 'Tenant',
    p_tenant_id, jsonb_build_object('company', p_company, 'consent', true), now()
  );

  return p_tenant_id;
end $$;

-- Snapshot por tenant: 1 round trip, chaves do DatabaseShape, RLS aplicada.
-- Sem argumento de tenant: o tenant vem da GUC. Arrays ordenados de forma
-- determinística e datas no formato de toISOString().
create or replace function app_tenant_snapshot()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
  with me as (
    select t.*
    from tenants t
    where t.id = app_current_tenant()
      and t.deleted_at is null
  )
  select jsonb_build_object(
    'version', coalesce(
      (select (value #>> '{}')::int from lavo_meta where key = 'schema_version'),
      2
    ),
    'seededAt', coalesce(
      (select value #>> '{}' from lavo_meta where key = 'seeded_at'),
      ''
    ),
    'tenants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'name', t.name,
        'document', t.document,
        'phone', t.phone,
        'email', t.email,
        'plan', t.plan,
        'logoUrl', t.logo_url,
        'segments', t.segments,
        'onboardingCompleted', t.onboarding_completed,
        'technicalResponsibleName', t.technical_responsible_name,
        'technicalResponsibleDocument', t.technical_responsible_document,
        'artNumber', t.art_number,
        'createdAt', to_char(t.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) order by t.created_at, t.id)
      from me t
    ), '[]'::jsonb),
    'users', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id,
        'tenantId', u.tenant_id,
        'name', u.name,
        'email', u.email,
        'role', u.role,
        'phone', u.phone,
        'passwordHash', u.password_hash,
        'active', u.active,
        'sessionVersion', u.session_version,
        'createdAt', to_char(u.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) order by u.created_at, u.id)
      from users u
      where u.tenant_id = app_current_tenant()
        and u.deleted_at is null
    ), '[]'::jsonb),
    'customers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'tenantId', c.tenant_id,
        'type', c.type,
        'name', c.name,
        'document', c.document,
        'phone', c.phone,
        'email', c.email,
        'address', case when c.address_cep is null then null else jsonb_build_object(
          'cep', c.address_cep,
          'street', c.address_street,
          'number', c.address_number,
          'complement', c.address_complement,
          'district', c.address_district,
          'city', c.address_city,
          'state', c.address_state,
          'latitude', c.address_latitude,
          'longitude', c.address_longitude
        ) end,
        'consent', jsonb_build_object(
          'granted', c.consent_granted,
          'at', to_char(c.consent_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'source', c.consent_source
        ),
        'origin', c.origin,
        'notes', c.notes,
        'createdAt', to_char(c.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'updatedAt', to_char(c.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'createdBy', c.created_by
      ) order by c.created_at, c.id)
      from customers c
      where c.tenant_id = app_current_tenant()
        and c.deleted_at is null
    ), '[]'::jsonb),
    'sites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'tenantId', s.tenant_id,
        'customerId', s.customer_id,
        'label', s.label,
        'address', case when s.address_cep is null then null else jsonb_build_object(
          'cep', s.address_cep,
          'street', s.address_street,
          'number', s.address_number,
          'complement', s.address_complement,
          'district', s.address_district,
          'city', s.address_city,
          'state', s.address_state,
          'latitude', s.address_latitude,
          'longitude', s.address_longitude
        ) end,
        'accessNotes', s.access_notes,
        'isPrimary', s.is_primary,
        'createdAt', to_char(s.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'updatedAt', to_char(s.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) order by s.created_at, s.id)
      from sites s
      where s.tenant_id = app_current_tenant()
        and s.deleted_at is null
    ), '[]'::jsonb),
    'equipment', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'tenantId', e.tenant_id,
        'customerId', e.customer_id,
        'siteId', e.site_id,
        'type', e.type,
        'brand', e.brand,
        'model', e.model,
        'serial', e.serial,
        'btu', e.btu,
        'voltage', e.voltage,
        'environment', e.environment,
        'indoorUnit', e.indoor_unit,
        'outdoorUnit', e.outdoor_unit,
        'installedAt', to_char(e.installed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'warrantyUntil', to_char(e.warranty_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'status', e.status,
        'notes', e.notes,
        'tag', e.tag,
        'createdAt', to_char(e.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'updatedAt', to_char(e.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'createdBy', e.created_by
      ) order by e.created_at, e.id)
      from equipment e
      where e.tenant_id = app_current_tenant()
        and e.deleted_at is null
    ), '[]'::jsonb),
    'catalog', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sc.id,
        'tenantId', sc.tenant_id,
        'name', sc.name,
        'line', sc.line,
        'category', sc.category,
        'basePriceCents', sc.base_price_cents,
        'unit', sc.unit,
        'estimatedMinutes', sc.estimated_minutes,
        'active', sc.active,
        'createdAt', to_char(sc.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) order by sc.created_at, sc.id)
      from service_catalog sc
      where sc.tenant_id = app_current_tenant()
        and sc.deleted_at is null
    ), '[]'::jsonb),
    'quotes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id,
        'tenantId', q.tenant_id,
        'number', q.number,
        'customerId', q.customer_id,
        'line', q.line,
        'siteId', q.site_id,
        'status', q.status,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', qi.id,
            'description', qi.description,
            'serviceId', qi.service_id,
            'line', qi.line,
            'category', qi.category,
            'equipmentId', qi.equipment_id,
            'quantity', qi.quantity,
            'unitPriceCents', qi.unit_price_cents
          ) order by qi.position, qi.id)
          from quote_items qi
          where qi.quote_id = q.id
            and qi.tenant_id = q.tenant_id
            and qi.deleted_at is null
        ), '[]'::jsonb),
        'discountCents', q.discount_cents,
        'totalCents', q.total_cents,
        'validUntil', to_char(q.valid_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'notes', q.notes,
        'travel', case when q.travel_total_cents is null then null else jsonb_build_object(
          'originLabel', q.travel_origin_label,
          'destinationLabel', q.travel_destination_label,
          'distanceKm', q.travel_distance_km,
          'billableKm', q.travel_billable_km,
          'rateCentsPerKm', q.travel_rate_cents_per_km,
          'totalCents', q.travel_total_cents,
          'roundTrip', q.travel_round_trip
        ) end,
        'publicToken', q.public_token,
        'createdAt', to_char(q.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'updatedAt', to_char(q.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'sentAt', to_char(q.sent_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'approvedAt', to_char(q.approved_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'createdBy', q.created_by
      ) order by q.created_at, q.id)
      from quotes q
      where q.tenant_id = app_current_tenant()
        and q.deleted_at is null
    ), '[]'::jsonb),
    'workOrders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'tenantId', o.tenant_id,
        'number', o.number,
        'customerId', o.customer_id,
        'quoteId', o.quote_id,
        'line', o.line,
        'siteId', o.site_id,
        'contractId', o.contract_id,
        'status', o.status,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', wi.id,
            'piece', wi.piece,
            'line', wi.line,
            'services', to_jsonb(wi.services),
            'equipmentId', wi.equipment_id,
            'checklist', wi.checklist,
            'measurements', wi.measurements,
            'stage', wi.stage,
            'priceCents', wi.price_cents,
            'assigneeId', wi.assignee_id,
            'stageHistory', coalesce((
              select jsonb_agg(jsonb_build_object(
                'stage', h.stage,
                'at', to_char(h.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                'by', coalesce(h.actor_id, 'public')
              ) order by h.created_at, h.id)
              from work_order_stage_history h
              where h.work_order_item_id = wi.id
                and h.tenant_id = wi.tenant_id
            ), '[]'::jsonb)
          ) order by wi.position, wi.id)
          from work_order_items wi
          where wi.work_order_id = o.id
            and wi.tenant_id = o.tenant_id
            and wi.deleted_at is null
        ), '[]'::jsonb),
        'deadline', to_char(o.deadline at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'scheduledAt', to_char(o.scheduled_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'address', case when o.address_cep is null then null else jsonb_build_object(
          'cep', o.address_cep,
          'street', o.address_street,
          'number', o.address_number,
          'complement', o.address_complement,
          'district', o.address_district,
          'city', o.address_city,
          'state', o.address_state,
          'latitude', o.address_latitude,
          'longitude', o.address_longitude
        ) end,
        'totalCents', o.total_cents,
        'travel', case when o.travel_total_cents is null then null else jsonb_build_object(
          'originLabel', o.travel_origin_label,
          'destinationLabel', o.travel_destination_label,
          'distanceKm', o.travel_distance_km,
          'billableKm', o.travel_billable_km,
          'rateCentsPerKm', o.travel_rate_cents_per_km,
          'totalCents', o.travel_total_cents,
          'roundTrip', o.travel_round_trip
        ) end,
        'notes', o.notes,
        'internalNotes', o.internal_notes,
        'assigneeId', o.assignee_id,
        'createdAt', to_char(o.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'updatedAt', to_char(o.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'deliveredAt', to_char(o.delivered_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'canceledAt', to_char(o.canceled_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'cancelReason', o.cancel_reason,
        'createdBy', coalesce(o.created_by, 'public'),
        'createdVia', o.created_via
      ) order by o.created_at, o.id)
      from work_orders o
      where o.tenant_id = app_current_tenant()
        and o.deleted_at is null
    ), '[]'::jsonb),
    'maintenanceContracts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', mc.id,
        'tenantId', mc.tenant_id,
        'customerId', mc.customer_id,
        'siteId', mc.site_id,
        'code', mc.code,
        'status', mc.status,
        'frequency', mc.frequency,
        'billingMode', mc.billing_mode,
        'startDate', to_char(mc.start_date at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'endDate', to_char(mc.end_date at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'monthlyValueCents', mc.monthly_value_cents,
        'perVisitValueCents', mc.per_visit_value_cents,
        'nextVisitAt', to_char(mc.next_visit_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'assigneeId', mc.assignee_id,
        'pmocEnabled', mc.pmoc_enabled,
        'technicalResponsibleName', mc.technical_responsible_name,
        'technicalResponsibleDocument', mc.technical_responsible_document,
        'artNumber', mc.art_number,
        'notes', mc.notes,
        'createdAt', to_char(mc.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'updatedAt', to_char(mc.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'createdBy', mc.created_by
      ) order by mc.created_at, mc.id)
      from maintenance_contracts mc
      where mc.tenant_id = app_current_tenant()
        and mc.deleted_at is null
    ), '[]'::jsonb),
    'maintenanceContractEquipment', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tenantId', mce.tenant_id,
        'contractId', mce.contract_id,
        'equipmentId', mce.equipment_id,
        'createdAt', to_char(mce.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) order by mce.created_at, mce.contract_id, mce.equipment_id)
      from maintenance_contract_equipment mce
      where mce.tenant_id = app_current_tenant()
        and mce.deleted_at is null
    ), '[]'::jsonb),
    'maintenanceVisits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', mv.id,
        'tenantId', mv.tenant_id,
        'contractId', mv.contract_id,
        'periodKey', mv.period_key,
        'dueDate', to_char(mv.due_date at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'status', mv.status,
        'workOrderId', mv.work_order_id,
        'appointmentId', mv.appointment_id,
        'completedAt', to_char(mv.completed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'createdAt', to_char(mv.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) order by mv.created_at, mv.id)
      from maintenance_visits mv
      where mv.tenant_id = app_current_tenant()
    ), '[]'::jsonb),
    'contractInvoices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ci.id,
        'tenantId', ci.tenant_id,
        'contractId', ci.contract_id,
        'periodKey', ci.period_key,
        'amountCents', ci.amount_cents,
        'dueDate', to_char(ci.due_date at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'status', ci.status,
        'paidAt', to_char(ci.paid_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'createdAt', to_char(ci.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) order by ci.created_at, ci.id)
      from contract_invoices ci
      where ci.tenant_id = app_current_tenant()
    ), '[]'::jsonb),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'tenantId', p.tenant_id,
        'workOrderId', p.work_order_id,
        'quoteId', p.quote_id,
        'equipmentId', p.equipment_id,
        'kind', p.kind,
        'key', p.key,
        'contentType', p.content_type,
        'size', p.size,
        'storageProvider', p.storage_provider,
        'checksum', p.checksum,
        'createdAt', to_char(p.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'createdBy', p.created_by
      ) order by p.created_at, p.id)
      from photos p
      where p.tenant_id = app_current_tenant()
        and p.deleted_at is null
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pay.id,
        'tenantId', pay.tenant_id,
        'workOrderId', pay.work_order_id,
        'amountCents', pay.amount_cents,
        'method', pay.method,
        'status', pay.status,
        'dueDate', to_char(pay.due_date at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'paidAt', to_char(pay.paid_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'createdAt', to_char(pay.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) order by pay.created_at, pay.id)
      from payments pay
      where pay.tenant_id = app_current_tenant()
        and pay.deleted_at is null
    ), '[]'::jsonb),
    'appointments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'tenantId', a.tenant_id,
        'workOrderId', a.work_order_id,
        'type', a.type,
        'startsAt', to_char(a.starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'endsAt', to_char(a.ends_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'assigneeId', a.assignee_id,
        'contractId', a.contract_id,
        'notes', a.notes,
        'createdAt', to_char(a.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) order by a.created_at, a.id)
      from appointments a
      where a.tenant_id = app_current_tenant()
        and a.deleted_at is null
    ), '[]'::jsonb),
    'stockItems', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', si.id,
        'tenantId', si.tenant_id,
        'name', si.name,
        'category', si.category,
        'unit', si.unit,
        'balance', si.balance,
        'minimum', si.minimum,
        'costCents', si.cost_cents,
        'createdAt', to_char(si.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'updatedAt', to_char(si.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) order by si.created_at, si.id)
      from stock_items si
      where si.tenant_id = app_current_tenant()
        and si.deleted_at is null
    ), '[]'::jsonb),
    'stockMovements', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sm.id,
        'tenantId', sm.tenant_id,
        'stockItemId', sm.stock_item_id,
        'type', sm.type,
        'quantity', sm.quantity,
        'reason', sm.reason,
        'workOrderId', sm.work_order_id,
        'equipmentId', sm.equipment_id,
        'createdAt', to_char(sm.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'createdBy', sm.created_by
      ) order by sm.created_at, sm.id)
      from stock_movements sm
      where sm.tenant_id = app_current_tenant()
    ), '[]'::jsonb),
    'expenses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ex.id,
        'tenantId', ex.tenant_id,
        'description', ex.description,
        'category', ex.category,
        'amountCents', ex.amount_cents,
        'dueDate', to_char(ex.due_date at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'paidAt', to_char(ex.paid_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'status', ex.status
      ) order by ex.created_at, ex.id)
      from expenses ex
      where ex.tenant_id = app_current_tenant()
        and ex.deleted_at is null
    ), '[]'::jsonb),
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sub.id,
        'tenantId', sub.tenant_id,
        'plan', sub.plan,
        'status', sub.status,
        'cycleStart', to_char(sub.cycle_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'cycleEnd', to_char(sub.cycle_end at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'provider', sub.provider,
        'externalId', sub.external_id,
        'invoices', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', sinv.id,
            'amountCents', sinv.amount_cents,
            'status', sinv.status,
            'dueDate', to_char(sinv.due_date at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          ) order by sinv.due_date, sinv.id)
          from subscription_invoices sinv
          where sinv.subscription_id = sub.id
            and sinv.tenant_id = sub.tenant_id
            and sinv.deleted_at is null
        ), '[]'::jsonb)
      ) order by sub.created_at, sub.id)
      from subscriptions sub
      where sub.tenant_id = app_current_tenant()
        and sub.deleted_at is null
    ), '[]'::jsonb),
    'auditLogs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', al.id,
        'tenantId', al.tenant_id,
        'actorId', al.actor_id,
        'actorType', al.actor_type,
        'action', al.action,
        'entity', al.entity,
        'entityId', al.entity_id,
        'before', al.before,
        'after', al.after,
        'createdAt', to_char(al.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) order by al.created_at, al.id)
      from audit_logs al
      where al.tenant_id = app_current_tenant()
    ), '[]'::jsonb)
  );
$$;


-- -----------------------------------------------------------------------------
-- 11. Row Level Security — ENABLE + FORCE e policy por comando.
--     Predicado único: tenant_id = app_current_tenant(). Sem GUC, NULL, zero
--     linhas (falha fechada). tenants usa id = app_current_tenant().
-- -----------------------------------------------------------------------------

-- tenants
alter table tenants enable row level security;
alter table tenants force row level security;
drop policy if exists tenants_select on tenants;
create policy tenants_select on tenants for select to lavo_app using (id = public.app_current_tenant());
drop policy if exists tenants_update on tenants;
create policy tenants_update on tenants for update to lavo_app using (id = public.app_current_tenant()) with check (id = public.app_current_tenant());
drop policy if exists tenants_delete on tenants;
create policy tenants_delete on tenants for delete to lavo_app using (false);

-- users
alter table users enable row level security;
alter table users force row level security;
drop policy if exists users_select on users;
create policy users_select on users for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists users_insert on users;
create policy users_insert on users for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists users_update on users;
create policy users_update on users for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists users_delete on users;
create policy users_delete on users for delete to lavo_app using (false);

-- subscriptions
alter table subscriptions enable row level security;
alter table subscriptions force row level security;
drop policy if exists subscriptions_select on subscriptions;
create policy subscriptions_select on subscriptions for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists subscriptions_insert on subscriptions;
create policy subscriptions_insert on subscriptions for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists subscriptions_update on subscriptions;
create policy subscriptions_update on subscriptions for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists subscriptions_delete on subscriptions;
create policy subscriptions_delete on subscriptions for delete to lavo_app using (false);

-- subscription_invoices
alter table subscription_invoices enable row level security;
alter table subscription_invoices force row level security;
drop policy if exists subscription_invoices_select on subscription_invoices;
create policy subscription_invoices_select on subscription_invoices for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists subscription_invoices_insert on subscription_invoices;
create policy subscription_invoices_insert on subscription_invoices for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists subscription_invoices_update on subscription_invoices;
create policy subscription_invoices_update on subscription_invoices for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists subscription_invoices_delete on subscription_invoices;
create policy subscription_invoices_delete on subscription_invoices for delete to lavo_app using (false);

-- customers
alter table customers enable row level security;
alter table customers force row level security;
drop policy if exists customers_select on customers;
create policy customers_select on customers for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists customers_insert on customers;
create policy customers_insert on customers for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists customers_update on customers;
create policy customers_update on customers for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists customers_delete on customers;
create policy customers_delete on customers for delete to lavo_app using (false);

-- sites
alter table sites enable row level security;
alter table sites force row level security;
drop policy if exists sites_select on sites;
create policy sites_select on sites for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists sites_insert on sites;
create policy sites_insert on sites for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists sites_update on sites;
create policy sites_update on sites for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists sites_delete on sites;
create policy sites_delete on sites for delete to lavo_app using (false);

-- equipment
alter table equipment enable row level security;
alter table equipment force row level security;
drop policy if exists equipment_select on equipment;
create policy equipment_select on equipment for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists equipment_insert on equipment;
create policy equipment_insert on equipment for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists equipment_update on equipment;
create policy equipment_update on equipment for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists equipment_delete on equipment;
create policy equipment_delete on equipment for delete to lavo_app using (false);

-- service_catalog
alter table service_catalog enable row level security;
alter table service_catalog force row level security;
drop policy if exists service_catalog_select on service_catalog;
create policy service_catalog_select on service_catalog for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists service_catalog_insert on service_catalog;
create policy service_catalog_insert on service_catalog for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists service_catalog_update on service_catalog;
create policy service_catalog_update on service_catalog for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists service_catalog_delete on service_catalog;
create policy service_catalog_delete on service_catalog for delete to lavo_app using (false);

-- quotes
alter table quotes enable row level security;
alter table quotes force row level security;
drop policy if exists quotes_select on quotes;
create policy quotes_select on quotes for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists quotes_insert on quotes;
create policy quotes_insert on quotes for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists quotes_update on quotes;
create policy quotes_update on quotes for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists quotes_delete on quotes;
create policy quotes_delete on quotes for delete to lavo_app using (false);

-- quote_items
alter table quote_items enable row level security;
alter table quote_items force row level security;
drop policy if exists quote_items_select on quote_items;
create policy quote_items_select on quote_items for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists quote_items_insert on quote_items;
create policy quote_items_insert on quote_items for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists quote_items_update on quote_items;
create policy quote_items_update on quote_items for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists quote_items_delete on quote_items;
create policy quote_items_delete on quote_items for delete to lavo_app using (false);

-- work_orders
alter table work_orders enable row level security;
alter table work_orders force row level security;
drop policy if exists work_orders_select on work_orders;
create policy work_orders_select on work_orders for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists work_orders_insert on work_orders;
create policy work_orders_insert on work_orders for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists work_orders_update on work_orders;
create policy work_orders_update on work_orders for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists work_orders_delete on work_orders;
create policy work_orders_delete on work_orders for delete to lavo_app using (false);

-- work_order_items
alter table work_order_items enable row level security;
alter table work_order_items force row level security;
drop policy if exists work_order_items_select on work_order_items;
create policy work_order_items_select on work_order_items for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists work_order_items_insert on work_order_items;
create policy work_order_items_insert on work_order_items for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists work_order_items_update on work_order_items;
create policy work_order_items_update on work_order_items for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists work_order_items_delete on work_order_items;
create policy work_order_items_delete on work_order_items for delete to lavo_app using (false);

-- work_order_stage_history
alter table work_order_stage_history enable row level security;
alter table work_order_stage_history force row level security;
drop policy if exists work_order_stage_history_select on work_order_stage_history;
create policy work_order_stage_history_select on work_order_stage_history for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists work_order_stage_history_insert on work_order_stage_history;
create policy work_order_stage_history_insert on work_order_stage_history for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists work_order_stage_history_update on work_order_stage_history;
create policy work_order_stage_history_update on work_order_stage_history for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists work_order_stage_history_delete on work_order_stage_history;
create policy work_order_stage_history_delete on work_order_stage_history for delete to lavo_app using (false);

-- maintenance_contracts
alter table maintenance_contracts enable row level security;
alter table maintenance_contracts force row level security;
drop policy if exists maintenance_contracts_select on maintenance_contracts;
create policy maintenance_contracts_select on maintenance_contracts for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists maintenance_contracts_insert on maintenance_contracts;
create policy maintenance_contracts_insert on maintenance_contracts for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists maintenance_contracts_update on maintenance_contracts;
create policy maintenance_contracts_update on maintenance_contracts for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists maintenance_contracts_delete on maintenance_contracts;
create policy maintenance_contracts_delete on maintenance_contracts for delete to lavo_app using (false);

-- maintenance_contract_equipment
alter table maintenance_contract_equipment enable row level security;
alter table maintenance_contract_equipment force row level security;
drop policy if exists maintenance_contract_equipment_select on maintenance_contract_equipment;
create policy maintenance_contract_equipment_select on maintenance_contract_equipment for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists maintenance_contract_equipment_insert on maintenance_contract_equipment;
create policy maintenance_contract_equipment_insert on maintenance_contract_equipment for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists maintenance_contract_equipment_update on maintenance_contract_equipment;
create policy maintenance_contract_equipment_update on maintenance_contract_equipment for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists maintenance_contract_equipment_delete on maintenance_contract_equipment;
create policy maintenance_contract_equipment_delete on maintenance_contract_equipment for delete to lavo_app using (false);

-- maintenance_visits
alter table maintenance_visits enable row level security;
alter table maintenance_visits force row level security;
drop policy if exists maintenance_visits_select on maintenance_visits;
create policy maintenance_visits_select on maintenance_visits for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists maintenance_visits_insert on maintenance_visits;
create policy maintenance_visits_insert on maintenance_visits for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists maintenance_visits_update on maintenance_visits;
create policy maintenance_visits_update on maintenance_visits for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists maintenance_visits_delete on maintenance_visits;
create policy maintenance_visits_delete on maintenance_visits for delete to lavo_app using (false);

-- contract_invoices
alter table contract_invoices enable row level security;
alter table contract_invoices force row level security;
drop policy if exists contract_invoices_select on contract_invoices;
create policy contract_invoices_select on contract_invoices for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists contract_invoices_insert on contract_invoices;
create policy contract_invoices_insert on contract_invoices for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists contract_invoices_update on contract_invoices;
create policy contract_invoices_update on contract_invoices for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists contract_invoices_delete on contract_invoices;
create policy contract_invoices_delete on contract_invoices for delete to lavo_app using (false);

-- photos
alter table photos enable row level security;
alter table photos force row level security;
drop policy if exists photos_select on photos;
create policy photos_select on photos for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists photos_insert on photos;
create policy photos_insert on photos for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists photos_update on photos;
create policy photos_update on photos for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists photos_delete on photos;
create policy photos_delete on photos for delete to lavo_app using (false);

-- payments
alter table payments enable row level security;
alter table payments force row level security;
drop policy if exists payments_select on payments;
create policy payments_select on payments for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists payments_insert on payments;
create policy payments_insert on payments for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists payments_update on payments;
create policy payments_update on payments for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists payments_delete on payments;
create policy payments_delete on payments for delete to lavo_app using (false);

-- appointments
alter table appointments enable row level security;
alter table appointments force row level security;
drop policy if exists appointments_select on appointments;
create policy appointments_select on appointments for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists appointments_insert on appointments;
create policy appointments_insert on appointments for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists appointments_update on appointments;
create policy appointments_update on appointments for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists appointments_delete on appointments;
create policy appointments_delete on appointments for delete to lavo_app using (false);

-- stock_items
alter table stock_items enable row level security;
alter table stock_items force row level security;
drop policy if exists stock_items_select on stock_items;
create policy stock_items_select on stock_items for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists stock_items_insert on stock_items;
create policy stock_items_insert on stock_items for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists stock_items_update on stock_items;
create policy stock_items_update on stock_items for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists stock_items_delete on stock_items;
create policy stock_items_delete on stock_items for delete to lavo_app using (false);

-- stock_movements
alter table stock_movements enable row level security;
alter table stock_movements force row level security;
drop policy if exists stock_movements_select on stock_movements;
create policy stock_movements_select on stock_movements for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists stock_movements_insert on stock_movements;
create policy stock_movements_insert on stock_movements for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists stock_movements_update on stock_movements;
create policy stock_movements_update on stock_movements for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists stock_movements_delete on stock_movements;
create policy stock_movements_delete on stock_movements for delete to lavo_app using (false);

-- expenses
alter table expenses enable row level security;
alter table expenses force row level security;
drop policy if exists expenses_select on expenses;
create policy expenses_select on expenses for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists expenses_insert on expenses;
create policy expenses_insert on expenses for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists expenses_update on expenses;
create policy expenses_update on expenses for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists expenses_delete on expenses;
create policy expenses_delete on expenses for delete to lavo_app using (false);

-- audit_logs
alter table audit_logs enable row level security;
alter table audit_logs force row level security;
drop policy if exists audit_logs_select on audit_logs;
create policy audit_logs_select on audit_logs for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists audit_logs_insert on audit_logs;
create policy audit_logs_insert on audit_logs for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists audit_logs_update on audit_logs;
create policy audit_logs_update on audit_logs for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists audit_logs_delete on audit_logs;
create policy audit_logs_delete on audit_logs for delete to lavo_app using (false);

-- lavo_state_tenant (espelho de rollback)
alter table lavo_state_tenant enable row level security;
alter table lavo_state_tenant force row level security;
drop policy if exists lavo_state_tenant_select on lavo_state_tenant;
create policy lavo_state_tenant_select on lavo_state_tenant for select to lavo_app using (tenant_id = public.app_current_tenant());
drop policy if exists lavo_state_tenant_insert on lavo_state_tenant;
create policy lavo_state_tenant_insert on lavo_state_tenant for insert to lavo_app with check (tenant_id = public.app_current_tenant());
drop policy if exists lavo_state_tenant_update on lavo_state_tenant;
create policy lavo_state_tenant_update on lavo_state_tenant for update to lavo_app using (tenant_id = public.app_current_tenant()) with check (tenant_id = public.app_current_tenant());
drop policy if exists lavo_state_tenant_delete on lavo_state_tenant;
create policy lavo_state_tenant_delete on lavo_state_tenant for delete to lavo_app using (false);

-- Controle sem acesso do app: RLS ligada e forçada, sem policy. Só o migrator
-- (BYPASSRLS) e o superusuário alcançam.
alter table lavo_state enable row level security;
alter table lavo_state force row level security;
alter table lavo_migration_runs enable row level security;
alter table lavo_migration_runs force row level security;


-- -----------------------------------------------------------------------------
-- 12. Grants e posse
-- -----------------------------------------------------------------------------

-- O app lê e escreve, mas nunca apaga.
grant select, update on tenants to lavo_app;

grant select, insert, update on
  users, subscriptions, subscription_invoices, customers, sites, equipment,
  service_catalog, quotes, quote_items, work_orders, work_order_items,
  maintenance_contracts, maintenance_contract_equipment, maintenance_visits,
  contract_invoices, photos, payments, appointments, stock_items, expenses,
  lavo_state_tenant
to lavo_app;

-- Append-only: sem UPDATE e sem DELETE.
grant select, insert on audit_logs, work_order_stage_history, stock_movements to lavo_app;

-- Metadados globais: leitura.
grant select on lavo_meta to lavo_app;

-- Nenhum DELETE em nenhuma tabela do app (defesa em profundidade).
revoke delete on all tables in schema public from lavo_app;

-- Tabelas de controle do migrator não são visíveis ao app.
revoke all on lavo_state, lavo_migration_runs from lavo_app;

-- Funções: EXECUTE não nasce público.
revoke all on function app_current_tenant() from public;
revoke all on function app_tenant_snapshot() from public;
revoke all on function app_login_lookup(text) from public;
revoke all on function app_quote_tenant_by_token(text) from public;
revoke all on function app_signup(text, text, text, text, text, text, text, text, text, text) from public;

grant execute on function app_current_tenant() to lavo_app;
grant execute on function app_tenant_snapshot() to lavo_app;
grant execute on function app_login_lookup(text) to lavo_app;
grant execute on function app_quote_tenant_by_token(text) to lavo_app;
grant execute on function app_signup(text, text, text, text, text, text, text, text, text, text) to lavo_app;

-- O definer alcança apenas as tabelas que usa.
grant select on users, quotes to lavo_auth;
grant insert on tenants, users, subscriptions, audit_logs to lavo_auth;

-- Dono das funções de bootstrap: lavo_auth (NOLOGIN + BYPASSRLS).
alter function app_login_lookup(text) owner to lavo_auth;
alter function app_quote_tenant_by_token(text) owner to lavo_auth;
alter function app_signup(text, text, text, text, text, text, text, text, text, text) owner to lavo_auth;

-- Privilégios padrão: objeto novo criado pelo migrator não nasce aberto.
do $$
begin
  execute 'alter default privileges for role lavo_migrator in schema public revoke all on tables from public';
  execute 'alter default privileges for role lavo_migrator in schema public revoke all on functions from public';

  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'alter default privileges for role lavo_migrator in schema public revoke all on tables from anon';
    execute 'alter default privileges for role lavo_migrator in schema public revoke all on functions from anon';
    execute 'alter default privileges for role lavo_migrator in schema public revoke all on sequences from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'alter default privileges for role lavo_migrator in schema public revoke all on tables from authenticated';
    execute 'alter default privileges for role lavo_migrator in schema public revoke all on functions from authenticated';
    execute 'alter default privileges for role lavo_migrator in schema public revoke all on sequences from authenticated';
  end if;
end $$;

-- Revoga qualquer grant residual do Supabase em objetos já existentes.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon';
    execute 'revoke all on all functions in schema public from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on all tables in schema public from authenticated';
    execute 'revoke all on all functions in schema public from authenticated';
  end if;
end $$;

-- Posse: tabelas e funções do migrator; bootstrap do lavo_auth.
do $$
declare
  t text;
  tabelas text[] := array[
    'tenants', 'users', 'subscriptions', 'subscription_invoices', 'customers',
    'sites', 'equipment', 'service_catalog', 'quotes', 'quote_items',
    'work_orders', 'work_order_items', 'work_order_stage_history',
    'maintenance_contracts', 'maintenance_contract_equipment',
    'maintenance_visits', 'contract_invoices', 'photos', 'payments',
    'appointments', 'stock_items', 'stock_movements', 'expenses', 'audit_logs',
    'lavo_meta', 'lavo_state_tenant', 'lavo_migration_runs', 'lavo_state'
  ];
begin
  foreach t in array tabelas loop
    execute format('alter table %I owner to lavo_migrator', t);
  end loop;
end $$;

alter function set_updated_at() owner to lavo_migrator;
alter function forbid_mutation() owner to lavo_migrator;
alter function app_current_tenant() owner to lavo_migrator;
alter function app_tenant_snapshot() owner to lavo_migrator;


-- -----------------------------------------------------------------------------
-- 13. Verificação pós-aplicação (rodar como dono; leitura)
-- -----------------------------------------------------------------------------
-- Toda tabela de negócio com RLS + FORCE:
--   select c.relname, c.relrowsecurity, c.relforcerowsecurity
--   from pg_class c join pg_namespace n on n.oid = c.relnamespace
--   where n.nspname = 'public' and c.relkind = 'r'
--     and c.relname not in ('lavo_meta','lavo_migration_runs','lavo_state');
-- Esperado: 25 linhas (24 de negócio + lavo_state_tenant), todas true.
--
-- Policies: 95 nas 24 tabelas (4 por tabela com tenant_id, 3 em tenants) e
-- 4 em lavo_state_tenant; 0 em lavo_state e lavo_migration_runs.
--
-- Sem grants indevidos:
--   select grantee, table_name, privilege_type
--   from information_schema.role_table_grants
--   where table_schema = 'public' and grantee in ('anon','authenticated');
-- Esperado: 0 linhas.
--
-- Sem DELETE para o app:
--   select privilege_type from information_schema.role_table_grants
--   where grantee = 'lavo_app' and privilege_type = 'DELETE';
-- Esperado: 0 linhas.
-- =============================================================================
