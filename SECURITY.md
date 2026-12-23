# Segurança do Lavô

O documento aprofundado de segurança, modelo de ameaças, achados e regras de LGPD está em
[`docs/SECURITY.md`](docs/SECURITY.md). Este arquivo resume o essencial e o canal de reporte.

## Como reportar uma vulnerabilidade

- **Não abra issue pública** com detalhes de vulnerabilidade, dados pessoais ou segredos.
- Use o **private vulnerability reporting** do GitHub (Security → Advisories → Report a
  vulnerability) ou fale em privado com o mantenedor (`@RayanSantsz`).
- Inclua: descrição, impacto, passos de reprodução, versão/rota afetada e, se possível, sugestão
  de correção. Não inclua dados reais de clientes.

## Escopo

- Autenticação, sessão, logout, recuperação de senha, convites e permissões.
- Isolamento multiempresa (ações, consultas, APIs, exportações, link público e RLS).
- Uploads de fotos, link público de orçamento, exportação LGPD, logs e auditoria.
- Segredos, variáveis de ambiente, headers, CSP e pipeline de deploy.
- Migrações, grants, funções `SECURITY DEFINER` e políticas de RLS.

## Regras que valem para todo código

- `tenantId` vem somente da sessão; toda leitura/escrita filtra a empresa.
- Server actions: `requireActionUser → assertCan → mutateDb/mutateDbForTenant → recordAudit`.
- Sem segredo em código, chat, log, captura ou tabela; use o cofre do runtime.
- Sem PII em log ou auditoria (use `customerId` e campos alterados).
- Dados reais nunca vão para desenvolvimento, testes, issues ou screenshots.
- DDL no Supabase publicado é executado pelo dono; o runtime usa `lavo_app` (sem bypass de RLS).
- Versões suportadas: branch `main` (pré-1.0.0).
- Correção de vulnerabilidade segue o fluxo de incidente do `docs/RUNBOOK.md` e registro sem PII.
