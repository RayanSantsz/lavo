# Importação jsonb → relacional, checksum e ensaio de rollback

**Projeto:** Lavô · Fase 6 (gate de importação)
**Data:** 13/12/2026
**Responsável:** Base
**Status:** **aprovado no staging local**. Nada foi executado no Supabase publicado; nenhuma credencial de produção foi lida.

---

## 0. Resultado em uma linha

O backup real (11 tenants, 556 linhas nas 24 tabelas) foi importado com **11/11 checksums iguais** entre o JSON e `app_tenant_snapshot()`; a segunda execução não alterou contagens nem hashes; o teste A/B negou leitura e escrita cruzadas; o espelho restaurou 13 tenants (2 fixture + 11 reais) com contagens e checksum agregado idênticos.

| Evidência | Resultado |
|-----------|-----------|
| Tabelas de negócio importadas | 24/24 (556 linhas no backup real) |
| Checksums por tenant | 11/11 iguais |
| Idempotência (2ª execução) | contagens e checksums iguais |
| A/B como `lavo_app` | A não vê B; insert cruzado `42501`; update de B `rowCount=0` |
| Espelho `lavo_state_tenant` | 13/13 tenants |
| Rollback (truncar → restaurar do espelho) | 13/13 checksums; contagens iguais |
| Testes do projeto | `npm test` 308/308; `npm run typecheck` verde |

---

## 1. Ambiente do ensaio

| Item | Valor |
|------|-------|
| Cluster | `127.0.0.1:55432` (PostgreSQL 17.12 local, descartável) |
| Banco | `lavo_staging` |
| Schema | `public` (a 0002 já estava aplicada; **nenhum DDL foi executado neste gate**) |
| Catálogo verificado | 28 tabelas, 99 policies, 46 FKs compostas, roles `lavo_app`/`lavo_migrator`/`lavo_auth` |
| Backup real | `.data/backups/lavo-state-2026-12-13T13-33-43-226Z.json` (versão 2; 11 tenants) |
| SHA-256 do arquivo | `808a496b3daa0e45ed36055da8d5f92d5c3af49107f24898857aad1f48bd3816` |
| Fixture sintética | 2 tenants, 48 linhas, com soft delete, ator público, travel, checklist/measurements e JSONB |

O `lavo_staging` foi resetado pelo próprio roteiro (`TRUNCATE` das 24 tabelas + `lavo_state_tenant`) antes do ensaio. `lavo_meta` (schema_version/seeded_at), `lavo_state` (jsonb legado) e `lavo_migration_runs` não foram truncados.

---

## 2. Comandos

PowerShell, a partir de `D:\Lavô`:

```powershell
$env:LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/lavo_staging"
$env:LAVO_STAGE_SCHEMA="public"
$env:LAVO_STAGE_SSL="disable"

# 1. Validar o backup e ver os hashes sem tocar no banco
node scripts/import-jsonb.mjs --dry-run

# 2. Importar o backup real, truncando o staging e gravando o espelho
node scripts/import-jsonb.mjs --reset-data --mirror

# 3. Verificar sem escrever (lê app_tenant_snapshot como lavo_app)
node scripts/import-jsonb.mjs --verify

# 4. Portão completo (fixture + real + A/B + rollback)
node scripts/import-staging-check.mjs
```

Flags do importador:

| Flag | Efeito |
|------|--------|
| `--file <path>` | Backup; padrão é o `lavo-state-*.json` mais recente em `.data/backups` |
| `--tenant <id>` | Repetível; importa/verifica só os tenants indicados |
| `--dry-run` | Só lê o JSON, valida e imprime contagens/hashes; não abre conexão |
| `--verify` | Não escreve; compara JSON × banco e falha com caminho do diff |
| `--reset-data` | `TRUNCATE` das 24 tabelas + espelho **na mesma transação** do import; só host local, schema `public`/`lavo_*`, banco `*staging*`/`*test*` (ou `--allow-reset-db`) |
| `--mirror` | Grava o slice do tenant em `lavo_state_tenant` na mesma transação |
| `--allow-remote` | Libera host remoto conscientemente; nunca é necessário no staging local |

O importador **nunca** imprime a URL/senha; imprime só `host:porta/banco` e schema. Ele recusa `LAVO_STAGE_DATABASE_URL` idêntica a `DATABASE_URL`.

---

## 3. Contagens do backup real

| Tabela | Linhas | Tabela | Linhas |
|--------|-------:|--------|-------:|
| `tenants` | 11 | `quotes` | 14 |
| `users` | 15 | `quote_items` | 21 |
| `subscriptions` | 11 | `work_orders` | 34 |
| `subscription_invoices` | 3 | `work_order_items` | 39 |
| `customers` | 22 | `work_order_stage_history` | 118 |
| `sites` | 19 | `maintenance_contracts` | 3 |
| `equipment` | 9 | `maintenance_contract_equipment` | 6 |
| `service_catalog` | 84 | `maintenance_visits` | 6 |
| `photos` | 10 | `contract_invoices` | 5 |
| `payments` | 22 | `stock_items` | 11 |
| `appointments` | 13 | `stock_movements` | 5 |
| `expenses` | 6 | `audit_logs` | 69 |
| **Total** | | | **556** |

A fixture soma 48 linhas; o banco final (fixture + real, incluindo linhas soft-deleted) tem 604 linhas.

---

## 4. Checksums por tenant (backup real)

O hash é SHA-256 do snapshot canônico do tenant: coleções ordenadas por `id` (itens por `id`, histórico por `at/by/stage`), chaves JSON ordenadas, datas ISO, `null`/`undefined` normalizados e soft-deleted filtrado — igual ao que `app_tenant_snapshot()` devolve como `lavo_app`.

| Tenant | SHA-256 |
|--------|---------|
| `tnt_nimbus` | `afcc065b6671ec4b0e8617c211d239c97366f727e6bc50358a663317e8762f6c` |
| `tnt_higieniza` | `3494d8d6848a88ad3e0ad5b37e486ada2d5246076ad9caec07d547d821981563` |
| `tnt_37036e6f-8963-44a9-b878-c68a289dcf6b` | `cceec3a0fa641c90a45f67017f65b357a70b5a1a1e3bda3e540c32ad6bbe8a2a` |
| `tnt_e50f55b3-b531-4ad6-af98-8c5740f44224` | `8da556ac43a02d70a44f764ab7b750e857b6644d53cb0e0f18ac933e8ad7bee5` |
| `tnt_30783c4d-a02f-4cbb-a03a-d14d0c4afa3b` | `16974b17196a510217a5ea8aa2e6997daa2212d0a06a1bb16d391c01ed5871ee` |
| `tnt_1a2a23d9-36ea-4b26-ade0-bda9aa16bd18` | `dd4f6eeb4afe18e74ceae2598de2551cdc970dc7a837754fe0251d39ad21247b` |
| `tnt_6e0aa666-5767-4b37-8143-dc0379c1eb33` | `0f7d28d06109ee803629faf8ac83403bfa641fdbc0907515bcd6f7471fb3be6b` |
| `tnt_8c12a376-1e66-41f1-883a-2e7cebb2d793` | `1c28938c86362b13c27486e69cb54b9eb8054033e4d51bf4b7465a9ee6d4a6b9` |
| `tnt_15cae3e7-3537-463d-b93c-c3a1060bc3ef` | `a60d9a7864e62072a0e5337bdd38f33261ebb21a7baac0d3a5d17a5fb6670150` |
| `tnt_8562b069-2875-4740-81ac-5e165e1d328b` | `8f49c32425bf2b7a0a219d8c43d192a0954da8d3f28150cbd863c6d2bc2213b0` |
| `tnt_731ce09a-85fe-4f76-b9d6-327669b11324` | `05ae4489db36639f07fae96cb3a5d08bc410f8d3aea0be890b0d31f5d91f2df1` |

**Agregado dos 11:** `12e3636280c7e89197e53c1fc2fdf8183b8fecadb653325932caa5b0303bcf2e`
**Agregado fixture:** `9410ba03199e6bdd50af3f75d531e40615b5f61b8b1a0edae6f7cef9b384481c`
**Agregado espelho/rollback (13):** `a81678e63b29b3bb04d6d8020b85af139951f3a27d911e8e0f9cfac07177d1ca`

---

## 5. Idempotência

Duas execuções completas, sem reset entre elas:

| Execução | Contagens | Checksums |
|----------|-----------|-----------|
| Real 1ª | 556 linhas | 11/11 iguais |
| Real 2ª | 556 linhas | 11/11 iguais; agregado idêntico |
| Fixture 1ª | 48 linhas | 2/2 iguais |
| Fixture 2ª | 48 linhas | 2/2 iguais; agregado idêntico |

O upsert usa `on conflict (...) do update ... where (t.*) is distinct from (excluded.*)`, então uma linha idêntica não sofre UPDATE e o trigger de `updated_at` não dispara. Tabelas append-only (`audit_logs`, `work_order_stage_history`, `stock_movements`) usam `do nothing`; o id do histórico é determinístico (`sth_` + md5 de `item:posição:at`).

---

## 6. Teste A/B como `lavo_app`

Executado com fixture de dois tenants:

| Cenário | Resultado |
|---------|-----------|
| Sem `app.tenant_id` | `customers = 0` |
| Tenant A | 2 customers (1 ativo + 1 soft-deleted), `distinct tenant_id = 1`, 0 linhas de B |
| A tenta inserir customer de B | `42501` (RLS) |
| A tenta atualizar customer de B | `rowCount = 0` |
| Espelho A/B | 1 linha por tenant (RLS) |

O mesmo teste poderia ser repetido contra qualquer par do backup real; o `app_tenant_snapshot()` foi validado para os 11.

---

## 7. Espelho e rollback ensaiado

1. Após o import real, `lavo_state_tenant` tinha **13 linhas** (2 fixture + 11 reais).
2. O checksum agregado antes do rollback era `a81678e6...`.
3. `TRUNCATE` das 24 tabelas + espelho → 0 linhas em todas.
4. Restauração **a partir do espelho** (`buildDatabaseFromMirrors` → `importDatabase`).
5. Resultado: **13/13 checksums**, contagens iguais e agregado `a81678e6...` idêntico.

O espelho guarda o slice do tenant no formato `DatabaseShape` (inclui soft-deleted), não o snapshot filtrado. É o artefato do rollback, não a fonte de leitura.

---

## 8. Decisões de mapeamento (e casos de borda)

| Tema | Decisão |
|------|---------|
| IDs | Preservados como TEXT. `audit_logs`/`quotes`/`work_orders`/`photos`/etc. mantêm os ids legados. |
| `work_order_stage_history` | Sem id no domínio: `sth_` + md5 de `item_id:posição:at` (estável entre execuções). |
| Ator `public` | `work_orders.created_by = NULL` + `created_via='public'`; leitura devolve `createdBy='public'`. Histórico de etapa: `actor_id = NULL`, leitura `by='public'`. Auditoria: `actor_id = NULL`, `actor_type='public'`. |
| Ator sistema | Auditoria sem `actorId` vira `actor_type='system'`, `actor_id=NULL`. |
| Fotos | `storage_provider='seed'` para chave `seed/...`; `local` nas demais sem provider; `checksum=NULL` (não há objeto nem hash no backup). |
| Travel | Colunas `travel_*` em `quotes`/`work_orders`; tudo-ou-nada validado antes do INSERT. O backup atual não tem travel. |
| JSONB | `address`/`consent` embutidos; `checklist`/`measurements`/`before`/`after` em JSONB; ordem de `checklist` e `services` preservada (não são sets). |
| Soft delete | Fixture cobre customer/site; a view canônica filtra `deleted_at`, mas o import e o espelho preservam a linha. O backup real não tem `deletedAt`. |
| Timestamps | `users`/`tenants`/`catalog`/`subscriptions` sem `updatedAt` no domínio usam `createdAt` ou default; `expenses` e `subscription_invoices` não têm `createdAt` no JSON e usam default. |
| `subscription_invoices` | Ids preservados; validada unicidade global antes do import (o backup tem 3, sem colisão). |
| Enums | Validados contra os literais do domínio antes do INSERT; o banco é a segunda barreira. |
| `photos.key` | Validada unicidade global; as 10 chaves atuais são `seed/...`. |

---

## 9. Verificação e limites

- `node scripts/import-jsonb.mjs --verify` lê `app_tenant_snapshot()` **como `lavo_app`** com `set local role` e `app.tenant_id`; não usa leitura global.
- O checksum é canônico: ordena coleções e itens por id, histórico por `at/by/stage`, ordena chaves JSON, normaliza `-0`/null/undefined e converte datas para ISO. Divergência imprime caminho + hash curto, nunca o valor (evita PII).
- `version`/`seededAt` ficam fora do hash por tenant (são globais).
- O import inteiro (todos os tenants selecionados) roda em uma transação; `--reset-data` e o espelho entram na mesma transação. Falha = rollback total.
- `lavo_migration_runs` registra uma linha por execução com SHA-256 do arquivo, contagens e status; não entra no checksum.

---

## 10. O que ainda falta para o cutover

| # | Pendência | Dono | Evidência necessária |
|---|-----------|------|----------------------|
| 1 | **A-00:** remover `dbCache` global e trocar o store para `withTenant`/snapshot/diff | Forge | teste concorrente A/B |
| 2 | Call sites: login/signup/token, sessão, `getQuoteByToken`, `ensurePostgresSchema` | Forge | smoke + testes |
| 3 | `schema.prisma` ainda declara UUID; alinhar para TEXT/Expense/travel/ator/storage | Atlas/Base | `prisma validate`/diff |
| 4 | Tenants de teste T3–T11 (9) exportar/remover **só no cutover** | Dono/Base | lista e backup |
| 5 | Demo desligada (`LAVO_ENABLE_DEMO=0`) e troca de senha dos 15 usuários | Dono/Piloto | checklist |
| 6 | Guarda de boot RLS (`lavo_app` sem super/bypass; pooler 6543; `max` 2–3) | Piloto | query de boot |
| 7 | Backup/PITR (Supabase Pro), restore drill RPO/RTO | Piloto | log do drill |
| 8 | Storage privado, upload server-side, 302 assinado 120 s, `seed/` honesto | Forge/Piloto | teste de URL expirada |
| 9 | Teste A/B no app (404 em OS/cliente/foto de outro tenant) e E2E isolado | Veritas | evidência |
| 10 | Congelar/revogar `lavo_state`; ensaiar rollback com 20 mutações | Base/Piloto | `lavo_state_tenant` + hashes |
| 11 | Observabilidade: p95, 5xx, RLS denials, comparador de espelho 15 min | Piloto | dashboard/alerta |
| 12 | Região `us-west-2` × `sa-east-1` e janela de 15–30 min | Dono/Atlas | ADR |

**O gate deste documento cobre:** importador, checksum, A/B de banco e rollback de banco. **Não cobre:** troca do store, storage, sessão, deploy, backup de produção e remoção de dados de teste.

---

## 11. Repetição limpa

```powershell
$env:LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/lavo_staging"
$env:LAVO_STAGE_SCHEMA="public"
$env:LAVO_STAGE_SSL="disable"
node scripts/import-staging-check.mjs
```

O roteiro começa truncando o staging local, importa a fixture e o backup real, roda 2×, prova A/B, grava o espelho e faz o rollback. Ele **não aplica DDL**; se a 0002 não estiver presente, as queries falham antes de qualquer escrita.
