# Auditoria de segurança — Lavô

**Data:** 12/12/2026  
**Auditor:** Sentinela  
**Escopo:** aplicação Next.js 16 em `D:\Lavô` — autenticação, sessão, autorização multiempresa, server actions, APIs, upload de fotos, link público de orçamento, cabeçalhos, segredos, dependências e LGPD.  
**Ambiente dinâmico:** servidor de desenvolvimento em `http://localhost:3100` e demo público listado no README (`https://lavo-six.vercel.app`).  
**Modo:** somente leitura. Nenhum código, deploy, commit ou segredo foi alterado. Nenhum POST destrutivo foi executado (reset, aprovação/recusa de orçamento, upload ou mutação de dados).

> **Regra de leitura.** **Fato** = verificado em código ou execução nesta revisão. **Inferência** = conclusão provável sustentada por fatos. **Suposição** = precisa de confirmação; o custo de errar está declarado.  
> Este relatório complementa `docs/SECURITY.md` (10/12/2026); a seção 9 mapeia o que mudou desde então.

---

## 1. Resumo executivo

**Recomendação: aprovar a demonstração local; bloquear go-live** até o tratamento dos achados altos e dos médios estruturais (isolamento no banco e link público).

**Fato:** não encontrei, no estado atual, bypass de login, IDOR entre empresas nem leitura de dados de outro tenant nos testes dinâmicos. O isolamento por `tenantId` está presente nas consultas e actions revisadas, e os testes negativos com duas empresas (A e B) bloquearam cliente, OS, equipamento, contrato, PMOC e orçamento alheios. Esse é o ponto mais forte do projeto.

O que impede produção não é uma falha única de autenticação; é a combinação de:

1. **Escopo de papel do técnico** — ele vê faturamento agregado no dashboard e lê OS/clientes/fotos de outros responsáveis do mesmo tenant.
2. **Link público de aprovação** — o token bearer é exibido a papéis sem `quotes:send` (técnico), permitindo enviar, aprovar ou recusar orçamento em nome do cliente.
3. **Sessão sem revogação** — logout apaga o cookie, mas o JWT antigo continua válido por até 7 dias.
4. **LGPD incompleta** — sem retenção, eliminação, exportação, política/termos e com PII em auditoria.
5. **Seed automático em produção** — o runtime cria usuários demo com senha conhecida se o banco estiver ausente; o login demo é bloqueado em produção, mas a condição depende de flag/ambiente.
6. **Isolamento de tenant só na aplicação** — o Postgres atual guarda todos os tenants em uma única linha JSONB; o RLS existente não é forçado e o papel da aplicação é dono da tabela.

**Contagem:** 0 críticos confirmados no ambiente local; 6 altos; 11 médios; 10 baixos. O demo público com credenciais conhecidas é um risco de ambiente que vira crítico se o banco compartilhado contiver dados reais.

| Severidade | Quantidade |
|------------|------------|
| Crítico | 0 confirmados |
| Alto | 6 |
| Médio | 11 |
| Baixo | 10 |

---

## 2. Método e limites

### 2.1 O que foi executado

- Revisão estática de `server/auth/*`, `server/actions/*`, `server/data/queries.ts`, `server/db/*`, `server/storage/*`, `app/api/**`, `app/(app)/**`, `app/(auth)/**`, `app/(print)/**`, `app/orcamento/[token]`, `proxy.ts`, `next.config.ts`, `lib/security-headers.ts`, `domain/permissions.ts`, `prisma/*` e `.github/workflows/ci.yml`.
- Testes HTTP/Playwright contra `http://localhost:3100` com três sessões: **owner** (`marcos@lavo.com.br`), **owner do segundo tenant** (`carla@higienizamais.com.br`) e **técnico** (`rafael@lavo.com.br`), todas com a senha demo fornecida.
- Testes negativos de IDOR entre os tenants `tnt_nimbus` (A) e `tnt_higieniza` (B).
- Verificação de cookies, cabeçalhos, CORS, CSRF de server action, rate limit de login, revogação de sessão e link público.
- `npm audit --omit=dev` e `npm audit` completos.
- Verificação de `.gitignore`, `git ls-files` e histórico Git em busca de `.env` e segredos.
- Consultas **somente leitura** ao Supabase do projeto (`lavo_state`, papéis, RLS, grants) via ferramenta de SQL do MCP.
- Login e leitura do demo público, sem qualquer mutação.

### 2.2 O que não foi executado (e por quê)

| Não executado | Motivo |
|---------------|--------|
| POST em `/api/dev/reset` | Apagaria o seed e os dados de demonstração; o briefing pede somente leitura. |
| Aprovação/recusa real de orçamento | Mudaria status e criaria OS; avaliado por código e pela página pública. |
| Upload real de foto | Gravaria arquivo e registro; a validação foi revisada por código e por testes existentes. |
| Server actions de mutação cross-tenant | Alterariam dados; as buscas por id foram revisadas estaticamente. |
| Build de produção local | Poderia alterar `.next`; os cabeçalhos de produção foram verificados no demo público. |
| Teste de carga/DoS | Fora do escopo desta revisão; os riscos foram avaliados por código. |
| Pentest externo | Fora do escopo; não houve teste de invasão de infraestrutura. |

---

## 3. Tabela de achados

> **Evidência dinâmica** = reproduzido contra servidor em execução. **Evidência estática** = verificado no código, sem mutação.  
> Todos os achados abaixo estão **abertos** nesta revisão; quando existe mitigação parcial, ela está descrita na própria linha.

### 3.1 Altos

| ID | Severidade | Achado | Evidência | Correção recomendada |
|----|------------|--------|-----------|----------------------|
| **H-01** | **Alto** | Dashboard e alertas expõem faturamento e contas a receber ao técnico, papel que não tem `finance:read`. | **Dinâmica:** sessão de Rafael (técnico) em `/` exibe “A receber R$ 3.210” e “Faturamento do mês R$ 19.430”. **Estática:** `app/(app)/page.tsx:197-219`; `app/(app)/layout.tsx:17-21`; `domain/permissions.ts:93-105`; `server/data/queries.ts:642-792`. | Renderizar os cards e alertas financeiros somente com `can(user.role, "finance:read")`; projetar a consulta sem os campos financeiros para quem não tem a permissão; teste negativo com técnico. |
| **H-02** | **Alto** | Técnico lê OS de outros responsáveis e clientes/fotos de todo o tenant; `orders:read:own` é inócuo porque `orders:read` também está no papel. | **Dinâmica:** técnico Rafael abriu `/ordens/os_2104`, cujo responsável é Ana Beatriz, e viu cliente, endereço e progresso. **Estática:** `domain/permissions.ts:93-105`; `app/(app)/ordens/page.tsx:41-51`; `server/data/queries.ts:350-450`; `app/api/search/route.ts:29-33`; `app/api/fotos/[id]/route.ts:33-41`. | Remover `orders:read` do técnico e manter só `orders:read:own`; aplicar filtro `assigneeId` nas consultas de lista/detalhe, busca e fotos; decidir explicitamente se cliente/foto de OS alheia pode ser lido. |
| **H-03** | **Alto** | Link público de aprovação é exibido a papéis sem `quotes:send` (técnico), inclusive para rascunho. Quem tem o link aprova/recusa em nome do cliente, sem autenticação. | **Dinâmica:** sessão de Rafael abriu `/orcamentos/qte_1005` (enviado) e `qte_1006` (rascunho) e recebeu o link `/orcamento/<token>` no HTML. **Estática:** `app/(app)/orcamentos/[id]/page.tsx:72-77,366-377`; `components/feature/quotes/quote-actions.tsx:157-167,183-220`; `server/actions/quotes.ts:468-589`; `server/auth/public-token.ts:6-11`. | Não retornar `publicToken`/`publicUrl` para quem não tem `quotes:send`; esconder “Copiar link”, “Ver como cliente” e WhatsApp; rotacionar/revogar token ao reenviar; registrar ator real na auditoria pública. |
| **H-04** | **Alto** | Logout não revoga o JWT. O cookie é removido, mas o token antigo continua autenticando até expirar (7 dias). | **Dinâmica:** após logout, o cookie sumiu; o token capturado antes foi reutilizado em contexto limpo e `/clientes` respondeu 200, incluindo `/api/search` com dados. **Estática:** `server/auth/session.ts:28-51`; `server/auth/constants.ts:5-8`. | Adicionar `session_version`/`jti` por usuário e checar no `getSessionUser`; incrementar em logout, troca de senha e mudança de papel; alternativa: sessão opaca com `revoked_at`; reduzir TTL e permitir “sair de todos os dispositivos”. |
| **H-05** | **Alto** | LGPD incompleta: sem retenção/expurgo, eliminação, exportação do titular, política/termos e com PII em auditoria. O soft delete de cliente não apaga fotos, orçamentos, OS nem logs. | **Dinâmica:** `/privacidade` e `/termos` retornam 404. **Estática:** `server/actions/customers.ts:190-219`; `server/services/audit.ts:11-20`; `docs/DATA-MODEL.md` (prazos-alvo); ausência de job/rota de exportação/eliminação. | Job por tenant após `deletedAt + 30 dias` pseudonimizando cliente e apagando fotos; manter financeiro por 5 anos; expurgar auditoria em 2 anos; rotas de exportação/eliminação com registro; páginas de política/termos versionadas; reduzir PII no audit para `customerId` + campos alterados. |
| **H-06** | **Alto** | Seed automático em produção cria usuários demo com senha conhecida quando o banco está ausente/inválido. O bloqueio de login demo existe, mas depende de `NODE_ENV=production` e de `LAVO_ENABLE_DEMO` não estar ligado. | **Estática:** `server/db/store.ts:54-76` e `144-171` (criam seed em falha/ausência); `server/db/seed.ts:35` (`lavo1234`); `server/actions/auth.ts:87-91`; `server/auth/demo.ts:6-8`. **Dinâmica:** demo público autenticou com a credencial conhecida. | Em produção, falhar fechado se o banco estiver ausente; nunca semear demo no runtime; `DEMO_PASSWORD` vindo do ambiente e `mustChangePassword`; desligar demo em qualquer ambiente com dado real; teste que tenta login demo em produção e espera 401. |

### 3.2 Médios

| ID | Severidade | Achado | Evidência | Correção recomendada |
|----|------------|--------|-----------|----------------------|
| **M-01** | Médio | Isolamento de tenant existe só na aplicação. O Postgres atual guarda todos os tenants em uma única linha JSONB; RLS está habilitada mas não é forçada, não há policy e o papel da aplicação é dono da tabela. | **Dinâmica (Supabase, leitura):** `lavo_state` com `relrowsecurity=true` e `relforcerowsecurity=false`; owner `lavo_app`; zero policies; `anon`/`authenticated` sem `SELECT`; REST com anon retorna 401. **Estática:** `server/db/store.ts:118-142`; `prisma/README.md:3-7`. | Migrar para o schema relacional com RLS por `tenant_id`, `FORCE ROW LEVEL SECURITY`, policies explícitas e papel de aplicação sem DDL; manter o JSONB só como demo. Enquanto isso, trate cada consulta sem filtro como incidente. |
| **M-02** | Médio | Token público não expira de fato, não é revogado/rotacionado e orçamento em rascunho/aprovado continua visível para sempre. | **Dinâmica:** token de orçamento aprovado continuou abrindo a página completa; token de rascunho também. **Estática:** `server/data/queries.ts:270-279`; `app/orcamento/[token]/page.tsx:103-127`; `server/actions/quotes.ts:290-303,358-401`. | Expiração explícita (`validUntil + margem`), ação “revogar link” que troca o token, não exibir rascunho por token e limitar leitura após aprovação/expiração. |
| **M-03** | Médio | Rate limit é em memória, por processo, e o IP vem de `x-forwarded-for` sem validar proxy confiável. A página pública do orçamento não tem rate limit e chama `getQuoteByToken` no `generateMetadata` e no componente (duas leituras, salvo deduplicação do runtime). | **Dinâmica:** 9ª tentativa de login com o mesmo e-mail foi limitada (“Muitas tentativas”). **Estática:** `server/auth/rate-limit.ts:32-98`; `server/actions/auth.ts:26-31`; `app/orcamento/[token]/page.tsx:25-40` (metadata + page). | Mover o limiter para Redis/KV; chave `tenant:user:route`; validar a topologia de proxy antes de confiar em XFF; rate limit na página pública e cache do lookup por token. |
| **M-04** | Médio | CSP de produção mantém `script-src 'unsafe-inline'`; não há nonce/hash. Em desenvolvimento há também `unsafe-eval` (esperado). | **Dinâmica:** header do demo público confirma `script-src 'self' 'unsafe-inline'`. **Estática:** `lib/security-headers.ts:19-21`. | Adotar nonce por request compatível com Next ou hashes para os scripts inline; remover `unsafe-inline` de `script-src` em produção. |
| **M-05** | Médio | Conexão TLS com o Postgres desabilita a verificação do certificado (`rejectUnauthorized: false`), permitindo MITM em rede comprometida. | **Estática:** `server/db/store.ts:35`. | Usar CA do provedor/Supabase e `rejectUnauthorized: true`; se o pooler exigir ajuste, documentar e testar. |
| **M-06** | Médio | Upload não aplica cota de armazenamento do plano, não tem antivírus nem limite de dimensão em pixels; grava em disco local. Um tenant pode consumir disco/memória compartilhados. | **Estática:** `server/actions/orders.ts:497-595`; `server/storage/local.ts:117-149`; `getBilling` calcula uso, mas a action não verifica `storageGb`. | Aplicar cota antes de gravar; rate limit de upload; storage de objeto privado com URL assinada; scan assíncrono; limite de dimensão; lifecycle após soft delete. |
| **M-07** | Médio | Consentimento de cliente é lido por truthiness: qualquer valor não vazio vira “on”. Depois de concedido, não existe ação de revogação. | **Estática:** `server/actions/customers.ts:84-87`; `:126-132`; `lib/schemas.ts:49`. | Trocar por `formData.get("consent") === "on"`; criar ação de revogação que grava `{ granted: false, at, source }` sem sobrescrever o histórico; manter trilha de eventos. |
| **M-08** | Médio | Identidade incompleta: recuperação de senha é apenas mensagem, convite gera senha temporária que nunca é entregue, não há verificação de e-mail nem MFA. | **Estática:** `server/actions/auth.ts:224-239`; `server/actions/settings.ts:222-233`; `server/auth/demo.ts`; `docs/DECISIONS.md`. | Provedor de e-mail, token de reset de uso único com TTL, verificação de e-mail, convite por link e MFA TOTP para owner/manager; invalidar sessões após troca. |
| **M-09** | Médio | URL pública é montada com `Host`/`X-Forwarded-Proto` do request e o token é impresso no PDF interno; host malicioso ou PDF compartilhado vaza o link de aprovação. | **Estática:** `app/(app)/orcamentos/[id]/page.tsx:72-77`; `app/(print)/orcamentos/[id]/pdf/page.tsx:53-58`; `domain/quote.ts:69-71` (helper existe, mas não é usado). | Usar `NEXT_PUBLIC_APP_URL`/`publicQuoteUrl`; não imprimir o token por padrão no PDF; oferecer “incluir link de aprovação” explícito. |
| **M-10** | Médio | Segredo de desenvolvimento conhecido: o fallback é público e não está na lista de placeholders recusados em produção. Em dev, um token forjado com ele foi aceito como owner. | **Dinâmica:** token HS256 assinado com o fallback de dev acessou `/clientes` com 200. **Estática:** `server/auth/secret.ts:9,13-19,26-49`. | Exigir `AUTH_SECRET` também em dev (ou gerar um por máquina); adicionar `DEV_FALLBACK_SECRET` à lista de placeholders; nunca expor o dev server fora de localhost. |
| **M-11** | Médio | Separação de ambientes frágil: o demo público autentica com credenciais conhecidas e exibe registro de teste com o mesmo ID criado no banco local, indicando banco compartilhado ou clone recente. | **Dinâmica:** login demo público OK; `/api/search?q=QA mobile` retornou o mesmo `id` de cliente e orçamento vistos no ambiente local; token local foi rejeitado no demo (segredo de sessão diferente). **Inferência:** os ambientes compartilham estado ou foram clonados. **Estática:** `README.md:11`. | Usar projeto/banco separado para demo, somente dados sintéticos, credenciais demo rotacionadas e demo desligado se houver qualquer dado real; nunca apontar demo para o banco de produção. |

### 3.3 Baixos

| ID | Severidade | Achado | Evidência | Correção recomendada |
|----|------------|--------|-----------|----------------------|
| **L-01** | Baixo | Enumeração de e-mails no cadastro: e-mail existente retorna “Já existe uma conta com este e-mail”. | **Dinâmica:** cadastro com `marcos@lavo.com.br` exibiu a mensagem. **Estática:** `server/actions/auth.ts:154-157`. | Resposta genérica (“Se os dados estiverem corretos, enviaremos instruções”) e fluxo de verificação por e-mail; rate limit já existe. |
| **L-02** | Baixo | `/api/dev/reset` é POST anônimo em desenvolvimento e pode ser acionado por site externo contra o dev server. | **Dinâmica:** GET retorna 405; POST não foi executado para não apagar dados. **Estática:** `app/api/dev/reset/route.ts:9-13`. | Exigir token local/segredo mesmo em dev, aceitar só `127.0.0.1` ou remover a rota do build de produção; documentar que dev não deve ser exposto. |
| **L-03** | Baixo | Superfície pública sem necessidade: `/api/health` revela versão e `/design-system` é acessível sem sessão. | **Dinâmica:** ambos retornam 200 sem autenticação. | Remover `version` do health em produção ou restringir; proteger/remover `/design-system` no deploy. |
| **L-04** | Baixo | Consultas internas retornam objetos maiores que o necessário: `getSettings` inclui `passwordHash` e `getQuoteByToken` inclui o cliente completo. Hoje as páginas não serializam esses campos, mas o contrato é frágil. | **Estática:** `server/data/queries.ts:1495-1505`; `:270-279`; `app/(app)/configuracoes/page.tsx:74-84` renderiza só nome/e-mail/papel. | Projetar DTOs públicos (`id`, `name`, `email`, `role`; cliente sem documento/endereço no link público) e nunca passar o objeto completo a client components. |
| **L-05** | Baixo | Cookie de sessão sem prefixo `__Host-`, TTL de 7 dias sem timeout de inatividade; `httpOnly`/`SameSite=Lax`/`Secure` em produção estão corretos. | **Dinâmica:** cookie local `httpOnly=true`, `sameSite=Lax`, `secure=false` (dev), 7 dias; demo público `secure=true`. **Estática:** `server/auth/session.ts:39-45`. | Em produção, `__Host-lavo_session`, TTL menor para owner e renovação deslizante; tratar junto com H-04. |
| **L-06** | Baixo | `AUTH_SECRET` só tem piso de tamanho, sem teste de entropia; scrypt usa parâmetros padrão do Node e é síncrono (bloqueia o event loop). | **Estática:** `server/auth/secret.ts:39-47`; `server/auth/password.ts:7-19`. | Exigir segredo Base64/hex de 32 bytes; considerar scrypt assíncrono e parâmetros OWASP; manter limite de 200 caracteres. |
| **L-07** | Baixo | Link público não tem `X-Robots-Tag` nem `robots.txt`; a proteção é só `<meta name="robots" content="noindex">`. | **Dinâmica:** `/robots.txt` 404; página pública tem meta noindex e `Cache-Control: no-store`. | Adicionar `X-Robots-Tag: noindex, nofollow` na rota do token e `Disallow: /orcamento/` no robots. |
| **L-08** | Baixo | `completeOnboardingAction` não exige `settings:write`; qualquer sessão do tenant pode alterar segmentos e catálogo se conseguir invocar a action. | **Estática:** `server/actions/onboarding.ts:19-99`. | Adicionar `assertCan(user.role, "settings:write")` ou restringir a owner no primeiro acesso. |
| **L-09** | Baixo | Cadeia de suprimentos: CI usa actions por tag (`@v4`), não por SHA; não há SBOM formal. | **Estática:** `.github/workflows/ci.yml:41,45`; `package-lock.json` presente; `npm audit` 0. | Fixar actions por commit SHA; gerar SBOM (CycloneDX) no CI; manter lockfile e `npm ci`. |
| **L-10** | Baixo | Higiene de logs: `scripts/debug-login.mjs` imprime todos os cookies da sessão; não há auditoria de sucesso/falha de login. | **Estática:** `scripts/debug-login.mjs:11`; `server/actions/auth.ts` sem `recordAudit` de login. | Remover/redigir cookies do script; registrar login OK/falha com IP hash e user-agent, sem senha/token. |

---

## 4. Detalhe dos achados altos

### H-01 — Faturamento no dashboard do técnico

**Fato.** A página inicial é acessível a todos os papéis (`dashboard:view`), inclusive técnico. Ela renderiza os cards “A receber” e “Faturamento do mês” sem consultar `finance:read`. O layout do grupo `(app)` também entrega ao shell o alerta “Pagamentos em atraso” para qualquer papel. Na sessão de Rafael, o HTML continha os valores `R$ 3.210` e `R$ 19.430`.

**Impacto.** Um técnico — papel que o próprio modelo de permissões diz não ter `finance:read` — vê indicadores financeiros agregados e o número de pagamentos em atraso. Não é vazamento por cliente, mas é informação de negócio que não deveria estar no escopo dele. A inconsistência também indica que a matriz de permissões não é a fonte única de verdade das telas.

**Correção.** Calcular os cards com `can(user.role, "finance:read")`; para quem não tem, não consultar os campos financeiros ou retornar `null`; filtrar o array de `alerts` no layout; adicionar teste E2E “técnico não vê ‘Faturamento do mês’ nem ‘A receber’”.

### H-02 — Escopo “own” do técnico não é aplicado

**Fato.** `TECHNICIAN` recebe `orders:read` **e** `orders:read:own`. Como `can()` é inclusão, `can(role, "orders:read")` é `true`; a página de ordens usa exatamente essa checagem para decidir se filtra por responsável (`canReadAll`). Resultado: o técnico vê a lista inteira e abre OS de outros responsáveis. Testei `/ordens/os_2104`, atribuída a Ana Beatriz, e a página abriu com cliente, endereço e progresso. O comentário do código diz “Técnico enxerga apenas as próprias OS”, mas o comportamento é o oposto.

**Impacto.** Dentro do tenant, o técnico acessa dados pessoais (nome, telefone, endereço), valores e fotos de OS de colegas; clientes e fotos do tenant inteiro também ficam ao alcance dele. Não há cross-tenant, mas há quebra de menor privilégio e exposição de PII a quem não precisa. A busca global (`/api/search`) e a rota de fotos também não aplicam o filtro de responsável.

**Correção.** Remover `orders:read` de `TECHNICIAN` (manter `orders:read:own`) ou trocar a lógica para “se tem `orders:read:own` e não é owner/manager/attendant, filtrar por `assigneeId`”. Aplicar o mesmo filtro em `listWorkOrders`, `getWorkOrderDetail`, `/api/search` e `/api/fotos` (foto de OS não atribuída → 404). Definir com o dono se cliente/foto de OS alheia podem ser lidos; se não, ajustar `customers:read` e a rota de fotos.

### H-03 — Link de aprovação exposto a quem não pode enviar

**Fato.** A página de detalhe do orçamento monta a URL pública e a entrega ao componente cliente `QuoteActions`/`PublicLinkField` para **todos** os papéis com `quotes:read`. O técnico tem `quotes:read`, mas não `quotes:send`. Testei com Rafael: as páginas de um orçamento **enviado** e de um **rascunho** continham `/orcamento/<token>` no HTML e o rótulo “Copiar link de aprovação”. O botão de WhatsApp também é renderizado para orçamento não-rascunho, sem checar `canSend`. A ação pública `approveQuoteByTokenAction` não exige sessão: quem tem o token aprova e cria OS; a recusa idem.

**Impacto.** O token é uma credencial bearer. Ao exibi-lo a um papel sem permissão de envio, o sistema permite que o técnico:
- envie a proposta pelo WhatsApp sem passar por `sendQuoteAction`;
- aprove ou recuse em nome do cliente;
- gere uma OS e consuma a cota do plano;
- faça isso sem trilha do usuário real (a auditoria grava `actorId: "public"`).

É uma quebra de segregação de funções, não apenas um vazamento de link.

**Correção.** Não retornar `publicToken`/`publicUrl` de `getQuoteDetail` para quem não tem `quotes:send`; renderizar os controles de link/WhatsApp somente com `canSend`; nunca passar o token como prop a client component de papel sem envio; rotacionar o token ao reenviar e oferecer revogação; registrar na auditoria o usuário que gerou/rotacionou o link.

### H-04 — Logout não invalida o token

**Fato.** `destroySession` só apaga o cookie. O JWT não tem `jti`, versão de sessão ou lista de revogação; `getSessionUser` valida assinatura, emissor, audiência e existência/atividade do usuário, mas não um estado de sessão. Teste: capturei o token antes do logout, cliquei em “Sair” (cookie removido) e reusei o token em um contexto novo; `/clientes` respondeu 200 e `/api/search` devolveu dados.

**Impacto.** Um cookie roubado (XSS, malware, backup, proxy) continua válido por até 7 dias mesmo depois de o usuário sair. A operação não consegue conter um incidente revogando a sessão; só desativando o usuário ou trocando o segredo global (o que derruba todos). O risco é maior para owner/manager.

**Correção.** Adicionar `sessionVersion` no usuário e claim no JWT; `getSessionUser` compara com o banco. Incrementar em logout, troca de senha, mudança de papel e “sair de todos os dispositivos”. Alternativa: tabela de sessões opacas com `revoked_at`. Reduzir TTL (ex.: 12 h para owner) e usar renovação deslizante.

### H-05 — LGPD sem ciclo de vida do dado

**Fato.** O soft delete de cliente só marca `deletedAt`; fotos, orçamentos, OS, pagamentos e auditoria continuam. Não há job, cron ou rota de expurgo; não há exportação do titular nem eliminação sob demanda. `/privacidade` e `/termos` retornam 404. A auditoria grava nome e telefone do cliente em `customer.created/updated` e observações livres em OS. O mapa de dados em `docs/SECURITY.md` já declara os prazos-alvo (30 dias após soft delete; 2 anos para auditoria; 5 anos para financeiro), mas nada disso é executado.

**Impacto.** Pedidos de acesso, correção, portabilidade e eliminação não são atendíveis; PII sobrevive indefinidamente e se multiplica em auditoria e backups. O risco é jurídico/regulatório, não uma exploração remota. O demo público com dados de teste reforça a necessidade de separar ambientes.

**Correção.** Job por tenant após `deletedAt + 30 dias` pseudonimizando `customers` e apagando objetos de foto; manter financeiro por 5 anos; expurgar auditoria em 2 anos (5 se financeiro); rotas autenticadas de exportação/eliminação com registro de data/escopo/responsável; páginas `/privacidade` e `/termos` versionadas; reduzir PII no audit; runbook de incidente LGPD.

### H-06 — Seed automático e credencial demo

**Fato.** `load()` (provider de arquivo) e `readPostgres()` (Supabase) chamam `createSeedDatabase()` quando o banco/arquivo não existe ou falha. O seed usa `lavo1234` para todos os usuários. Em produção, `signInAction` recusa usuário cuja senha seja a demo **somente** quando `NODE_ENV === "production"` e `demoLoginEnabled()` é falso. `demoLoginEnabled()` retorna `true` para qualquer ambiente que não seja exatamente `production` e para produção com `LAVO_ENABLE_DEMO=1`. O demo público autenticou com a credencial conhecida.

**Impacto.** Um deploy de produção sem banco (ou com banco apagado) cria um tenant demo com owner conhecido. O bloqueio de login reduz o impacto, mas:
- se `LAVO_ENABLE_DEMO=1` estiver no ambiente, o login conhecido funciona;
- se `NODE_ENV` for `staging`/`test`/vazio, o demo fica ligado;
- o seed também cria dados fictícios que podem ser confundidos com reais;
- o demo público com credenciais conhecidas é aceitável só com dados sintéticos e banco isolado.

**Correção.** Em produção, falhar fechado quando o banco não existir; não semear no runtime; seed só por comando explícito e com `DEMO_PASSWORD` do ambiente; `mustChangePassword` nos usuários demo; `demoLoginEnabled` só em `development` ou flag explícita com aprovação do dono; teste automatizado de login demo em produção.

---

## 5. Achados médios — observações adicionais

- **M-01 (banco):** o ponto positivo é que `anon`/`authenticated` não têm `SELECT` em `lavo_state` e o PostgREST responde 401. O ponto negativo é que `lavo_app` é dono da tabela, `FORCE RLS` está desligado e não há policy. O RLS atual não protege contra uma consulta da própria aplicação; a única barreira é o filtro `tenantId` no código. O schema relacional com RLS está descrito em `prisma/migrations/0001_init/migration.sql`, mas **não está aplicado** no Supabase (só existe `lavo_state`). Isso é uma dívida de fase 2, não uma falha explorável hoje.
- **M-02 (token):** o token tem 24 bytes (192 bits), o que é bom. O problema é o ciclo de vida: não expira, não revoga, não rotaciona e exibe rascunho. A página usa `Cache-Control: no-store` e não mostra CPF/telefone do cliente no HTML — verifiquei o texto renderizado e não havia CPF nem telefone, só nome e itens.
- **M-03 (rate limit):** o limiter funciona no teste de 9 tentativas, mas é por processo. Em serverless, cada instância tem seu contador; em self-hosted, `X-Forwarded-For` é confiável apenas atrás de proxy conhecido. A página pública do orçamento chama `getQuoteByToken` no `generateMetadata` e no componente (duas leituras, salvo deduplicação do runtime); sem rate limit, é um vetor de custo/CPU.
- **M-04 (CSP):** em produção o `unsafe-eval` foi corretamente removido; resta `unsafe-inline`. Como o app não tem `dangerouslySetInnerHTML` nem `innerHTML`, o risco é de defesa em profundidade, não uma XSS conhecida.
- **M-05 (TLS):** a conexão usa TLS, mas sem validar o certificado. O impacto depende da rede entre a função e o pooler; é uma falha de higiene, não um vetor remoto direto.
- **M-06 (upload):** a validação de tipo/tamanho/assinatura/EXIF está boa. O que falta é cota por plano, AV, dimensão e storage durável. Um usuário com `orders:write` (owner/manager/attendant) pode subir 8 MB por request sem limite de quantidade.
- **M-07 (consentimento):** a UI envia “on” quando marcado; o servidor, porém, aceita qualquer valor não vazio como “on”. Além disso, uma vez concedido, o consentimento não é revogado por nenhuma action. Para LGPD, o registro precisa refletir a vontade real e permitir revogação.
- **M-08 (identidade):** a recuperação é uma mensagem genérica sem envio; o convite cria senha temporária e não a entrega; não há verificação de e-mail nem MFA. Para um SaaS com financeiro e PII, MFA de owner/manager e verificação de e-mail são esperados antes de produção.
- **M-09 (host/PDF):** o helper `publicQuoteUrl` existe e usaria `NEXT_PUBLIC_APP_URL`, mas as páginas montam a URL com `Host`. Se o app estiver atrás de proxy que repassa Host arbitrário, o link exibido/copiado aponta para domínio errado. O PDF também imprime o token; compartilhar o PDF antes do envio vaza a credencial.
- **M-10 (segredo de dev):** o fallback é público e previsível. Testei forjar um JWT com ele e acessar `/clientes`; funcionou. Em produção, se alguém copiar o fallback para `AUTH_SECRET`, ele passa no piso de 32 caracteres e não está na lista de placeholders. O risco é condicional ao deploy, mas o custo de corrigir é baixo.
- **M-11 (demo público):** o README lista o demo com credenciais. O login funciona. O demo retornou o mesmo `id` de cliente/orçamento criado no banco local (`cus_b5a…`, `qte_2264…`), o que indica estado compartilhado ou clone. Não confirmei login de outro tenant no demo (a conta `carla@…` não autenticou), então não afirmo cross-tenant ali. A recomendação é separar projeto/banco e nunca colocar dado real no demo.

---

## 6. O que foi testado de fato

### 6.1 Testes dinâmicos contra o servidor local

| Teste | Resultado |
|-------|-----------|
| Acesso sem sessão a `/clientes`, `/ordens/os_b01`, `/contratos`, `/equipamentos/eqp_b01`, `/financeiro`, `/relatorios`, `/configuracoes`, `/api/search`, `/api/fotos`, `/api/relatorios/csv`, `/api/cep`, `/api/cnpj` | 307 para `/entrar` ou 401; nenhum dado servido. |
| Login owner A (`marcos@lavo.com.br`) | OK; cookie `lavo_session` `httpOnly`, `sameSite=Lax`, 7 dias, `secure=false` em dev. |
| Login owner B (`carla@higienizamais.com.br`) | OK; tenant “Higieniza Mais”. |
| Login técnico (`rafael@lavo.com.br`) | OK; menu sem Financeiro/Relatórios/Configurações/Assinatura. |
| IDOR A → B: `/clientes/cus_b01`, `/ordens/os_b01`, `/equipamentos/eqp_b01`, `/contratos/ctr_b01`, `/contratos/ctr_b01/pmoc` | 404/estado vazio; nenhum dado de B no HTML. |
| IDOR B → A: `/clientes/cus_b5a…`, `/ordens/os_2113`, `/contratos/ctr_01`, `/equipamentos/eqp_01` | 404/estado vazio; nenhum dado de A. |
| IDOR de orçamento B → A (`qte_1001`, `qte_1005`, `qte_1006`) | Estado “orçamento não disponível”; sem valores nem cliente. |
| Busca cross-tenant (`/api/search?q=Sônia`, `q=Campinas`, `q=Ana`) | JSON vazio no tenant errado; sem vazamento. |
| `/api/fotos/<id de A>` como B e `/api/fotos/..%2F..%2Fetc%2Fpasswd` | 404 “Foto não encontrada”; sem traversal. |
| `/api/relatorios/csv` owner vs. técnico | Owner 200 `text/csv`; técnico 403. |
| `/api/cep?cep=01001000` / inválido | 200 com endereço; 400 para CEP curto. |
| `/api/cnpj` inválido / válido | 400 para inválido; 502 no válido (falha do upstream no momento, não resultado de segurança). |
| Rate limit de login | 9ª tentativa com o mesmo e-mail retornou “Muitas tentativas”; limite por e-mail funciona. |
| Server action cross-origin (`Origin: https://evil.example`) | 500 com “Invalid Server Actions request”; mesma origem 303. CSRF por Origin bloqueado. |
| CORS (`OPTIONS` com `Origin: https://evil.example`) | 204 sem `Access-Control-Allow-Origin`; APIs não abrem CORS para terceiros. |
| Logout | Cookie removido e redireciono para `/entrar`; token antigo reutilizado ainda autenticou (H-04). |
| Token forjado com fallback de dev | `/clientes` 200 como owner (M-10). |
| Página pública `/orcamento/<token>` | 200, `Cache-Control: no-store`, sem CPF/telefone no texto; token de 32 caracteres; tokens inválidos retornam página genérica. |
| PMOC `/contratos/<id>/pmoc` sem sessão e cross-tenant | 307 para `/entrar` sem sessão; `/contratos/ctr_b01/pmoc` 404 no tenant A. **Não é token público:** usa `requireUser` + `getMaintenanceContractDetail(user.tenantId, id)`. |
| Página de orçamento como técnico | Link `/orcamento/<token>` presente no HTML para enviado e rascunho (H-03). |
| Dashboard como técnico | “A receber” e “Faturamento do mês” visíveis (H-01). |
| OS de outro responsável como técnico | `/ordens/os_2104` (Ana Beatriz) abriu para Rafael (H-02). |
| Cabeçalhos no dev e no demo público | CSP, HSTS, XFO DENY, nosniff, Referrer-Policy, COOP/CORP, Permissions-Policy presentes; dev tem `unsafe-eval`, produção não; produção mantém `unsafe-inline`. |
| `npm audit --omit=dev` e `npm audit` | 0 vulnerabilidades em todas as severidades. |
| Git e segredos | `.env`/`.env.local` não rastreados; `.env.example` é o único arquivo de env no HEAD; histórico sem segredo real (apenas placeholders); `.next/static` sem demo/senha/URL de banco. |
| Supabase (leitura) | `lavo_state`: RLS on, FORCE off, owner `lavo_app`, sem policies, `anon`/`authenticated` sem SELECT; REST anon 401. |
| Demo público | Login demo OK; registro de teste local aparece no demo; token local rejeitado (segredo diferente); `carla` não autenticou. |

### 6.2 Análise estática

| Área | O que foi revisado |
|------|--------------------|
| Autenticação/sessão | `session.ts`, `secret.ts`, `password.ts`, `rate-limit.ts`, `constants.ts`, `demo.ts`, `proxy.ts`. |
| Autorização | `domain/permissions.ts`, todos os `server/actions/*`, `server/data/queries.ts`, páginas de `(app)` e `(print)`. |
| Multi-tenant | Filtros `tenantId` em buscas por id, listas, dashboard, financeiro, relatórios, estoque, agenda, equipamentos e contratos. |
| APIs | `/api/cep`, `/api/cnpj`, `/api/search`, `/api/fotos/[id]`, `/api/relatorios/csv`, `/api/health`, `/api/dev/reset`. |
| Upload | `server/storage/local.ts`, `image-metadata.ts`, `uploadPhotoAction`, limites do `next.config.ts`. |
| Link público | `public-token.ts`, `getQuoteByToken`, página `/orcamento/[token]`, `approveQuoteByTokenAction`, `rejectQuoteByTokenAction`, construção de URL no detalhe/PDF. |
| Cabeçalhos/CSRF | `lib/security-headers.ts`, `next.config.ts`, `proxy.ts`, comportamento de Origin do Next 16. |
| LGPD | Mapa de dados, consentimento, retenção, auditoria, soft delete, política/termos. |
| Segredos/supply chain | `.gitignore`, `git ls-files`, histórico Git, `.env.local` (sem imprimir valores), `NEXT_PUBLIC_*`, `package-lock.json`, `ci.yml`. |
| Banco | `store.ts`, `prisma/README.md`, migração SQL de RLS, catálogo do Supabase. |

---

## 7. Verificado sem achado (pontos fortes)

- **Isolamento por tenant nas consultas e actions.** Todas as buscas por id revisadas comparam `entry.tenantId === user.tenantId`; as actions usam `requireActionUser` e `assertCan`. Os testes A↔B não retornaram dado alheio.
- **Nenhum `tenantId`/`companyId` vindo do cliente.** A única ocorrência de “company” em formulário é o nome da empresa no cadastro; o tenant vem da sessão.
- **CSRF de server action.** Next rejeitou POST cross-origin com “Invalid Server Actions request”; `SameSite=Lax` complementa. Não há action de mutação por GET.
- **Cookies.** `httpOnly`, `SameSite=Lax`, `Secure` em produção, `Path=/`, sem `Domain`; o demo público confirmou `secure=true`.
- **Senhas.** scrypt com salt aleatório, hash de 64 bytes e `timingSafeEqual`; erro de login genérico; hash descartável para igualar o custo quando o e-mail não existe; limite de 200 caracteres.
- **JWT.** `alg` restrito a HS256, `issuer`/`audience`/`exp` verificados; papel e tenant relidos do banco em `getSessionUser`.
- **Fixação de sessão.** O login emite um JWT novo; não há ID de sessão opaco reutilizável, então a fixation clássica não se aplica. O risco relevante é roubo de token (H-04), não fixation.
- **Cabeçalhos.** `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, HSTS, Referrer-Policy, COOP/CORP, Permissions-Policy, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`; `X-Powered-By` removido.
- **Upload.** Limite de 8 MB, allowlist JPG/PNG/WebP, magic bytes, rejeição de conteúdo que não bate com o tipo, nome de arquivo saneado, chave `${tenantId}/${uuid}.${ext}`, confinamento de path, remoção de EXIF/XMP/IPTC, `nosniff` na entrega, `no-store` e checagem de tenant na leitura.
- **APIs.** Auth obrigatória (exceto health e dev reset), rate limit por usuário em busca/CEP/CNPJ, validação de CEP/CNPJ, URLs externas fixas (sem SSRF), `no-store` nas respostas sensíveis, CSV com proteção contra injeção de fórmula.
- **CORS.** `OPTIONS` com origem externa não devolve `Access-Control-Allow-Origin`; as APIs são same-origin.
- **XSS.** Não há `dangerouslySetInnerHTML`, `innerHTML`, `eval` ou `new Function`; React escapa os campos livres; CSP complementa.
- **SQL.** Consultas do `pg` são parametrizadas; não há concatenação de SQL com entrada de usuário.
- **Segredos.** `.env.local` não está no Git; nenhum segredo real no histórico; `NEXT_PUBLIC_` só expõe `NEXT_PUBLIC_APP_URL`; `.next/static` não contém senha demo, URL de banco ou token.
- **Dependências.** `npm audit` completo e `--omit=dev` = 0; lockfile presente; `npm ci` no CI.
- **Link público.** Token de 192 bits, charset base64url, sem listagem/enumeração; página sem CPF/telefone; `no-store`; `noindex`; rate limit nas ações de aprovação/recusa. O PMOC **não** é link público: exige sessão e filtra tenant; testado 307 sem sessão e 404 cross-tenant.
- **Banco exposto ao PostgREST.** `anon`/`authenticated` sem SELECT em `lavo_state`; REST com anon retorna 401. O vazamento não ocorre por essa via.

---

## 8. Parecer e risco residual

```markdown
## Parecer de segurança — Lavô (12/12/2026)

**Escopo:** aplicação local Next.js 16 + Supabase (lavo_state) + demo público; auth, RBAC,
multi-tenant, actions, APIs, upload, link público, cabeçalhos, segredos, LGPD.

**Verificado dinamicamente:**
- Sem bypass de login e sem IDOR cross-tenant nos recursos testados (cliente, OS,
  equipamento, contrato, PMOC, orçamento).
- APIs exigem sessão; CSV exige reports:read; fotos bloqueiam outro tenant e traversal.
- CSRF de server action bloqueado por Origin; SameSite=Lax; cookies httpOnly/Secure/Lax.
- Cabeçalhos de segurança presentes; npm audit 0; segredos fora do Git.
- Upload valida tipo/tamanho/assinatura/tenant e remove metadados (revisão estática).

**Achados abertos que impedem produção:**
- H-01 dashboard financeiro para técnico.
- H-02 técnico lê OS de outros responsáveis e clientes/fotos do tenant.
- H-03 link de aprovação exposto a papel sem quotes:send (aprovação em nome do cliente).
- H-04 logout não revoga JWT (token válido por até 7 dias).
- H-05 LGPD sem retenção/eliminação/exportação/política.
- H-06 seed automático + credencial demo em produção.
- M-01 isolamento de tenant apenas na aplicação; RLS não forçado no banco atual.
- M-02 token público sem expiração/revogação.

**Risco residual aceitável para demonstração local:** sim, com dados sintéticos e demo
isolado. Para produção: não, até H-01..H-06 e M-01/M-02 serem corrigidos ou aceitos
formalmente pelo dono.

**Quem aceita o risco:** dono do projeto, por escrito, para cada alto que permanecer
aberto. O Sentinela não aceita risco alto em nome do dono.
```

**Riscos que precisam de decisão do dono (não são bugs de código):**

1. **Escopo do técnico:** se o técnico deve ler cliente/foto de OS alheia, documentar a decisão; se não, aplicar H-02.
2. **MFA/verificação de e-mail/reset:** definir provedor de e-mail e exigir MFA para owner/manager antes de produção.
3. **Retenção LGPD:** confirmar prazos com jurídico (30 dias após soft delete, 5 anos financeiro, 2 anos auditoria) e definir responsável pelo expurgo.
4. **Demo público:** decidir se continua com credenciais conhecidas e dados sintéticos, em banco separado, ou se será desligado.
5. **Rate limit distribuído:** definir Redis/KV e topologia de proxy para confiar em XFF.
6. **Storage de fotos:** definir bucket privado + URL assinada + AV antes de produção.

---

## 9. Relação com a auditoria anterior (`docs/SECURITY.md`, 10/12/2026)

| ID anterior | Tema | Situação nesta revisão |
|-------------|------|------------------------|
| C-01 | Seed automático + senha demo | **Aberto** — H-06; bloqueio de login demo mitiga parcialmente. |
| C-02 | RLS sem bootstrap de login/token | **Não aplicável ao runtime atual** — o schema relacional não está aplicado; o runtime usa `lavo_state` JSONB. Vira bloqueio na migração. |
| C-03 | Auditoria pública com `actor_id` inválido | **Não aplicável ao JSONB atual** (sem FK); vira bloqueio no schema relacional. |
| A-01 | BFLA em telas sensíveis | **Corrigido** — layouts `financeiro/relatorios/configuracoes/assinatura` usam `can()`; proxy reforça. Testado. |
| A-02 | Escopo do técnico | **Aberto** — H-02. |
| A-03 | LGPD sem retenção/eliminação/exportação | **Aberto** — H-05. |
| A-04 | Link público sem expiração/revogação | **Aberto** — M-02; rate limit nas ações foi adicionado. |
| A-05 | EXIF/GPS em foto | **Corrigido** — `image-metadata.ts`; revisão estática. |
| A-06 | Sessão sem revogação/MFA/verificação | **Aberto** — H-04/M-08. |
| A-07 | Rate limit de login fraco | **Mitigado** — limite por e-mail/IP funciona; ainda por instância/XFF (M-03). |
| A-08 | CSP com `unsafe-eval`/sem HSTS | **Corrigido** — produção sem `unsafe-eval`, HSTS presente; resta `unsafe-inline` (M-04). |
| M-01 | `/api/dev/reset` em NODE_ENV=test | **Corrigido** — exige `development`; ainda sem auth em dev (L-02). |
| M-02 | Host header na URL pública | **Aberto** — M-09. |
| M-03 | Auditoria com PII | **Aberto** — H-05. |
| M-06 | Upload sem AV/cota/dimensão | **Aberto** — M-06. |
| M-07 | Reset/convite sem entrega | **Aberto** — M-08. |
| M-10 | `getQuoteByToken` retorna cliente completo | **Aberto (latente)** — L-04; página não serializa. |
| M-11 | Token no PDF | **Aberto** — M-09. |
| M-12 | APIs auxiliares sem rate limit | **Corrigido** — 60/min busca, 30/min CEP/CNPJ. |
| M-13 | Consentimento por truthiness | **Aberto** — M-07. |
| B-01 | Cookie sem `__Host-` | **Aberto** — L-05. |

---

## 10. Arquivos criados

- `D:\Lavô\docs\auditoria\SEGURANCA.md` — este relatório.

Scripts temporários de teste foram criados fora do repositório, em `C:\Users\rayan\AppData\Local\Temp\opencode\lavo-*.js`, e não foram commitados nem incorporados ao projeto. Nenhum arquivo de código, configuração, seed ou ambiente foi alterado.

---

**Fim do relatório.**
