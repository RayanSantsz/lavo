# Performance — leituras por requisição e tempos de página

**Data:** 15/12/2026
**Ambiente da medição:** build de produção local (`next start -p 3301`) contra o
Supabase (`lavo_state` jsonb, pooler `us-west-2`) — máquina no Brasil.
**Método:** `scripts/perf-smoke.mjs` (Playwright) + `LAVO_DB_TRACE=1` no
servidor para contar leituras ao banco no log.

---

## Causa encontrada

Cada chamada de consulta em `server/data/queries.ts` passa por `withDb`, que
chamava `readDb()` sem memoização. Em cada página, o layout (sessão + billing +
dashboard) e a própria página consultavam o banco várias vezes:

- cada `readDb()` no provider `postgres` abria conexão, lia a linha jsonb
  inteira (**~215 KB**) e rodava `normalizeDb`;
- o total por página ia de **4 a 8 leituras completas**;
- nas rotas de API (fora do render dos Server Components) o `cache` do React
  não atua, então `/api/search` fazia 4 leituras por digitação.

Isso explica a lentidão percebida, principalmente em `/clientes/[id]` (8
leituras) e na busca do topo.

---

## Correções aplicadas

| Arquivo | Mudança |
| --- | --- |
| `server/db/store.ts` | `readDb` e `readDbForTenant` memoizados por requisição com `cache` do React (`readDbCached`/`readTenantCached`) e `memoizeRequest` |
| `server/db/request-cache.ts` | cache por requisição via `AsyncLocalStorage` para route handlers e ações |
| `app/api/search/route.ts` | handler envolvido em `withRequestCache` |
| `app/api/relatorios/csv/route.ts` | handler envolvido em `withRequestCache` |
| `app/api/fotos/[id]/route.ts` | handler envolvido em `withRequestCache` |
| `server/db/store.ts` | log `[db-trace]` quando `LAVO_DB_TRACE=1` (diagnóstico) |

Não há cache de módulo entre requisições: a consistência multi-tenant e a
invalidação por mutação continuam iguais. As ações foram varridas e nenhuma lê
o banco depois de mutar na mesma requisição. O provider `relational` também se
beneficia (um snapshot por tenant por requisição).

---

## Antes × depois

### Leituras ao banco por rota

| Rota | Antes | Depois |
| --- | ---: | ---: |
| `/` | 4 | **1** |
| `/clientes` | 4 | **1** |
| `/clientes/cus_12` | 8 | **1** |
| `/ordens/os_2113` | 5 | **1** |
| `/financeiro` | 5 | **1** |
| `/estoque` | 4 | **1** |
| `/api/search?q=ana` | 4 | **1** |
| `/api/relatorios/csv` | 2 | **1** |
| `/api/cep?cep=123` | 1 | 1 (só sessão) |

Run completo (login + 11 rotas + landing): **60 → 15** leituras.

### Tempos (ms, build de produção local)

| Rota | Antes | Depois |
| --- | ---: | ---: |
| login (frio / quente) | 5.294 / — | 3.083 / **1.127** |
| `/` | 1.305 | **327** |
| `/clientes` | 1.011 | **295** |
| `/clientes/cus_12` | 5.751 (1ª) / 2.278 | **582** |
| `/orcamentos` | 1.769 | **283** |
| `/ordens` | 847 | **310** |
| `/ordens/os_2113` | 1.721 | **299** |
| `/financeiro` | 1.347 | **305** |
| `/estoque` | 1.494 | **279** |
| `/agenda` | 870 | **294** |
| `/entregas` | 655 | **273** |
| `/relatorios` | 846 | **277** |
| `/site` | 265 | **166** |
| `/api/search` (quente) | 1.136–2.634 | **392** |
| `/api/relatorios/csv` | 618 | **392** |

A primeira requisição após subir o servidor paga a conexão fria ao pooler
(~2 s no search/`login`); as seguintes ficam nos valores acima.

---

## Limites e próximos ganhos

- A medição é local (Brasil → `us-west-2`). Em produção na Vercel a latência
  ao Supabase deve ser menor; o número de leituras é o mesmo.
- **Sessão em rota de API** ainda lê o documento inteiro uma vez por requisição
  (`getSessionUser`). Para `/api/fotos` isso significa 1 leitura de ~215 KB por
  imagem. Um `SELECT` pontual do usuário (jsonb) ou o corte relacional elimina
  isso.
- **Ações de mutação** leem a sessão + validam + fazem `SELECT ... FOR UPDATE`
  do jsonb; continuam custando mais que o ideal até o corte para `relational`.
- O herói da landing está congelado; as imagens de `public/landing` estão
  abaixo de 350 KB, exceto `sv-orcamento.jpg` (389 KB, fora do herói).
- Para repetir:

```powershell
# servidor com trace (opcional para contar leituras no log)
set LAVO_DB_TRACE=1 && node node_modules\next\dist\bin\next start -p 3301
node scripts/perf-smoke.mjs
node scripts/perf-smoke.mjs --login-only
node scripts/perf-smoke.mjs --route /clientes/cus_12
node scripts/perf-smoke.mjs --api "/api/search?q=ana"
```
