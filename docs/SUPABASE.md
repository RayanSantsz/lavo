# Supabase — persistência durável (fase 1.5)

O runtime do Lavô nasceu com um banco JSON em `.data/db.json`. Para tirar o produto do
`/tmp` efêmero da Vercel e começar o uso real, o `server/db/store.ts` ganhou um provider
`postgres` que guarda o **mesmo documento de domínio** em uma linha `jsonb` na tabela
`lavo_state` do Supabase.

Isso preserva todos os contratos atuais de `queries.ts`/actions e dá:

- durabilidade entre deploys e instâncias;
- transação por mutação (`BEGIN` + `SELECT ... FOR UPDATE` + `UPDATE`);
- uma tabela de bootstrap criada automaticamente no primeiro acesso;
- bloqueio de leitura/escrita pelo PostgREST (`anon`/`authenticated`).

## O que ainda não é

Esta é uma **ponte**, não a fase 2. O modelo normalizado em `prisma/schema.prisma` (tabelas,
índices, CHECKs e RLS por `tenant_id`) continua sendo o alvo para quando as consultas forem
migradas para Prisma. Nesta ponte, o isolamento por tenant é feito pela aplicação, como hoje.

Também continuam pendentes:

- Supabase Auth no lugar da sessão JWT/scrypt atual;
- Supabase Storage para fotos (hoje o upload local em `/tmp` é efêmero na Vercel);
- políticas RLS por linha nas tabelas de negócio normalizadas.

## Passo a passo

1. Crie um projeto no Supabase e copie a **connection string** do Postgres
   (Project Settings → Database → Connection string → URI). Use o **pooler**:
   o host direto `db.<ref>.supabase.co` é IPv6 e não funciona em redes IPv4.
   A porta `5432` é session mode; a `6543` é transaction mode (recomendada para serverless).
2. Crie um papel de runtime dedicado e dê a ele o schema público:

```sql
create role lavo_app login password '<senha-forte>';
grant usage, create on schema public to lavo_app;
```

3. No `.env.local` (e nas Environment Variables da Vercel):

```dotenv
LAVO_DB_PROVIDER="postgres"
DATABASE_URL="postgresql://lavo_app.<ref>:<senha>@aws-0-<region>.pooler.supabase.com:5432/postgres"
LAVO_DB_SSL="require"
```

> Não inclua `?sslmode=require` na URL: no `pg` 8.23 ele passa a validar o certificado
> e falha no certificado self-signed do Supabase. O TLS é controlado por `LAVO_DB_SSL`.

4. Valide a conexão e a tabela:

```bash
npm run db:check
```

5. Suba o app. O runtime **não cria seed**: se `lavo_state/main` não existir, a leitura falha
   fechada com erro explícito. Use os scripts de manutenção aprovados (`scripts/clean-demo-data.mjs`)
   e o cadastro real em `/cadastro`.

## Segurança

- A tabela `lavo_state` fica com RLS habilitado e sem grants para `anon`/`authenticated`.
  O acesso é somente pelo servidor usando `DATABASE_URL` (role `postgres`/serviço).
- Nunca exponha `DATABASE_URL` no cliente. Ela não tem prefixo `NEXT_PUBLIC_`.
- Faça backup do banco e teste a restauração antes de operar contratos reais. O plano Free não tem PITR; o dump diário próprio, com cifra e ensaio de restore, está em [BACKUP-RESTORE.md](BACKUP-RESTORE.md).
- Em produção, use uma senha forte e rotacione se a string vazar.

## Verificação

`npm run db:check` mostra banco, versão do Postgres e se `lavo_state/main` já existe. Sem
`DATABASE_URL`, o comando falha de propósito — é o bloqueio atual para conectar o Supabase.
