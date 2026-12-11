# Lavô — Operação

Documento de operação do Lavô: SLO, observabilidade, backup, deploy, rollback,
LGPD e runbooks. Escrito para ser seguido por quem está de plantão, não para
enfeitar repositório.

> **Regra de leitura:** o que está marcado **Hoje** existe no código e foi
> verificado. O que está marcado **Alvo** é plano acordado e ainda não está
> implementado. Não trate plano como fato.

---

## 0. Estado atual (10/12/2026)

| Área | Hoje | Alvo / bloqueio |
|------|------|-----------------|
| Persistência | JSON em `.data/db.json` (arquivo local) | PostgreSQL 16 + Prisma + RLS; esquema e migração prontos em `prisma/`, runtime ainda JSON |
| Deploy | Só local (`next dev`/`next start`, porta 3001) | Vercel + Postgres gerenciado |
| Health check | **Não existe** `/api/health` | Rota dedicada + uptime externo |
| Logs | `console.error` com tag de módulo; sem JSON, `request_id` ou correlação | JSON com `request_id`, sem PII |
| Erros | Sem Sentry | Sentry (server + client) com scrub de PII |
| Métricas/SLO | Não medidos | SLI instrumentado, dashboard, alertas |
| Backup | Manual (copiar `.data/db.json`) | PITR + dump diário + teste trimestral |
| Uploads | Upload e leitura (`GET /api/fotos/[id]`) locais em `storage/uploads/` | Object storage com versionamento |
| Gate de qualidade | `test` verde em 10/12 (199 + 3 esperadas); `typecheck` em ajuste; `lint` e `check:tokens` sem arquivo | `npm run verify` verde no CI |
| Rollback | Restaurar código + backup manual do JSON | Deploy anterior na Vercel + migração compatível |

**Consequência prática:** o app **não deve ir para produção** antes de integrar
Postgres/Prisma/RLS, mover uploads para object storage, criar `/api/health`,
logger e Sentry. Em ambiente serverless o filesystem é efêmero e o cache do JSON é
por instância — os dados não persistem de forma confiável.

Detalhes do modelo de produção (roles, RLS, migração, numeração por tenant):
[`prisma/README.md`](../prisma/README.md).

---

## 1. Ambientes

| Ambiente | URL | Dados | Deploy | Acesso |
|----------|-----|-------|--------|--------|
| Local | `http://localhost:3001` | Seed sintético em `.data/db.json` | `npm run dev -- --port 3001` | Time |
| Preview | `*.vercel.app` por PR | **Hoje inviável** (FS efêmero). Alvo: banco de preview isolado | Automático por PR | Time + dono |
| Produção | domínio do cliente | Dados reais | Aprovado pelo dono | Restrito |

Regras:

- Produção **não** compartilha `AUTH_SECRET`, banco, bucket nem credenciais com
  preview/local.
- Preview nunca aponta para o banco de produção.
- O seed é sintético. Dado pessoal real só entra depois do go-live aprovado.

---

## 2. SLOs iniciais

Proposta para o MVP (revisar após 30 dias de dados reais). Sem instrumentação,
estes números são **meta**, não resultado.

| SLI | Definição | SLO | Error budget mensal |
|-----|-----------|-----|---------------------|
| Disponibilidade | % de requisições HTTP sem 5xx em `/entrar` e páginas autenticadas | **99,5%** (meta de 99,9% após estabilizar) | 99,5% → ~3 h 36 min; 99,9% → ~43 min |
| Latência de página | p95 de resposta do servidor em páginas autenticadas | **≤ 800 ms** | — |
| Latência de API auxiliar | p95 em `/api/search`, `/api/cep`, `/api/cnpj` | **≤ 500 ms** | — |
| Experiência web | LCP / INP / CLS em 4G | **≤ 2,5 s / ≤ 200 ms / ≤ 0,1** | — |
| Falha de mudança | % de deploys que exigem rollback ou hotfix | **< 15%** | — |
| Recuperação | MTTR de incidente P1/P2 | **≤ 1 h** | — |
| Durabilidade | Perda de dado confirmada | **zero** | — |

Regras de error budget:

- Consumiu 50% do budget no mês → congelar mudanças arriscadas e priorizar
  confiabilidade.
- Consumiu 100% → só correção e estabilização até o próximo ciclo.
- Incidente P1/P2 sempre gera postmortem sem culpa em até 48 h.

---

## 3. Observabilidade

### 3.1 O que instrumentar (alvo)

Por serviço/rota:

- **RED:** requisições, erros (5xx e 4xx relevantes), duração (p50/p95/p99).
- **USE (infra):** CPU, memória, conexões do Postgres, disco, egress.
- **Negócio:** login bem-sucedido, orçamento criado/enviado/aprovado, OS criada,
  foto enviada, pagamento marcado. Sem PII.

### 3.2 Logs

Formato JSON, uma linha por evento:

```json
{"ts":"2026-12-10T18:22:31.402Z","level":"error","requestId":"01J...","route":"/orcamentos","method":"POST","status":500,"durationMs":183,"tenantId":"tnt_nimbus","code":"QUOTE_SAVE_FAILED","msg":"..."}
```

Regras:

- `requestId` propagado do middleware até a action e o log.
- **Nunca** logar nome completo, CPF/CNPJ, telefone, e-mail, endereço, conteúdo de
  orçamento ou URL de foto. Se precisar correlacionar, use `customerId`/`tenantId`.
- Nível `info` em produção; `debug` só sob demanda e com prazo.
- Retenção: 30 dias. Log drain da Vercel para provedor com busca (ex.: Axiom,
  Better Stack) — decidir com o dono pelo custo.

### 3.3 Sentry (alvo)

- Projetos separados: `lavo-web` (produção) e `lavo-preview`.
- `tracesSampleRate`: 0.1 em produção, 1.0 em preview.
- `sendDefaultPii: false`; `beforeSend` remove `request.data`, `cookies`,
  `headers.authorization` e mascara e-mail/telefone/CPF em mensagens.
- Alertas: novo tipo de erro em produção, regressão de taxa de erro, erro em
  `/entrar` (login quebrado).
- Não enviar corpo de requisição de formulário (senha, dados do cliente).

### 3.4 Alertas com dono e ação

| Alerta | Condição | Severidade | Dono | Ação |
|--------|----------|------------|------|------|
| Erro 5xx alto | > 2% por 5 min | P2 | Plantão | Runbook R1 |
| App sem resposta | 3 falhas seguidas no uptime check (1 min) | P1 | Plantão | Runbook R1 |
| Login falhando | 5xx em `/entrar` > 1% por 5 min | P2 | Plantão | Runbook R2 |
| Latência degradada | p95 > 2 s por 10 min | P3 | Plantão | R1 (diagnóstico) |
| Postgres conexões | > 80% do limite por 5 min | P2 | Plantão | Runbook R8 |
| Backup falhou | job sem sucesso em 24 h | P2 | Dono da operação | Runbook R9 |
| Falha de deploy | build/deploy falhou em `main` | P2 | Quem publicou | Runbook R7 |
| Pico de custo | > 120% do teto diário | P3 | Dono | Seção 11 |
| Segredo exposto | detecção manual/scan | P1 | Sentinela + dono | Runbook R6 |

**Alerta sem dono e sem runbook é ruído.** Não criar alerta antes de definir os dois.

---

## 4. Backup e restauração

### 4.1 Hoje (JSON)

- O arquivo é `.data/db.json` (ou `$LAVO_DATA_DIR/db.json`), ignorado pelo Git.
- Escrita atômica (`tmp` + `rename`), mas **sem histórico**: uma sobrescrita errada
  não tem volta.
- Snapshot manual antes de qualquer migração/script:

```powershell
Copy-Item .data\db.json ".data\backup-db-$(Get-Date -Format yyyyMMdd-HHmmss).json"
```

```bash
cp .data/db.json ".data/backup-db-$(date +%Y%m%d-%H%M%S).json"
```

- **Atenção:** se o JSON ficar inválido, `store.ts` recria o seed e sobrescreve o
  arquivo silenciosamente. Restaure o snapshot antes de reiniciar o app.

### 4.2 Alvo (Postgres)

| Item | Meta |
|------|------|
| PITR (point-in-time recovery) | 7 dias, RPO ≤ 15 min |
| Dump lógico diário | retenção 30 dias, bucket separado e com versionamento; mensal por 12 meses |
| RPO | ≤ 15 min com PITR; ≤ 24 h se só houver dump |
| RTO | ≤ 1 h |
| Teste de restauração | trimestral, em banco separado, com registro de tempo |
| Uploads | object storage com versionamento + lifecycle |
| Criptografia | em repouso (provedor) e em trânsito (TLS) |

Backup que nunca foi restaurado não é backup — é esperança.

### 4.3 Procedimento de restauração (Postgres)

1. Declarar incidente e congelar escritas (modo manutenção ou feature flag).
2. Criar **nova** instância/banco a partir do PITR ou dump. Nunca restaurar por
   cima da produção.
3. Apontar um ambiente de validação para o banco restaurado e conferir:
   contagem de tenants/usuários, último pedido/pagamento, integridade de FKs.
4. Trocar `DATABASE_URL` de produção, republicar e validar login + uma escrita.
5. Se houve comprometimento, rotacionar credenciais do banco e `AUTH_SECRET`.
6. Registrar linha do tempo, RTO real e lacunas no postmortem.

### 4.4 Teste de restore (registro)

| Data | Origem | Ambiente | RTO medido | Integridade | Responsável |
|------|--------|----------|------------|-------------|-------------|
| — | — | — | — | — | pendente (não executado) |

---

## 5. Rotação do `AUTH_SECRET`

`AUTH_SECRET` assina o JWT da sessão (HS256). **Não há suporte a duas chaves ao
mesmo tempo**: rotacionar invalida todas as sessões e força novo login.

Quando rotacionar:

- Suspeita ou confirmação de vazamento → **imediatamente** (P1).
- Saída de pessoa com acesso ao segredo.
- Política: a cada 6 meses, em janela de baixo uso, avisando o time.

Procedimento:

1. Gere 32 bytes aleatórios em hex:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

2. Atualize a variável no provedor (Vercel → Project → Settings → Environment
   Variables → Production). Nunca comite o valor.
3. Republique (mudança de env exige novo deployment).
4. Verifique: login novo funciona; cookie antigo é rejeitado (volta para
   `/entrar`); nenhum 5xx.
5. Atualize o `.env.local` de quem desenvolve (segredo de dev é independente).
6. Registre data, motivo e responsável no histórico de mudanças.

Em incidente de vazamento: rotacione também credenciais de banco, chaves de
integração e verifique `auditLogs`/logs de acesso. Segredo vazado não é
"esquecido": é rotacionado.

---

## 6. Deploy

### 6.1 Pré-requisitos bloqueantes (antes do primeiro deploy real)

- [ ] PostgreSQL provisionado com backup/PITR e acesso privado.
- [ ] Roles `lavo_migrator` (DDL) e `lavo_app` (DML, `NOBYPASSRLS`) criados e testados.
- [ ] Prisma instalado, `prisma migrate deploy` no pipeline e RLS validada com o
      teste de isolamento de [`prisma/README.md`](../prisma/README.md).
- [ ] Camada de dados trocada do JSON para Prisma (`DATABASE_URL` + `DIRECT_URL`).
- [ ] Uploads em object storage (não em `storage/uploads` local) e `GET /api/fotos/[id]`.
- [ ] `AUTH_SECRET` de produção configurado (app falha sem ele).
- [ ] `/api/health` respondendo 200 sem sessão.
- [ ] Logger estruturado + Sentry.
- [ ] `npm run verify` verde (hoje vermelho — ver README).
- [ ] Backup inicial e **teste de restore** feito.

### 6.2 Alvo de hospedagem

- **App:** Vercel (Next.js 16), projetos/ambientes separados para preview e
  produção.
- **Banco:** PostgreSQL gerenciado (Neon, Supabase, RDS ou Cloud SQL) na mesma
  região do app, com conexão pooled para serverless.
- **Arquivos:** S3/R2/Supabase Storage com URLs assinadas.
- **DNS/TLS:** domínio do cliente com HTTPS obrigatório; HSTS só depois de
  confirmar que todos os subdomínios são HTTPS.

### 6.3 Checklist de release

1. [ ] PR revisado e CI verde em `main`.
2. [ ] Migração aditiva revisada (expand-contract) e backup recente confirmado.
3. [ ] Variáveis de ambiente conferidas (sem segredo novo pendente).
4. [ ] Deploy de preview validado: login, painel, uma escrita.
5. [ ] Janela acordada com o dono (evitar sexta à noite sem plantão).
6. [ ] Deploy em produção aprovado.
7. [ ] `prisma migrate deploy` concluído sem erro (via `DIRECT_URL`, role `lavo_migrator`).
8. [ ] Smoke: `/api/health` 200, `/entrar` 200, login, painel, escrita real.
9. [ ] Observar 30 min: 5xx, p95, erros no Sentry, conexões do banco.
10. [ ] Registrar release (versão/commit, horário, responsável, rollback).
11. [ ] Comunicar o time e atualizar `STATUS.md`/`EVIDENCIAS/`.

### 6.4 Smoke automatizado (script futuro)

```text
GET  /api/health           → 200
GET  /entrar               → 200 e formulário presente
UI   login com conta de teste → cookie `lavo_session` definido e redirect para `/`
GET  /                     → 200 com conteúdo do painel
```

Enquanto `/api/health` não existe, use `/entrar` como sonda mínima. Não use a
conta de demonstração em produção; crie um usuário de smoke por tenant.

### 6.5 Registro de release

| Data | Versão/commit | Ambiente | Mudança | Rollback testado? | Responsável |
|------|---------------|----------|---------|-------------------|-------------|
| — | — | — | — | — | — |

---

## 7. Rollback

### 7.1 Código

- Vercel → Deployments → deployment anterior → **Promote to Production**.
- Objetivo: ≤ 5 min entre a decisão e a versão anterior no ar.
- Não recompile por ambiente: promova o mesmo artefato.

### 7.2 Banco

- Migrações são **forward-only** e compatíveis com a versão anterior
  (expand-contract).
- Nunca rode `down` destrutivo em produção sem backup verificado.
- Se a migração corrompeu dado: congelar escritas, restaurar PITR em banco novo,
  validar e trocar a conexão.
- `prisma db push` é proibido em produção.

### 7.3 Feature e configuração

- Feature flag desligada (a implementar) para desativar comportamento novo sem
  deploy.
- Variável de ambiente: voltar ao valor anterior e republicar.

### 7.4 Critério de abortar (rollback imediato)

- 5xx acima de 5% por 5 min, ou qualquer 5xx em `/entrar`.
- Smoke falhou.
- p95 2× o baseline por 10 min.
- Erro de integridade de dado (valor, status ou vínculo errado).
- Alerta de segurança.

### 7.5 Ensaio

Pelo menos **1 vez por trimestre**, em preview: publicar versão N+1, simular falha,
voltar para N e medir o tempo. Registrar em `EVIDENCIAS/`.

| Data | Cenário | Tempo de rollback | Funcionou? | Correções |
|------|---------|-------------------|------------|-----------|
| — | — | — | — | pendente |

---

## 8. LGPD

> Esta seção é proposta operacional. A decisão jurídica e o parecer final são do
> Sentinela e do dono do projeto.

### 8.1 Papéis

- **Controlador:** a empresa cliente (ex.: Estofados Nimbus), dona dos dados dos
  seus clientes.
- **Operador:** Lavô, que trata os dados em nome do controlador.
- Necessário **DPA** com cada cliente e com subprocessadores.

### 8.2 Inventário de dados

| Dado | Onde | Sensibilidade | Base legal (proposta) |
|------|------|---------------|----------------------|
| Nome, telefone, e-mail, endereço | `customers` | Pessoal comum | Execução de contrato |
| CPF/CNPJ | `customers.document` | Pessoal | Execução de contrato / obrigação fiscal |
| Fotos de móveis | `photos` + storage | Pode captar ambiente/terceiros | Execução de contrato |
| Histórico de OS/orçamentos | `quotes`, `workOrders` | Pessoal | Execução de contrato |
| Pagamentos | `payments` | Financeiro | Obrigação legal/fiscal |
| Auditoria | `auditLogs` | Pessoal (quem fez) | Legítimo interesse / segurança |
| Credenciais de acesso | `users.passwordHash` | Sensível | Execução de contrato |
| Logs de aplicação | provedor | Técnico (sem PII, por regra) | Legítimo interesse |

### 8.3 Retenção e expurgo (proposta)

| Item | Prazo |
|------|-------|
| Dados operacionais de conta ativa | enquanto durar o contrato |
| Após encerramento do contrato | exportar e eliminar em até **30 dias** |
| Backups | expiram em até 30 dias após o expurgo (respeitando o ciclo do provedor) |
| Orçamentos expirados/recusados | anonimizar em até 90 dias (guardar agregados) |
| Fotos de peças | 12 meses após a entrega, ou antes por solicitação |
| Registros fiscais/financeiros | 5 anos (obrigação legal) |
| Logs de aplicação | 30 dias, sem PII |
| Auditoria | 12 meses |

Expurgo = apagar ou anonimizar de forma irreversível, com registro de data, escopo
e responsável. Expurgo em produção exige aprovação do dono e backup declarado.

### 8.4 Direitos do titular

Fluxo mínimo:

1. Receber a solicitação pelo canal oficial do controlador (a empresa cliente).
2. Confirmar identidade.
3. Atender em até **15 dias** (referência do art. 19 da LGPD): acesso, correção,
   portabilidade (exportação), eliminação/anonymização, informação sobre
   compartilhamento.
4. Registrar a solicitação e a resposta.

**Hoje não existe exportação por titular.** Existe apenas a consulta por tenant.
Implementar exportação CSV/JSON por cliente é pendência de produto (ver §12).

### 8.5 Incidente com dado pessoal

1. Conter e preservar evidências (não apagar logs).
2. Avaliar: quais dados, quantos titulares, risco/dano relevante.
3. Comunicar o **controlador** imediatamente; ele decide a comunicação à ANPD e aos
   titulares.
4. Referência de prazo: **3 dias úteis** (Resolução CD/ANPD nº 15/2024) —
   confirmar com Sentinela/jurídico antes de usar como prazo contratual.
5. Registrar em postmortem: causa, escopo, mitigação, comunicação.

### 8.6 Subprocessadores

Manter lista pública com finalidade e região: hospedagem (Vercel), banco,
object storage, Sentry, e-mail (Resend), pagamentos (Asaas), WhatsApp. Nenhum
contrato de DPA firmado até o momento — pendência antes do go-live.

---

## 9. Runbooks

Formato: **sintoma → contenção → diagnóstico → correção → encerramento**.
Em P1: conter primeiro, investigar depois, comunicar a cada 30 min.

### R1 — App fora do ar ou 5xx alto

- **Sintoma:** uptime falhando, 5xx > 2%, páginas em erro.
- **Contenção:** rollback para o deployment anterior (R7) ou pausar tráfego; se for
  o banco, seguir R8.
- **Diagnóstico:** status da Vercel; logs do deployment; Sentry; conexões do
  Postgres; último release; variáveis de ambiente alteradas.
- **Correção:** reverter a causa; republicar; validar smoke.
- **Encerrar:** observar 30 min, registrar linha do tempo, abrir postmortem.

### R2 — Login quebrado

- **Sintoma:** usuários não entram; `/entrar` retorna 5xx ou sessão nunca é criada.
- **Causas prováveis (em ordem):** `AUTH_SECRET` ausente/alterado; banco fora;
  cookie bloqueado por `secure`+HTTP; rate limit; erro na action de login.
- **Contenção:** corrigir env e republicar; se for deploy, rollback.
- **Diagnóstico:** log do erro em `/entrar`; confirmar `AUTH_SECRET` no ambiente
  correto; testar login em preview; verificar se o usuário está ativo no banco.
- **Atenção:** rotacionar `AUTH_SECRET` derruba todas as sessões — se foi isso,
  avisar o time.
- **Encerrar:** login validado em produção; registrar causa.

### R3 — Dados "sumiram" ou voltaram ao seed

- **Sintoma:** clientes/OS desaparecem; painel volta ao estado inicial.
- **Causa provável:** `.data/db.json` apagado/corrompido, `LAVO_DATA_DIR` errado,
  ou múltiplas instâncias com caches divergentes.
- **Contenção:** parar o app; **não** aceitar novas escritas; localizar snapshots.
- **Diagnóstico:** conferir caminho do arquivo (`dbInfo()`), permissões, logs de
  escrita, data de modificação; procurar `backup-db-*.json`.
- **Correção:** restaurar o snapshot mais recente; reiniciar; validar contagens.
- **Encerrar:** registrar perda (janela e registros), corrigir causa raiz.

### R4 — `.data/db.json` inválido

- **Sintoma:** JSON malformado após edição manual ou escrita interrompida.
- **Risco:** `store.ts` recria o seed **e sobrescreve** o arquivo ao ler.
- **Contenção:** parar o app **antes** de qualquer leitura; copiar o arquivo
  inválido para análise.
- **Correção:** restaurar snapshot; se não houver, corrigir o JSON com validação
  (`JSON.parse`) em cópia; só então iniciar o app.
- **Prevenção:** nunca editar o JSON com o app rodando; snapshot antes.

### R5 — Fotos não carregam

- **Sintoma:** imagem quebrada na OS; 404/403 em `/api/fotos/[id]`.
- **Hoje:** upload e leitura são locais (`storage/uploads/`). Se o arquivo não estiver
  na instância que atende a requisição, a resposta é 404 — comportamento esperado
  até a migração para object storage, não incidente de infra.
- **Alvo:** verificar existência do objeto no bucket, URL assinada expirada,
  `tenantId` da foto vs. sessão, permissão do bucket.
- **Contenção:** servir do backup/versão anterior; nunca afrouxar checagem de
  tenant.

### R6 — Segredo exposto (chave, token, senha, `AUTH_SECRET`)

- **Contenção:** rotacionar o segredo **agora**; revogar token; remover do local
  exposto; se em repositório, considerar histórico comprometido.
- **Diagnóstico:** escopo (quais sistemas), janela de exposição, uso indevido em
  logs/auditoria/faturas.
- **Correção:** novo segredo, republicar, validar; se `AUTH_SECRET`, todos relogam.
- **Encerrar:** P1 + postmortem + regra nova (ex.: secret scanning no CI).

### R7 — Deploy quebrado

- **Sintoma:** build falhou, deploy em erro ou smoke falhou após publicar.
- **Contenção:** promover o deployment anterior na Vercel.
- **Diagnóstico:** log de build; migrations aplicadas; env faltando; erro de runtime
  no Sentry.
- **Correção:** corrigir em branch, PR, CI verde, novo deploy. Se a migration já
  rodou, avaliar compatibilidade antes de reverter código (expand-contract).
- **Encerrar:** registrar release com falha e tempo de recuperação.

### R8 — Postgres indisponível / pool esgotado (alvo)

- **Sintoma:** timeouts, `too many connections`, 5xx em todas as rotas com banco.
- **Contenção:** reduzir tráfego/instâncias; aumentar pool se seguro; failover do
  provedor.
- **Diagnóstico:** métricas de conexão, locks, queries lentas, tamanho do banco,
  deploy recente.
- **Correção:** matar queries travadas com critério; ajustar pool/limite; corrigir
  consulta; escalar.
- **Encerrar:** revisar índices e limites; alerta de conexões já deve existir.

### R9 — Backup falhou

- **Sintoma:** job de backup sem sucesso em 24 h; alerta do provedor.
- **Contenção:** rodar dump manual imediatamente; não iniciar migração sem backup.
- **Diagnóstico:** credencial, quota, janela, erro do job.
- **Correção:** corrigir job; validar arquivo (tamanho, `pg_restore --list`).
- **Encerrar:** registrar; se ficou > 48 h sem backup, tratar como risco P1 de
  perda de dado.

---

## 10. Postmortem (modelo)

```markdown
# Incidente <id> — <título>
- Severidade: P1/P2
- Início / detecção / mitigação / encerramento (com fuso America/Sao_Paulo)
- Impacto: usuários, tenants, duração, dado afetado
- Causa raiz:
- Linha do tempo:
- O que funcionou:
- O que falhou:
- Ações (dono + prazo): [ ] ...
- Regra nova no playbook:
```

Sem culpa. O alvo é o sistema que permitiu o erro, não a pessoa que estava de
plantão.

---

## 11. Custos

Categorias que mais crescem em um SaaS como este:

1. **Compute** (Vercel/serverless): funções, invocações, duração.
2. **Banco gerenciado:** instância, storage, backup, PITR.
3. **Egress:** tráfego de saída, imagens, downloads.
4. **Object storage:** fotos e versões antigas.
5. **Observabilidade:** Sentry (eventos), log drain (GB ingeridos).
6. **Integrações:** e-mail, pagamentos, WhatsApp.

Controles mínimos:

- Teto mensal definido pelo dono; alerta em 80% e 100%.
- Retenção explícita: logs 30 dias, imagens antigas com lifecycle, PITR 7 dias.
- Compressão e cache para imagens; nunca servir original gigante.
- Revisão mensal do top 3 ofensores com ação ou justificativa.
- Nada de ambiente de preview com banco de produção.

Relatório mensal curto: gasto por categoria, variação, causa, ação.

---

## 12. Pendências operacionais

| # | Pendência | Impacto | Dono sugerido |
|---|-----------|---------|---------------|
| 1 | `/api/health` + uptime externo | sem sonda de disponibilidade | backend/operação |
| 2 | Logger estruturado com `request_id` | incidente sem diagnóstico | backend |
| 3 | Sentry com scrub de PII | erro invisível até o usuário reclamar | operação |
| 4 | Postgres/Prisma/RLS integrados + `migrate deploy` (esquema e migração já existem em `prisma/`) | bloqueia deploy durável | base/backend |
| 5 | Uploads em object storage (a rota `GET /api/fotos/[id]` já existe) | perda de fotos em serverless | backend |
| 6 | `eslint.config.*`, `scripts/check-tokens.mjs`, `scripts/seed.mjs`, Playwright e correção dos erros de `typecheck` | CI e `verify` vermelhos | build/testes |
| 7 | Exportação de dados por titular e expurgo automatizado | obrigação LGPD | backend/base |
| 8 | Feature flags | rollback sem deploy | backend |
| 9 | Teste de restore e ensaio de rollback | RTO/RPO não comprovados | operação |
| 10 | DPA com subprocessadores | risco jurídico | Sentinela/dono |
| 11 | Backup automatizado do JSON (enquanto durar o demo) | perda de dados local | operação |
| 12 | Budget e alerta de custo | gasto sem controle | dono |

---

## 13. Referências

- `docs/AGENT-BRIEF.md` — regras do repositório
- `docs/ARCHITECTURE.md` — camadas e arquitetura-alvo
- `docs/CONTRACTS.md` — contratos de actions/consultas
- `prisma/README.md` — modelo de produção, RLS, migrações e backup
- `README.md` — como rodar, scripts, limitações
- SRE Book (Google), OpenTelemetry, 12-Factor App
- LGPD (Lei 13.709/2018) e Resolução CD/ANPD nº 15/2024
