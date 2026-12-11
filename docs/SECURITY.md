# Lavô — Segurança e LGPD

**Versão:** 1.0 · **Data:** 10/12/2026 · **Autor:** Sentinela
**Escopo:** MVP em `D:\Lavô` — Next.js 16, sessão JWT em cookie httpOnly, scrypt, RBAC,
store JSON local, upload em disco, link público de orçamento, server actions e schema
Postgres/RLS em `prisma/`.

> **Regra de leitura.** **Fato** = verificado no código ou em execução nesta revisão.
> **Inferência** = conclusão sustentada por fato, sem execução do fluxo completo.
> **Suposição** = precisa de confirmação; o custo de errar está declarado.
> Não houve teste de invasão contra servidor em execução: o briefing proíbe iniciar
> servidores. A exploração foi analisada por leitura de código e por testes unitários
> dos controles corrigidos.

---

## 1. Veredito

**Recomendação: bloquear go-live em produção; aprovar a demonstração local com ressalvas.**

O núcleo do multi-tenant está bem construído para um MVP: as actions filtram `tenantId`
da sessão, o cookie é httpOnly, a senha usa scrypt com `timingSafeEqual`, o upload valida
magic bytes e confina caminho, o CSV neutraliza fórmula e o SQL de RLS falha fechado.
Isso não é pouco.

O que impede produção não é “checklist”: é um conjunto de caminhos reais de acesso e de
obrigações de LGPD sem controle.

| Bloqueio | Por quê |
|----------|---------|
| **Seed automático + senha demo conhecida** | `store.ts` semeia o banco quando não consegue ler o arquivo. Em produção sem banco, isso cria usuários com `lavo1234`. O login demo foi fechado, mas o seed automático continua. |
| **RLS sem bootstrap de login/token** | A policy falha fechada — correta — mas não existe função `SECURITY DEFINER` para descobrir usuário por e-mail nem tenant por token. Com RLS ligada, login e link público retornam zero linhas. |
| **Auditoria pública com `actor_id = "public"`** | No Postgres, `audit_logs.actor_id` é `UUID NOT NULL` com FK para `users`. A aprovação/recusa pública grava `"public"` e viola a constraint. |
| **LGPD sem retenção/eliminação/exportação** | O soft delete de cliente não apaga fotos, orçamentos, OS nem PII da auditoria; não há job de 30 dias nem rota de direitos do titular. |
| **Escopo do técnico** | O técnico tem `orders:read` e `orders:read:own`; como `can()` é inclusão, o “own” é inócuo e ele lê todas as OS, clientes e fotos do tenant. |

---

## 2. Método e evidências executadas

**Fato — arquivos lidos nesta revisão:**

- `docs/AGENT-BRIEF.md`, `docs/CONTRACTS.md`, `docs/DECISIONS.md`, `docs/DATA-MODEL.md`,
  `docs/DOMAIN.md`, `docs/OPERATIONS.md`, `prisma/README.md`.
- `server/auth/session.ts`, `server/auth/password.ts`, `server/actions/*.ts`,
  `server/db/store.ts`, `server/db/seed.ts`, `server/data/queries.ts`,
  `server/services/*.ts`, `server/storage/local.ts`.
- `app/api/**`, `app/(auth)/**`, `app/orcamento/[token]/page.tsx`,
  `app/(print)/orcamentos/[id]/pdf/page.tsx`, `app/(app)/**` (páginas sensíveis),
  `next.config.ts`, `proxy.ts` (criado nesta revisão), `prisma/migrations/0001_init/migration.sql`.
- `lib/schemas.ts`, `lib/security-headers.ts` (criado), `domain/permissions.ts`,
  `domain/entities.ts`, `domain/quote.ts`, `components/feature/auth/auth-forms.tsx`,
  `components/feature/quotes/approval-form.tsx`, `components/feature/orders/photo-upload.tsx`.
- `package.json`, `package-lock.json`, `.env.example`, `.gitignore`, `tests/**`.

**Fato — comandos executados:**

| Comando | Resultado |
|---------|-----------|
| `npm run typecheck` | limpo (sem saída de erro) |
| `npm run test` | **13 arquivos, 229 testes, todos verdes** |
| `npm audit --omit=dev --json` | **0 vulnerabilidades** (info/low/moderate/high/critical = 0) |
| `npx eslint` nos arquivos alterados | sem erro |

**Não executado (proibido pelo briefing):** `npm install`, `next dev`, `next build`,
Playwright. Não houve teste dinâmico de CSRF, IDOR ou upload contra servidor real.

---

## 3. Threat model curto

### 3.1 Ativos

| Ativo | Por que importa | Onde vive |
|-------|-----------------|-----------|
| Dados de conta | Acesso ao tenant, e-mail, telefone, hash de senha | `users`, cookie de sessão |
| Dados de cliente | CPF/CNPJ, endereço, telefone, e-mail, observações | `customers`, `addresses` |
| Orçamentos e OS | Preço, margem, endereço de coleta, histórico | `quotes`, `work_orders` |
| Fotos de interiores | Imagem da residência, EXIF/GPS, prova do serviço | `storage/uploads`, `photos` |
| Financeiro | Pagamentos, cobrança, faturamento | `payments`, `subscriptions` |
| Tokens públicos | Credencial bearer de aprovação de orçamento | `quotes.public_token`, URL |
| Sessão | Personifica usuário e tenant por 7 dias | cookie `lavo_session` (JWT HS256) |
| Auditoria | Prova de quem fez o quê | `audit_logs` |
| Segredos de infra | `AUTH_SECRET`, banco, storage, futuros provedores | ambiente/cofre |
| Disponibilidade | JSON store single-process, disco local | `.data`, `storage/uploads` |

### 3.2 Atores

| Ator | Capacidade | Objetivo provável |
|------|------------|-------------------|
| Anônimo na internet | Sem sessão; acessa login, cadastro, recuperação e link público | Entrar, enumerar, aprovar/recusar orçamento alheio, abusar de CPU |
| Usuário autenticado de baixo privilégio | Técnico/atendente no próprio tenant | Ler dados além do necessário, escalar função |
| Administrador do tenant | Owner/manager | Operar o negócio; erro legítimo |
| Outro tenant | Sessão válida em outra organização | IDOR, vazamento entre tenants |
| Insider malicioso | Acesso a deploy/banco/backup | Exfiltrar dados, apagar rastro |
| Bot/credential stuffing | Muitas tentativas distribuídas | Conta válida, custo de CPU |
| Cadeia de suprimentos | Dependência comprometida | Execução no build/runtime |

### 3.3 Fronteiras de confiança

```text
navegador (não confiável)
   │  HTTPS + cookie httpOnly
   ▼
proxy.ts (RBAC otimista por rota)
   │
   ▼
Server Components / Server Actions (fronteira real de autorização)
   │  tenantId SEMPRE da sessão, nunca do payload
   ├──► JSON store (.data/db.json)  ← single-process, sem RLS aplicada
   ├──► storage/uploads (disco)     ← caminho confinado, chave gerada no servidor
   └──► APIs externas (ViaCEP/BrasilAPI) ← URL fixa, sem host do usuário
link público /orcamento/[token] (sem sessão)
   │  token bearer de 24 bytes
   ▼
getQuoteByToken → approve/reject (server actions públicas)
Postgres alvo (produção)
   └── RLS FORCE + policy tenant_id = current_setting('app.tenant_id') → falha fechada
```

### 3.4 STRIDE por fronteira

| Fronteira | Spoofing | Tampering | Repudiation | Information disclosure | Denial | Elevation |
|-----------|----------|-----------|-------------|------------------------|--------|-----------|
| Login | Credential stuffing; enumeração por timing | — | Login sem auditoria de sucesso/falha | Mensagem genérica (bom) | scrypt síncrono + rate limit | — |
| Sessão | JWT roubado vale 7 dias; sem revogação | JWT assinado; role relida do banco | Logout não invalida token | Cookie httpOnly/Secure/Lax | — | Role do token vs. banco |
| Server actions | CSRF depende de Origin + SameSite | `tenantId` do payload é ignorado; IDs filtrados | AuditLog por ação | Erros sem stack; logs com PII parcial | Body limit 9 MB; sem rate limit geral | `assertCan` por ação |
| Link público | Token bearer; 192 bits | Aprovação altera estado | `actorId: "public"` quebra FK | Token no PDF/URL; draft visível | Rate limit 30/min por IP (novo) | Aprovar/recusar é o poder do token |
| Upload | MIME declarado + magic bytes | Path traversal bloqueado; EXIF removido (novo) | AuditLog de foto | Foto de interior é PII; sem AV | 8 MB + body limit 9 MB | — |
| RLS/Postgres | — | Policy `WITH CHECK` | Auditoria append-only | Sem `app.tenant_id`, zero linhas | — | `FORCE` impede dono escapar |
| APIs auxiliares | Sessão obrigatória | URL fixa (sem SSRF) | — | CEP/CNPJ públicos | Sem rate limit por usuário | — |

---

## 4. Mapa de dados (LGPD)

> **Importante:** base legal abaixo é leitura técnica, não parecer jurídico. O dono e o
> jurídico precisam confirmar. “Consentimento” não substitui execução de contrato quando
> o dado é necessário para prestar o serviço.

| Dado | Titular | Finalidade | Base legal (a confirmar) | Onde fica | Quem acessa | Retenção alvo | Compartilhamento |
|------|---------|------------|--------------------------|-----------|-------------|---------------|------------------|
| Nome, e-mail, telefone, hash de senha, função | Usuário da conta | Autenticar, operar, convidar equipe | Execução de contrato (art. 7, V) | JSON/Postgres | O próprio; owner/manager para gestão | Enquanto ativo; após desligamento, bloqueio/anonimização | Nenhum no MVP |
| Nome, CPF/CNPJ, telefone, e-mail, endereço, observações | Cliente do tenant | Executar lavagem/reforma, emitir orçamento, cobrar | Execução de contrato (V); obrigação fiscal (II) para financeiro | JSON/Postgres | Owner, manager, attendant; técnico vê o necessário | Enquanto a conta existir; **30 dias após soft delete** (alvo) | CEP/CNPJ vão a ViaCEP/BrasilAPI (dado público, não PII do cliente) |
| Itens, valores, validade, observações do orçamento | Cliente | Proposta comercial e aprovação | Execução de contrato (V) | JSON/Postgres | Tenant; titular do link público | 30 dias após soft delete | Link público por token |
| Peças, etapas, prazo, endereço de coleta | Cliente | Produção e entrega | Execução de contrato (V) | JSON/Postgres | Tenant; técnico na OS atribuída (alvo) | 30 dias após soft delete | Nenhum |
| Fotos antes/depois/detalhe (interior) | Cliente | Prova do serviço e comunicação | Execução de contrato (V) ou legítimo interesse (IX) com LIA | Disco/objeto privado | Tenant; rota autenticada | **30 dias após soft delete** (alvo) | Nenhum; sem listagem pública |
| Pagamentos, faturas | Cliente | Cobrança e obrigação fiscal | Obrigação legal/fiscal (II) e contrato (V) | JSON/Postgres | Owner/manager/attendant | **5 anos** (alvo) | Provedor de pagamento futuro |
| Auditoria (`before/after`) | Usuários e clientes | Segurança, fraude, rastreabilidade | Legítimo interesse (IX) com LIA | JSON/Postgres | Owner/manager; suporte com registro | **2 anos** (ou 5 se financeiro) | Nenhum |
| Logs de aplicação | Usuários | Operação e incidente | Legítimo interesse (IX) | Console/provedor de log | Operação | **30 dias** (alvo) | Provedor de log |
| Cookies `lavo_session`, `lavo_theme` | Usuário | Sessão e preferência | Contrato/consentimento de preferência | Navegador | Servidor | Sessão 7 dias; tema 1 ano | Nenhum |
| Backups | Todos | Continuidade e recuperação | Legítimo interesse (IX) / obrigação | Storage do provedor | Operação restrita | 30 dias diário + 12 meses mensal | Provedor de backup |

**Consentimento hoje:**

- Cadastro de tenant exige checkbox (`signUpSchema`, `consent: literal("on")`) e grava
  `auditLogs.after.consent = true`, mas **não guarda versão da política, texto aceito,
  IP nem data fora do audit**.
- Cadastro de cliente tem `consent` opcional; o serviço pode ser executado sem ele porque
  a base principal é contrato, não consentimento. Isso está correto tecnicamente, mas a
  UI/Política precisa explicar a diferença.
- **Fato:** não existe página pública de política de privacidade/termos no repositório
  (`grep` por “privacidade/termos” em `app/**/*.tsx` não encontrou rota). Isso é uma
  lacuna de transparência.

**Retenção hoje:** os prazos acima estão em `docs/DATA-MODEL.md:320-344` como alvo.
**Nenhum job, cron ou comando de expurgo existe no runtime JSON.** O soft delete de
cliente (`server/actions/customers.ts:161-192`) só marca `deletedAt`; fotos, orçamentos,
OS e auditoria continuam.

---

## 5. Achados

Severidade considera exploração real no estado atual do código, não apenas presença de
controle. “Corrigido” significa que o patch foi aplicado nesta revisão e tem teste ou
verificação estática; “proposto” significa que depende de arquivo de outro dono.

### 5.1 Críticos

| ID | Achado | Evidência | Impacto | Status |
|----|--------|-----------|---------|--------|
| **C-01** | **Seed automático em produção com senha demo conhecida.** `load()` tenta ler `.data/db.json`; qualquer falha (arquivo ausente, JSON inválido, primeiro deploy) chama `createSeedDatabase()` e grava usuários com `lavo1234`. O seed tem 5 usuários do tenant `tnt_nimbus` e 1 do `tnt_higieniza`, todos com o mesmo hash. | `server/db/store.ts:26-40`; `server/db/seed.ts:25-26,100-164`; `components/feature/auth/auth-forms.tsx:84-100` | Em produção sem banco, qualquer pessoa entra como owner de um tenant demo. Mesmo sem o botão demo, as credenciais são conhecidas. | **Mitigado parcialmente.** `demoSignInAction` está desligado em produção e `signInAction` recusa conta cuja senha seja a demo quando `LAVO_ENABLE_DEMO != 1` (`server/actions/auth.ts:84-86,98-118`). Isso também recusa um usuário real que tenha escolhido `lavo1234`; ele depende de um reset de senha, que ainda não existe (M-07). **Falta o patch em `store.ts`/`seed.ts`** (seção 7.1): não semear em produção. |
| **C-02** | **RLS falha fechada sem bootstrap de login e link público.** As policies comparam `tenant_id` com `current_setting('app.tenant_id')`; sem a variável, zero linhas. Login procura usuário por e-mail global e `getQuoteByToken` procura token global. Com RLS ligada, os dois caminhos retornam vazio. | `prisma/migrations/0001_init/migration.sql:672-796`; `prisma/README.md:167-216`; `server/actions/auth.ts:50-80`; `server/data/queries.ts:259-268` | Produção não autentica e não abre link público até existir função `SECURITY DEFINER`/role dedicado. Não é vazamento; é indisponibilidade e tentação de “relaxar a policy”. | **Aberto — patch proposto (7.3).** O README já desenha as funções; a migração não as contém. |
| **C-03** | **Auditoria pública grava `actor_id = "public"`, que não é UUID.** `audit_logs.actor_id` é `UUID NOT NULL` com FK para `users`. A aprovação e a recusa por token usam `actorId: "public"`. | `server/actions/quotes.ts:509,527,601`; `prisma/migrations/0001_init/migration.sql:507-516` | No Postgres, a aprovação pública falha no insert de auditoria; no JSON, a trilha fica com ator inválido e não rastreável. | **Aberto — patch proposto (7.4).** Precisa de ator de sistema (UUID fixo) ou `actor_id` anulável com `actor_type`. |

### 5.2 Altos

| ID | Achado | Evidência | Impacto | Status |
|----|--------|-----------|---------|--------|
| **A-01** | **BFLA em telas sensíveis.** `/financeiro`, `/relatorios`, `/configuracoes` e `/assinatura` só chamam `requireUser()`; não verificam `finance:read`, `reports:read`, `settings:read` ou `billing:read`. O menu esconde o link, mas a URL direta renderiza os dados. | `app/(app)/financeiro/page.tsx:50`; `app/(app)/relatorios/page.tsx:15`; `app/(app)/configuracoes/page.tsx:17`; `app/(app)/assinatura/page.tsx:18`; `domain/permissions.ts:30-93` | Técnico ou atendente lê faturamento, custos, equipe, plano e relatórios por URL. | **Corrigido.** Layouts server-side em `app/(app)/{financeiro,relatorios,configuracoes,assinatura}/layout.tsx` usam `can()` e `notFound()`. `proxy.ts:21-27` adiciona barreira otimista por rota. |
| **A-02** | **Escopo do técnico não é aplicado na leitura.** `TECHNICIAN` recebe `orders:read` **e** `orders:read:own`; `can()` é inclusão, então o “own” nunca restringe. A lista até tenta filtrar por `assigneeId`, mas `canReadAll = can(role, "orders:read")` retorna `true` para o técnico e desliga o filtro. Páginas de OS, clientes e fotos usam apenas `tenantId`. | `domain/permissions.ts:76-86`; `docs/DECISIONS.md:446-451`; `app/(app)/ordens/page.tsx:40-50`; `app/(app)/ordens/[id]/page.tsx:257-272`; `server/data/queries.ts:331-363,392-424` | Técnico lê OS, endereço, telefone e fotos de qualquer cliente do tenant, mesmo sem estar atribuído. | **Aberto — patch proposto (7.5).** Ações de escrita já checam `assigneeId`; falta leitura. |
| **A-03** | **LGPD sem retenção, eliminação e exportação.** O soft delete de cliente não apaga fotos, orçamentos, OS nem PII do audit. Não há job de 30 dias, rota de exportação do titular nem anonimização. O audit guarda nome e telefone em `before/after`. | `server/actions/customers.ts:161-192`; `server/services/audit.ts:11-20`; `docs/DATA-MODEL.md:320-344`; `docs/DECISIONS.md:394-417` | Pedido de eliminação/portabilidade não é atendido; PII sobrevive indefinidamente; risco de sanção e de exposição em backup. | **Aberto — decisão de produto + patch (7.6).** |
| **A-04** | **Link público sem expiração efetiva, revogação ou rotação.** O token é bom (24 bytes), mas vale para sempre; a expiração só bloqueia aprovação, não a leitura; não há revogar/rotacionar; orçamento em `rascunho` também é exibido pelo token. | `server/data/queries.ts:259-268`; `app/orcamento/[token]/page.tsx:42-68,126-131`; `server/actions/quotes.ts:272`; `docs/DOMAIN.md:107` | Quem tiver o link vê valores e dados para sempre; token vazado em PDF/captura não pode ser invalidado. | **Mitigado parcialmente.** Rate limit 30/min por IP e validação estrita de token (`server/actions/quotes.ts:45-52,66-68`; `server/auth/public-token.ts`). Expiração/revogação/draft continuam abertos. |
| **A-05** | **EXIF/GPS em foto de interior.** O cliente comprime/reencoda em JPEG, mas requisição direta ao server action envia o original; o servidor gravava os bytes como recebidos. | `docs/DECISIONS.md:334-341`; `docs/DOMAIN.md:342`; `server/actions/orders.ts:434-532`; `server/storage/local.ts` (antes) | Localização da residência, data e modelo do aparelho no arquivo; vazamento por download legítimo. | **Corrigido.** `server/storage/image-metadata.ts` remove APP1/APP13/COM de JPEG, eXIf/tEXt/iTXt/zTXt de PNG e EXIF/XMP de WebP antes de gravar (`server/storage/local.ts:139-146`). Testes sintéticos cobrem os três formatos. Trade-off: a orientação do EXIF é perdida em upload direto; o fluxo do navegador já reencoda e corrige a rotação. |
| **A-06** | **Sessão sem revogação, MFA ou verificação de e-mail.** JWT vale 7 dias; logout só apaga o cookie; não há `jti`, versão de sessão, lista de revogação nem 2FA. Cadastro aceita qualquer e-mail sem confirmação. | `server/auth/constants.ts:5-8`; `server/auth/session.ts:29-45`; `docs/DECISIONS.md:290-315`; `server/actions/auth.ts:120-179` | Cookie roubado vale até 7 dias; conta com e-mail digitado errado fica “presa”; sem segundo fator para owner. | **Aberto — decisão de produto (7.7).** |
| **A-07** | **Rate limit de login fraco.** Antes era um `Map` por e-mail, sem IP, sem limpeza e por instância; 8 tentativas por minuto permitiam lockdown de vítima e não cobriam varredura de muitos e-mails. A recuperação de senha também não tinha limite. | `server/actions/auth.ts:18-29` (antes); `docs/DECISIONS.md:306-309` | Força bruta distribuída e DoS de conta; memória cresce sem poda. | **Mitigado.** Limites por e-mail (8/min) e por IP (30/min), com poda e teto de chaves (`server/auth/rate-limit.ts`, `server/actions/auth.ts:26-31,61-65`). Ainda é por instância — ver risco residual. |
| **A-08** | **CSP com `unsafe-eval` em produção e ausência de HSTS.** `script-src` incluía `'unsafe-eval'` em todos os ambientes; não havia `Strict-Transport-Security`, COOP/CORP, `object-src` nem `frame-src`. | `next.config.ts:3-22` (antes); `docs/OPERATIONS.md` | XSS com execução dinâmica facilitada; downgrade HTTP sem HSTS; framing já bloqueado por XFO/frame-ancestors. | **Corrigido.** `lib/security-headers.ts:18-48` condiciona `unsafe-eval` a desenvolvimento e adiciona HSTS/COOP/CORP/object-src/frame-src. `next.config.ts` consome a função. |

### 5.3 Médios

| ID | Achado | Evidência | Impacto | Status |
|----|--------|-----------|---------|--------|
| **M-01** | **`/api/dev/reset` só bloqueava `NODE_ENV === "production"`.** Em preview/staging com `NODE_ENV=test` ou variável trocada, POST anônimo apagava o seed. | `app/api/dev/reset/route.ts:5-10` (antes) | Perda de dados de demonstração/homologação; negação de serviço. | **Corrigido.** Exige `NODE_ENV === "development"` e respeita `LAVO_ALLOW_DEV_RESET=0`. |
| **M-02** | **URL pública construída com `Host`/`X-Forwarded-Proto` do request.** O PDF e a página interna montam o link com headers do cliente. | `app/(app)/orcamentos/[id]/page.tsx:76-81`; `app/(print)/orcamentos/[id]/pdf/page.tsx:57-62` | Host header malicioso gera link errado no documento; não é XSS porque é texto, mas pode enviar cliente a domínio falso. | **Aberto — patch proposto (7.8).** Usar `NEXT_PUBLIC_APP_URL`/`publicQuoteUrl`. |
| **M-03** | **Auditoria grava PII.** `customer.created/updated` grava nome e telefone em `after/before`; `updateOrderNotesAction` grava `internalNotes` completo; `cancelOrderAction` grava o motivo livre. O audit é append-only e sem expurgo. | `server/actions/customers.ts:113,147`; `server/actions/orders.ts:551-565`; `server/actions/orders.ts:397-409`; `server/services/audit.ts:11-20`; `docs/DATA-MODEL.md:111,208-209` | PII sobrevive ao soft delete e a eventual anonimização; logs de auditoria viram cópia paralela do cadastro. | **Aberto — decisão + patch (7.6).** |
| **M-04** | **JSON store: concorrência, durabilidade e mutação parcial.** `mutateDb` serializa apenas no processo; `writeAtomic` não faz `fsync`; se o mutator lançar depois de mutar, o objeto em cache fica parcialmente alterado. O arquivo contém PII e hashes de senha em texto claro, sem criptografia em repouso. | `server/db/store.ts:19-59`; `docs/DECISIONS.md:453-457` | Em duas instâncias ou queda no meio, perda/duplicação de dados; roubo do arquivo expõe PII e hashes. | **Aberto — patch de infra (7.9).** Não é explorável pela web sozinho, mas é risco de integridade e de disco. |
| **M-05** | **FKs sem `(tenant_id, id)` composto.** O RLS impede leitura cruzada, mas a checagem de FK não aplica RLS; um bug de aplicação pode gravar filho de A apontando para pai de B. | `prisma/README.md:326-330`; `prisma/migrations/0001_init/migration.sql` (FKs simples) | Corrupção de vínculo entre tenants sem leitura cruzada imediata. | **Aberto — patch de schema (7.10).** |
| **M-06** | **Upload sem antivírus, limite de dimensão, cota de plano e storage durável.** Magic bytes e 8 MB existem; não há AV, miniatura, `storageGb` aplicado nem backup. | `server/actions/orders.ts:434-532`; `docs/DECISIONS.md:318-341`; `docs/OPERATIONS.md:24-31` | Imagem poliglota/arquivo malicioso servido a navegador; cota ignorada; perda de foto em serverless. | **Parcial.** EXIF corrigido; AV/cota/object storage em aberto (7.11). |
| **M-07** | **Recuperação de senha é ficção e convite não entrega credencial.** `recoverAction` só devolve mensagem; `inviteUserAction` gera senha temporária e nunca envia. | `server/actions/auth.ts:233-245`; `server/actions/settings.ts:219-230`; `docs/DECISIONS.md:428` | Usuário convidado não acessa; titular não recupera conta; suporte vira canal manual. | **Aberto — decisão de produto (7.7).** |
| **M-08** | **Cadastro sem verificação de e-mail e consentimento sem versão.** `signUpSchema` exige aceite, mas não há token de verificação, e o audit grava só `consent: true`. | `lib/schemas.ts:9-16`; `server/actions/auth.ts:159-168`; `components/feature/auth/auth-forms.tsx:176-186` | Conta criada com e-mail alheio/errado; impossível provar qual política foi aceita. | **Aberto — decisão de produto (7.12).** |
| **M-09** | **Logs sem estrutura e com risco de PII.** Só há `console.error("[módulo]", error)`; não há `request_id`, e erros de upload podem carregar nome de arquivo. | `server/actions/*.ts`; `docs/OPERATIONS.md:90-100`; `docs/OPERATIONS.md:20-21` | Diagnóstico fraco; PII acidental em log; sem correlação para incidente. | **Aberto — Piloto/Sentinela (7.13).** |
| **M-10** | **`getQuoteByToken` não tem escopo de tenant e retorna `customer` inteiro em memória.** A página usa só nome, mas o objeto inclui documento/endereço; sob RLS, precisa de função de bootstrap. | `server/data/queries.ts:259-268`; `app/orcamento/[token]/page.tsx:70-75` | Se a página mudar para serializar `customer`, vaza PII; no Postgres, falha fechada (C-02). | **Aberto — patch (7.3) + revisão de contrato.** |
| **M-11** | **Token público aparece no PDF interno e na página interna.** Se o PDF for compartilhado antes do envio, o link de aprovação vai junto. | `app/(print)/orcamentos/[id]/pdf/page.tsx:62,204-211`; `app/(app)/orcamentos/[id]/page.tsx:81` | Vazamento de credencial bearer por documento. | **Aberto — decisão de produto (7.14).** |
| **M-12** | **APIs auxiliares autenticadas sem rate limit por usuário.** `/api/search`, `/api/cep` e `/api/cnpj` exigem sessão, mas um usuário pode martelar e consumir CPU/quota de terceiros. Além disso, o cache de CEP era um `Map` sem teto. | `app/api/search/route.ts`; `app/api/cep/route.ts`; `app/api/cnpj/route.ts` | Abuso de recurso e custo; memória crescendo sem limite. | **Corrigido.** 60/min por usuário em busca, 30/min em CEP/CNPJ; cache de CEP com teto de 5.000 entradas e evicção da mais antiga. Ainda é por instância (7.15). |
| **M-13** | **Consentimento de cliente por truthiness e sem revogação.** `saveCustomerAction` usa `formData.get("consent") ? "on" : "off"`; qualquer valor não vazio (`consent=false`, `consent=0`) vira consentimento concedido. Depois de `true`, não existe ação que volte para `false`. | `server/actions/customers.ts:57-60,98-104,128-132` | Registro de consentimento falso e impossibilidade de revogar, justamente o que a LGPD exige provar. | **Aberto — patch de uma linha + ação de revogação (7.12).** O cadastro de tenant foi corrigido para `=== "on"` nesta revisão. |

### 5.4 Baixos e verificados sem achado

| ID | Tema | Evidência | Status |
|----|------|-----------|--------|
| **B-01** | Cookie de sessão sem prefixo `__Host-`, `SameSite=Lax`, 7 dias. `httpOnly` e `Secure` em produção estão corretos. | `server/auth/session.ts:29-45` | Baixo; endurecer nome/`__Host-` exige migração de cookie (7.16). |
| **B-02** | scrypt com salt 16 bytes, hash 64, `timingSafeEqual`; sem pepper, sem rehash e chamada síncrona bloqueia o event loop. | `server/auth/password.ts:7-19`; `tests/unit/password.test.ts` | Baixo/médio; parâmetros atuais são aceitáveis para MVP. A entrada foi limitada a 200 caracteres no login/cadastro para não transformar senha gigante em CPU. |
| **B-03** | `AUTH_SECRET` não tinha piso de tamanho; segredo curto ou o placeholder do `.env.example` era aceito. | `server/auth/session.ts:12-21` (antes); `.env.example:4` | **Corrigido** em `server/auth/secret.ts` e `session.ts`; o placeholder é recusado em produção. |
| **B-04** | Server Actions: Next compara `Origin` com `x-forwarded-host`/`host`; não há `allowedOrigins` configurado. Cookie `SameSite=Lax` bloqueia POST cross-site. Requisição sem `Origin` (não-browser) bypassa a checagem, mas não carrega cookie de vítima. | `next.config.ts`; docs do Next 16 `serverActions`; `server/auth/session.ts:37-44` | **Verificado — sem achado explorável por navegador.** Manter `allowedOrigins` vazio. |
| **B-05** | XSS: campos livres (`notes`, `customer.name`, `piece`, `reason`) são renderizados por React (escape automático); não há `dangerouslySetInnerHTML`/`innerHTML` no app; PDF é HTML server-rendered com React. | `grep` em `app`, `components`, `server` sem `dangerouslySetInnerHTML`; páginas de orçamento/PDF | **Verificado.** CSP endurecida complementa. |
| **B-06** | CSV injection: `app/api/relatorios/csv/route.ts:21-24` prefixa `= + - @` com apóstrofo e escapa `"`/`;`/quebra de linha. | `app/api/relatorios/csv/route.ts` | **Verificado.** |
| **B-07** | IDOR em `/api/fotos/[id]`: exige sessão, compara `photo.tenantId` com o da sessão e retorna 404 para outro tenant. | `app/api/fotos/[id]/route.ts:22-41` | **Verificado.** Reforçado com `Content-Type` allowlist, limite de id, chave prefixada e `no-store`. |
| **B-08** | Path traversal no upload: chave é `${tenantId}/${uuid}.${ext}` gerada no servidor; `resolveUploadPath` confina na raiz; nome original não entra na chave. | `server/storage/local.ts:41-52,119-126` | **Verificado.** Teste de `isUploadKeyForTenant`. |
| **B-09** | MIME: valida `Content-Type` permitido e magic bytes; rejeita conteúdo que não bate com o tipo. | `server/storage/local.ts:60-73,107-117` | **Verificado.** |
| **B-10** | Isolamento por tenant nas actions/queries: todas as buscas por id usam `entry.tenantId === user.tenantId`; testes de integração cobrem dois tenants. | `server/actions/*.ts`; `server/data/queries.ts`; `tests/integration/tenant-isolation.test.ts` | **Verificado.** Exceção intencional: `getQuoteByToken` (bearer). |
| **B-11** | Dependências: lockfile presente; `npm audit --omit=dev` = 0; sem SBOM formal. | `package-lock.json`; auditoria executada | **Verificado.** SBOM é pendência de supply chain. |
| **B-12** | Segredos: `.env`/`.env.local` no `.gitignore`; `AUTH_SECRET` exigido em produção; nenhum segredo lido no código além de env. | `.gitignore:9-12`; `.env.example`; `server/auth/secret.ts` | **Verificado.** Cofre/rotação ainda é processo (Piloto). |
| **B-13** | CORS: não há `Access-Control-Allow-Origin: *`; APIs são same-origin e exigem cookie. CSP limita `connect-src`. | `next.config.ts`; rotas `/api/**` | **Verificado.** |
| **B-14** | Tamanho de upload: `uploadPhotoAction` recusa `file.size > 8 MB` antes de ler; `serverActions.bodySizeLimit` agora é `9mb` (antes o default de 1 MB quebraria o contrato). Não há decodificação de imagem no servidor, então não há decompression bomb na aplicação. | `server/actions/orders.ts:452-454`; `next.config.ts:14-16` | **Verificado/corrigido.** |

---

## 6. Correções aplicadas nesta revisão

Todas as mudanças abaixo estão em arquivos de segurança, auth, storage ou rotas. Não
alterei UI de produto, domínio, tokens, seed, `package.json` nem configuração de testes.

| Arquivo | Mudança | Por quê | Prova |
|---------|---------|---------|-------|
| `server/auth/constants.ts` (novo) | Nome do cookie, issuer, audience e TTL centralizados. | Evitar divergência entre sessão e proxy. | typecheck |
| `server/auth/secret.ts` (novo) | `resolveAuthSecret`: produção exige `AUTH_SECRET` com ≥ 32 caracteres; dev usa fallback explícito. | Fechar segredo fraco/ausente/placeholder. | 5 testes em `security-controls.test.ts` |
| `server/auth/session.ts` | Usa o resolvedor; adiciona `iss`/`aud`; valida `role` contra a lista; cookie segue httpOnly/Secure/Lax. | Token de outro app com o mesmo segredo não vale; papel inválido não passa. | typecheck |
| `server/auth/rate-limit.ts` (novo) | Rate limiter com janela, poda, teto de chaves e `getClientIp`. | Força bruta/abuso sem crescimento de memória. | 4 testes |
| `server/auth/demo.ts` (novo) | `demoLoginEnabled`: produção só liga com `LAVO_ENABLE_DEMO=1`. | Impedir acesso demo em produção. | 3 testes |
| `server/auth/public-token.ts` (novo) | Valida token base64url 16–128. | Rejeitar payload estranho antes da busca. | 2 testes |
| `server/actions/auth.ts` | Rate limit por e-mail + IP no login; IP no cadastro/recuperação; scrypt “dummy” para e-mail inexistente; demo bloqueado em produção; senha demo recusada em produção; aceite de consentimento só com valor `on`; senha limitada a 200 caracteres. | Fechar enumeração por timing, lockdown, acesso conhecido, consentimento falso e CPU por senha gigante. | typecheck/eslint |
| `server/actions/quotes.ts` | Token validado; rate limit 30/min por IP nas ações públicas de aprovar/recusar. | Link bearer não vira oráculo de CPU/spam. | typecheck/eslint |
| `server/storage/image-metadata.ts` (novo) | Remove EXIF/IPTC/XMP de JPEG, PNG e WebP; falha fechado em arquivo malformado. | Foto de interior não carrega GPS/metadado. | 3 testes sintéticos |
| `server/storage/local.ts` | `stripImageMetadata` antes de gravar; `isUploadKeyForTenant` para leitura. | Privacidade e defesa em profundidade contra chave cruzada. | testes |
| `app/api/fotos/[id]/route.ts` | Limita id, exige Content-Type permitido, valida prefixo de tenant, `no-store`, `nosniff`, `noindex`, CORP. | IDOR/cache/XSS de arquivo. | typecheck |
| `app/api/search/route.ts` | `force-dynamic`, `no-store`, `nosniff`, `q` limitado a 80 e 60 buscas/min por usuário. | Evitar cache de PII, consulta gigante e abuso. | typecheck |
| `app/api/cep/route.ts` + `app/api/cnpj/route.ts` | 30 consultas/min por usuário; cache de CEP com teto de 5.000 e evicção. | Evitar abuso de quota e memória sem limite. | typecheck |
| `app/api/dev/reset/route.ts` | Só `NODE_ENV=development` e `LAVO_ALLOW_DEV_RESET != 0`. | Preview/staging não apaga dados. | typecheck |
| `app/api/relatorios/csv/route.ts` | `nosniff` e `noindex`. | Endurecimento de download. | typecheck |
| `lib/security-headers.ts` (novo) + `next.config.ts` | CSP sem `unsafe-eval` em produção; HSTS, COOP, CORP, object-src/frame-src; `bodySizeLimit: "9mb"`. | XSS/downgrade e upload de 8 MB funcional. | 2 testes |
| `proxy.ts` (novo) | RBAC otimista nas rotas sensíveis (financeiro, relatórios, configurações, assinatura). | Barreira antes do render; defesa em profundidade. | typecheck |
| `app/(app)/{financeiro,relatorios,configuracoes,assinatura}/layout.tsx` (novos) | `requireUser` + `can` + `notFound`. | Fecha BFLA com papel do banco, não só link escondido. | typecheck |
| `tests/unit/security-controls.test.ts` (novo) | 21 testes dos controles acima. | Regressão. | `npm run test` |

### 6.1 Como rodar a verificação

```powershell
cd "D:\Lavô"
npm run typecheck
npm run test
npx vitest run tests/unit/security-controls.test.ts
```

**Resultado desta revisão:** typecheck limpo; `npm run test` com **229 testes verdes**
(13 arquivos); `npm audit --omit=dev` com **0 vulnerabilidades**.

---

## 7. Patches propostos (não aplicados — arquivo de outro dono)

Os itens abaixo fecham os achados abertos. Não os apliquei para respeitar a propriedade
dos arquivos; o dono/agente responsável deve aplicar com teste.

### 7.1 `server/db/store.ts` — nunca semear em produção

```ts
async function load(): Promise<DatabaseShape> {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(DB_PATH, "utf8");
    const parsed = JSON.parse(raw) as DatabaseShape;
    if (!parsed || !Array.isArray(parsed.tenants)) throw new Error("Banco inválido");
    cache = parsed;
    return parsed;
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Banco ausente/ inválido em produção. Rode a migração e o seed aprovado; " +
          "o runtime não cria dados de demonstração.",
      );
    }
    const seeded = createSeedDatabase();
    cache = seeded;
    await writeAtomic(seeded);
    return seeded;
  }
}
```

### 7.2 `server/db/seed.ts` — credencial demo fora do código

- Ler `DEMO_PASSWORD` de `process.env.LAVO_DEMO_PASSWORD` e falhar se ausente em demo.
- Marcar usuários do seed com `mustChangePassword: true` (campo novo) e impedir login
  antes da troca.
- Remover do seed de produção; manter seed apenas em `NODE_ENV !== "production"`.

### 7.3 Postgres — bootstrap de login e token (C-02)

Adicionar à migração (ou a uma `0002_security_bootstrap`):

```sql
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
  WHERE u.email = lower(btrim(p_email)) AND u.deleted_at IS NULL
$$;

REVOKE ALL ON FUNCTION app_login_lookup(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_login_lookup(text) TO lavo_app;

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

Depois: `withTenant(tenantId, ...)` para o resto. Testar que `SELECT * FROM users` sem
`app.tenant_id` retorna zero e que as funções devolvem só as colunas mínimas.

### 7.4 Auditoria pública — ator de sistema (C-03)

Opção A (recomendada): criar usuário de sistema por tenant no seed/migração e usar
`actorId` dele; `actor_type = 'system'` no audit para exibir “Sistema”.
Opção B: `audit_logs.actor_id UUID NULL` + `actor_type VARCHAR(16) NOT NULL DEFAULT 'user'`
com CHECK (`actor_id IS NOT NULL OR actor_type = 'public'`). A opção B perde o vínculo
com usuário, mas mantém a trilha íntegra.

### 7.5 Escopo do técnico (A-02)

Duas mudanças complementares:

1. `domain/permissions.ts`: remover `"orders:read"` de `TECHNICIAN` e manter só
   `"orders:read:own"`; ajustar `can()` se necessário.
2. `server/data/queries.ts`: criar `listWorkOrdersForUser(tenantId, user, params)` e
   `getWorkOrderDetailForUser(tenantId, user, id)` que aplicam
   `order.assigneeId === user.id` quando `role === "technician"`; usar nas páginas de
   lista/detalhe e em `/api/fotos/[id]` (foto de OS não atribuída → 404).
3. Teste negativo: técnico A não lê OS de técnico B no mesmo tenant; não lê foto de OS
   não atribuída; não lê cliente sem OS atribuída (decisão de produto).

### 7.6 LGPD — retenção, eliminação e exportação (A-03/M-03)

- Job diário (Piloto) por tenant: após `deletedAt + 30 dias`, pseudonimizar
  `customers` (`name = 'Cliente removido'`, `phone = placeholder`, `email/document = NULL`),
  apagar objetos de `photos` e manter tombstone; pagamentos/faturas por 5 anos; audit
  expurgar em 2 anos (5 se financeiro).
- Rota autenticada de exportação do titular (JSON/CSV com dados do cliente, OS,
  orçamentos, pagamentos e metadados de foto sem binário).
- Rota de eliminação com confirmação, registro de data/escopo/responsável e backup
  declarado.
- Reduzir PII no audit: gravar `customerId` e `changedFields`, não nome/telefone.
- Runbook de incidente LGPD com prazo vigente da ANPD e comunicação ao titular
  (Playbook D do Sentinela).

### 7.7 Identidade — reset, verificação, MFA e revogação (A-06/M-07/M-08)

- Provedor de e-mail (Resend/SES) com template; token de reset de uso único, hash no
  banco, TTL 30 min, invalidação de todas as sessões após troca.
- Verificação de e-mail no cadastro; convite com link, não senha temporária silenciosa.
- MFA TOTP para owner/manager; códigos de recuperação.
- `session_version` no usuário e claim no JWT; incrementar em logout global, troca de
  senha e mudança de papel. Alternativa: sessão opaca em tabela com `revoked_at`.

### 7.8 Host header na URL pública (M-02)

Trocar a construção por header por `publicQuoteUrl(quote.publicToken)` (já existe em
`domain/quote.ts:69-71`) ou por `NEXT_PUBLIC_APP_URL`; nunca usar `Host` para montar link
que vai em documento.

### 7.9 Store JSON (M-04)

- `fsync` antes do `rename` (ou aceitar explicitamente o risco em produção single-node).
- Não mutar o objeto antes de validar; clonar, validar, aplicar e só então persistir.
- Bloquear deploy horizontal enquanto o runtime for JSON; migrar para Postgres + RLS.

### 7.10 FKs compostas (M-05)

```sql
ALTER TABLE customers ADD CONSTRAINT customers_id_tenant_key UNIQUE (id, tenant_id);
ALTER TABLE quotes
  ADD CONSTRAINT quotes_customer_tenant_fkey
  FOREIGN KEY (customer_id, tenant_id) REFERENCES customers (id, tenant_id);
-- repetir para work_orders, quote_items, photos, payments, appointments, stock_movements
```

### 7.11 Upload/armazenamento (M-06)

- Object storage privado (S3/R2) com URL assinada ≤ 5 min; lifecycle de 30 dias após
  soft delete.
- Antivírus/scan assíncrono e rejeição de imagem que não decodifica.
- Limite de dimensão (ex.: 12 MP) e cota `storageGb` aplicada na action.
- Miniatura para lista; nunca servir original em `<img>` sem necessidade.

### 7.12 Consentimento e transparência (M-08/M-13)

- Em `server/actions/customers.ts`, trocar a truthiness por valor exato:

```ts
const rawConsent = formData.get("consent");
consent: rawConsent === "on" ? "on" : "off",
```

- `saveCustomerAction` só atualiza consentimento quando `"on"`; não existe ação de
  revogação. Adicionar “revogar consentimento” que grava `{ granted: false, at, source }`
  e mantém histórico de eventos (não sobrescrever o passado).
- Página pública `/privacidade` e `/termos`, versionadas; gravar `policyVersion`,
  `acceptedAt`, `ipHash` e `userAgentHash` no aceite.
- Explicar base legal por finalidade; separar consentimento de marketing do contrato.
- Canal do titular (e-mail/formulário) e prazo de resposta.

### 7.13 Observabilidade (M-09)

- Logger JSON com `request_id`, `tenant_id`, `route`, `status`, `duration_ms`, `code`;
  scrub de PII (telefone/documento/e-mail) antes de emitir.
- Sentry server/client com `beforeSend` removendo PII.
- Alerta para 401/403/429 anômalos, falha de login e erro de upload.

### 7.14 Token público (A-04/M-11)

- Expiração explícita do link (ex.: `validUntil + 7 dias`) e ação “revogar link” que
  troca `publicToken` e invalida o anterior.
- Não exibir orçamento `rascunho` por token; `getQuoteByToken` deve retornar `null` para
  rascunho ou a página deve ocultar itens/valores.
- Auditoria de IP (hash) e user-agent nas ações públicas, com retenção curta.
- PDF interno não deve imprimir o token por padrão; oferecer “incluir link” explícito.

### 7.15 Rate limit distribuído e APIs auxiliares (A-07/M-12)

- **Aplicado:** `/api/search` 60/min por usuário; `/api/cep` e `/api/cnpj` 30/min por
  usuário; cache de CEP com teto de 5.000 entradas.
- **Pendente:** mover o limiter para Redis/KV (Upstash/Vercel KV) com chave
  `tenant:user:route`, para valer entre instâncias.
- `x-forwarded-for` só é confiável atrás do proxy; documentar a topologia.

### 7.16 Cookie de sessão (B-01)

Em produção, usar `__Host-lavo_session` (exige `Secure`, `Path=/`, sem `Domain`), manter
`HttpOnly`, `SameSite=Lax` e TTL menor para owner (ex.: 12 h) com renovação deslizante.
Migrar cookie antigo com `Set-Cookie` de expiração.

---

## 8. Parecer de segurança — release MVP

```markdown
## Parecer de segurança — MVP Lavô (10/12/2026)

**Escopo:** aplicação Next.js 16 em D:\Lavô; auth, RBAC, multi-tenant, server actions,
APIs, upload, link público, schema Postgres/RLS.

**Verificado:**
- typecheck limpo; 229 testes verdes; npm audit 0.
- Isolamento por tenant em actions/queries coberto por teste com dois tenants.
- IDOR de /api/fotos/[id] fecha por tenant; path traversal e MIME validados.
- CSV injection neutralizado; XSS por React escaping; CSRF por Origin+SameSite.
- RLS SQL falha fechado (FORCE + nullif).

**Achados abertos que bloqueiam produção:**
- C-01 seed automático + senha demo conhecida (mitigação parcial).
- C-02 login/link público sem bootstrap RLS.
- C-03 audit público com actor_id inválido no Postgres.
- A-02 técnico lê todas as OS/clientes/fotos.
- A-03 LGPD sem retenção/eliminação/exportação.
- A-06 sessão sem revogação/MFA/verificação de e-mail.

**Risco residual aceitável para demo local:** sim, com seed apenas em desenvolvimento e
sem dados reais. Para produção: não.

**Recomendação:** bloquear produção; aprovar demonstração local com ressalvas.

**Quem aceita o risco:** dono do projeto, por escrito, com plano e prazo para C-01,
C-02, C-03, A-02 e A-03.
```

---

## 9. Riscos residuais

| Risco | Severidade residual | Dono | Mitigação atual | O que falta |
|-------|---------------------|------|-----------------|-------------|
| Seed/demo em produção | Crítico | Base + dono | Demo action desligada; senha demo recusada no login | Patch `store.ts`/`seed.ts`; remover demo do deploy |
| RLS sem bootstrap | Crítico | Base + Atlas | Policy fail-closed documentada | Funções `SECURITY DEFINER` + testes |
| Audit público inválido | Crítico | Base + Forge | Nenhuma | Ator de sistema/`actor_type` |
| Técnico lê tudo no tenant | Alto | Forge + Sentinela | Ações de escrita checam assignee | Filtro de leitura + teste negativo |
| LGPD sem retenção/erasure | Alto | Dono + Base + Piloto | Soft delete | Job 30 dias, exportação, anonimização, runbook |
| Sessão roubada 7 dias | Alto | Forge + Piloto | httpOnly/Secure/Lax | `session_version`/sessão opaca, TTL menor, MFA |
| Token público eterno | Alto | Forge + produto | Rate limit e token forte | Expiração, revogação, draft oculto |
| Rate limit por instância | Médio | Piloto | Limiter local com poda | Redis/KV distribuído |
| JSON store single-process | Médio | Base + Piloto | Fila e escrita atômica | Postgres/RLS, fsync, deploy único |
| Upload sem AV/cota | Médio | Base + Piloto | Magic bytes, EXIF removido, 8 MB | AV, object storage, cota, backup |
| Logs sem PII/estrutura | Médio | Piloto | Console com tag | Logger JSON, request_id, Sentry scrub |
| Reset/convite não funcionam | Médio | Dono + Forge | Mensagem genérica | Provedor de e-mail + token |
| Sem política de privacidade | Médio | Dono + jurídico | Texto no cadastro | Página versionada + consentimento versionado |
| Host header em link | Baixo | Forge | Texto, não redirect | Usar `NEXT_PUBLIC_APP_URL` |
| Cookie sem `__Host-` | Baixo | Forge | httpOnly/Secure/Lax | Prefixo + migração |
| Sem SBOM | Baixo | Piloto | lockfile + audit | SBOM no CI |

---

## 10. Decisões que precisam do dono (produto/jurídico)

1. **Retenção:** confirmar 30 dias após soft delete para cliente/fotos, 5 anos para
   financeiro e 2 anos para auditoria; definir o que é “conta encerrada”.
2. **Base legal:** validar contrato vs. legítimo interesse por finalidade; consentimento
   para marketing e para uso de foto em portfólio (hoje não há).
3. **2FA:** exigir para owner/manager? Qual provedor TOTP?
4. **Provedor de e-mail:** Resend/SES/outro; domínio verificado, SPF/DKIM/DMARC.
5. **Revogação de sessão:** TTL menor para owner? Logout global? Sessão opaca?
6. **Link público:** validade padrão, revogação, ocultar rascunho, auditoria de IP.
7. **Técnico:** pode ver cliente sem OS atribuída? Foto de OS de outro técnico? Definir.
8. **Fotos:** retenção, uso em marketing, política de EXIF e object storage.
9. **Incidente LGPD:** quem decide comunicação à ANPD/titular, prazo e texto.
10. **Backup/RPO/RTO:** confirmar 15 min/1 h e testar restauração trimestral.
11. **Rate limit distribuído:** investir em Redis/KV antes de escalar horizontalmente.
12. **DPA/subprocessores:** CEP/CNPJ, e-mail, storage, log e pagamento.
13. **Configuração de URL pública:** `NEXT_PUBLIC_APP_URL` precisa apontar para o domínio real; o default de `publicQuoteUrl` é `localhost:3000` e não serve produção.

---

## 11. Checklist ASVS-ish (resumo)

| Controle | Estado |
|----------|--------|
| Toda rota autenticada exige sessão | ✅ páginas do app; APIs também |
| Toda action valida `assertCan` | ✅ leitura das actions; exceções públicas intencionais |
| Toda consulta filtra `tenantId` | ✅ exceto `getQuoteByToken` (bearer) |
| RLS fail-closed | ✅ SQL; ❌ bootstrap de login/token |
| IDOR em foto | ✅ tenant + chave + tipo |
| Path traversal upload | ✅ chave gerada + confinamento |
| MIME real | ✅ magic bytes |
| EXIF/GPS | ✅ removido no servidor |
| Senha com hash forte | ✅ scrypt + timingSafeEqual; ⚠️ sem pepper/rehash |
| Sessão httpOnly/Secure/SameSite | ✅; ⚠️ sem `__Host-`/revogação |
| Rate limit login | ✅ por e-mail/IP; ⚠️ por instância |
| CSRF em server actions | ✅ Next Origin + SameSite; sem `allowedOrigins` |
| XSS | ✅ React escaping + CSP |
| CSV injection | ✅ prefixo/escape |
| Headers/CSP/HSTS | ✅ HSTS/COOP/CORP/object-src; ⚠️ `unsafe-inline` |
| Logs sem PII | ❌ console sem scrub; audit com PII |
| LGPD: consentimento | ⚠️ existe, sem versão de política |
| LGPD: retenção 30 dias | ❌ não implementada |
| LGPD: exportação/eliminação | ❌ não implementadas |
| LGPD: fotos de interiores | ✅ EXIF; ❌ AV/cota/storage |
| Dependências | ✅ audit 0; ⚠️ sem SBOM |
| Segredos | ✅ fora do código; ✅ piso de tamanho |
| Incidente/runbook | ⚠️ documentado em OPERATIONS; não testado |
