# Backup e restauração do Lavô

**Status: ativo desde 13/12/2026.** O Supabase está no plano Free, que não tem backup automático nem PITR. O backup abaixo é a compensação: dump diário próprio, cifrado, com cópia fora do projeto e restauração testada.

## Resumo

| Item | Valor |
| --- | --- |
| RPO (perda máxima) | 24 h; o dump roda às 02:30 e, se o PC estiver desligado, na próxima inicialização |
| RTO (tempo de volta) | 0,7 s no último ensaio; 6,1 s no pior (banco de ~31 KB; cresce com o uso) |
| Frequência | diária, tarefa `Lavo Backup Diario` |
| Retenção | 30 dumps diários + o primeiro de cada mês por 12 meses |
| Cifra | AES-256-GCM; a chave não fica junto do dump no OneDrive |
| Cópias | `D:\Lavo-backups` e `C:\Users\rayan\OneDrive\Lavo-backups` (só `.enc` e manifesto) |
| Formato | `pg_dump` custom, schema `public`, PostgreSQL 17.12 |
| Última execução | 13/12/2026 19:47 BRT, resultado 0 |

## Fluxo

```text
02:30 (ou próximo boot)
  pg_dump 17.12 ──► confere TOC ──► SHA-256 ──► AES-256-GCM ──► apaga o texto claro
       │                                              │
       └── contagens + hash do lavo_state             ├── D:\Lavo-backups\lavo-*.dump.enc
                                                      ├── manifesto .json (sem PII)
                                                      └── OneDrive\Lavo-backups
```

O manifesto guarda as contagens de cada tabela, o `updated_at` e o SHA-256 canônico do `lavo_state/main`. É contra ele que o ensaio de restauração compara.

## Comandos

```powershell
npm run db:dump              # gera, cifra e espelha um dump PG agora
npm run db:drill             # restaura o último dump em lavo_drill e compara
npm run db:staging           # restaura o último dump em lavo_staging
npm run db:staging:check     # portão de RLS/grants; exige a 0002 aplicada
npm run db:backup            # exporta lavo_state cifrado (.json.enc, AES-256-GCM)
npm run db:decrypt -- <arquivo.dump.enc|arquivo.json.enc> <saida>
```

O `db:backup` grava `.data/backups/lavo-state-<timestamp>.json.enc` usando a mesma
chave de `D:\Lavo-backups\keys\lavo-backup.key` (ou `LAVO_BACKUP_DIR`). O JSON em
texto claro nunca vai para o disco; importador, comparador e `lgpd-expurgo --file`
decifram o arquivo automaticamente. Backups `.json` antigos seguem legíveis.

Rollback do relacional (dry-run por padrão; `--apply` grava):

```powershell
npm run db:rollback -- --file .data/backups/lavo-state-<timestamp>.json.enc
npm run db:rollback -- --file .data/backups/lavo-state-<timestamp>.json.enc --apply
```

O script remonta o documento a partir de `lavo_state_tenant`, confere os checksums
por tenant (e contra o snapshot, se `--file` for informado), grava `lavo_state/main`
na mesma transação e devolve SELECT/INSERT/UPDATE ao `lavo_app` (RLS desligada;
`anon`/`authenticated` seguem sem grant). Depois publique com
`LAVO_DB_PROVIDER=postgres` e rode o smoke.

Cluster local (porta 55432, sem serviço do Windows):

```powershell
.\scripts\local-pg.ps1 status
.\scripts\local-pg.ps1 start
.\scripts\local-pg.ps1 stop
```

## Onde ficam as coisas

| Caminho | Conteúdo |
| --- | --- |
| `D:\Lavo-backups\lavo-*.dump.enc` | backups cifrados |
| `D:\Lavo-backups\lavo-*.json` | manifesto: contagens, hash, versão, origem |
| `D:\Lavo-backups\keys\lavo-backup.key` | chave AES-256 (ACL só para o usuário e o SYSTEM) |
| `D:\Lavo-backups\drills` | relatórios de restauração com RTO e hash |
| `D:\Lavo-backups\logs` | log de cada execução |
| `D:\Lavo-tools\pgsql` | binários 17.12 (`pg_dump`, `pg_restore`) |
| `D:\Lavo-tools\pgdata` | cluster local de ensaio |

**A chave é o ponto único de falha.** Sem ela, os arquivos `.enc` são inúteis. Guarde uma cópia fora deste PC, no seu gerenciador de senhas. A cópia no cofre do OpenBot, quando existir, é o segundo lugar.

## Restauração de desastre (banco publicado)

1. Crie um projeto Supabase (pode ser Free) na mesma região e pegue a URL do **pooler**.
2. Garanta o papel de runtime no projeto novo:

```sql
create role lavo_app login password '<senha-forte>' nosuperuser nocreatedb nocreaterole nobypassrls;
grant usage, create on schema public to lavo_app;
```

3. Descriptografe o dump escolhido:

```powershell
npm run db:decrypt -- D:\Lavo-backups\lavo-2026-12-13T22-46-50-601Z.dump.enc D:\Lavo-backups\tmp\restore.dump
```

4. Restaure com o papel admin do projeto (não use `lavo_app` para o restore):

```powershell
$env:PGPASSWORD = "<senha do postgres>"
& "D:\Lavo-tools\pgsql\bin\pg_restore.exe" `
  --host "aws-0-us-west-2.pooler.supabase.com" --port 5432 --username "postgres" `
  --dbname "postgres" --no-owner --no-privileges --schema=public `
  "D:\Lavo-backups\tmp\restore.dump"
```

5. Devolva a posse e os grants da tabela atual:

```sql
alter table public.lavo_state owner to lavo_app;
grant select, insert, update on public.lavo_state to lavo_app;
alter table public.lavo_state enable row level security;
```

6. Aponte o `.env.local`/Vercel para a URL nova, mantenha `LAVO_DB_PROVIDER=postgres` e `LAVO_DB_SSL=require`, rode `npm run db:check` e faça o smoke: login, dashboard, lista de OS e link público.

> Depois da migração relacional (0002), o restore muda: aplique a 0002 em um banco vazio para criar tabelas, donos e grants; depois restaure **somente os dados** com `pg_restore --data-only`. Restaurar o dump inteiro por cima de um schema já migrado pode duplicar DDL.

## Staging da Fase 6

O staging não fica no Supabase: o plano Free já tem dois projetos e um terceiro não é necessário. Tudo roda no cluster local, descartável.

| Alvo | Para quê | Estado em 13/12/2026 |
| --- | --- | --- |
| schema `lavo_stage` | harness isolado da 0002, com dois tenants de teste | 39/39 checagens aprovadas |
| banco `lavo_staging` | 0002 + `lavo_state` real para o importador | 24 tabelas, 46 FKs, portão aprovado |

```powershell
# harness isolado (recria o schema e roda as asserções de RLS)
$env:LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/postgres"
$env:LAVO_STAGE_SSL="disable"
node scripts/stage-relacional.mjs --reset
```

O `lavo_staging` já está com a 0002 aplicada. Se rodar `npm run db:staging`, ele volta ao dump e **perde** a 0002: reaplique com `psql -f prisma/migrations/0002_relacional/migration.sql` antes de importar. O portão `npm run db:staging:check` confere 24 tabelas, RLS + FORCE, policies por comando e zero grants para `anon`/`authenticated`.

**Nada da 0002 foi aplicado no Supabase publicado.** Os papéis `lavo_migrator` e `lavo_auth` já existem lá (NOLOGIN, BYPASSRLS), mas as tabelas de negócio só entram depois do importador, do teste A/B e da janela.

## Antes do cutover relacional

1. Rode `npm run db:dump` com o sistema congelado.
2. Copie o `.enc` e o `.json` para `D:\Lavo-backups\pinned\pre-cutover\`; essa pasta não entra na retenção automática. Guarde 90 dias.
3. Rode `npm run db:drill -- --file <caminho do .enc>` nesse arquivo exato. Sem esse verde, não há cutover.
4. Confirme que `updated_at` e o hash do manifesto não mudaram durante a janela.
5. A janela proposta é **sábado, 22:00 BRT**, com 30 min de escrita bloqueada e aviso 48 h antes. A data só é marcada quando a 0002, o import e o comparador estiverem verdes.

## Limites conhecidos

- **Sem PITR:** o plano Free não permite voltar a um minuto específico. O RPO real é 24 h; se o PC ficar dias desligado, piora.
- **OneDrive não é garantia:** confira o ícone de sincronização. O arquivo local é a cópia primária.
- **Fotos não entram no dump:** hoje são metadados `seed/` sem objeto. Quando o Storage entrar, o bucket precisa de cópia própria.
- **O staging local tem PII:** é uma cópia do banco real. Apague `lavo_staging`/`lavo_drill` quando não estiver testando.
- **A tarefa roda só com o usuário logado.** Em PC desligado, o `StartWhenAvailable` executa na próxima entrada.
- **Não criptografe o manifesto:** ele não tem PII e precisa ser legível para o ensaio.

## Evidências

- `D:\Lavo-backups\drills\drill-2026-12-13T23-23-03-017Z.md`: restore OK, SHA-256 igual, RTO 0,7 s.
- Tarefa `Lavo Backup Diario`: última execução 13/12/2026 19:46, resultado 0, próxima 14/12/2026 02:30.
- Backup automático espelhado mais recente: `lavo-2026-12-13T23-22-44-044Z.dump.enc` (31 KB) em `D:\Lavo-backups` e no OneDrive.
