# Prisma — persistência de produção do Lavô

Este diretório é o **alvo de produção** do banco relacional. O runtime ainda não usa estas
tabelas: a fase 1.5 usa uma ponte durável em Supabase/Postgres (`lavo_state`, uma linha
jsonb) atrás de `server/db/store.ts`, mantendo os mesmos contratos de `server/data/queries.ts`.
O schema e as policies abaixo são o alvo da fase 2, quando as consultas passarem a usar
Prisma/RLS por `tenant_id`.

| Arquivo | Papel |
|---------|-------|
| `schema.prisma` | Modelo lógico/físico em Prisma: 18 tabelas, 15 enums, relações e índices. |
| `migrations/0001_init/migration.sql` | **Fonte da verdade** do DDL: o que o Prisma não expressa (CHECK, trigram, RLS, triggers, EXCLUDE). |
| `migrations/migration_lock.toml` | Provider travado em `postgresql`. Não editar. |
| `../docs/DATA-MODEL.md` | ERD, cardinalidades, dicionário, índices e retenção. |

> **Aviso de drift:** `schema.prisma` descreve o modelo, mas a migração SQL contém CHECK
> constraints, índices GIN, triggers e policies que o Prisma não modela. Rodar
> `prisma migrate dev` contra um banco existente vai propor remover tudo isso. Em produção
> use **somente** `prisma migrate deploy`; para evoluir, escreva a migração SQL à mão e
> atualize o schema no mesmo PR.

---

## 1. Pré-requisitos

- PostgreSQL **15+** (usa `gen_random_uuid()` nativo, `EXCLUDE` parcial e `btree_gist`).
- Extensões: `pgcrypto`, `pg_trgm`, `btree_gist`. A migração tenta criá-las; em banco
  gerenciado (RDS, Neon, Supabase) confirme que estão na allowlist.
- Prisma CLI (ainda **não** instalado neste repositório — ver Pendências).

```bash
npm i -D prisma
npm i @prisma/client
npx prisma -v
```

Não instale por conta própria em produção sem combinar com o Piloto: `package.json` é
território dele.

---

## 2. Variáveis de ambiente

```dotenv
# Conexão da aplicação (role lavo_app, sem BYPASSRLS)
DATABASE_URL="postgresql://lavo_app:__senha__@host:5432/lavo?sslmode=require&pgbouncer=true&connection_limit=10"

# Conexão direta para migrações (role lavo_migrator, dono das tabelas)
DIRECT_URL="postgresql://lavo_migrator:__senha__@host:5432/lavo?sslmode=require"
```

- `DATABASE_URL` do Prisma deve apontar para a conexão **direta** ou para o pooler em
  **transaction mode**. Em `statement mode` o `SET LOCAL` se perde entre statements e o RLS
  vê `NULL` — resultado: zero linhas. Se usar PgBouncer, `pgbouncer=true`.
- Segredos nunca no repositório; use o cofre do runtime (Piloto).

---

## 3. Roles: aplicação x migração

```sql
-- Dono das tabelas: só DDL (migrações). Não é usado pela aplicação.
CREATE ROLE lavo_migrator LOGIN PASSWORD :'migrator_pwd' NOSUPERUSER NOCREATEDB NOCREATEROLE;

-- Aplicação: DML, sem BYPASSRLS. É o role que o Next.js usa.
CREATE ROLE lavo_app LOGIN PASSWORD :'app_pwd'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

GRANT USAGE ON SCHEMA public TO lavo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lavo_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO lavo_app;

-- Tabelas futuras já nascem com os grants (rode como lavo_migrator).
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lavo_app;
```

Checklist de segurança do role:

- [ ] `rolbypassrls = false` (`SELECT rolbypassrls FROM pg_roles WHERE rolname = 'lavo_app';`).
- [ ] `rolsuper = false`.
- [ ] A aplicação **não** é dona de nenhuma tabela.
- [ ] `FORCE ROW LEVEL SECURITY` está ligado em todas as tabelas de negócio, então nem o
      dono escapa da policy — scripts administrativos também precisam do `app.tenant_id`.

---

## 4. Aplicar em produção

```bash
# 1. ensaie a migração em banco vazio de branch (fora de produção)
createdb lavo_dryrun
psql -v ON_ERROR_STOP=1 -d lavo_dryrun -f prisma/migrations/0001_init/migration.sql

# 2. aplique em produção usando a conexão DIRETA (não o pooler)
DATABASE_URL="$DIRECT_URL" npx prisma migrate deploy

# 3. gere o client
npx prisma generate
```

`prisma migrate diff` gera DDL a partir do schema e **não** inclui CHECK, RLS, trigram nem
triggers — não use a saída dele como revisão do que será aplicado. A revisão é o próprio
`migration.sql`, ensaiado no banco de branch.

> **Nome da pasta da migração.** O Prisma nomeia migrações como `<timestamp de 14 dígitos>_<nome>`.
> Este projeto usa `0001_init` por decisão de organização. Se o `migrate deploy` recusar o
> nome (“invalid migration name”), renomeie a pasta para `20261210120000_init` — o conteúdo
> do SQL não muda e o histórico continua o mesmo. Não renomeie depois de aplicada.

Primeira vez em banco já existente (baseline) **não é o caso do Lavô**: o banco nasce vazio.
Se algum dia for, `prisma migrate resolve --applied 0001_init` só depois de conferir que o
schema real bate com a migração.

Rollback: `prisma migrate deploy` não desfaz. O plano de volta é restaurar o backup/PITR
(seção 7) ou aplicar uma migração corretiva. Toda migração nova entra com o par
“expand → contract” descrito na seção 6.

---

## 5. Como a aplicação define o tenant

**Regra:** toda unidade de trabalho é uma transação, e a primeira instrução define o tenant.
Fora de transação, `SET LOCAL` emite warning e não vale para o próximo statement.

```ts
// server/db/tenant.ts (exemplo de contrato — implementação é do Forge)
import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient();

export async function withTenant<T>(
  tenantId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    // set_config(..., true) é o equivalente seguro de SET LOCAL, com bind param.
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
    return fn(tx);
  });
}
```

Consequências que a aplicação precisa respeitar:

- Nunca aceite `tenantId` do cliente HTTP: ele vem da sessão assinada.
- Leituras também precisam da transação. Sem `app.tenant_id`, o RLS devolve **zero linhas**
  (falha fechada) — o sintoma é “lista vazia”, não erro.
- O link público de orçamento (`/orcamento/[token]`) não tem sessão. Ele deve resolver o
  tenant **pelo token**, com um role/função específica e `WHERE public_token = $1` dentro de
  uma transação que define o tenant encontrado. Nunca exponha listagem de tokens.
- `SET LOCAL` não protege contra SQL injection: use sempre queries parametrizadas.

### Numeração sequencial por tenant

`(tenant_id, number)` é único, mas `MAX(number) + 1` concorre entre requisições. Serialize
por tenant dentro da transação:

```sql
SELECT pg_advisory_xact_lock(hashtext($1::text)); -- $1 = tenant_id
SELECT coalesce(max(number), 0) + 1 FROM quotes WHERE tenant_id = $1;
```

O lock é liberado no commit. Sem isso, duas OS simultâneas disputam o mesmo número e uma
falha com `23505` (unique violation). Alternativa futura: tabela `tenant_counters` com
`UPDATE ... RETURNING`, se o advisory lock virar contenção.

### 5.1 Consultas que acontecem antes de saber o tenant

Duas operações legítimas não têm `tenant_id` na mão: **login** (descobrir o usuário pelo
e-mail) e **link público do orçamento** (descobrir o tenant pelo token). Com o RLS em
falha fechada, um `SELECT` normal devolve zero linhas — inclusive o próprio usuário.

Não relaxe a policy para “quando `app.tenant_id` for nulo, libere”: isso abre a tabela
inteira. O caminho correto é uma função `SECURITY DEFINER` estreita, dona de um role
**dedicado** com `BYPASSRLS`, retornando só as colunas necessárias:

```sql
-- Role separado, usado apenas pelas funções de bootstrap. Nunca é a conexão do app.
-- Requer superusuário para conceder BYPASSRLS; registre a exceção no RISKS.md.
CREATE ROLE lavo_auth LOGIN PASSWORD :'auth_pwd'
  NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;

CREATE OR REPLACE FUNCTION app_login_lookup(p_email text)
RETURNS TABLE (id uuid, tenant_id uuid, role "Role", password_hash text, active boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT u.id, u.tenant_id, u.role, u.password_hash, u.active
  FROM users u
  WHERE u.email = lower(btrim(p_email))
    AND u.deleted_at IS NULL
$$;

REVOKE ALL ON FUNCTION app_login_lookup(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_login_lookup(text) TO lavo_app;

-- Token público: devolve apenas o tenant dono do token.
CREATE OR REPLACE FUNCTION app_quote_tenant_by_token(p_token text)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT q.tenant_id FROM quotes q
  WHERE q.public_token = p_token AND q.deleted_at IS NULL
$$;

REVOKE ALL ON FUNCTION app_quote_tenant_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_quote_tenant_by_token(text) TO lavo_app;
```

Depois do lookup, a aplicação abre a transação normal com `withTenant(tenant_id)` e segue
sob RLS. As funções devem ser revisadas pelo Sentinela: `SECURITY DEFINER` com
`search_path` fixo, sem SQL dinâmico, retorno mínimo e `EXECUTE` só para `lavo_app`.
Rate limit no login e no link público fica na aplicação (proteção contra enumeração).


---

## 6. Evolução de schema

1. **Expand:** adicione coluna/tabela nova, nullable ou com default; nada destrutivo.
2. **Backfill** em lotes de 1.000–5.000 linhas, idempotente, com pausa e métrica.
3. Código novo escreve nos dois formatos e lê o novo.
4. **Validação:** contagem, checksum, amostra.
5. **Contract:** remova o antigo numa release posterior, após janela de observação.

Nunca no mesmo deploy: `DROP COLUMN` + remoção de código; `ALTER TYPE` sem ensaio; backfill
gigante em uma transação; migração sem backup. Extensões e `CONCURRENTLY` exigem atenção:
`CREATE INDEX CONCURRENTLY` não roda dentro de transação — nesse caso, migração SQL separada.

---

## 7. Teste de isolamento (obrigatório antes de liberar)

Execute como `lavo_app`. Use dois tenants do seed de produção/homologação.

```sql
-- 1. Sem tenant definido: zero linhas, sem erro.
BEGIN;
SELECT count(*) FROM customers;            -- esperado: 0
ROLLBACK;

-- 2. Tenant A enxerga só A.
BEGIN;
SELECT set_config('app.tenant_id', '<uuid-tenant-A>', true);
SELECT count(*) FROM customers;            -- esperado: só clientes de A
SELECT count(DISTINCT tenant_id) FROM customers;  -- esperado: 1
ROLLBACK;

-- 3. Escrita cruzada é rejeitada pelo WITH CHECK.
BEGIN;
SELECT set_config('app.tenant_id', '<uuid-tenant-A>', true);
INSERT INTO customers (tenant_id, name, phone, created_by)
VALUES ('<uuid-tenant-B>', 'Invasor', '+5511999999999', '<uuid-user-A>');
-- esperado: ERROR new row violates row-level security policy
ROLLBACK;

-- 4. DELETE de linha de outro tenant afeta zero linhas.
BEGIN;
SELECT set_config('app.tenant_id', '<uuid-tenant-A>', true);
DELETE FROM customers WHERE id = '<uuid-customer-B>';  -- esperado: DELETE 0
ROLLBACK;

-- 5. Auditoria e histórico recusam mutação (com tenant definido).
BEGIN;
SELECT set_config('app.tenant_id', '<uuid-tenant-A>', true);
UPDATE audit_logs SET action = 'x';        -- esperado: ERROR append-only
ROLLBACK;
```

Também teste o caminho sem RLS: `SET ROLE lavo_app;` e confirme `current_setting` vazio.

Automatize isso no CI com um banco efêmero (Veritas). Este é o teste que separa “RLS
configurada” de “RLS funcionando”.

---

## 8. Backup e restauração

- **Backup lógico diário:** `pg_dump -Fc --no-owner --no-privileges -f lavo-$(date +%F).dump`.
- **PITR:** WAL archiving contínuo para storage externo. Meta: **RPO ≤ 15 min**,
  **RTO ≤ 1 h**.
- **Retenção de backup:** 30 dias (diário) + 12 meses (mensal). Backup também é dado
  pessoal: acesso restrito e criptografado em repouso.
- **Ensaio trimestral:** restaurar em instância separada, rodar
  `SELECT count(*)` em `tenants`, `customers` e `work_orders`, comparar com produção e
  registrar o tempo. Backup que nunca foi restaurado é hipótese, não garantia.

```bash
# restaurar em ambiente de ensaio
createdb lavo_restore
pg_restore --no-owner --no-privileges -d lavo_restore lavo-2026-12-10.dump
```

Após restaurar, os dados continuam protegidos por RLS: para inspecionar, conecte como
`lavo_migrator` e defina `app.tenant_id` por tenant (o `FORCE` vale para o dono).

### 8.1 Expurgo de retenção

O trigger de imutabilidade bloqueia `UPDATE`/`DELETE` em `audit_logs`,
`work_order_stage_history` e `stock_movements` para qualquer role, com **uma** exceção:
`DELETE` feito por `lavo_migrator` (dono das tabelas). O job de retenção roda como esse
role, por tenant:

```sql
BEGIN;
SELECT set_config('app.tenant_id', '<uuid-do-tenant>', true);
DELETE FROM audit_logs WHERE created_at < now() - interval '2 years';
COMMIT;
```

Nunca dê `BYPASSRLS` ao job: ele deve passar pelo filtro de tenant como todo mundo. E nunca
use esse caminho para “corrigir” auditoria — a exceção é só expurgo por prazo.

---

## 9. Pendências conhecidas

1. **Runtime ainda é JSON.** `server/db/store.ts` e `.data/db.json` continuam sendo a
   verdade em execução. A troca exige handoff para Forge + plano do Piloto.
2. **Prisma não instalado.** `schema.prisma` foi validado estruturalmente (18 tabelas,
   218 colunas, paridade com o SQL) e por revisão manual; `prisma validate`/`format` devem
   rodar quando a dependência entrar.
3. **FK composta `(tenant_id, id)`** não foi usada: o RLS impede leitura cruzada, mas o
   Postgres não aplica RLS na checagem de FK — um bug de aplicação poderia gravar um
   `quote_item` com `tenant_id` de A apontando para `quote_id` de B. Mitigação atual:
   RLS + `tenant_id` sempre vindo da sessão + teste negativo. Endurecimento futuro:
   `UNIQUE (id, tenant_id)` nos pais e FKs compostas.
4. **Seed para Postgres** não existe: o seed atual (`server/db/seed.ts`) escreve no JSON.
   Ao migrar, criar seed idempotente que abre transação e define `app.tenant_id`.
5. **Object storage das fotos** (bucket privado + URL assinada) ainda não está definido.
6. **Role de leitura para o link público** precisa de desenho próprio (token → tenant,
   sem sessão) e revisão do Sentinela. O esboço está na seção 5.1; falta implementar,
   testar enumeração de token e aplicar rate limit.
7. **Bootstrap de login** (seção 5.1) depende de `lavo_auth` com `BYPASSRLS` — exceção
   consciente que precisa constar em `RISKS.md` e ser revisada no release.

---

## 10. Comandos úteis

```bash
npx prisma validate          # valida schema.prisma (sem banco)
npx prisma format --check    # confere formatação
npx prisma migrate status    # o que foi aplicado
npx prisma migrate deploy    # aplica pendentes (produção)
npx prisma db pull           # NÃO usar: sobrescreve o schema e perde o modelo
```
