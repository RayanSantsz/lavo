# Auditoria de QA — Lavô

**Autora:** Fernanda Lopes (Veritas) — QA Lead  
**Data:** 12/12/2026 (horário local, UTC-3). Timestamps técnicos em **UTC**.  
**Ambiente:** aplicação em `http://localhost:3100` — Next.js **16.5.1** (Turbopack), Postgres/Supabase (`lavo_state/main`), Chromium via Playwright **1.66** (Desktop Chrome e Pixel 7).  
**Escopo:** suíte E2E existente; smoke de 29 rotas autenticadas e 7 públicas; 3 viewports (1440×900, 768×1024, 390×844); fluxos críticos; console do servidor; evidências.  
**Modo:** **somente leitura no código**. Nenhum build, deploy ou commit. Nenhum arquivo de aplicação foi alterado por mim. Dados de teste foram criados e estão declarados na §12.  
**Regra de leitura:** **Fato** = verificado em execução/fonte; **Inferência** = conclusão provável; **Suposição** = precisa de confirmação.

> **Aviso de alvo móvel — leia antes dos números.** Durante a janela de auditoria, o *working tree* foi alterado por outro processo/agente (22 arquivos modificados e 12 não rastreados no snapshot final; mtimes entre **02:06Z e 02:29Z**). As alterações incluem correções para os overflows mobile que eu havia capturado, para o logout e para o encoding. Portanto este relatório separa **linha de base** (capturas de 01:47–02:01Z) e **estado atual** (re-teste de 02:15–02:30Z). O `git status` e o `git diff` estão salvos em `.data/qa/git-status.txt` e `.data/qa/git-diff.patch`. Não fui eu que alterei esses arquivos.

---

## 1. Resumo executivo

**O que funciona de verdade (fato):**

- Suíte E2E: **10/10 testes passaram** em 3,1 min, em Chromium desktop e Pixel 7, sem retry.
- Smoke final: **110 visitas** em 3 viewports + anônimo; **todas as 29 rotas autenticadas responderam 200**, com conteúdo real e **zero erro de console/página inesperado**.
- Fluxos críticos: login válido/inválido, logout, criação de cliente, orçamento, aprovação pelo link público, conversão em OS, avanço de etapas até “Pronta” e entrega, busca global e marcação de pagamento — **todos passaram**; persistência confirmada após reload e no banco.
- Isolamento entre empresas: logado como Carla (Higieniza Mais), nenhum dado da Lavô Serviços vazou; rotas alheias caíram em “não encontrado”.
- Menu mobile (drawer) abre, mostra 15 links e fecha; sem overflow de página nas 3 viewports no estado atual.
- Acessibilidade básica: `lang="pt-BR"`, skip link, um `<main>` nas telas válidas do app (a 404 de detalhe duplica — BUG-03), controles rotulados e imagens com `alt` nas rotas verificadas.

**O que quebra / está incompleto (fato):**

| Prioridade | Achado | Impacto |
|---|---|---|
| **P1** | OS nova entregue **não gera cobrança** e não há UI para lançar pagamento; `createPaymentAction` existe no servidor, mas nenhum componente o usa | Não é possível faturar OS criadas no fluxo normal; “marcar pagamento” só funciona em pagamentos semeados |
| **P2** | 404 de detalhe dentro do app: HTTP **200**, **dois `<main id="conteudo">`**, título antigo da rota | SEO/monitoramento não detectam registro inexistente; landmarks/IDs duplicados e skip link aponta para o main errado |
| **P2** | E2E grava no **banco real/Supabase** e acumula dados de teste no demo (9 tenants “Clima QA”, 22 clientes, 34 OS no snapshot) | Métricas e listas do demo ficam poluídas; suíte não é determinística e pode contaminar demo publicado |
| **P2** | `/ordens/[id]` inexistente levou **30,1 s e 63 s** em duas requisições (log), depois passou a 0,4–2,1 s | Link antigo pode parecer travado; causa não confirmada em produção |
| **P3** | Páginas de impressão (PMOC +6 px; PDF do orçamento +25 px em 390) e PDF sem `<main>`/`<h1>` | Baixo impacto; afeta impressão/mobile e a11y de documento |
| **P3** | Painel não tem busca global (Ctrl+K não abre); funciona nas demais rotas | Atrito de UX na tela inicial |
| **P3** | 2 `<h1>` em `/site`, `/entrar`, `/cadastro`, `/recuperar`, `/design-system` | Hierarquia de cabeçalhos inconsistente |
| **P3** | Avisos de LCP em imagens `/demo/rota-salvador.jpg` e `/demo/depois-sofa.jpg` | Risco de LCP pior em produção; não medido em build de produção |

**Correções que entraram durante a auditoria (fato, mas não são bugs abertos):** overflows mobile de `/orcamentos/[id]` (+176 px), `/estoque` (+199 px), `/contratos/[id]/editar` (+46 px) e `/contratos/novo` (+5 px) foram corrigidos no working tree entre 02:06Z e 02:09Z; o logout também ganhou um `SignOutButton` com versionamento de sessão em 02:14Z; o mojibake visível e as 129 strings de erro foram corrigidos em 02:28–02:29Z. Ver §9. Essas correções **não estão commitadas**.

**Parecer:** **demonstração local aprovada com ressalvas; go-live bloqueado** enquanto o P1 financeiro e os P2 de 404/poluição de teste não forem tratados. O núcleo operacional (clientes → orçamento → OS → entrega) está sólido; o financeiro de novas OS e o acabamento não estão prontos para produção.

---

## 2. Ambiente e método

### 2.1 Stack e credenciais

- App: `http://localhost:3100` (dev server já em execução; **não iniciei outro**).
- Login de teste: `marcos@lavo.com.br` / `lavo1234` (owner, tenant `tnt_nimbus` — Lavô Serviços).
- Segundo tenant: `carla@higienizamais.com.br` / `lavo1234` (owner, `tnt_higieniza`).
- Técnico: `rafael@lavo.com.br` / `lavo1234`.
- Banco: Supabase Postgres, tabela `lavo_state`, linha `id='main'` com um documento JSONB. O mesmo banco é usado pelo app local, pelos E2E e por outros agentes.
- Dados de demonstração: 2 tenants, 3 contratos, 9 equipamentos, 11 itens de estoque, 8+ OS semeadas etc. O snapshot inicial (01:21:44Z) tinha **9 tenants, 13 usuários, 17 clientes, 11 orçamentos, 29 OS**.

### 2.2 Alvo móvel (importante)

**Fato:** o `git status` final mostra 22 arquivos modificados e 12 não rastreados, incluindo novos recursos (`components/feature/maps/`, `lib/maps.ts`, `components/feature/shell/sign-out-button.tsx`, `components/landing/liquid-loader.tsx`, etc.). Mtimes de arquivos-chave:

| Arquivo | Mtime (UTC) | O que mudou |
|---|---|---|
| `app/(app)/estoque/page.tsx` | 02:06:31 | `grid-cols-1` no grid principal |
| `components/feature/contracts/contract-form.tsx` | 02:06:31 | `grid-cols-1` na lista de equipamentos |
| `app/(app)/layout.tsx` | 02:07:32 | filtra alerta financeiro por permissão |
| `app/(app)/orcamentos/[id]/page.tsx` | 02:09:05 | `grid-cols-1` + link público condicional |
| `server/auth/session.ts` | 02:13:04 | `sessionVersion` no JWT |
| `server/actions/auth.ts` | 02:14:05 | incremento de versão no logout |
| `components/feature/shell/sidebar-nav.tsx` | 02:14:24 | `SignOutButton` no lugar de `<form action={signOutAction}>` |
| `components/ui/logo.tsx` | 02:28:42 | wordmark “Lavô” corrigido |
| `components/feature/orders/order-table.tsx` | 02:29:06 | headers “Responsável/Ações” corrigidos |
| `server/actions/orders.ts` | 02:29:06 | 129 mensagens de erro corrigidas |

**Não fui eu** que editei esses arquivos. O diff completo está em `.data/qa/git-diff.patch`. Consequência prática: os resultados de **01:47–02:01Z** são a linha de base; os de **02:15–02:21Z** são o estado atual. Onde os dois divergem, o relatório mostra os dois.

### 2.3 Playwright: por que usei um config próprio

O `playwright.config.ts` do projeto tem `webServer` apontando para `http://localhost:3001/entrar` com `reuseExistingServer: true`. Como a porta 3001 estava livre, o comando literal `npx playwright test` **subiria um segundo `next dev`** usando o mesmo diretório `.next` do servidor da 3100 — risco de corromper o build em execução. Para cumprir o pedido sem iniciar outro servidor, usei:

```powershell
cd D:\Lavô
$env:PLAYWRIGHT_BASE_URL="http://localhost:3100"
npx playwright test --config=.data/qa/playwright.qa.config.ts
```

O config remove o `webServer`, fixa `baseURL`, e mantém os mesmos projetos `chromium` e `mobile`. A suíte executada é a mesma `tests/e2e` do projeto.

### 2.4 Método

- Navegação real via login em `/entrar` (não usei o botão “demo” nos fluxos, exceto quando a suíte E2E o faz).
- Coleta por rota: status HTTP, `document.title`, `<h1>`, texto do `<main>`, console, `pageerror`, requisições com resposta ≥400, `scrollWidth` × `clientWidth`, elementos fora da viewport, presença de menu/bottom nav.
- Screenshots: desktop/tablet/mobile das telas principais; full page quando útil.
- Fluxos: dados marcados `QA Veritas <timestamp>`; verificação de persistência via reload e via leitura do `lavo_state`.
- Nenhum `sleep` fixo em teste de produto: esperas por sinal (URL, heading, texto, botão). Os `waitForTimeout` usados são de *settle* visual, não de sincronização de ação.

---

## 3. Linha do tempo

| Horário (UTC) | Evento |
|---|---|
| 01:21 | Snapshot inicial do banco (9 tenants, 17 clientes, 29 OS) |
| 01:38–01:41 | Suíte E2E: **10/10 passed**, 3,1 min |
| 01:47–01:52 | Smoke v2 (baseline): 110 visitas; overflows mobile capturados |
| 01:57–02:01 | Fluxo manual: QA Veritas → ORC-1014 → OS-2133 → Pronta → Entregue; pagamento OS-2107 marcado |
| 02:06–02:14 | **Outro processo altera o working tree** (18 arquivos; correções de overflow/logout) |
| 02:15–02:20 | Smoke final: todas as rotas 200, sem overflow de página, sem erro inesperado |
| 02:20–02:21 | Verificações finais: busca, logout, 404, encoding, P1 financeiro |
| 02:28–02:29 | Outro processo corrige o encoding (`logo.tsx`, `order-table.tsx`, `orders.ts`) |
| 02:30 | Rechecagem de encoding: headers “Responsável/Ações” e wordmark “Lavô” |
| 02:21 | Snapshot final do banco (11 tenants, 22 clientes, 34 OS, 69 logs) |

---

## 4. Suíte E2E

**Comando executado:**

```powershell
cd D:\Lavô
$env:PLAYWRIGHT_BASE_URL="http://localhost:3100"
npx playwright test --config=.data/qa/playwright.qa.config.ts
```

**Resultado:** `10 passed (3.1m)`. Exit code 0. Nenhum retry.

> **Nota de alvo móvel:** a suíte foi executada em 01:38–01:41Z, **antes** das correções concorrentes de 02:06–02:29Z. Não a reexecutei depois para não duplicar dados no banco real; o smoke final (02:15Z) e os fluxos-chave (incluindo encoding em 02:30Z) foram rechecados. Se o dono autorizar um banco/tenant de teste isolado, vale rodar a suíte novamente contra o estado atual.

| # | Projeto | Teste | Duração |
|---|---|---|---|
| 1 | chromium | climatização: cria OS com checklist e conclui a visita | 45,4 s |
| 2 | chromium | autenticação: senha errada mostra erro sem entrar | 1,7 s |
| 3 | chromium | autenticação: login demo leva ao dashboard | 2,6 s |
| 4 | chromium | fluxo crítico: cliente → orçamento → OS → entrega | 41,5 s |
| 5 | chromium | onboarding: ar-condicionado, catálogo e local | 15,0 s |
| 6 | mobile | climatização | 27,4 s |
| 7 | mobile | senha errada | 1,6 s |
| 8 | mobile | login demo | 2,5 s |
| 9 | mobile | fluxo crítico | 33,2 s |
| 10 | mobile | onboarding | 11,3 s |

**Fato:** a suíte cobre login (válido/inválido), onboarding de novo tenant, jornada cliente→orçamento→aprovação pública→OS→entrega e OS de climatização com checklist.  
**Limite:** só Chromium/Desktop Chrome e Pixel 7; não cobre Firefox/WebKit, Safari real, leitor de tela, carga, e-mail/WhatsApp reais nem build de produção.

**Efeito colateral:** a própria suíte cria dados no banco real a cada execução — ver §12.

---

## 5. Smoke de rotas

### 5.1 Rotas autenticadas — estado atual (02:15Z)

Todas as rotas abaixo foram abertas em 1440×900, 768×1024 e 390×844, com login real. **Todas responderam 200**; a coluna “Problemas” reflete o estado atual após as correções concorrentes.

| Rota | 1440 | 768 | 390 | H1 visível | Conteúdo | Problemas |
|---|---|---|---|---|---|---|
| `/` | 200 | 200 | 200 | Boa noite, Marcos | 1931 chars | — |
| `/clientes` | 200 | 200 | 200 | Clientes | 2157 chars | — |
| `/clientes/novo` | 200 | 200 | 200 | Novo cliente | 813 chars | — |
| `/clientes/cus_01` | 200 | 200 | 200 | Perfil do cliente | 1838 chars | — |
| `/clientes/cus_01/editar` | 200 | 200 | 200 | Editar Ana Beatriz Oliveira | 848 chars | — |
| `/orcamentos` | 200 | 200 | 200 | Orçamentos | 1291 chars | — |
| `/orcamentos/novo` | 200 | 200 | 200 | Novo orçamento | 1742 chars | — |
| `/orcamentos/qte_1005` | 200 | 200 | 200 | ORC-1005 | 1086 chars | — |
| `/ordens` | 200 | 200 | 200 | Ordens de serviço | 3251 chars | mojibake corrigido em 02:29Z (baseline: BUG-02) |
| `/ordens/nova` | 200 | 200 | 200 | Nova ordem de serviço | 1545 chars | — |
| `/ordens/os_2101` | 200 | 200 | 200 | Ordem de serviço #2101 | 2662 chars | — |
| `/agenda` | 200 | 200 | 200 | Agenda e rotas | 1835 chars | — |
| `/entregas` | 200 | 200 | 200 | Entregas | 668 chars | — |
| `/equipamentos` | 200 | 200 | 200 | Equipamentos | 1610 chars | — |
| `/equipamentos/novo` | 200 | 200 | 200 | Novo equipamento | 932 chars | — |
| `/equipamentos/eqp_01` | 200 | 200 | 200 | LG Dual Inverter 12.000 | 656 chars | — |
| `/equipamentos/eqp_01/editar` | 200 | 200 | 200 | Editar equipamento | 892 chars | — |
| `/contratos` | 200 | 200 | 200 | Contratos preventivos | 777 chars | — |
| `/contratos/novo` | 200 | 200 | 200 | Novo contrato preventivo | 1030 chars | — |
| `/contratos/ctr_01` | 200 | 200 | 200 | Contrato CT-0001 | 1115 chars | — |
| `/contratos/ctr_01/editar` | 200 | 200 | 200 | Editar contrato CT-0001 | 1120 chars | — |
| `/contratos/ctr_01/pmoc` | 200 | 200 | 200 | Contrato CT-0001 — PMOC | 951 chars | overflow 390 +6 px (impressão) |
| `/estoque` | 200 | 200 | 200 | Estoque e materiais | 1197 chars | tabela rola dentro do card (356/571 px) |
| `/financeiro` | 200 | 200 | 200 | Financeiro e materiais | 2113 chars | — |
| `/relatorios` | 200 | 200 | 200 | Relatórios | 933 chars | — |
| `/configuracoes` | 200 | 200 | 200 | Configurações | 2754 chars | — |
| `/assinatura` | 200 | 200 | 200 | Plano e assinatura | 1042 chars | — |
| `/ajuda` | 200 | 200 | 200 | Central de ajuda | 701 chars | — |
| `/orcamentos/qte_1005/pdf` | 200 | 200 | 200 | — (print) | 1168 chars | overflow 390 +25 px; sem `<main>`/`<h1>` |

**Conteúdo:** todas as rotas têm dados reais (tabelas, cards, formulários, vazios explícitos). Não encontrei tela “em branco” nem spinner infinito no estado atual. A rota de PDF é uma folha de impressão por design, sem H1.

### 5.2 Rotas públicas — contexto anônimo (1440×900)

| Rota | Status | H1 | Conteúdo | Observações |
|---|---|---|---|---|
| `/site` | 200 | “VOLTA A SER NOVO.” | 7518 chars | `LiquidLoader` de 1,7 s (cortina de abertura); após 2,5 s o hero aparece; 2 `<h1>` |
| `/entrar` | 200 | “Entre na sua conta” | 303 chars | 2 `<h1>` (pitch + formulário); formulário ok |
| `/cadastro` | 200 | “Crie sua conta” | 426 chars | 2 `<h1>`; consentimento LGPD presente |
| `/recuperar` | 200 | “Recupere seu acesso” | 268 chars | 2 `<h1>`; formulário ok |
| `/orcamento/1Sx38DkLwwmEP9cG0E3tEtfDxocUJfPf` | 200 | “ORC-1005” | 773 chars | link real do banco; cliente e itens corretos |
| `/design-system` | 200 | “Um sistema enxuto…” | 5980 chars | 2 `<h1>` (inclui preview “Bom dia, Marcos”) |
| `/rota-que-nao-existe-qa-veritas` | **404** | “Página não encontrada” | 188 chars | status correto; console registra o próprio 404 (esperado) |

**Títulos (`document.title`):** todas as rotas autenticadas seguem `<Rota> · Lavô` (ex.: “Clientes · Lavô”, “Ordem de serviço · Lavô”). Exceção: a 404 usa o título padrão “Lavô — Gestão de estofados e climatização”, sem “Página não encontrada” (P3, dentro do BUG-03).

### 5.3 IDs inexistentes / 404 dentro do app

| Rota | Status | H1 | `<main id="conteudo">` | Título |
|---|---|---|---|---|
| `/clientes/nao-existe-qa` | **200** | Página não encontrada | **2** | “Perfil do cliente · Lavô” |
| `/equipamentos/nao-existe-qa` | **200** | Página não encontrada | **2** | “Equipamento · Lavô” |
| `/ordens/nao-existe-qa` | **200** | Página não encontrada | **2** | “Ordem de serviço · Lavô” |
| `/contratos/nao-existe-qa` | **200** | Página não encontrada | **2** | “Contrato · Lavô” |
| `/orcamentos/nao-existe-qa` | **200** | Orçamento não encontrado | 1 | “Orçamento · Lavô” |
| `/orcamento/token-invalido-qa-veritas` | **200** | Link inválido ou expirado | 1 | (público) |

Isso é o **BUG-03**. O status 200 aparece porque a página já começou a streamar antes do `notFound()`; o `not-found.tsx` global também renderiza um `<main>` dentro do `AppShell`, que já tem outro.

---

## 6. Viewports

### 6.1 Estado atual (02:15Z)

- **1440×900:** todas as rotas sem overflow de documento; layout de 3 colunas e sidebar corretos.
- **768×1024:** todas as rotas sem overflow; sidebar vira drawer; bottom nav visível; menu abre com 15 links e fecha.
- **390×844:** todas as rotas de app sem overflow de página; menu mobile abre/fecha; bottom nav fixo; `main` tem `pb-28` para não ficar sob a nav.
- **Tabelas largas:** `/estoque` tem tabela de **571 px** dentro de wrapper de **356 px** com `overflow-x: auto`; `/relatorios` e `/configuracoes` têm tabelas semelhantes. Não há overflow de página, mas **não há indicador visual** de que a tabela rola na horizontal — o usuário pode não descobrir as colunas “Custo/Status”. É um P3 de UX, não um bug de layout.

### 6.2 Linha de base vs estado atual (mobile 390)

| Rota | Baseline | Atual | Evidência baseline |
|---|---:|---:|---|
| `/orcamentos/qte_1005` | **566 px (+176)** | 390 px | `shots-baseline/mobile-orcamento-detalhe.png` (566×1741) |
| `/estoque` | **589 px (+199)** | 390 px | `shots-baseline/mobile-estoque.png` (589×2424) |
| `/contratos/ctr_01/editar` | **436 px (+46)** | 390 px | `shots-baseline/flow/23-mobile-contrato-overflow.png` |
| `/contratos/novo` | **395 px (+5)** | 390 px | baseline `smoke-results-baseline.json` |
| `/contratos/ctr_01/pmoc` | 396 px (+6) | 396 px (+6) | `shots-baseline`/final |
| `/orcamentos/qte_1005/pdf` | 415 px (+25) | 415 px (+25) | final |

**Fato:** os overflows de página eram reais e foram capturados em duas execuções distintas (smoke e fluxo). **Inferência:** a causa era o grid implícito de uma coluna dimensionado pelo min-content do conteúdo (URL pública longa no orçamento; tabela no estoque; labels nowrap nos contratos). As correções `grid-cols-1` no working tree eliminaram o overflow de página; o re-teste em 390/360 não reproduziu. Se essas correções não forem commitadas, o defeito volta.

### 6.3 Páginas de impressão

`/contratos/ctr_01/pmoc` e `/orcamentos/qte_1005/pdf` continuam com overflow horizontal em 390 (+6 e +25 px). São folhas de impressão (layout `print`), mas podem ser abertas no navegador mobile; o PDF também não tem `<main>` nem `<h1>`. P3.

---

## 7. Fluxos críticos

### 7.1 Resultado

| Cenário | Resultado | Evidência |
|---|---|---|
| Login inválido (e-mail inexistente + senha errada) | **PASS** — alerta “E-mail ou senha incorretos…”; permanece em `/entrar` | `shots/flow/01-login-invalido.png` |
| Login válido com credenciais | **PASS** — dashboard “Boa noite, Marcos” | `shots/flow/02-login-valido.png` |
| Logout | **PASS** — cai em `/entrar`; `/clientes` redireciona para `/entrar` | `shots/flow/14-logout.png`; `final-state-checks.json` |
| Criar cliente | **PASS** — `QA Veritas 1797127016151`, URL `?criado=1`; persiste após reload | `shots/flow/04-cliente-criado.png`, `05-cliente-reload.png` |
| Criar orçamento | **PASS** — ORC-1014, status “Enviado”, link público gerado | `shots/flow/07-orcamento-criado.png`, `08-orcamento-reload.png` |
| Aprovar pelo link público (anônimo) | **PASS** — “Orçamento aprovado”; persiste após reload | `shots/flow/09-aprovacao-publica.png` |
| Converter orçamento em OS | **PASS** — OS-2133 aberta; item e cliente corretos | `shots/flow/10-os-criada.png` |
| Avançar etapas da OS | **PASS** — recebido → higienização → secagem → entrega; status “Pronta”; depois “Entregue” | `shots/flow/11-os-pronta.png`, `17-os-pronta.png`, `24-os-entregue.png` |
| Marcar pagamento | **PASS** — OS-2107 (Juliana Araújo, R$ 300, Pix) marcada como paga; persiste após reload | `shots/flow/18-pagamento-pago.png` |
| Busca global | **PASS** — `/api/search?q=QA Veritas` retorna cliente, orçamento e OS; resultado clicável | `16-busca-global.png`; `flow-complemento.json` |
| Persistência geral | **PASS** — cliente, orçamento, aprovação, OS e pagamento conferidos no banco | `verify-created.mjs`, `check-payment-gap.mjs` |

**Sobre 3 “FAIL” iniciais do harness:** o primeiro script de fluxo marcou falha em (a) busca global no painel, (b) botão “Avançar para Entrega” após secagem e (c) busca global de novo. **Não eram falhas de produto:** (a) e (c) o dashboard usa `Topbar compact` e não monta o `GlobalSearch` — a busca funciona em `/clientes` e nas demais rotas; (b) o teste clicou antes do refresh da etapa, e o botão existia quando aguardado corretamente. Reexecutei com espera explícita e busca a partir de `/clientes`: **PASS**. Isso está documentado para não inflar a lista de bugs.

### 7.2 Dados criados no fluxo manual

- Cliente: `QA Veritas 1797127016151` — `cus_92b89bb6-7d7a-4ac0-921e-f64e9c2f344a`, telefone `(71) 927016151`, e-mail `qa.veritas.1797127016151@exemplo.com.br`.
- Orçamento: **ORC-1014** — `qte_cc4fbd52-4e2f-490e-927a-ff5713235736`, total **R$ 180,00**, aprovado, token público `aEx-EddySdMl5HMEU7yloUTe6aIvibaR`.
- OS: **OS-2133** — `os_d87362bb-6003-4b5c-86b4-18e6ea1bd64b`, total R$ 180,00, **entregue** em 02:01:36Z, item na etapa `entrega`.
- Pagamento alterado (não criado): **OS-2107**, Juliana Araújo, R$ 300,00, Pix, `ddc41c96d60feaefe8ce143f3b17b776` — marcado **pago** em 01:58:08Z. É um pagamento semeado; a mudança é intencional e está declarada.

### 7.3 Dois perfis / duas organizações

- **Carla (Higieniza Mais)** não viu cliente, orçamento, OS nem contrato da Lavô Serviços: todos caíram em “não encontrado” e o nome “Ana Beatriz Oliveira” não apareceu. **PASS** de isolamento.
- **Rafael (técnico)** não vê Financeiro, Configurações, Assinatura nem Relatórios no menu; acesso direto por URL redireciona para `/` (dashboard). Estoque e Clientes são permitidos. **PASS** de permissão básica.
- O mesmo 404 de detalhe também ocorre no tenant B (status 200 e página “não encontrada”); não há vazamento de dados (BUG-03).

### 7.4 O que o fluxo revelou de negativo

A OS-2133, entregue com total de **R$ 180,00**, **não gerou nenhum registro em `payments`** e não aparece em `/financeiro` (busca “QA Veritas” → 0 linhas). O botão “Marcar como pago” só existe para pagamentos já existentes. Detalhes no **BUG-01**.

---

## 8. Bugs priorizados

> **Nota:** o **BUG-02** (encoding) foi corrigido no working tree em 02:28–02:29Z; permanece listado abaixo apenas para rastreabilidade. Os demais seguem abertos no snapshot de 02:30Z.

### BUG-01 — OS nova entregue não gera cobrança e não há UI para lançar pagamento

**Severidade:** alta · **Prioridade:** P1 · **Frequência:** sempre (1/1 no fluxo)  
**Ambiente:** local 3100, tenant Lavô Serviços, owner Marcos, Chromium 1440; banco Supabase.

**Passos:**
1. Login com `marcos@lavo.com.br`.
2. Criar cliente, criar orçamento, aprovar pelo link público e abrir a OS gerada (OS-2133).
3. Avançar até “Pronta” e clicar “Registrar entrega”.
4. Abrir `/financeiro` e buscar “QA Veritas”.
5. Consultar `lavo_state/main` e filtrar `payments` por `workOrderId = os_d87362bb-6003-4b5c-86b4-18e6ea1bd64b`.

**Esperado:** ao entregar uma OS com valor, existir um recebível pendente (ou uma ação “Lançar pagamento” na OS/financeiro) e a linha aparecer em Contas a receber.  
**Obtido:** `payments` do pedido = `[]`; financeiro não mostra a OS; a OS fica “Sem pagamento” (quando aplicável) e não há botão para criar cobrança. `createPaymentAction` existe em `server/actions/finance.ts:83`, mas **não é referenciado** por nenhum componente/rota.

**Evidência:** `check-payment-gap.mjs` (saída: `payments for test order: 0 []`; `order: entregue totalCents 18000`); `shots/flow/33-financeiro-sem-cobranca.png`; busca de `createPaymentAction` em `app/` e `components/` retorna zero.  
**Impacto:** o financeiro não fatura OS criadas pelo fluxo normal; “marcar pagamento” só funciona em dados semeados. Métricas de “a receber” e margem ficam incompletas.  
**Suspeita:** funcionalidade incompleta — a action foi criada, mas a UI não foi ligada. Se o lançamento de cobrança é feito fora do app, reclassificar para P2 e documentar o processo.

### BUG-02 — (corrigido durante a auditoria) Mojibake em textos visíveis e em mensagens de erro

**Status:** **corrigido no working tree em 02:28–02:29Z**, não commitado. Mantido aqui apenas para rastreabilidade; detalhes na §9. O ID BUG-02 fica reservado para o achado original de encoding.

### BUG-03 — 404 de detalhe: HTTP 200, dois `<main id="conteudo">` e título antigo

**Severidade:** média · **Prioridade:** P2 · **Frequência:** sempre  
**Ambiente:** rotas autenticadas de detalhe; reproduzível também no tenant B.

**Passos:**
1. Login como Marcos.
2. Abrir `/clientes/nao-existe-qa`, `/equipamentos/nao-existe-qa`, `/ordens/nao-existe-qa` ou `/contratos/nao-existe-qa`.
3. Observar: status **200**, H1 “Página não encontrada”, `document.title` ainda “Perfil do cliente/Equipamento/Ordem/Contrato · Lavô”.
4. No console: `document.querySelectorAll('main#conteudo').length` → **2**.
5. Abrir `/orcamento/token-invalido-qa-veritas`: status 200 com “Link inválido ou expirado”.

**Esperado:** 404 (ou 410), um único `<main>`, título “Página não encontrada”; token inválido também 404/410.  
**Obtido:** soft 404 200; `not-found.tsx` global renderiza um `<main>` dentro do `AppShell`, que já tem `<main id="conteudo">`; o skip link `#conteudo` aponta para o main do shell, não para o conteúdo 404.  
**Evidência:** `invalid-ids-final.mjs`; `shots/30-ordem-inexistente.png`; `shots/29-invalido-equipamentos.png`; `mains` (2) no `final-state-checks.json`.  
**Impacto:** leitores de tela encontram dois landmarks e ID duplicado; SEO/monitoramento não detectam registro inexistente; links antigos parecem “OK” para crawlers.  
**Suspeita:** `notFound()` chamado depois de o stream RSC começar + `app/not-found.tsx` sem variante para o grupo `(app)`.

### BUG-04 — E2E grava no banco real e polui o demo

**Severidade:** média · **Prioridade:** P2 (processo/confiabilidade) · **Frequência:** toda execução  
**Ambiente:** `LAVO_DB_PROVIDER=postgres` no `.env.local`; mesmo Supabase do app local/demo.

**Passos:**
1. Rodar a suíte E2E.
2. Consultar `lavo_state/main`: surgem 2 tenants “Clima QA”, 2 usuários “QA Onboarding”, 4 clientes “Ana QA/Cliente Clima”, 2 orçamentos (ORC-1012/1013), 4 OS (2129–2132), 16 itens de catálogo e 2 assinaturas por execução.
3. Abrir o dashboard: “Ana QA mobile/chromium” aparece em “Últimas ordens de serviço”.

**Esperado:** suíte isolada (banco/tenant de teste, seed determinístico, cleanup).  
**Obtido:** dados acumulados no demo; snapshot final com **11 tenants (9 “Clima QA”), 15 usuários, 22 clientes, 14 orçamentos, 34 OS, 69 logs**. O `docs/auditoria/BANCO-DADOS.md` (Base) corrobora que o mesmo banco é usado por app/E2E/demo.  
**Evidência:** `db-snapshot.json`, `counts-after.mjs`, `latest-created.mjs`, `shots/desktop-painel.png` (linhas “Ana QA…”), `e2e-run.log`.  
**Impacto:** métricas e listas do demo ficam irreais; testes não são determinísticos; se o demo publicado usa o mesmo banco, visitantes veem dados de QA.  
**Suspeita:** falta de um banco/tenant de teste e de cleanup; os testes usam o demo como fixture.

### BUG-05 — `/ordens/[id]` inexistente pode demorar 30–63 s (intermitente)

**Severidade:** média · **Prioridade:** P2 (a confirmar em produção) · **Frequência:** 2 requisições na janela; não reproduzido em 16 cargas posteriores  
**Ambiente:** dev server 3100; pode estar ligado à recompilação/HMR e às edições concorrentes.

**Passos:**
1. Login; abrir `/ordens/nao-existe-qa` em uma sessão recém-compilada.
2. Medir o tempo até a página de 404.

**Esperado:** 404 imediato (<1 s).  
**Obtido:** log registra `GET /ordens/nao-existe-qa 200 in 30.1s` e `in 63s`; depois, cargas subsequentes em 0,4–2,1 s. Em uma tentativa, o browser registrou `pageerror: missing ) after argument list` (provável artefato do overlay/HMR durante edição concorrente).  
**Evidência:** `.data/qa/server-errors.txt`; `shots/29-invalido-ordens-fail.png`; `invalid-ids3.mjs`.  
**Impacto:** link antigo pode parecer travado; se confirmar em build de produção, sobe para P1.  
**Suspeita:** `notFound()` dentro de boundary streamed + recompilação dev; validar com `next build && next start` (não executado).

### BUG-06 — Páginas de impressão com overflow e sem landmarks

**Severidade:** baixa · **Prioridade:** P3 · **Frequência:** sempre em 390  
**Passos:** abrir `/contratos/ctr_01/pmoc` e `/orcamentos/qte_1005/pdf` em 390×844.  
**Esperado:** caber na largura ou ter scroll horizontal explícito; `<main>`/`<h1>` para leitor de tela.  
**Obtido:** `scrollWidth` 396 (+6) e 415 (+25); PDF sem `<main>` e sem `<h1>` (layout `(print)`).  
**Evidência:** `smoke-results.json`; screenshots em `shots/`.  
**Impacto:** baixo; são folhas de impressão, mas podem ser abertas no celular e lidas por leitor de tela.

### BUG-07 — Painel sem busca global

**Severidade:** baixa · **Prioridade:** P3 · **Frequência:** sempre  
**Passos:** no dashboard `/`, pressionar `Ctrl+K` ou `/`; tentar clicar na busca.  
**Esperado:** abrir a busca global em qualquer rota.  
**Obtido:** o `Topbar` recebe `compact={isDashboard}` e não monta `GlobalSearch`; o atalho não faz nada. Em `/clientes` e demais rotas, funciona.  
**Evidência:** `flow-results.json` (falha do primeiro harness); `final-state-checks.json` (busca a partir de `/clientes` PASS).  
**Impacto:** atrito para quem chega no dashboard e quer buscar; não é bloqueio.

### BUG-08 — Múltiplos `<h1>` em páginas públicas

**Severidade:** baixa · **Prioridade:** P3 · **Frequência:** sempre  
**Rotas:** `/site`, `/entrar`, `/cadastro`, `/recuperar`, `/design-system` — 2 `<h1>` cada; nas rotas do app, 1.  
**Impacto:** hierarquia de cabeçalhos inconsistente para leitores de tela/SEO; o pitch do layout e o título do formulário competem.  
**Evidência:** `smoke-results.json` (`h1s`), `a11y-probe-final.log`.

### BUG-09 — Avisos de LCP em imagens de demonstração

**Severidade:** baixa · **Prioridade:** P3 · **Frequência:** sempre em dev  
**Passos:** abrir `/entregas` e `/ordens/os_2101`; ver o console do Next.  
**Obtido:** `Image with src "/demo/rota-salvador.jpg" ... LCP` e `/demo/depois-sofa.jpg ... LCP`; 28 avisos no log.  
**Impacto:** pode piorar LCP em produção; não é possível afirmar sem build de produção/medição real. Adicionar `priority`/`loading="eager"` somente se a imagem estiver acima da dobra.

---

## 9. Correções que entraram durante a auditoria

Estes achados foram **reais na linha de base**, mas o working tree foi corrigido por outro processo antes do fim da auditoria. Não são bugs abertos no estado atual; ficam registrados como **regressão a evitar** e porque as correções **não estão commitadas**.

| Achado baseline | Evidência baseline | Correção observada | Estado atual |
|---|---|---|---|
| `/orcamentos/qte_1005` a 390: 566 px (+176) | `shots-baseline/mobile-orcamento-detalhe.png` (566×1741) | `grid-cols-1` em `app/(app)/orcamentos/[id]/page.tsx` (02:09Z) | 390 px, sem overflow; link público truncado |
| `/estoque` a 390: 589 px (+199) | `shots-baseline/mobile-estoque.png` (589×2424) | `grid-cols-1` em `app/(app)/estoque/page.tsx` (02:06Z) | 390 px; tabela rola dentro do card |
| `/contratos/[id]/editar` a 390: 436 px (+46) | `shots-baseline/flow/23-mobile-contrato-overflow.png` | `grid-cols-1` em `contract-form.tsx` (02:06Z) | 390 px; labels truncam com “…” |
| `/contratos/novo` a 390: 395 px (+5) | `smoke-results-baseline.json` | idem | 390 px |
| Encoding: `ResponsÃ¡vel`, `AÃ§Ãµes`, `LavÃ´` e 129 strings de erro | `shots-baseline/flow/19-os-tabela-encoding.png`; `shots-baseline/flow/20-404-encoding.png`; `mojibake-scan.txt` | `logo.tsx`, `order-table.tsx`, `server/actions/orders.ts` corrigidos (02:28–02:29Z) | headers “Responsável/Ações” e wordmark “Lavô” confirmados em 02:30Z |
| Logout: `signOutAction is not defined` no overlay | `shots-baseline/baseline-runtime-error-signout.png` | `SignOutButton` + `sessionVersion` (02:14Z) | logout PASS em `final-state.mjs` |
| Alertas de financeiro para roles sem permissão | diff de `app/(app)/layout.tsx` | filtro `canFinance` | não testei alertas; mudança coerente |

**Risco:** essas correções estão no working tree, **sem commit**. Se forem descartadas, os overflows, o encoding e o problema de logout voltam. Recomendo commit com testes de regressão de viewport (390/360), um teste de logout no dropdown e uma verificação de encoding no CI.

---

## 10. Console do servidor (`D:\Lavô\.data\dev-3100.log`)

**Contagens no fim da janela:** 8 `Suspense boundary`, 3 `Aborted, errored or already flushed`, 8 `destination stream errored`, 6 `Invalid Server Actions`, 3 `POST /entrar 500`, 28 avisos de LCP. **Nenhum `GET` 500** nos fluxos.

- **Os 3 `POST /entrar 500`** vêm de requisições com `origin: evil.example` e `x-forwarded-host: localhost:3100` — o Next bloqueia Server Actions cross-origin. É comportamento de segurança (provavelmente de teste de outro agente), **não** dos meus logins; meus `POST /entrar` retornaram 200/303.
- **`Suspense`/`Aborted`/`destination stream`:** intermitentes. Coincidem com a janela em que arquivos estavam sendo editados (incluindo um erro de compilação `Expected ',', got '{'` em `app/(app)/orcamentos/[id]/page.tsx:403` e o `signOutAction is not defined`). O smoke final (02:15) **não** registrou `pageerror` em nenhuma rota. **Inferência:** artefatos de HMR/stream abortado durante edição concorrente; monitorar em produção.
- **`GET /ordens/nao-existe-qa 200 in 30.1s` e `63s`:** ver BUG-05; cargas posteriores em 0,4–2,1 s.
- **LCP:** avisos de `/demo/rota-salvador.jpg` (`/entregas`) e `/demo/depois-sofa.jpg` (OS). Aviso de dev, não medição de produção.
- **404 esperados:** `/rota-que-nao-existe-qa-veritas` e `/privacidade`, `/termos` (estes dois de outro agente). Não são falhas.

---

## 11. Acessibilidade e performance (checagem básica)

**A11y (fato):**
- `lang="pt-BR"` em todas as rotas; skip link “Pular para o conteúdo” é o primeiro foco (Tab) no dashboard.
- Um `<main>` nas telas do app; controles com label/`aria-label`; imagens com `alt` (ou `alt=""` decorativo) nas rotas verificadas.
- Problemas: **dois `<main id="conteudo">`** nos 404 de detalhe (BUG-03); 2 `<h1>` em páginas públicas; PDF/PMOC sem `<main>`/`<h1>`; tabela de estoque com scroll horizontal sem indicador visual.
- Não rodei axe (não instalado) nem leitor de tela real; a checagem é heurística + DOM.

**Performance (fato/limite):**
- Não medi Core Web Vitals em produção. Em dev, páginas levam ~0,9–3 s para carregar; não é número de produção.
- Avisos de LCP nas imagens `/demo/*` (28 no log). Ver BUG-09.
- Suíte E2E não mede performance; k6 não foi executado.

---

## 12. Dados de teste criados/alterados

### 12.1 Criados por mim (fluxo manual)

| Entidade | Identificador | Detalhes |
|---|---|---|
| Cliente | `cus_92b89bb6-7d7a-4ac0-921e-f64e9c2f344a` | `QA Veritas 1797127016151`, `(71) 927016151`, `qa.veritas.1797127016151@exemplo.com.br` |
| Orçamento | `qte_cc4fbd52-4e2f-490e-927a-ff5713235736` | **ORC-1014**, R$ 180,00, aprovado, token `aEx-EddySdMl5HMEU7yloUTe6aIvibaR` |
| OS | `os_d87362bb-6003-4b5c-86b4-18e6ea1bd64b` | **OS-2133**, R$ 180,00, entregue, item `entrega` |
| Pagamento | `ddc41c96d60feaefe8ce143f3b17b776` | **OS-2107 / Juliana Araújo**, R$ 300,00, Pix — **marcado como pago** (dado semeado, não criado) |

### 12.2 Criados pela execução da suíte E2E

- 2 tenants “Clima QA” (`tnt_8562b069-2875-4740-81ac-5e165e1d328b`, `tnt_731ce09a-85fe-4f76-b9d6-327669b11324`) e 2 usuários `QA Onboarding`.
- 4 clientes: `Ana QA chromium 1797125924188`, `Ana QA mobile 1797126012704`, `Cliente Clima 1797125965728`, `Cliente Clima 1797126045879`.
- 2 orçamentos (ORC-1012, ORC-1013) e 4 OS (OS-2129–2132), além de 16 itens de catálogo e 2 assinaturas.

### 12.3 Estado do banco (snapshot 02:21Z)

`tenants=11` (9 “Clima QA”), `users=15`, `customers=22`, `quotes=14`, `workOrders=34`, `payments=22`, `auditLogs=69`, `catalog=84`, `subscriptions=11`, `sites=19`.

**Fato:** há também dados de outros agentes (tenant B: `cus_b01`, `cus_b02`, `os_b01`, `eqp_b01`) no mesmo banco; não os contabilizo como meus. O banco é compartilhado.

**Limpeza:** não executei nenhuma exclusão. Se o dono autorizar, os dados de QA podem ser removidos por ID ou a base pode ser resemeada (`npm run db:seed`, ação destrutiva que exige aprovação). O pagamento da OS-2107 permanece pago.

---

## 13. Cobertura não realizada / risco residual

- **Não testado:** Firefox/WebKit/Safari real; leitor de tela (NVDA/VoiceOver); zoom 200%/400%; alto contraste; teclado em todos os fluxos; axe automatizado; carga/k6; concorrência de dois usuários na mesma OS; envio real de WhatsApp/e-mail; gateway de pagamento; upload real de fotos; impressão física/PDF; build de produção (`next build && next start`); RLS/consultas SQL (Base cobriu); deploy/rollback (Piloto).
- **Alvo móvel:** o código mudou durante a auditoria; os números valem para o snapshot de 02:21Z. Se novas edições ocorrerem, revalidar.
- **Dev vs produção:** os avisos de Suspense/LCP e os tempos de 30–63 s são de `next dev`; não é possível afirmar impacto em produção sem build.
- **Banco compartilhado:** os resultados de conteúdo e contagens podem mudar a cada execução de E2E/outros agentes.

---

## 14. Comandos de reprodução

### 14.1 E2E (sem iniciar outro servidor)

```powershell
cd D:\Lavô
$env:PLAYWRIGHT_BASE_URL="http://localhost:3100"
npx playwright test --config=.data/qa/playwright.qa.config.ts
```

**Não use** o comando sem `--config` enquanto o servidor da 3001 não estiver no ar: o `webServer` do config padrão tentaria subir outro `next dev` na 3001 usando o mesmo `.next`.

### 14.2 Smoke e verificações

```powershell
cd D:\Lavô
node .data/qa/smoke.mjs
node .data/qa/final-state.mjs
node .data/qa/a11y-probe.mjs
```

### 14.3 Banco (somente leitura)

```powershell
node --env-file=.env.local .data/qa/db-inspect.mjs
node --env-file=.env.local .data/qa/check-payment-gap.mjs
node --env-file=.env.local .data/qa/counts-after.mjs
```

### 14.4 Reproduzir os bugs abertos

- **P1 financeiro:** login; criar cliente/orçamento; aprovar pelo link público; abrir OS; avançar até Pronta; “Registrar entrega”; `/financeiro` buscar “QA Veritas” → 0 linhas; `node --env-file=.env.local .data/qa/check-payment-gap.mjs` → `payments for test order: 0 []`.
- **P2 encoding (histórico, corrigido em 02:28–02:29Z):** abrir `/ordens` e olhar os headers; abrir `/rota-que-nao-existe-qa-veritas` e olhar o wordmark; no estado atual devem mostrar “Responsável/Ações” e “Lavô” (ver `encoding-current.txt`). Para a evidência baseline, ver `shots-baseline/flow/19-...` e `20-...`.
- **P2 404:** abrir `/clientes/nao-existe-qa` (e equipamentos/ordens/contratos) e rodar no console `document.querySelectorAll('main#conteudo').length` → 2; conferir status 200 na aba Network.
- **P2 poluição:** rodar a suíte E2E uma vez e comparar `counts-after.mjs`; abrir o dashboard e ver “Ana QA…”.
- **P2 30–63 s:** abrir `/ordens/nao-existe-qa` em sessão fria e medir; comparar com cargas seguintes.

### 14.5 Log do servidor

```powershell
Get-Content D:\Lavô\.data\dev-3100.log -Tail 200
Select-String -Path D:\Lavô\.data\dev-3100.log -Pattern "Suspense|Aborted|destination stream|Invalid Server Actions| 500 |LCP"
```

---

## 15. Evidências

**Relatórios e dados**

- `.data/qa/e2e-run.log` — saída da suíte (10/10, 3,1 min).
- `.data/qa/playwright-report/index.html` — relatório HTML.
- `.data/qa/smoke-results.json` — smoke final (110 visitas).
- `.data/qa/smoke-results-baseline.json` — smoke baseline com overflows.
- `.data/qa/flow-results.json` / `flow-complemento.json` / `final-state-checks.json` — fluxos e verificações.
- `.data/qa/db-snapshot.json`, `counts-after.mjs` — contagens e IDs.
- `.data/qa/server-errors.txt` — recorte do log do servidor.
- `.data/qa/mojibake-scan.txt` — 153 ocorrências em 3 arquivos (varredura baseline; após a correção, restam apenas os exemplos deste relatório).
- `.data/qa/encoding-current.txt` — rechecagem pós-correção: “Responsável”, “Ações”, “Lavô”.
- `.data/qa/rota-tabela-final.md` / `rota-tabela-baseline.md` — tabelas de rotas.
- `.data/qa/git-status.txt`, `git-diff.patch` — alterações concorrentes (não feitas por mim).

**Screenshots principais**

| Tela | Arquivo |
|---|---|
| Painel desktop (atual) | `.data/qa/shots/desktop-painel.png` |
| Painel mobile (atual) | `.data/qa/shots/mobile-painel.png` |
| Menu mobile aberto | `.data/qa/shots/mobile-menu-aberto.png` |
| Orçamento mobile baseline (566 px) | `.data/qa/shots-baseline/mobile-orcamento-detalhe.png` |
| Orçamento mobile atual (390 px) | `.data/qa/shots/mobile-orcamento-detalhe.png` |
| Estoque mobile baseline (589 px) | `.data/qa/shots-baseline/mobile-estoque.png` |
| Estoque mobile atual | `.data/qa/shots/mobile-estoque.png` |
| Contrato mobile baseline (cortado) | `.data/qa/shots-baseline/flow/23-mobile-contrato-overflow.png` |
| Contrato mobile atual (truncado) | `.data/qa/shots/35-contrato-final.png` |
| Lista de OS com mojibake (baseline) | `.data/qa/shots/flow/19-os-tabela-encoding.png` |
| 404 com “LavÃ´” (baseline) | `.data/qa/shots/flow/20-404-encoding.png` |
| 404 de OS dentro do app | `.data/qa/shots/30-ordem-inexistente.png` |
| 404 de equipamento dentro do app | `.data/qa/shots/29-invalido-equipamentos.png` |
| Pagamento marcado como pago | `.data/qa/shots/flow/18-pagamento-pago.png` |
| Financeiro sem cobrança da OS de teste | `.data/qa/shots/flow/33-financeiro-sem-cobranca.png` |
| OS entregue | `.data/qa/shots/flow/24-os-entregue.png` |
| Aprovação pública | `.data/qa/shots/flow/09-aprovacao-publica.png` |
| Busca global | `.data/qa/shots/16-busca-global.png` |
| Site após o loader | `.data/qa/shots/26-site-apos-loader.png` |
| Runtime error de logout (baseline, edição concorrente) | `.data/qa/shots-baseline/baseline-runtime-error-signout.png` |

---

## 16. Arquivos criados

**Documento**

- `docs/auditoria/QA-COMPLETO.md` (este relatório).

**Configuração e harness**

- `.data/qa/playwright.qa.config.ts`
- `.data/qa/smoke.mjs`, `flow.mjs`, `flow-complemento.mjs`, `final-state.mjs`, `a11y-probe.mjs`
- `.data/qa/db-inspect.mjs`, `scan-mojibake.mjs`, `make-table.mjs`, `summarize.mjs`, `summarize-v2.mjs`, `extract-server-errors.mjs`
- `.data/qa/invalid-ids.mjs`, `invalid-ids2.mjs`, `invalid-ids3.mjs`, `invalid-ids-final.mjs`, `invalid-token.mjs`
- `.data/qa/order-404-repro.mjs`, `overflow-probe.mjs`, `overflow-why.mjs`, `overflow-repeat.mjs`, `overflow-now.mjs`, `height-probe.mjs`, `mobile360.mjs`, `viewport-compare.mjs`, `minw-probe.mjs`
- `.data/qa/quote-probe.mjs`, `quote-probe2.mjs`, `site-probe.mjs`, `anon-probe.mjs`, `tenant-isolation.mjs`, `role-probe.mjs`, `contracts-repro.mjs`
- `.data/qa/os-error-probe.mjs`, `os-buttons-probe.mjs`, `agenda-links.mjs`, `payment-gap-shots.mjs`, `pending-payments.mjs`, `deliver-probe.mjs`, `deliver-inspect.mjs`, `check-created.mjs`, `verify-created.mjs`, `check-payment-gap.mjs`, `counts-after.mjs`, `latest-created.mjs`, `final-mobile-shots.mjs`, `encoding-current.mjs`, `mtimes.mjs`, `mtimes2.mjs`
- `.data/qa/playwright-report/`, `.data/qa/test-results/`

**Resultados e logs**

- `.data/qa/e2e-run.log`, `smoke-run.log`, `smoke-run-v2.log`, `smoke-run-final.log`, `flow-run.log`, `flow-complemento.log`, `final-state.log`, `a11y-probe.log`, `a11y-probe-final.log`, `invalid-ids.log`
- `.data/qa/smoke-results.json`, `smoke-results-baseline.json`, `smoke-summary.txt`, `smoke-summary-v2.txt`, `console-errors.json`
- `.data/qa/flow-results.json`, `flow-results-baseline.json`, `flow-complemento.json`, `flow-complemento-baseline.json`, `final-state-checks.json`
- `.data/qa/db-snapshot.json`, `server-errors.txt`, `mojibake-scan.txt`, `overflow-probe.log`, `payment-gap-evidence.txt`, `created-data-evidence.txt`, `invalid-ids-final.log`, `encoding-current.txt`
- `.data/qa/rota-tabela.md`, `rota-tabela.txt`, `rota-tabela-baseline.md`, `rota-tabela-final.md`
- `.data/qa/git-status.txt`, `git-diff.patch`

**Capturas**

- `.data/qa/shots/` — estado atual (desktop, tablet, mobile, fluxo, menu, 404, encodings, site).
- `.data/qa/shots-baseline/` — linha de base, incluindo `mobile-orcamento-detalhe.png` (566×1741), `mobile-estoque.png` (589×2424) e `flow/23-mobile-contrato-overflow.png`.

---

## 17. Parecer e gate

| Critério de gate | Resultado |
|---|---|
| Suíte crítica verde | **Sim** — 10/10 |
| Nenhum bug crítico/alto aberto | **Não** — P1 financeiro aberto |
| Critérios de aceite rastreados | **Parcial** — fluxos principais cobertos; financeiro de OS nova não atende |
| A11y sem crítico | **Parcial** — 404 com `<main>` duplicado; 2 `<h1>`; print sem landmarks |
| Performance no orçamento | **Não medido em produção**; só avisos de LCP em dev |
| Dois tenants isolados | **Sim** — sem vazamento nos testes |
| Rollback/smoke pós-deploy | **Não avaliado** (fora do escopo; Piloto) |
| Evidência anexada | **Sim** — ver §15 |

**Decisão:** **demonstração local aprovada com ressalvas; go-live bloqueado** até:
1. P1 financeiro resolvido (criar recebível ao entregar OS ou expor “Lançar pagamento”).
2. P2 de 404 tratado (status 404 real, `<main>` único, título correto) e suíte E2E isolada do banco de demonstração (ou cleanup automático).

**Risco residual:** as correções de overflow/logout/encoding estão **uncommitted**; o banco é compartilhado e continua recebendo dados de QA de outros agentes; os resultados valem para o snapshot de **02:30Z**. Se o dono quiser, posso repetir o smoke após um `next build` de produção e um commit das correções — mas isso exige autorização e não foi feito aqui.
