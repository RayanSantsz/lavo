# Plano de desenvolvimento do Lavô

**Objetivo:** sair do MVP navegável e chegar em um sistema que uma empresa real
usa todos os dias, sem erro de tela, sem dado perdido e sem susto no deploy.

Este documento é o mapa. O prompt pronto para colar no OpenCode está em
[`PROMPT-OPENCODE.md`](./PROMPT-OPENCODE.md). As fotos estão em
[`PROMPTS-IMAGENS.md`](./PROMPTS-IMAGENS.md) e o Google Maps em
[`GOOGLE-MAPS.md`](./GOOGLE-MAPS.md).

> **Numeração:** o prompt v2 separa a Fase 2 deste plano em Fase 1 (P0) e
> Fase 2 (QA de telas), e coloca o Google Maps antes do banco relacional. O
> conteúdo é o mesmo; siga a ordem do prompt na execução.

---

## 0. Estado de partida (13/12/2026)

| Item | Situação verificada |
| :--- | :--- |
| Código | Next.js 16.5, React 19, TypeScript strict |
| Qualidade | `npm run verify` verde: lint, tipos, tokens e **258 testes** |
| Build | `npm run build` concluído |
| QA de telas | `npm run qa:telas`: **101/101 rotas verdes** em 390/768/1440, 0 erro de console e 0 overflow |
| Banco | Supabase `sgbknhfbjwupczpdrwym`, tabela `lavo_state` (jsonb), RLS ativa |
| Deploy | https://lavo-six.vercel.app no commit `7c1df5d` |
| Login demo | `marcos@lavo.com.br` / `lavo1234` |
| Login visual | Desktop e mobile alinhados à referência `docs/reference/login-referencia.png` |
| Pendência crítica | uploads em `/tmp` (somem na Vercel), modelo jsonb único, demo ligado em produção |

**Regra desta fase:** nenhuma tarefa começa sem um critério de aceite
verificável. "Funcionou na minha máquina" não conta.

### O que as auditorias já provaram

| Área | Situação real | Onde entra |
| :--- | :--- | :--- |
| Isolamento entre empresas | Sem IDOR nos testes, mas só na aplicação; o Postgres não isola | Fase 5 |
| Sessão | Logout não revogava o JWT | **Corrigido nesta rodada** |
| Papel do técnico | Via faturamento e link público de orçamento | **Corrigido nesta rodada** |
| Banco | 47 KB em uma linha, 15 conexões esgotadas no pooler, sem backup | Fase 5 |
| Dados | 3 ordens e 6 logs com ator "public", 10 fotos de 0 byte | Fase 2 |
| Upload | Some a cada deploy na Vercel | Fase 5 |
| LGPD | Sem retenção, expurgo, exportação ou páginas legais | Fase 7 |
| Demo | Senha conhecida válida em produção | Fase 7 (antes do go-live) |

### Correções já aplicadas nesta rodada

- Logout invalida o token antigo (versão de sessão) e limpa o cookie.
- Técnico não vê faturamento, "a receber" nem alerta de atraso.
- Técnico não recebe o link público de aprovação de orçamento.
- Três telas com overflow no celular corrigidas: estoque, detalhe do
  orçamento e novo contrato.
- Teste unitário do Google Maps e suíte com **258 testes**.
- Login com card de 540 px, título maior e um único `<h1>`.
- No mobile, o login virou cabeçalho compacto: formulário acima da dobra e
  inputs de 16 px (sem zoom no iOS).
- Anel de foco do login trocado para o verde escuro do produto (3:1).
- Script `npm run qa:telas` para provar todas as rotas em três larguras.
- Fallback do mapa sem chave com texto de gente, não de desenvolvedor.
- Herói da landing com **uma única copy** nas duas faces, CTA mint e scrim de
  leitura: o wipe troca a foto, não parte mais o título nem o botão.
- Rodapé do menu mobile empilhado: "Entrar no app" não fica mais embaixo do
  botão "Começar grátis".


---

## Fase 1 — Baseline e ambiente (meio dia)

**Objetivo:** qualquer pessoa (ou agente) reproduz o projeto do zero e chega no
mesmo estado.

1. Criar branch `chore/baseline-producao` a partir da `main`.
2. Rodar e registrar: `npm ci`, `npm run verify`, `npm run build`.
3. Subir local com `npm run dev -- --port 3001` e validar `/api/health`.
4. Conferir `.env.local` (não commitar) e variáveis na Vercel.
5. Guardar um backup do Supabase antes de qualquer migração:
   `pg_dump` da `lavo_state` ou export JSON.
6. Criar `docs/auditoria/` com o relatório de QA, segurança e UI.
7. Rodar `npm run qa:telas` e guardar `docs/auditoria/QA-EXECUCAO.md`.

**Aceite:** `verify` e `build` verdes em uma máquina limpa; backup restaurável
em um banco de teste; nenhum segredo no Git.

**Risco:** rodar migração sem backup. Rollback: restaurar o dump e voltar o
deploy anterior na Vercel.

---

## Fase 2 — Corrigir os P0/P1 do QA (1 a 2 dias)

**Objetivo:** nenhuma tela quebra, nenhum formulário perde dado.

> **Atualização de 13/12:** o P0 do herói (texto partido e CTA pela metade) foi
> corrigido com copy única, CTA mint e scrim. Resta alinhar o par de fotos
> sujo/limpo na Fase 4.

1. Abrir `docs/auditoria/QA-COMPLETO.md` e `UI-RESPONSIVIDADE.md`.
2. Corrigir primeiro tudo que for **P0** (perda de dado, erro 500, login,
   criação de orçamento/OS, pagamento).
3. Corrigir **P1** (layout quebrado em 390 px, overflow, botão inacessível,
   erro de console).
4. Para cada bug: reproduzir → corrigir → teste de regressão → commit pequeno.
5. **P1 financeiro (QA):** ligar `createPaymentAction` a um formulário visível no
   financeiro e no detalhe da OS entregue, com valor, vencimento e forma de
   pagamento. Hoje a action existe, mas nenhuma tela a usa, então uma OS nova
   entregue não vira conta a receber.
6. Rodar `npm run verify` e `npm run test:e2e` a cada bloco de correção.

**Aceite:**
- [ ] Nenhum erro de console nas rotas principais.
- [ ] Nenhum overflow horizontal em 360, 390, 768, 1024 e 1440 px.
- [ ] Criar, editar, listar e excluir cliente/orçamento/OS persiste após reload.
- [ ] Login inválido mostra erro; login válido entra; logout encerra a sessão.
- [ ] Suíte E2E verde em desktop e mobile.

**Agentes:** Veritas (teste), Vetor (UI), Forge (ações), Base (dados).

---

## Fase 3 — Login e identidade visual (meio dia)

**Objetivo:** a tela `/entrar` ficar idêntica à referência aprovada, não
"parecida".

1. Comparar `/entrar` com `docs/reference/login-referencia.png` em 1440×900 e
   390×844.
2. Ajustar: largura do card (540 px), padding, raio 26 px, título, botão pill,
   foto full-bleed no rodapé da coluna esquerda, gradiente e legenda.
3. Garantir foco visível (verde escuro, 3:1), contraste AA e `autocomplete`.
4. No mobile, o formulário precisa começar acima da dobra, com inputs de 16 px.
5. Conferir que a versão publicada é a mesma do local (hard refresh + novo
   deploy).

**Aceite:** diff visual abaixo de 2% nos pontos-chave (logo, título, card, foto,
botão); um único `<h1>`; Lighthouse de acessibilidade ≥ 95 na tela.

**Observação:** o layout desktop já está no commit `7c1df5d`. Em 13/12 o mobile
foi compactado e o título foi ajustado no working tree. Se a tela antiga
aparecer, é cache do navegador ou deploy antigo, não código faltando.

---

## Fase 4 — Landing premium (2 dias)

**Objetivo:** a landing parecer produto de verdade, não template.

> **Sobre os componentes do Framer:** os links do marketplace (LiquidDripFX e
> Three Liquid Loader) não são importáveis direto no Next.js sem o runtime e a
> licença do Framer. O efeito foi recriado localmente em WebGL, sem dependência
> externa: `LiquidDripCanvas` no menu mobile e `LiquidLoader` na entrada da
> landing. O resultado visual é o mesmo e o código é nosso.

1. **Efeito líquido** no menu mobile (`LiquidDripCanvas`): topo com gotejamento
   mint, pausa quando fechado, fallback CSS e `prefers-reduced-motion`.
2. **Loader líquido** (`LiquidLoader`): uma vez por sessão, 1,7 s, sem bloquear
   clique.
3. **Hambúrguer único no mobile:** a barra fixa é a única navegação; a barra
   interna do herói fica oculta abaixo de 900 px.
4. **Fotos novas** com os prompts de `PROMPTS-IMAGENS.md` (prioridade: login,
   hero antes/depois e 3 módulos).
5. **Performance:** imagens em AVIF/WebP, `srcset`, `width`/`height`, lazy load
   fora da dobra. Meta: LCP < 2,5 s em 4G, CLS < 0,1.
6. **Acessibilidade:** menu com foco preso, ESC fecha, `aria-expanded`,
   contraste do texto sobre o líquido.

**Aceite:**
- [ ] Menu abre/fecha no celular e o efeito roda a 60 fps (ou estático com
      movimento reduzido).
- [ ] Nenhum texto fica ilegível sobre o efeito.
- [ ] Lighthouse mobile: Performance ≥ 85, Acessibilidade ≥ 95.
- [ ] Nenhuma imagem acima de 350 KB.

---

## Fase 5 — Banco de produção: do jsonb ao modelo relacional (3 a 5 dias)

**Objetivo:** parar de guardar o mundo inteiro em uma linha e ligar o RLS por
empresa.

1. Revisar `prisma/schema.prisma` e a migração SQL existente.
2. Criar as tabelas normalizadas no Supabase (empresas, usuários, clientes,
   locais, equipamentos, orçamentos, itens, ordens, agenda, estoque, financeiro,
   contratos, auditoria).
3. Criar roles: `lavo_app` (runtime, sem BYPASSRLS) e `lavo_migrator`.
4. Ativar RLS em todas as tabelas com policy `tenant_id = current_setting(...)`.
5. Migrar os dados da `lavo_state` para as tabelas (script idempotente).
6. Trocar `server/db/store.ts` para ler/escrever nas tabelas, mantendo a mesma
   interface de domínio.
7. Migrar uploads para o **Supabase Storage** com URL assinada e limite de
   tamanho/tipo.
8. Rodar a suíte de isolamento entre tenants e um teste de carga leve.

**Aceite:**
- [ ] Nenhuma consulta sem `tenant_id`.
- [ ] Um usuário da empresa A recebe 404 ao abrir ID da empresa B.
- [ ] Foto enviada continua disponível após novo deploy.
- [ ] Backup diário automático e restauração testada.
- [ ] `lavo_state` mantida como espelho temporário até a virada.

**Risco alto:** migração de dados. Fazer em branch, com banco de staging e
janela de manutenção. Rollback: manter a `lavo_state` intacta e voltar a
variável `LAVO_DB_PROVIDER`.

---

## Fase 6 — Google Maps e rotas (meio dia após a chave)

**Objetivo:** o endereço do cliente virar mapa e rota dentro do sistema.

1. Criar a chave no Google Cloud seguindo `GOOGLE-MAPS.md`.
2. Configurar `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` local e na Vercel.
3. Validar o cartão "Localização" no perfil do cliente.
4. Opcional: geocodificar no cadastro e guardar `latitude`/`longitude`.
5. Opcional: rota do dia na agenda com `maps/dir`.

**Aceite:** mapa carrega no perfil; "Traçar rota" abre o Google Maps; sem chave,
o cartão mostra endereço e links (nunca um quadrado cinza).

---

## Fase 7 — Integrações e operação (2 a 3 dias)

1. E-mail transacional (Resend) para recuperação de senha e boas-vindas.
2. Cobrança (Asaas) para assinatura e link de pagamento.
3. WhatsApp somente depois, via Evolution API, com fila e opt-in.
4. Observabilidade: logs estruturados, Sentry (ou equivalente), alerta de erro
   5xx e de latência.
5. LGPD: retenção, expurgo, exportação e registro de consentimento.
6. Runbook de incidente e rollback de deploy.

**Aceite:** recuperação de senha chega de verdade; cobrança de teste aprovada;
alerta chega em menos de 5 min; nenhum dado pessoal em log.

---

## Fase 8 — Go-live (1 dia)

1. Desligar `LAVO_ENABLE_DEMO` em produção.
2. Trocar dados de demonstração por dados reais ou limpar a base.
3. Rodar a matriz de testes final (abaixo) no domínio de produção.
4. Configurar domínio próprio, HTTPS e e-mail.
5. Publicar status page simples e canal de suporte.
6. Acompanhar as primeiras 48 h com alertas ligados.

**Aceite:** checklist abaixo 100% verde e uma empresa real consegue fazer
orçamento → aprovação → OS → entrega → pagamento sem intervenção.

---

## Matriz de testes (obrigatória antes de cada release)

| Área | 360 | 390 | 768 | 1024 | 1440 |
| :--- | :-: | :-: | :-: | :--: | :--: |
| `/site` (landing) | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/entrar`, `/cadastro`, `/recuperar` | ✓ | ✓ | ✓ | ✓ | ✓ |
| Painel | ✓ | ✓ | ✓ | ✓ | ✓ |
| Clientes (lista, novo, perfil, editar) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Orçamentos (lista, novo, detalhe, PDF) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Ordens (lista, nova, detalhe, etapas) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Agenda e entregas | ✓ | ✓ | ✓ | ✓ | ✓ |
| Equipamentos e contratos | ✓ | ✓ | ✓ | ✓ | ✓ |
| Estoque e financeiro | ✓ | ✓ | ✓ | ✓ | ✓ |
| Configurações e assinatura | ✓ | ✓ | ✓ | ✓ | ✓ |
| Link público de orçamento | ✓ | ✓ | ✓ | ✓ | ✓ |

Em cada célula: abre, renderiza dado real, não tem erro de console, não tem
overflow, ação principal funciona.

### Como rodar o QA automático

```powershell
cd D:\Lavô
npm run qa:telas
```

O script entra com o usuário demo, percorre as rotas públicas e autenticadas em
390, 768 e 1440 px e grava `docs/auditoria/QA-EXECUCAO.md` com:

- status HTTP e redirecionamento de cada rota;
- overflow horizontal de página;
- erros de console e imagens quebradas;
- contagem de `<h1>` no login e fonte dos inputs;
- menu mobile abrindo, montando o efeito líquido e devolvendo o foco;
- status 404 de detalhe inexistente.

Ele é somente leitura: não cria, edita nem apaga dados. A suíte E2E continua
responsável pelas mutações, mas só deve rodar depois de isolada do banco demo.

### Checklist de "pronto para cliente real"

- [ ] `npm run verify` verde.
- [ ] `npm run build` verde.
- [ ] `npm run qa:telas` sem falhas em 390/768/1440.
- [ ] `npm run test:e2e` verde em desktop e mobile, fora do banco demo.
- [ ] Login, logout e recuperação testados.
- [ ] Login mobile com formulário acima da dobra e inputs de 16 px.
- [ ] Herói da landing legível em todas as larguras.
- [ ] Isolamento entre empresas testado.
- [ ] Upload sobrevive a deploy.
- [ ] Backup e restauração testados.
- [ ] Demo desligada.
- [ ] Alertas e rollback configurados.
- [ ] Termos, privacidade e LGPD publicados.

---

## Esforço estimado

| Fase | Dias úteis | Depende de |
| :--- | :--- | :--- |
| 1. Baseline | 0,5 | acesso ao Supabase |
| 2. Correções P0/P1 | 1–2 | relatório de QA |
| 3. Login | 0,5 | referência aprovada |
| 4. Landing | 2 | fotos novas |
| 5. Banco relacional + Storage | 3–5 | backup e staging |
| 6. Google Maps | 0,5 | chave do Google |
| 7. Integrações e operação | 2–3 | contas Resend/Asaas |
| 8. Go-live | 1 | tudo acima |

Total realista: **11 a 15 dias úteis** para produção com uma empresa real.

---

## Ordem de execução no OpenCode

1. Cole o prompt de `PROMPT-OPENCODE.md`.
2. Peça **uma fase por vez**; não deixe o agente "fazer tudo".
3. Exija o comando de verificação e a evidência (teste ou captura).
4. Faça commit ao fim de cada fase.
5. Só avance quando o aceite estiver comprovado.
