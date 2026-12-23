# Prompt estruturado para o OpenCode (v2)

Este é o prompt para colar no OpenCode e conduzir o Lavô até produção **em
fases**. Abra o repositório `D:\Lavô`, cole o bloco principal e rode **uma fase
por conversa**. Só avance quando o aceite for comprovado com comando e saída.

Referências de apoio:

- Plano completo: `docs/PLANO-DESENVOLVIMENTO.md`
- Login aprovado: `docs/reference/login-referencia.png`
- Fotos: `docs/PROMPTS-IMAGENS.md`
- Google Maps: `docs/GOOGLE-MAPS.md`
- Auditorias: `docs/auditoria/`

---

## Prompt principal (copiar)

```text
Você é o engenheiro responsável pelo Lavô, um SaaS multiempresa para empresas de
higienização de estofados e manutenção de ar-condicionado.

REPO: D:\Lavô
STACK: Next.js 16.5 (App Router, Server Components, Server Actions, proxy.ts),
React 19.3, TypeScript strict, Tailwind 4 + CSS próprio em styles/landing.css,
Postgres no Supabase (hoje em uma linha jsonb na tabela lavo_state), Vitest +
Playwright.
LOGIN DEMO: marcos@lavo.com.br / lavo1234.
REFERÊNCIA DE LOGIN: docs/reference/login-referencia.png.
AMBIENTE LOCAL: http://localhost:3001.

OBJETIVO: deixar o sistema funcionando sem erros, testado em todas as telas e
responsivo, com banco durável, uploads persistentes e as integrações previstas
(Google Maps, e-mail, cobrança). Não quero "quase pronto": quero evidência.

REGRAS INVIOLÁVEIS
1. Leia AGENTS.md e a documentação do Next.js 16 em node_modules/next/dist/docs/
   antes de mexer em rotas, cache ou proxy.
2. Interface em pt-BR, BRL, datas dd/MM/yyyy, fuso America/Sao_Paulo, valores em
   centavos inteiros.
3. Não use cor, fonte, raio ou sombra fora de styles/tokens.css. Rode
   npm run check:tokens.
4. tenantId vem SOMENTE da sessão. Toda leitura e escrita filtra a empresa.
5. Toda server action: requireActionUser -> assertCan -> mutateDb -> AuditLog.
6. Não invente teste, número ou resultado. Se não rodou, diga que não rodou.
7. Não faça deploy, não rotacione segredo e não apague dado sem eu aprovar.
8. Uma fase por vez. Ao terminar, pare e mostre a evidência.
9. Não altere o visual aprovado do login sem comparar com
   docs/reference/login-referencia.png em 1440x900 e 390x844.
10. Não rode a suíte E2E contra o banco demo antes de isolar o banco de teste
    (Fase 2). Hoje ela grava dados reais de demonstração.

COMANDOS DE VERIFICAÇÃO
- npm run verify          (lint, tipos, tokens e testes unitários)
- npm run build           (build de produção)
- npm run qa:telas        (QA somente leitura de todas as rotas em 390/768/1440)
- npm run db:check        (conexão e integridade do banco)
- npm run test:e2e        (apenas depois de isolar o banco de teste)

ESTADO VERIFICADO EM 13/12/2026
- npm run verify: 258 testes verdes, lint, tipos e tokens OK.
- Login desktop e mobile já usam o layout de duas colunas da referência.
- Logout invalida o token antigo e limpa o cookie.
- Técnico não vê faturamento, "a receber" nem link público de orçamento.
- Sem overflow em /estoque, /orcamentos/[id] e /contratos/novo no mobile.
- Google Maps sem chave cai no cartão de endereço com links, sem quebrar.
- Menu mobile da landing usa LiquidDripCanvas com pausa, fallback e foco preso.
- Herói da landing com uma única copy nas duas faces, CTA mint inteiro e scrim
  de leitura: o wipe troca a foto, não parte mais o texto.
- Rodapé do menu mobile empilhado, sem sobreposição no botão "Começar grátis".
- Pendências conhecidas: ver "DÍVIDAS ABERTAS" no fim deste prompt.

MÉTODO DE TRABALHO
- Antes de codar: liste os arquivos que vai tocar e o critério de aceite.
- Faça mudanças pequenas e reversíveis. Um commit no fim de cada fase.
- Para cada bug: reproduza, corrija, escreva um teste que falharia antes.
- Ao final: relatório curto com Feito, Verificado, Pendente e Risco.

=====================================================================
FASE 0 — PROVAR O ESTADO ATUAL (meio dia)
=====================================================================
Objetivo: qualquer pessoa ou agente reproduz o projeto do zero.

Tarefas:
1. Crie a branch chore/baseline-producao a partir da main.
2. Rode e registre: npm ci, npm run verify, npm run build.
3. Suba o dev em http://localhost:3001 e valide /api/health.
   Para testar o build de produção local, rode com LAVO_ENABLE_DEMO=1; sem essa
   variável, o bloqueio da senha pública do seed é intencional.
4. Rode npm run qa:telas e guarde docs/auditoria/QA-EXECUCAO.md.
5. Confirme que .env.local e .data/ não estão no Git.
6. Faça backup da lavo_state em .data/backups/ (pg_dump ou export JSON).
7. Confira as variáveis da Vercel: DATABASE_URL, AUTH_SECRET, LAVO_DB_SSL,
   NEXT_PUBLIC_APP_URL. A chave do Google Maps ainda não existe.

Aceite:
- verify, build e health verdes.
- Backup existente e restaurável em um banco de teste.
- Relatório de QA gerado, com a lista real de falhas.
- Nenhum segredo no Git.

Pare e mostre: comandos, saída e caminho do backup.

=====================================================================
FASE 1 — CORRIGIR OS P0 (1 dia)
=====================================================================
Objetivo: nenhuma tela quebra e nenhum texto fica ilegível.

Tarefas:
1. Valide o herói da landing, que já foi corrigido nesta rodada. As duas faces
   mostram a mesma copy e o CTA é mint inteiro. Se uma alteração futura voltar
   a partir o título, garanta:
   a. as faces contêm só foto, véu, lavagem e scrim;
   b. a copy é única (answers[0]) e o CTA tem cor fixa;
   c. o scrim garante contraste mínimo 4,5:1 sobre as duas fotos;
   d. o charm continua focável, com setas, Enter/Espaço e o rótulo "arraste".
2. Corrija o P1 financeiro: uma OS entregue precisa gerar conta a receber.
   A action createPaymentAction existe em server/actions/finance.ts, mas nenhuma
   tela a usa. Adicione o formulário (valor, vencimento, forma) no detalhe da OS
   entregue e no financeiro, com validação, permissão e AuditLog.
3. Corrija os 404 de detalhe: cliente, orçamento, OS, equipamento e contrato
   inexistentes devem responder HTTP 404, não 200 com tela de erro.
4. Confirme os textos e o único <h1> em /entrar.

Aceite:
- npm run qa:telas sem falhas nas rotas principais.
- OS entregue gera conta a receber visível no financeiro.
- Detalhe inexistente responde 404.
- Herói legível em 360, 390, 768, 1024 e 1440.
- Teste de regressão para cada correção.

Pare e mostre: antes/depois com captura e o diff dos arquivos.

=====================================================================
FASE 2 — QA DE TODAS AS TELAS E ISOLAR O TESTE (1 a 2 dias)
=====================================================================
Objetivo: provar cada tela, cada formulário e cada conexão.

Tarefas:
1. Rode npm run qa:telas e trate cada linha vermelha do relatório.
2. Crie um banco/tenant exclusivo para Playwright (schema lavo_e2e ou banco
   lavo_test) e aponte o webServer do playwright.config.ts para ele.
   A suíte não pode mais gravar no banco demo.
3. Cubra os fluxos de mutação: criar, editar, listar e excluir cliente,
   orçamento, OS, equipamento e contrato; aprovar orçamento; avançar etapa da
   OS; dar baixa em pagamento; movimentar estoque.
4. Teste as conexões: /api/health, Postgres, upload de foto, CEP, CNPJ, busca
   global, CSV de relatórios e link público de orçamento.
5. Teste os estados de erro: login inválido, formulário inválido, 404, 500
   controlado, sessão expirada e permissão negada.
6. Rode a matriz de larguras 360, 390, 768, 1024 e 1440 em todas as telas.

Aceite:
- E2E verde em desktop e mobile, sem tocar no banco demo.
- Nenhum erro de console nas rotas principais.
- Nenhum overflow horizontal de página.
- Criar, editar e excluir persiste após reload.
- Login inválido mostra erro; login válido entra; logout encerra a sessão.

Pare e mostre: relatório, contagem de testes e capturas das falhas corrigidas.

=====================================================================
FASE 3 — LOGIN FIEL À REFERÊNCIA (meio dia)
=====================================================================
Objetivo: /entrar idêntico à referência aprovada, não "parecido".

Tarefas:
1. Compare docs/reference/login-referencia.png com /entrar em 1440x900 e
   390x844. Meça card (540 px), padding, raio (26 px), título, botão pill,
   foto full-bleed, gradiente e legenda.
2. No mobile, o formulário precisa começar acima da dobra. O layout atual já
   esconde a foto abaixo de 980 px e usa input de 16 px. Não regredir.
3. Garanta foco visível (anel escuro com 3:1), contraste AA e autocomplete.
4. Confirme que o deploy publicado tem o mesmo HTML/CSS do local.
   Se a tela antiga aparecer, é cache ou deploy antigo: hard refresh e novo
   deploy, não reescreva o layout.

Aceite:
- Um único <h1> na página.
- Formulário visível em 390x844 sem rolar.
- Diff visual abaixo de 2% nos pontos-chave.
- Lighthouse de acessibilidade >= 95.

Pare e mostre: captura lado a lado e a medição.

=====================================================================
FASE 4 — LANDING: LÍQUIDO, MENU E FOTOS (2 dias)
=====================================================================
Objetivo: landing com acabamento de produto, não de template.

Tarefas:
1. Valide o LiquidDripCanvas no menu mobile: gotejamento mint, pausa quando
   fechado, fallback CSS sem WebGL e prefers-reduced-motion.
2. Valide o LiquidLoader: uma vez por sessão, 1,7 s, sem bloquear clique e sem
   repetir a cada navegação.
3. No mobile, a barra fixa é a única navegação. O hambúrguer abre o painel,
   prende o foco, fecha com Escape e devolve o foco ao botão.
4. Substitua as fotos ruins usando docs/PROMPTS-IMAGENS.md. Prioridade:
   login (3:2, 1800x1200), herói antes/depois (16:9, 1920x1080) e três módulos.
   Gere a foto limpa primeiro e use img2img para a suja, com a mesma câmera e
   o mesmo enquadramento, para o wipe não parecer imagem duplicada.
5. Converta para AVIF/WebP com srcset, width/height e lazy fora da dobra.
6. Remova os assets mortos e as imagens duplicadas.

Aceite:
- Menu abre e fecha no celular; efeito a 60 fps ou estático com movimento
  reduzido.
- Nenhum texto ilegível sobre o efeito.
- Lighthouse mobile: Performance >= 85, Acessibilidade >= 95.
- Nenhuma imagem acima de 350 KB.
- LCP < 2,5 s em 4G e CLS < 0,1.

Pare e mostre: capturas do menu aberto, relatório Lighthouse e pesos.

=====================================================================
FASE 5 — GOOGLE MAPS (meio dia após a chave)
=====================================================================
Objetivo: endereço do cliente virar mapa e rota dentro do sistema.

Tarefas:
1. Peça a chave ao responsável. Se eu ainda não forneci, pare aqui e mostre o
   passo a passo de docs/GOOGLE-MAPS.md. Não invente chave.
2. No Google Cloud: ative Maps Embed API e Geocoding API; crie a chave
   restrita por referrer para http://localhost:3001/*,
   https://lavo-six.vercel.app/* e o domínio final; restrinja por API.
3. Coloque NEXT_PUBLIC_GOOGLE_MAPS_API_KEY em .env.local e na Vercel
   (Production, Preview e Development). Faça novo deploy.
4. Valide o cartão "Localização" no perfil do cliente, "Traçar rota" e o
   fallback sem chave.
5. Opcional: geocodificar no cadastro e guardar latitude/longitude.

Aceite:
- Mapa carrega no perfil do cliente.
- Rota abre no Google Maps.
- Sem chave, o cartão mostra endereço e links, nunca um quadrado cinza.
- Nenhuma chave sem restrição de referrer.

Pare e mostre: captura do mapa e a lista de restrições da chave.

=====================================================================
FASE 6 — BANCO RELACIONAL E STORAGE (3 a 5 dias)
=====================================================================
Objetivo: sair da linha jsonb e isolar cada empresa no Postgres.

Tarefas:
1. Revise prisma/schema.prisma e a migração SQL existente.
2. Crie as tabelas normalizadas no Supabase com FKs e índices: empresas,
   usuários, clientes, locais, equipamentos, orçamentos, itens, ordens, agenda,
   estoque, financeiro, contratos e auditoria.
3. Crie os roles lavo_app (runtime, sem BYPASSRLS) e lavo_migrator.
4. Ative RLS em todas as tabelas com policy por tenant_id.
5. Migre a lavo_state com script idempotente e mantenha a tabela intacta como
   espelho até a virada.
6. Troque server/db/store.ts para o novo modelo mantendo os contratos.
7. Migre uploads para o Supabase Storage com URL assinada, limite de tamanho e
   tipo permitido.
8. Rode o teste de isolamento entre tenants e um teste de carga leve.

Aceite:
- Nenhuma consulta sem tenant_id.
- Empresa A recebe 404 no ID da empresa B.
- Foto sobrevive a novo deploy.
- Backup diário automático e restauração testada.
- lavo_state preservada até a confirmação.

Risco alto: faça em branch, com staging e janela de manutenção. Rollback:
restaurar o dump e voltar LAVO_DB_PROVIDER.

Pare e mostre: SQL, plano de migração, plano de rollback e teste de isolamento.

=====================================================================
FASE 7 — INTEGRAÇÕES, LGPD E OPERAÇÃO (2 a 3 dias)
=====================================================================
Tarefas:
1. E-mail transacional (Resend) para recuperação de senha e boas-vindas.
2. Cobrança (Asaas) com webhook idempotente e link de pagamento.
3. WhatsApp somente depois, via Evolution API, com fila e opt-in.
4. Logs estruturados, alerta de 5xx e de latência, Sentry se disponível.
5. LGPD: retenção, expurgo, exportação e consentimento.
6. Runbook de incidente e rollback de deploy.

Aceite:
- Recuperação de senha chega de verdade.
- Cobrança de teste aprovada e webhook idempotente.
- Alerta chega em menos de 5 minutos.
- Nenhum dado pessoal em log.

Pare e mostre: teste de ponta a ponta de cada integração.

=====================================================================
FASE 8 — GO-LIVE (1 dia)
=====================================================================
Tarefas:
1. Desligar LAVO_ENABLE_DEMO em produção.
2. Limpar ou substituir os dados de demonstração.
3. Rodar npm run qa:telas e a matriz completa no domínio de produção.
4. Configurar domínio próprio, HTTPS e e-mail.
5. Publicar status page simples e canal de suporte.
6. Acompanhar as primeiras 48 h com alertas ligados.

Aceite:
- Checklist de "pronto para cliente real" 100% verde.
- Uma empresa real faz orçamento -> aprovação -> OS -> entrega -> pagamento
  sem intervenção.
- Rollback testado e documentado.

Pare e mostre: checklist final e evidências de produção.

=====================================================================
DÍVIDAS ABERTAS (não fingir que estão resolvidas)
=====================================================================
- P0 visual: o texto do herói foi corrigido (copy única e CTA inteiro), mas as
  fotos sujo/limpo ainda não têm o mesmo enquadramento e o par parece duplicado.
  Trocar na Fase 4.
- P1 financeiro: createPaymentAction sem tela. Resolver na Fase 1.
- P2: detalhe inexistente retorna 200. Confirmar e corrigir na Fase 1.
- P2: E2E grava no banco demo. Resolver na Fase 2.
- P2: uploads em /tmp somem na Vercel. Resolver na Fase 6.
- P2: LAVO_ENABLE_DEMO ligado em produção. Desligar na Fase 8.
- Google Maps sem chave. Depende do responsável na Fase 5.
- Fotos geradas por IA com artefatos. Trocar na Fase 4.
- Nada foi commitado ou publicado nesta rodada. O deploy atual é o commit
  7c1df5d; as correções locais ainda não estão em produção.

FORMATO DA RESPOSTA EM CADA FASE
- Feito (arquivos e commits)
- Verificado (comando e resultado real)
- Pendente (o que ficou e por quê)
- Risco (o que pode quebrar e como reverter)

Comece pela FASE 0. Não avance para a próxima sem eu confirmar.
```

---

## Ordem recomendada

| Ordem | Fase | Por que agora |
| :---: | :--- | :--- |
| 1 | Fase 0 | Prova o estado e cria o backup |
| 2 | Fase 1 | Remove o que mais estraga a experiência |
| 3 | Fase 2 | Prova todas as telas e isola o teste |
| 4 | Fase 3 | Fecha o login aprovado |
| 5 | Fase 4 | Landing, fotos e efeitos |
| 6 | Fase 5 | Google Maps, quando a chave existir |
| 7 | Fase 6 | Banco e storage, a parte delicada |
| 8 | Fase 7 | Integrações e LGPD |
| 9 | Fase 8 | Go-live |

## Variações úteis

**Só corrigir uma tela**

```text
No repo D:\Lavô, corrija apenas [TELA]. Reproduza em 390x844 e 1440x900,
mostre a causa, aplique a menor correção possível, adicione teste de regressão
e rode npm run verify. Não altere outras telas.
```

**Só testar, sem alterar**

```text
No repo D:\Lavô, faça um QA somente leitura de [ÁREA]. Use o servidor em
http://localhost:3001, login demo e Playwright em 390/768/1440. Entregue tabela
tela x status x problema, erros de console e capturas em .data/qa/. Não altere
código.
```

**Só banco**

```text
No repo D:\Lavô, projete a migração da lavo_state para tabelas normalizadas com
RLS por tenant. Entregue SQL, plano de migração idempotente, plano de rollback e
testes de isolamento. Não rode nada em produção sem eu aprovar.
```

## Dicas para o OpenCode não se perder

- Uma fase por conversa reduz o risco de contexto velho.
- Peça o diff dos arquivos antes do commit.
- Se o agente disser "pronto", peça o comando e a saída.
- Se ele pular o teste, diga: "rode o aceite da fase e cole a saída".
- Guarde o backup antes da Fase 6. É a única fase difícil de desfazer.
