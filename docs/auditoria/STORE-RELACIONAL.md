# Store relacional: snapshot, diff, espelho e shadow

**Projeto:** Lavô · Fase 6 (store)
**Data:** 13/12/2026
**Responsável:** Forge
**Status:** implementado atrás de flag; default continua `file`/`postgres` (jsonb). Nenhum DDL foi aplicado no Supabase publicado e nenhum deploy foi feito.

---

## 1. O que mudou

| Camada | Antes | Agora |
|--------|-------|-------|
| `server/db/store.ts` | `readDb`/`mutateDb` globais; `postgres` com DDL na primeira conexão | `readDbForTenant`/`mutateDbForTenant`; `relational` com snapshot + diff; `postgres` só verifica `to_regclass` |
| `server/data/queries.ts` | `withDb(fn)` lia o documento global | `withDb(tenantId, fn)`; builders recebem o snapshot explícito (A-00 fechado) |
| `server/auth/session.ts` | `readDb()` global | `readDbForTenant(session.tenantId)`; tenant inexistente vira sessão inválida |
| `server/actions/auth.ts` | leitura global no login/signup | `app_login_lookup` e `app_signup` no relacional |
| `server/actions/quotes.ts` | `readDb`/`mutateDb` globais no link público | `app_quote_tenant_by_token` → `readDbForTenant`/`mutateDbForTenant` |
| Demais actions, foto, CSV | `mutateDb`/`readDb` globais | API com tenant explícito (`user.tenantId`) |
| `scripts/db-check.mjs` | `CREATE TABLE IF NOT EXISTS` | somente leitura |

O contrato de `queries.ts` e das actions não mudou: as páginas continuam chamando as mesmas funções.

---

## 2. Flags

| Flag | Valores | Default | Efeito |
|------|---------|---------|--------|
| `LAVO_DB_PROVIDER` | `file`, `postgres`, `relational` | `file` | `postgres` = jsonb legado; `relational` = tabelas |
| `LAVO_TEST_DB` | `0/1` | `0` | Permite propósito `relational`/`postgres` sob `NODE_ENV=test` |
| `LAVO_RELATIONAL_DATABASE_URL` | URL | `DATABASE_URL` | Conexão do runtime relacional |
| `LAVO_DB_SCHEMA` | `public` | `public` | Schema das tabelas/funções |
| `LAVO_DB_SSL` | `disable` | TLS permissivo | Staging local |
| `LAVO_DB_ROLE` | role | vazio | `SET LOCAL ROLE` para ensaio local (ex.: `lavo_app`) |
| `LAVO_REQUIRE_RLS_ROLE` | `0/1` | `0` | Exige `current_user=lavo_app`, sem superuser/bypass e `row_security=on` |
| `LAVO_RELATIONAL_SHADOW` | `0/1` | `0` | No provider `postgres`, espelha a escrita nas tabelas |
| `LAVO_RELATIONAL_STRICT` | `0/1` | `1` fora de produção | Falha do espelho derruba a transação |
| `LAVO_RELATIONAL_VERIFY` | `0/1` | `0` | No modo canônico, confere snapshot × linhas dentro da transação |

**Default preservado:** sem `LAVO_DB_PROVIDER`, nada muda. E2E e `npm test` continuam em `file`; produção segue em `postgres`.

---

## 3. Leitura

```text
readDbForTenant(tenantId)
  → withTenant(tenantId)            -- BEGIN + SET LOCAL ROLE (opcional) + set_config('app.tenant_id', id, true)
  → select public.app_tenant_snapshot()
  → valida 1 tenant; normalizeDb
  → COMMIT
```

- A função é `SECURITY INVOKER`; a RLS filtra cada subquery.
- Sem GUC, o snapshot volta vazio e o store falha com `TenantSnapshotError` — nunca serve lista vazia como se fosse sucesso.
- O snapshot de um tenant não contém linhas de outro; o teste A/B roda como `lavo_app`.
- Não existe cache de módulo. Cada consulta abre sua transação; o custo é 1 round trip por consulta nesta fase.

---

## 4. Escrita

```text
mutateDbForTenant(tenantId, mutator)
  → BEGIN + app.tenant_id
  → lê lavo_state_tenant (espelho completo, inclui soft-deleted)
      se ausente (tenant novo), usa app_tenant_snapshot()
  → working = activeTenantSlice(espelho)      -- o domínio não vê soft-deleted
  → result = mutator(working)
  → diff = diffTenant(espelho, working)
  → upserts na ordem de FK + soft deletes na ordem inversa
  → lê app_tenant_snapshot() de novo          -- updated_at normalizado por trigger
  → mergeMirrorWithDeleted(snapshot, espelho, working, diff)
  → upsert lavo_state_tenant (mesma transação)
  → [LAVO_RELATIONAL_VERIFY=1] compara linhas derivadas × snapshot
  → COMMIT
```

Regras do diff:

- linha nova ou alterada → `INSERT ... ON CONFLICT DO UPDATE` com `WHERE (t.*) IS DISTINCT FROM (excluded.*)`;
- linha que sumiu do array → `deleted_at = agora` (nunca `DELETE`);
- `audit_logs`, `work_order_stage_history`, `stock_movements` → só `INSERT ... DO NOTHING`;
- `maintenance_contract_equipment` usa a PK composta `(contract_id, equipment_id)` também no soft delete;
- `tenants` é update-only (`INSERT` só por `app_signup`);
- todo row do diff tem `tenant_id` conferido contra o `tenantId` da transação — defesa extra no shadow, onde a conexão pode ter bypass.

O espelho é o artefato de rollback: guarda o slice completo, com soft-deleted, e é escrito na mesma transação. A leitura **não** usa o espelho.

---

## 5. Bootstrap (funções definer)

| Fluxo | Função | Uso |
|-------|--------|-----|
| Login/demo | `app_login_lookup(email)` | devolve id, tenant, role, hash, active, session_version; nome/e-mail vêm do snapshot |
| Link público | `app_quote_tenant_by_token(token)` | devolve só o tenant dono; depois leitura/mutação escopadas |
| Cadastro | `app_signup(...)` | tenant + owner + assinatura + auditoria atômica; `23505` vira “e-mail já existe” |

Nenhum desses caminhos aceita `tenant_id` do payload.

---

## 6. Modo shadow

Com `LAVO_DB_PROVIDER=postgres` e `LAVO_RELATIONAL_SHADOW=1`:

1. o jsonb continua sendo a fonte de leitura e escrita;
2. após o `UPDATE lavo_state`, `changedTenantIds` descobre os tenants afetados;
3. para cada um, o mesmo diff é aplicado dentro de `SAVEPOINT lavo_relational_shadow`;
4. erro → `ROLLBACK TO SAVEPOINT`, log sem PII e jsonb commita; em `STRICT=1`, a transação inteira reverte;
5. tenant ainda não importado é pulado (`skipped`), sem derrubar a escrita.

Comparador offline:

```powershell
$env:LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/lavo_staging"
$env:LAVO_STAGE_SCHEMA="public"
$env:LAVO_STAGE_SSL="disable"
npm run db:compare                 # último backup em .data/backups
# ou: node scripts/relational-compare.mjs --from-db --tenant tnt_nimbus
```

Ele monta a view de cada tenant a partir do jsonb, lê `app_tenant_snapshot()` e o espelho como `lavo_app` e compara hashes/caminhos. `version`/`seededAt` ficam fora do hash por tenant.

---

## 7. Evidência (13/12/2026)

| Verificação | Resultado |
|-------------|-----------|
| `npm run verify` | lint 0 erros; typecheck ok; tokens ok; **334 testes verdes**, 7 de integração relacional pulados por falta de env |
| `npm run test:e2e` | **22/22** (chromium + mobile), provider `file` |
| `npm run build` | ok |
| Staging `lavo_staging` | integração do store **7/7**: A/B como `lavo_app`, diff + espelho, soft delete, shadow em SAVEPOINT, mutações concorrentes e checksum de linhas |
| Comparador | **11/11 tenants** com hash de origem = snapshot = espelho (`--from-db` também) |
| Importador `--verify` | **11/11** checksums preservados após os ensaios |
| Smoke da aplicação em `relational` | cadastro → onboarding → cliente → orçamento → aprovação pública → OS → etapas → entrega → conta a receber → baixa → logout → login |
| DDL no Supabase | nenhum |
| Deploy/push | nenhum |

O teste de integração cria dois tenants sintéticos (`tnt_<uuid>`) via `app_signup`, remove tudo ao final e não copia dados reais para o repositório. Ele só roda com:

```powershell
$env:LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/lavo_staging"
$env:LAVO_STAGE_SSL="disable"
$env:LAVO_RELATIONAL_STAGING="1"
npm run test:relational
```

---

## 8. Limites conhecidos e próximos passos

- **Sem cache por requisição:** uma página com N consultas abre N snapshots. Medir p95 antes de cutover; se necessário, `AsyncLocalStorage` por requisição (nunca cache de módulo).
- **Concorrência:** mutações do mesmo tenant são serializadas por `pg_advisory_xact_lock(hashtext(tenant))`; tenants diferentes não se bloqueiam. O teste de staging cobre duas mutações concorrentes.
- **Pushdown para SQL:** o snapshot/diff é a ponte; consultas quentes podem virar SQL depois, com o contrato já estável.
- **`updated_at` de entidades sem o campo no domínio** (users, tenants, catálogo): o trigger pode reescrever a coluna; ela não aparece no snapshot e não afeta o checksum. Documentado como limite aceitável.
- **Espelho de tenant novo:** só é criado na primeira mutação; até lá a leitura usa o snapshot. O cutover deve popular `lavo_state_tenant` para todos os tenants (runbook §4.7).
- **Shadow de tenant não importado:** pulado por segurança; o comparador acusa espelho ausente.
- **Teste de carga e concorrência A/B no app:** pendentes do runbook de cutover.
- **`schema.prisma`:** continua com o drift conhecido (UUID/Expense/travel); é trabalho da Base, não deste store.

---

## 9. Rollback

1. O `lavo_state/main` **não é alterado** pelo provider relacional.
2. Cada mutação atualiza `lavo_state_tenant` na mesma transação.
3. Para voltar: congelar escrita, rodar o rollback do §5 de `MIGRACAO-BANCO.md` (remontar `lavo_state` a partir dos espelhos), deploy com `LAVO_DB_PROVIDER=postgres`.
4. Não dropar tabelas; elas ficam para forense e segunda tentativa.
