# Runbook de operação — Lavô

Guia curto para quem está de plantão. Complementa
[`OPERATIONS.md`](OPERATIONS.md) (SLO, ambientes, LGPD) e
[`BACKUP-RESTORE.md`](BACKUP-RESTORE.md).

---

## 1. Papéis

| Papel | Quem | Decide |
| --- | --- | --- |
| Dono do projeto | Responsável pelo produto | Gasto, publicação, DDL no Supabase, janela de cutover, incidente LGPD |
| Plantão técnico | Quem está de serviço | Conter, corrigir, escalar; não publica sem o dono |
| Terceiros | Supabase, Vercel | Suporte de infraestrutura |

---

## 2. Publicação e rollback

1. Antes do deploy: `npm run verify` e `npm run build` verdes.
2. Depois do deploy, smoke mínimo: `/api/health`, login, painel, uma OS e o
   link público de um orçamento.
3. **Rollback de código:** na Vercel, promover o deployment anterior (Instant
   Rollback). Não rode migração destrutiva junto do deploy.
4. **Rollback de dados:** ver seção 3 e `BACKUP-RESTORE.md`.
5. **Flags:** `LAVO_DB_PROVIDER` (`file`/`postgres`/`relational`) e
   `LAVO_RELATIONAL_SHADOW`/`STRICT`/`VERIFY` — ver `STORE-RELACIONAL.md`.
   Trocar a flag não exige deploy; voltar para `postgres` é o rollback do
   cutover relacional.

---

## 3. Banco, backup e restauração

- Provedor: Supabase/Postgres (`lavo_state` jsonb). Plano Free, sem PITR.
- Backup próprio: dump diário às 02:30 (tarefa `Lavo Backup Diario`), cifrado
  AES-256-GCM, cópia em `D:\Lavo-backups` e no OneDrive.
- **RPO 24 h · RTO medido 0,7 s (pior 6,1 s)** com o banco atual (cresce com o
  uso).
- A chave AES fica em `D:\Lavo-backups\keys` e precisa de cópia fora do PC
  (gerenciador de senhas). Sem ela o backup é inútil.
- Comandos: `npm run db:dump`, `npm run db:drill`, `npm run db:decrypt -- <enc> <out>`.
- Rotina: conferir o log do backup 1×/semana; rodar `db:drill` 1×/mês.
- Restauração de desastre: seguir `BACKUP-RESTORE.md` (criar projeto, restaurar
  com admin, devolver grants, apontar a URL e smoke).

---

## 4. Incidentes

1. **Conter primeiro:** desligue a feature/flag, reverta o deploy ou bloqueie o
   acesso. Não investigue com o sistema sangrando.
2. **Comunicar:** uma linha factual ao dono; atualização a cada 30 min.
3. **Corrigir:** causa provável, correção mínima, teste de regressão.
4. **Verificar:** 30 min monitorando.
5. **Postmortem sem culpa em 48 h:** causa raiz, linha do tempo, o que
   funcionou, o que falhou, regra nova no playbook.

Classificação: P1 produção fora/dado exposto/perda; P2 crítica sem contorno;
P3 degradação com contorno; P4 cosmético.

---

## 5. Observabilidade e alertas

- Erros de servidor (RSC, rotas, actions) passam por `instrumentation.ts` →
  `onRequestError`, que grava **JSON** no console com `event: "request_error"`,
  método, path sem query string, rota, `digest` e código — **sem PII**.
- **Alerta:** defina `LAVO_ALERT_WEBHOOK_URL` (Vercel e `.env.local`). Cada
  erro de servidor envia `{ source: "lavo", event, path, routePath, digest,
  timestamp }`; o webhook deve alertar o plantão. Sem a URL, só há log.
- `GET /api/health` é o health check; use um monitor externo (UptimeRobot
  etc.) apontando para ele.
- Sentry/OTel: o gancho é `register()` em `instrumentation.ts` quando houver
  conta contratada.

---

## 6. LGPD

- **Exportação do titular:** botão de download na ficha do cliente (perfil com
  `customers:write`) ou `GET /api/clientes/<id>/exportar` — JSON com cadastro,
  locais, orçamentos, ordens, pagamentos, agenda, metadados de fotos e
  auditoria; sem token público nem chave de storage.
- **Consentimento:** marcar/desmarcar na ficha do cliente; a revogação grava
  `source: "revogacao"` e aparece como "Sem consentimento registrado".
- **Retenção/expurgo:** cliente com soft delete há mais de 30 dias é
  pseudonimizado (nome/telefone/endereço/notas/fotos removidos; financeiro
  mantido 5 anos; auditoria 2 anos / 5 financeiro):

```powershell
node scripts/lgpd-expurgo.mjs              # dry-run (não grava)
node scripts/lgpd-expurgo.mjs --apply      # executa no banco atual
node scripts/lgpd-expurgo.mjs --file .data/backups/lavo-state-....json.enc --apply
```

- O expurgo no banco ativo (`postgres` ou `.data/db.json`) apaga também os arquivos
  das fotos removidas; com `--file` (backup) **nenhum upload é apagado**.
- No provider `relational` o expurgo do banco ativo falha explicitamente (ainda não
  há rotina por tenant nas tabelas normalizadas); `--file` continua funcionando.

- **Incidente LGPD:** conter o acesso, avaliar risco e dados afetados, registrar
  horário/escopo/responsável, comunicar a empresa contratante (controladora) e
  avaliar comunicação à ANPD e aos titulares conforme o prazo vigente; acionar
  o jurídico do dono. Não registrar PII no relatório do incidente.
- A base legal e o texto legal são leitura técnica; o jurídico do dono precisa
  validar `Termos de uso` e `Política de privacidade` publicados em `/termos` e
  `/privacidade`.

---

## 7. Fase 6 — DDL e cutover relacional

- **Nunca** rodar DDL no Supabase com `lavo_app`. O dono executa pela
  integração/painel com o role admin.
- Agendamentos criados: aviso em **17/12/2026 22:00 BRT** e janela em
  **19/12/2026 22:00 BRT** (America/Sao_Paulo).
- Roteiro da janela (`docs/auditoria/MIGRACAO-BANCO.md §4.7`):
  1. `npm run db:dump` + `db:drill` verdes; hash/`updated_at` do `lavo_state`
     estável.
  2. Dono aplica `prisma/migrations/0002_relacional/migration.sql` no Supabase.
  3. Conferir 28 tabelas, 99 policies, RLS+FORCE, roles `lavo_migrator`/`lavo_auth`
     e zero grants para `anon`/`authenticated`.
  4. Import final idempotente, validação das 5 camadas, espelho
     `lavo_state_tenant`, deploy com `LAVO_DB_PROVIDER=relational`.
  5. Smoke (login, painel, OS, link público, financeiro) e monitorar 30 min.
- **Rollback:** voltar `LAVO_DB_PROVIDER=postgres` (o jsonb e o espelho não são
  apagados); se o import falhar, não virar o provider e restaurar o backup.

---

## 8. Rotina

| Frequência | O que |
| --- | --- |
| Diária (automática) | Dump cifrado 02:30 (tarefa `Lavo Backup Diario`) |
| Semanal | Log do backup, `verify`/`build`/E2E no branch de trabalho, alertas |
| Mensal | `npm run db:drill`, revisar acessos/usuários, expurgo LGPD dry-run |
| A cada deploy | Smoke da seção 2 |
| A cada incidente | Postmortem em 48 h e regra nova |
