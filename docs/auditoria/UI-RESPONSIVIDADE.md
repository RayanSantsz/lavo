# Auditoria de UI/UX e responsividade — Lavô

**Status:** concluída, somente leitura. Nenhum arquivo de aplicação foi alterado.
**Data:** 12/12/2026, entre 22:35 e 23:40 (horário local).
**Alvo:** `http://localhost:3100` (Next.js 16.5 em modo dev) e, para a referência de `/entrar`, o deploy público `https://lavo-six.vercel.app`.
**Login usado:** `marcos@lavo.com.br` / `lavo1234`.

> **Aviso de ambiente.** Durante a auditoria, outro processo alterou o *working tree* (a `landing.css` mudou às 22:51) e o servidor da porta 3100 caiu no fim da janela. As capturas e medições deste relatório foram feitas antes da queda, contra a versão estável de `landing.css` de 22:51. Não reiniciei o servidor. Os números não são de build de produção.

---

## 1. Resumo executivo

**O que está bom**

- **Nenhum overflow horizontal de página** em 360, 390, 768, 1024 ou 1440 px nas 11 rotas auditadas.
- **Zero erro de console** nas 55 cargas de página medidas (11 rotas × 5 viewports).
- Nenhuma imagem esticada: todas usam `object-fit: cover` ou `contain`. O problema é recorte/conteúdo, não distorção geométrica.
- Menu mobile (landing), drawer do app e modal de estoque **prendem o foco, bloqueiam o scroll e fecham com Esc**. O modal devolve o foco ao gatilho.
- `/entrar` está **estruturalmente fiel ao deploy público**: mesmo card de 540 px, raio 26, botão pill, foto full-bleed, gradiente e legenda. As diferenças medidas são de 3 a 21 px, não de arquitetura.
- Estados de erro e sucesso dos formulários de acesso aparecem; a recuperação usa resposta genérica (não enumera contas).

**O que bloqueia ou incomoda**

| Nível | Qtde. | Resumo |
|---|---:|---|
| **P0** | 1 | O wipe do herói recorta **todo o conteúdo** da face (título, navegação, tagline e CTA), não só a foto. O resultado é um título com metade de uma frase e metade de outra, texto creme sobre parede clara (1,11:1) e um CTA partido ao meio. |
| **P1** | 15 | Formulário de login abaixo da dobra no mobile/tablet; inputs de 14,72/14 px (zoom no iOS); tabelas cortadas e sem acesso por teclado; carrosséis de produto/módulos recortando título; passos do método com 1,31–1,82:1; “Entrar” invisível na nav sobre seções claras; foco do drawer não volta; `ResponsÃ¡vel`/`AÃ§Ãµes` na tabela de OS; skip link quebrado no `/site`; anel de foco mint 1,58:1; etc. |
| **P2** | 20+ | Alvos < 44 px; dois `<h1>` em `/entrar`; “Entrar como demonstração” com nome acessível divergente do texto; busca do topbar truncada; “Plano e assinatura” fora da sidebar em 1024×768; fotos fora do briefing; 15 imagens eager abaixo da dobra; 6,24 MB de assets; inconsistências de copy. |

**Conclusão:** a base visual é boa e a fidelidade ao deploy é alta, mas o herói precisa de uma correção estrutural antes de qualquer ajuste fino. O login precisa ser revalidado no mobile: a referência publicada tem o mesmo defeito de formulário abaixo da dobra.

---

## 2. Método, evidências e limites

### 2.1 Como foi medido

- **Navegador:** Playwright + Chromium 1.66, locale `pt-BR`, device scale factor 1.
- **Viewports:** 360×800, 390×844, 768×1024, 1024×768 e 1440×900.
- **Rotas:** `/site`, `/entrar`, `/cadastro`, `/recuperar`, `/` (painel), `/clientes`, `/orcamentos`, `/ordens`, `/agenda`, `/financeiro`, `/configuracoes`.
- **Capturas:** viewport e `fullPage`; na landing, capturas por seção para evitar que o `sticky` e o scroll-driven aparecessem vazios no `fullPage`.
- **Medições no DOM:** `documentElement.scrollWidth/clientWidth`, `getBoundingClientRect()`, `getComputedStyle()`, `document.fonts.ready`, `elementFromPoint()`, foco via `Tab`, `body.style.overflow`, `inert`, `role` e `aria-*`.
- **Contraste:** `axe-core` (tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) + cálculo próprio de luminância sobre a cor computada. Para o herói, amostragem de pixel das capturas (não há cor computada confiável sobre foto).
- **Interações:** menu da landing, menu do herói, drawer do app, modal de estoque, dropdowns, formulários com erro e sucesso, kanban, tabelas e skip link.
- **Referência de `/entrar`:** deploy `https://lavo-six.vercel.app/entrar` e os documentos `docs/PLANO-DESENVOLVIMENTO.md` (Fase 3) e `docs/PROMPTS-IMAGENS.md` (briefing de arte).

### 2.2 Limites (fato)

- O servidor é **dev**, com HMR e React DevTools; não medi LCP/INP/CLS de produção. Os números de performance citados são de peso de asset e prioridade de carregamento, não de campo.
- O `fullPage` da landing com `sticky` não representa a experiência de scroll; por isso as evidências principais são as capturas por seção.
- Não testei Safari/WebKit, iPhone físico, TalkBack/VoiceOver, zoom 200/400% nem dark mode. O zoom do iOS foi inferido pelo tamanho computado do `input` (regra conhecida do Safari), não por aparelho real.
- O *working tree* mudou durante a janela e a porta 3100 caiu no fim. As evidências são de uma versão específica; qualquer correção posterior precisa de nova captura.
- Não existe arquivo de referência visual de `/entrar` no repositório. A comparação usa o deploy público e as especificações textuais; se a referência aprovada for outro print/Figma, a comparação deve ser refeita.

---

## 3. Inventário: altura e integridade por viewport

Alturas em px de `documentElement.scrollHeight`. `OV` = overflow horizontal de página (`scrollWidth > clientWidth`). Console = erros de console/página.

| Tela | 360×800 | 390×844 | 768×1024 | 1024×768 | 1440×900 | OV | Console |
|---|---:|---:|---:|---:|---:|:---:|:---:|
| `/site` | 21.569 | 22.256 | 24.162 | 20.031 | 19.915 | 0/5 | 0 |
| `/entrar` | 1.422 | 1.414 | 1.509 | 814 | 900 | 0/5 | 0 |
| `/cadastro` | 1.684 | 1.676 | 1.633 | 981 | 966 | 0/5 | 0 |
| `/recuperar` | 1.225 | 1.220 | 1.256 | 768 | 900 | 0/5 | 0 |
| `/` (painel) | 4.065 | 3.917 | 3.125 | 3.061 | 2.031 | 0/5 | 0 |
| `/clientes` | 2.674 | 2.624 | 1.532 | 1.785 | 1.468 | 0/5 | 0 |
| `/orcamentos` | 1.805 | 1.787 | 1.437 | 1.321 | 1.321 | 0/5 | 0 |
| `/ordens` | 4.964 | 4.914 | 2.474 | 2.410 | 2.368 | 0/5 | 0 |
| `/agenda` | 2.815 | 2.797 | 1.960 | 1.896 | 1.188 | 0/5 | 0 |
| `/financeiro` | 3.795 | 3.757 | 2.944 | 2.882 | 1.870 | 0/5 | 0 |
| `/configuracoes` | 3.783 | 3.751 | 3.396 | 3.332 | 2.390 | 0/5 | 0 |

**Leitura:**

- **Fato:** não há overflow de página em nenhum par tela × viewport. O `scrollWidth` aparece 10 px menor que o `clientWidth` em vários casos por causa de `scrollbar-gutter: stable`, não por conteúdo cortado.
- **Fato:** a landing tem **26,4 telas** de altura em 390×844 e **22,1 telas** em 1440×900. As seções `#produto` (2.532 px em 390; 3.600 px em 1440), `#modulos` (2.532/2.970) e `#como-funciona` (2.532/2.700) são as maiores. É scrollytelling longo, não bug de layout, mas aumenta o custo de chegar ao contato.
- **Fato:** `/entrar` tem 1.414 px em 390×844 (1,68 tela) e 1.509 px em 768×1024; o formulário não aparece na primeira tela.

---

## 4. Matriz tela × viewport × problema

Legenda dos códigos:

| Código | Problema |
|---|---|
| **H** | Herói: conteúdo partido pelo wipe / CTA dividido / contraste do texto |
| **G** | Charm do pêndulo fora da viewport (interação invisível) |
| **P** | Carrossel “O app por dentro” corta cards e legendas |
| **M** | Deck “oito módulos” corta o card ativo e o texto |
| **C1** | Contraste do eyebrow “Antes de começar” (2,0:1) |
| **C2** | Contraste de texto muted nos cards da agenda (4,12–4,41:1) |
| **C3** | Contraste 4,46:1 no resumo do financeiro |
| **C4** | Passos inativos do método (1,31–1,82:1) |
| **F** | Formulário de acesso abaixo da dobra |
| **Z** | Input/select com fonte < 16 px (zoom no iOS) |
| **T** | Tabela cortada / com scroll horizontal sem alternativa em card |
| **K** | Região com scroll horizontal sem foco por teclado |
| **N** | “Entrar” da nav fixa invisível sobre seção clara |
| **E** | Texto mojibake (`ResponsÃ¡vel`, `AÃ§Ãµes`, etc.) |
| **S** | Item “Plano e assinatura” fora da sidebar/drawer |
| **D** | Drawer do app não devolve o foco ao gatilho |
| **B** | Busca do topbar truncada |
| **X** | Alvo de toque abaixo de 44 px (e às vezes de 24 px) |
| **L** | Imagem ampliada / baixa resolução |
| **A** | Fidelidade/foto da tela de acesso |

| Tela | 360×800 | 390×844 | 768×1024 | 1024×768 | 1440×900 |
|---|---|---|---|---|---|
| `/site` | H G P M C4 C1 X | H G P M C4 C1 X | H P M C4 C1 X | H P M C4 C1 X L | **H N P C4 C1 X L** |
| `/entrar` | F Z A X | F Z A X | F Z A X | Z A X | Z A X |
| `/cadastro` | F Z A X | F Z A X | F Z A X | Z A X | Z A X |
| `/recuperar` | F Z A X | F Z A X | F Z A X | Z A X | Z A X |
| `/` (painel) | Z X B | Z X B | Z X B | Z X B | X B |
| `/clientes` | B | B | B | **T** B | B |
| `/orcamentos` | B | B | B | B | B |
| `/ordens` | B X | B X | **T** X | **T E** X | **E** X |
| `/agenda` | **C2** X | **C2** X | — | — | — |
| `/financeiro` | **T K Z X** | **T K Z X** | **T K Z X** | **T K Z X** | **T K C3 Z X** |
| `/configuracoes` | **T K Z X** | **T K Z X** | **T K Z X** | **T K Z X** | Z X |

**Observações por linha:**

- `/site`: `P` e `M` são mais graves em 360/390; `H` está em todas; `N` só a partir de 901 px, porque abaixo de 900 px a nav fixa é a única navegação; `L` (hero) a partir de 1024. O `C4` está em todas as larguras.
- `/entrar`, `/cadastro`, `/recuperar`: `F` em 360/390/768; em 768 o card começa em 769 px, o primeiro campo em 959 px, e a viewport tem 1.024 px — o topo do card aparece, mas o formulário não está confortável. `Z` é 14,72 px em todos; o checkbox do cadastro é 12,16 px.
- `/clientes`: em 1024 a tabela tem 850 px dentro de 712 px; a coluna “Última OS” é cortada.
- `/ordens`: tabela de 965 px dentro de 708/712 px em 768/1024; em 1440 cabe, mas mostra `ResponsÃ¡vel` e `AÃ§Ãµes`.
- `/financeiro`: tabela de **844 px dentro de 689 px até em 1440**; em 360 é 852 dentro de 332. O scroll existe, mas a coluna “Ações” fica fora da vista e o contêiner não recebe foco.
- `/configuracoes`: catálogo de 717 px dentro de 316/346 px no mobile e 712 px em 1024; scroll sem foco.

---

## 5. P0 — bloqueador de experiência

### P0-1. O wipe do herói recorta título, navegação, tagline e CTA

**Evidência (fato):** em `site-hero.png` de 390×844, a frase visível é `HIGIEN... QUE E SECAI?`; em 1440×900, `A GENTE LAVADO?`. A metade esquerda vem de uma face (“A GENTE LAVA.” / “HIGIENIZA E SECA.”) e a direita da outra (“...SUJO?” / “MANCHA QUE NÃO SAI?”). O botão “Começar grátis” aparece **metade preto e metade creme** em 390; a nav do herói tem links creme sobre parede clara.

**Medição (fato):**

- O texto creme `#F8F5EA` sobre a parede clara `#E9E9E7` da captura tem **1,11:1**; sobre `#D9D7CF`, **1,32:1**. O mínimo para texto grande é 3:1.
- O `clipPath` é aplicado em **`.pwh-face` inteira**, não na foto:
  - `components/ui/pendulum-wipe-hero.tsx:504` (`fr.style.clipPath = ...`)
  - `components/ui/pendulum-wipe-hero.tsx:511` (`fl.style.clipPath = ...`)
  - `.pwh-face { position: absolute; inset: 0; overflow: hidden }` em `components/ui/pendulum-wipe-hero.tsx:214`.
- Tudo — `header.pwh-bar`, `h1.pwh-head`, `p.pwh-tagline` e `a.pwh-cta` — está dentro da face recortada (`renderFace`, linhas 704–780).
- Resultado: **qualquer** elemento que cruze a linha do pêndulo é dividido em duas cores e dois textos. O problema é estrutural, não de um breakpoint.

**Correção recomendada (P0):**

1. **Separar conteúdo do wipe.** As duas faces passam a conter apenas `img.pwh-photo` + `pwh-veil` + `pwh-wash`. O `clipPath` fica nas fotos/veils (ou em um wrapper só de imagem).
2. Renderizar **uma única camada de conteúdo** (`pwh-content`) acima das duas faces, com `z-index: 6` e `pointer-events` normal. Essa camada contém logo, links, `h1`, tagline e CTA uma única vez.
3. Se a copy precisar alternar entre pergunta e resposta, troque a copy **depois** que a linha estiver fora da zona (o código já tem `hiddenSide`); nunca deixe duas copies visíveis ao mesmo tempo.
4. Enquanto a refatoração não entra, um paliativo de baixo risco é **não exibir a copy da face que está por baixo** e adicionar um scrim sólido atrás do texto. Isso reduz o “Frankenstein”, mas não corrige o CTA dividido.

**Não é correção suficiente:** aumentar `text-shadow`, trocar a cor do texto para preto ou colocar `opacity` na face. A copy continua sendo duas frases diferentes no mesmo título.

---

## 6. P1 — problemas sérios

### P1-1. Charm do pêndulo fica fora da viewport em metade das amostras

**Evidência (fato):** em 8 amostras a cada 400 ms, o `.pwh-charmbox` ficou fora da viewport:

| Viewport | Amostras fora | Faixa de x observada |
|---|---:|---|
| 360×800 | 4/8 | 434 → −100 (largura 78) |
| 390×844 | 5/8 | 472 → −106 (largura 78) |
| 768×1024 | 4/8 | 767 → −142 (largura 142) |
| 1440×900 | 2/8 | 1.343 → −4 (largura 135) |

No print `site-hero.png` de 360, o charm e o rótulo “ARRASTE” estão fora da tela; o usuário vê uma linha diagonal e não descobre a interação. O elemento é o principal affordance do herói.

**Correção:** limitar a amplitude do `pumpTorque` pela largura:

```ts
// geo(): manter o centro do charm entre g + charm/2 e w - g - charm/2
const maxAngle = Math.asin(Math.max(0.2, (w / 2 - g - charmSize / 2) / L));
// pumpTorque(s, Math.min(1.05, maxAngle))
```

Alternativa para `max-width: 560px`: substituir o pêndulo por um comparador estático com alça de 44 px, ou manter o pêndulo apenas como ornamento e oferecer um botão “Ver antes/depois” sempre visível.

### P1-2. Formulário de acesso abaixo da dobra em 360/390/768

**Evidência (fato):**

| Viewport | Aside | Card topo | Primeiro campo | Viewport |
|---|---:|---:|---:|---:|
| 390×844 | 602 px | 665 px | `#email` em 851 px | 844 px |
| 768×1024 | 706 px | 769 px | `#email` em 959 px | 1.024 px |
| 1024×768 | 527 px (aside) | 65 px | 265 px | OK |
| 1440×900 | 744 px (aside) | 95 px | 313 px | OK |

Em 390, `#email` começa **7 px abaixo** da viewport; o usuário vê a foto e o título, não os campos. Em 768, o card começa a 769 px e o primeiro campo a 959 px: o topo do card e o primeiro campo aparecem só no rodapé da primeira tela; o botão e o restante exigem scroll.

**Correção:** em `@media (max-width: 980px)`:

```css
.lv-auth__aside {
  padding: 18px var(--pad) 0;
}
.lv-auth__photo {
  display: none; /* ou height: 140px; min-height: 140px; */
}
.lv-auth__aside-copy { gap: 14px; }
.lv-auth__pitch > p:last-child { display: none; }
.lv-auth__display {
  font-size: clamp(1.9rem, 7vw, 2.5rem);
  line-height: 1.02;
}
.lv-auth__main { padding-top: 14px; }
```

Com isso, o card começa por volta de 230–260 px e os campos ficam na primeira tela. Se a foto for obrigatória, usar uma faixa de 120–140 px e manter o card acima de ~340 px.

**Atenção:** o deploy público tem o mesmo defeito (card em 672 px e campo em 858 px em 390×844). A referência também precisa ser atualizada se o aceite for “formulário visível no mobile”.

### P1-3. Inputs < 16 px: zoom automático no iOS

**Fato:** todos os inputs de `/entrar`, `/cadastro` e `/recuperar` computam **14,72 px**; o checkbox do cadastro, **12,16 px**. No app, a busca e os campos de configuração computam **14 px**; selects de período, **12 px**.

| Tela | Campo | Fonte |
|---|---|---:|
| `/entrar` | `#email`, `#password` | 14,72 px |
| `/cadastro` | `#name`, `#company`, `#email`, `#phone`, `#password` | 14,72 px |
| `/cadastro` | checkbox de consentimento | 12,16 px |
| `/clientes`, `/orcamentos`, `/ordens` | busca | 14 px |
| `/financeiro` | busca, select “Este mês”, select do fluxo | 14/14/12 px |
| `/configuracoes` | 4 inputs + 2 checkboxes | 14 px |
| `/painel` | select “Métrica do resumo” | 12 px |

**Correção:**

```css
/* styles/landing.css — escopo auth */
.lv-auth__form .lv-field input,
.lv-auth__form .lv-field select { font-size: 1rem; }

/* styles/globals.css — app */
@media (max-width: 640px) {
  input, select, textarea { font-size: 16px; }
}
```

O tamanho visual pode continuar parecendo 14 px com `line-height`/padding; o Safari só olha o `font-size` computado. Aumentar o input para 16 px também melhora a leitura dos formulários de OS e financeiro.

### P1-4. Tabelas cortadas em viewports em que deveriam caber

**Fato (medições):**

| Tela | Viewport | Tabela | Wrapper | Colunas afetadas |
|---|---|---:|---:|---|
| `/financeiro` — Contas a receber | 360 | 852 | 332 | Ações, Valor, Status |
| `/financeiro` — Contas a receber | 1440 | 844 | 689 | Ações (e parte de Status) |
| `/ordens` | 768 | 965 | 708 | Responsável |
| `/ordens` | 1024 | 965 | 712 | Responsável |
| `/clientes` | 1024 | 850 | 712 | Última OS |
| `/configuracoes` — catálogo | 360 | 717 | 316 | Categoria, Unidade, Tempo, Preço |
| `/configuracoes` — catálogo | 1024 | 717 | 712 | pequeno corte à direita |

O caso mais grave é o financeiro: **até em 1440** a coluna de ações fica fora do card. O `TableWrap` tem `overflow-x-auto` (`components/ui/table.tsx:6`), mas não há sombra, indicador ou versão em cards. `Clientes` e `Ordens` têm alternativa em cards no mobile; **`Financeiro` e `Configurações` não têm** — e o brief do projeto (`docs/AGENT-BRIEF.md`) pede cards em < 640 px.

**Correção:**

- Financeiro: colocar a tabela “Contas a receber” em largura total (`xl:col-span-2`) ou remover a coluna “Forma”/“Ações” até `2xl`; em `< xl`, renderizar cards.
- Configurações: cards em `< 1024` para o catálogo; ou ocultar `Linha/Categoria` e mostrar um subtexto.
- Ordens/clientes: esconder “Responsável”/“Última OS” até `xl`; manter “Cliente/OS/Prazo/Status”.
- `TableWrap` com `tabIndex={0}`, `role="region"` e `aria-label` (ver P1-5) e um gradiente de borda indicando scroll.

### P1-5. Regiões com scroll horizontal não são acessíveis por teclado

**Fato:** o `axe-core` reporta `scrollable-region-focusable` em `/financeiro` e `/configuracoes`. Os wrappers são `<div class="overflow-x-auto">` sem `tabindex`, `role` ou `aria-label`. Um usuário de teclado não consegue rolar a tabela para ver a ação/valor.

**Correção:**

```tsx
<TableWrap
  tabIndex={0}
  role="region"
  aria-label="Contas a receber — tabela com rolagem horizontal"
>
```

O mesmo vale para `TableWrap` de ordens/clientes quando a tabela transbordar. Adicionar `focus-visible` visível no wrapper (o `globals.css` já cobre `[tabindex]`).

### P1-6. Carrosséis de produto e módulos cortam cards e legendas no mobile

**Evidência (fato):** em 390 e 360, `site-produto-meio.png` mostra “a sem conflito” e “Do sofá ao W...” — a legenda do card ativo está cortada à esquerda/direita. Em `site-modulos-meio.png`, o card “Estoque” aparece pela metade, com texto cortado à direita. Em 768, os cards de 78vw também ficam cortados nas duas bordas.

**Causa:** o transform mobile em `components/landing/landing-motion.tsx:124-137` usa posição fracionária (`progress * (n-1)`), então a maior parte do scroll fica **entre** dois cards. O card ativo só centraliza em progressos exatos. Não há `scroll-snap` nem largura segura.

**Correção:**

- Mobile: `width: min(86vw, 340px)` e `scroll-snap-align: center`, com `scroll-snap-type: x mandatory`; ou trocar o transform por `Math.round(progress * (n-1))` com transição curta, para sempre exibir um card inteiro.
- Enquanto o transform existir, garantir `padding-inline` suficiente e nunca posicionar a legenda fora do card.
- Reduzir `min-height` de `#produto` (400vh) e `#modulos` (330vh) no mobile, porque o usuário percorre 2.532 px em cada seção.

### P1-7. Passos inativos do “Como funciona” com 1,31–1,82:1

**Fato (axe, 360 e 1440):**

- `article[data-state="next"] > p`: **1,82:1** (esperado 4,5).
- `.lv-step[data-state="idle"] h3`: **1,62/1,65:1** (esperado 3:1 para texto grande).
- `.lv-step[data-state="idle"] p`: **1,31/1,33:1** (esperado 4,5).

O CSS aplica `opacity: 0.22` em `.lv-step` e `0.45` em `next` (`styles/landing.css:1324-1336`). O texto existe e é conteúdo, mas fica quase invisível até o scroll ativar o passo. Em `site-metodo.png` de 360, “Aprovação”, “Produção” e “Entrega” parecem desabilitados.

**Correção:** não usar opacidade para texto. Diferenciar o ativo por posição, borda ou fundo:

```css
.lv-step { opacity: 1; }
.lv-step[data-state="idle"] h3,
.lv-step[data-state="idle"] p,
.lv-step[data-state="next"] h3,
.lv-step[data-state="next"] p { color: var(--muted-ink); } /* 4,58:1 */
.lv-step[data-state="active"] {
  border-left: 3px solid var(--mint-2);
  padding-left: 14px;
}
```

Se o efeito de “revelar” for indispensável, esconder o texto com `visibility`/`aria-hidden` e revelar só o ativo; não deixar texto visível com contraste de 1,3.

### P1-8. Eyebrow “Antes de começar” com 2,0:1

**Fato:** `#9FB4AD` sobre `#F3F6F0` = **2,00:1**, 12 px. O eyebrow “Planos” passa porque herda `#5D716A` de `.lv-pricing__head p` (4,77:1). O do FAQ não tem override.

**Correção:**

```css
.lv-faq .lv-eyebrow { color: var(--muted-ink); } /* 4,58:1 em #F3F6F0 */
```

### P1-9. “Entrar” da nav fixa desaparece sobre seções claras

**Fato:** a `.lv-nav` é fixa e transparente; o link `.lv-nav__enter` é `rgba(248 245 234 / .75)` sem fundo (`styles/landing.css:287-295`). Sobre o hero escuro ele aparece; sobre `#historias`, `#planos`, `#sobre` e `#contato` ele fica creme sobre paper/mint e **não aparece nas capturas** (`site-planos.png`, `site-contato.png`, `site-historias.png`). O link continua clicável no mesmo ponto, mas invisível.

**Correção:** dar ao link o mesmo tratamento de pill do logo/links:

```css
.lv-nav__enter {
  display: inline-flex;
  align-items: center;
  height: 48px;
  padding: 0 18px;
  border-radius: 999px;
  background: var(--ink);
  color: rgb(248 245 234 / 0.82);
}
.lv-nav__enter:hover { color: var(--mint); }
```

Isso também eleva o alvo para 48 px.

### P1-10. Contraste de texto muted nos cards da agenda

**Fato (axe, 390):** 16 nós com **4,12–4,41:1** (12 px) em `.text-fg-muted` sobre `bg-tone-info` (#DCEBFD), `bg-tone-warning` (#FBF0DA), `bg-tone-success` (#DFF3E7) e `bg-accent-soft` (#D9F7F1). Exemplos: horários (`11:00`, `17:00`) e nomes de técnicos nos cards (`components/feature/schedule/week-grid.tsx:101,106`).

**Correção:** escurecer `--text-muted` de `#5F746E` para `#586D66` (mínimo 4,57:1 em todos esses tons) ou usar `text-fg-soft` nos cards. A mudança de token corrige também o item P2-3.

### P1-11. Drawer do app não devolve o foco ao gatilho

**Fato:** ao abrir o drawer em `/clientes` 390, o foco vai para “Fechar menu”; `body` fica `overflow: hidden`, `pointer-events: none`. Após `Esc`, o drawer fecha, o scroll volta, mas `document.activeElement` é **BODY**, não o botão “Abrir menu”. O modal de estoque devolve corretamente ao botão “Nova movimentação”.

**Causa:** o botão “Abrir menu” está fora do `DialogPrimitive.Root` (apenas o conteúdo está em `components/feature/shell/app-shell.tsx:33`; o botão é `components/feature/shell/topbar.tsx:42`). O Radix não conhece o gatilho.

**Correção:** usar `onCloseAutoFocus` no `DialogPrimitive.Content` para focar o `ref` do botão, ou mover o `DialogPrimitive.Trigger asChild` para envolver o botão do topbar. Exemplo:

```tsx
<DialogPrimitive.Content
  onCloseAutoFocus={(event) => {
    event.preventDefault();
    menuButtonRef.current?.focus();
  }}
>
```

### P1-12. Texto mojibake na tabela de OS e nas mensagens de erro

**Fato:** `components/feature/orders/order-table.tsx` contém `Ordens de serviÃ§o`, `ResponsÃ¡vel`, `AÃ§Ãµes`, `ProduÃ§Ã£o`, `NÃ£o atribuÃ­da`, `Sem endereÃ§o`. O `site` de 1440 mostra “ResponsÃ¡vel” e “AÃ§Ãµes” no cabeçalho da tabela; o `caption` sr-only também está errado. `server/actions/orders.ts` tem dezenas de mensagens com o mesmo problema (`PeÃ§a`, `NÃ£o`, `serviÃ§o`), que aparecem em erros de criação/avanço de OS. `components/ui/logo.tsx:60` renderiza `LavÃ´` no catálogo de design system.

**Correção:** corrigir os literais para UTF-8 (ex.: `Responsável`, `Ações`, `Ordens de serviço`, `Não atribuída`) e adicionar um teste de encoding que falhe em sequências `Ã¡/Ã§/Ãµ/Ã©` em strings de UI. O `logo.tsx` é fora das telas principais, mas deve entrar no mesmo passe.

### P1-13. Skip link quebrado ou sem foco

**Fato:**

- `/site`: o link “Pular para o conteúdo” aponta para `#conteudo`, mas o `<main>` da landing não tem `id` (`app/site/page.tsx:364`). Ao pressionar Enter, a URL vira `#conteudo`, mas `document.querySelector("#conteudo")` é `null` e o foco continua no link.
- `/entrar` e `/clientes`: o alvo existe; a página rola, mas `document.activeElement` fica `BODY`. O próximo Tab recomeça do topo, então o skip não “pula” de verdade.

**Correção:**

```tsx
<main id="conteudo" tabIndex={-1}>
```

Adicionar `tabIndex={-1}` nas três `main` (landing, auth, app) e manter o `id` em todas. Testar: Tab → Enter → foco no `main`/primeiro heading.

### P1-14. Anel de foco mint insuficiente em superfícies claras

**Fato:** o foco global da landing/auth é `outline: 2px solid var(--mint)` (`styles/landing.css:82`). `#47D7B8` sobre o paper `#F4F0E7` tem **1,58:1**; sobre `#F3F6F0`, **1,65:1**. O mínimo para indicador de foco é 3:1. O input de login usa `outline: 2px solid rgba(71 215 184 / .28)` + borda `#0E7C6B` de 1 px; a borda ajuda, mas o outline de 2 px é quase invisível.

**Correção:**

```css
.lv :focus-visible { outline-color: #0a6a5b; } /* 5,65:1 no paper */
.lv-auth__form .lv-field input:focus-visible {
  outline: 2px solid #0a6a5b;
  outline-offset: 1px;
}
```

No app, o anel `--accent #0C7C6B` sobre `#F6F9F8` passa; não mexer.

### P1-15. Imagens do herói ampliadas em 1440

**Fato:** `header-limpo.jpg` e `header-sujo.jpg` têm **1152×864** e são exibidos em **1430×900** no palco do herói (1,24×; em DPR 2, 2,48×). É o LCP visual da landing e fica perceptivelmente mole em tela grande. As imagens estão em JPG, sem `srcset`/AVIF; o `<img>` do pêndulo não tem `width`/`height` nem `fetchPriority`. O briefing pedia 1920×1080.

**Correção:** regerar em 2400×1350 (2× de 1200×675) ou 1920×1080 com o mesmo enquadramento; servir AVIF/WebP com `srcset`; colocar `width={1920} height={1080}` e `fetchPriority="high"` apenas na face inicial. Não usar as duas faces como LCP concorrentes: pré-carregar só a face visível.

---

## 7. P2 — polish, consistência e performance

### 7.1 Alvos de toque abaixo do mínimo do projeto (44 px)

O projeto exige 44×44 px (`docs/AGENT-BRIEF.md`), e a WCAG 2.2 2.5.8 exige 24×24 px. Vários controles ficam abaixo dos dois limites:

- **Auth (390):** `.lv-auth__brand` 121×42; “Voltar ao site” 108×21; olho da senha **32×32**; “Esqueci minha senha” 124×19; “Criar conta” 74×17.
- **Landing (390):** `.lv-statement__links a` 340×35; `.lv-link` 292×23 / 156×27; e-mail 279×41; `select#lv-need` 296×42; newsletter input 288×41 e botão 42×42; links do footer 156×24; “Voltar ao topo” 81×16.
- **App (390):** links “Ver contratos”/“Ver todos” 18–23 px; telefones 36×36; select 36; toggle Lista/Quadro 36; tabs do financeiro 40; linhas de contrato 41; links de OS 28–32×42; “Gerenciar equipe” 18; “Lembrar” 36.
- **Dashboard (axe):** “Ver todas” do painel com 82,6×23,1 px gera `target-size` serious.

**Correção:** elevar para 44 px os controles de ação; para links inline em parágrafo, manter a exceção de texto, mas usar `padding-block` que dê 44 px de área clicável. O olho da senha deve ter 44×44. Os links de footer/landing devem ser `inline-flex` com `min-height: 44px`.

### 7.2 Dois `<h1>` em `/entrar` (e no `/site`)

- `/entrar` tem `<h1>` “Sua operação em ordem...” no aside e `<h1>` “Entre na sua conta” no formulário. O título de tarefa é o do formulário; transformar o display do aside em `<p>` ou `<h2>`.
- `/site` tem dois `<h1>` porque as duas faces do pêndulo renderizam o mesmo `h1` (um `aria-hidden`). O overlay único proposto no P0 resolve.
- `/cadastro` e `/recuperar` repetem o padrão do aside.

### 7.3 Nome acessível divergente do texto visível

- `components/feature/auth/auth-forms.tsx:147`: `aria-label="Entrar como demonstração"` em um botão cujo texto é **“Explorar demonstração”**. `axe` reprova em `label-content-name-mismatch`.
- `components/feature/shell/topbar.tsx:97`: `aria-label="Menu do usuário"` em um botão que mostra “Lavô Serviços”. O `axe` reprova em todas as rotas do app.
- Correção: remover o `aria-label` do botão de demo (o texto basta) ou usar `aria-label="Explorar demonstração — entrar com dados de exemplo"`. No menu, `aria-label={`Menu do usuário — ${tenantName}`}`.

### 7.4 Fonte pequena em textos de apoio

- `.lv-auth__foot` **10,88 px** em todas as telas; legal/copyright.
- `.lv-auth__meta a` 12,48 px; labels de auth 13,6 px.
- `.lv-ring__label` 10,56 px no mobile (0,66 rem).
- `.lv-service__tags span` 11,2 px; `.lv-plan__badge` 10,24 px.
- O footer legal em 10,88 px é o caso mais visível; subir para 12 px e `color: #4B5F58`.

### 7.5 Card de `/entrar` diverge do deploy em até 21 px

O deploy público é a referência disponível. Comparação medida (mesmo Chromium, 1440×900 e 390×844):

| Medida | Local 1440 | Deploy 1440 | Local 390 | Deploy 390 |
|---|---:|---:|---:|---:|
| Card (x, y, w, h) | 817, 95, 540, 719 | 817, 99, 540, 711 | 20, 665, 340, 667 | 20, 672, 340, 663 |
| Foto (y, h) | 455, 445 | 434, 466 | 366, 236 | 373, 236 |
| `#email` topo | 313 | 312 | 851 | 858 |
| Input | 14,72 px | 14,72 px | 14,72 px | 14,72 px |
| Footer | 10,88 px | 10,88 px | 10,88 px | 10,88 px |
| `<h1>` | 2 | 2 | 2 | 2 |

**Conclusão:** a estrutura está fiel (card 540, raio 26, pill, foto full-bleed, gradiente, legenda), mas **não é pixel-idêntica**: a foto local está 21 px mais baixa/curta e o card 8 px mais alto em 1440. O diff bruto de pixels é 17,8% >16/255; alinhando 4 px, 11,1% >32/255, concentrado em texto/foto. Para o aceite “diff < 2%” do `PLANO-DESENVOLVIMENTO.md`, é preciso definir a referência e recapturar; o deploy atual não serve como prova de fidelidade absoluta.

**Se a referência for o DS do produto** (`styles/tokens.css` + `docs/reference/*.png`), há divergência adicional: o produto usa Manrope, `--bg #F6F9F8`, cartões com raio ~14 e sombra quase nula; `/entrar` usa Baloo 2 + beige + `#fffefa` + raio 26 + sombra 70 px. O README diz que o acesso foi “redesenhado no mesmo padrão da landing”; portanto a divergência é **intencional**, mas deve ser documentada como exceção ao DS.

### 7.6 Cores fora dos tokens

O bloco de auth fixa `#F4F0E7`, `#FFFEFA`, `#E4DED1`, `#0B2A24` e `#47D7B8` fora de `styles/tokens.css` (`styles/landing.css:3977-3999`). O `AGENT-BRIEF` proíbe cor fora de token. Se a landing tem paleta própria, crie tokens `--lv-auth-*` e use-os; se o login deve seguir o produto, use `--bg/--surface/--border/--primary`.

### 7.7 Busca do topbar truncada no mobile

`components/feature/shell/global-search.tsx` usa `w-full` + `truncate`; o botão fica com **104×44** em 390 e o texto aparece como “Busc...”. Em 360, “B...”. O `aria-label` completo salva o leitor de tela, mas o usuário visual não entende a ação. Corrigir com:

```css
@media (max-width: 420px) {
  .topbar-search { width: 44px; padding-inline: 0; justify-content: center; }
  .topbar-search span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
}
```

### 7.8 “Plano e assinatura” fica fora da sidebar/drawer em telas curtas

- Em 360×800, o `nav` do drawer tem **635 px de conteúdo em 590 px** de altura; “Plano e assinatura” fica abaixo, sem indicador de scroll visível.
- Em 1024×768, a sidebar também não mostra o item (a captura mostra Configurações → Ajuda → usuário).

**Correção:** reduzir o gap/altura dos itens em `@media (max-height: 820px)`, fixar o grupo de conta no rodapé da sidebar ou adicionar um fade/scrollbar visível. O item é uma rota de cobrança; escondê-lo é ruim para retenção.

### 7.9 Dropdown de notificações desalinhado

Em 360×800, o dropdown de notificações abre em **x=0, 320×208**, alinhado à esquerda da tela, cobrindo o logo e a busca; o sino está em x≈236. O dropdown de usuário abre em x=94, 240×239. Ambos cabem, mas o primeiro parece um painel de tela. Ajustar `collisionPadding`/`align="end"` e limitar a largura a `min(20rem, calc(100vw - 2rem))`.

### 7.10 Copy e conteúdo inconsistentes

- “Uma operação, **oito** módulos” (`app/site/page.tsx:457`) vs. estatística “**6** módulos na mesma base” (`:638`).
- “**Cinco** momentos da operação” (`:498`) vs. **7** cards em `SERVICES`.
- “98%” com asterisco sem nota de rodapé.
- “Ajuda” no footer público aponta para `/ajuda`, rota autenticada; visitante cai no login.
- Instagram/LinkedIn/YouTube apontam para as homepages genéricas, não para perfis do Lavô.
- O alt de `ph-agenda` diz “mapa de rota”, mas a foto não tem mapa; o alt de `sv-agenda` diz “roupa de cama”, confirmando o contexto errado.

### 7.11 Imagens: 15 eager abaixo da dobra e 6,24 MB de assets

**Fato:**

- `app/site/page.tsx:430` usa `loading="eager"` em **todos** os 5 cards de `CASES`; `:698` usa `loading="eager"` nas 4 imagens de `STORIES`. Medi **15 imagens eager** (3 logos, 2 hero, 5 telas do app, 4 stories) e **20 lazy**.
- As 5 telas de app somam cerca de 1 MB; as 4 stories, cerca de 600 KB; todas estão abaixo da dobra.
- `public/landing` tem **35 arquivos / 6,24 MB**. `sv-orcamento.jpg` tem **389 KB**, acima do limite de 350 KB do briefing.
- Há **887 KB não usados**: `sofa.jpg` 229 KB, `sofa-sujo.jpg` 241 KB, `auth-resultado.jpg` 177 KB, `auth-rotina.jpg` 60 KB, `app-financeiro.png` 181 KB.
- Não há `srcset`/AVIF/WebP; as imagens de módulo têm 750×1000 e são recortadas para cards de ~434×298 (a fonte é 3:4; o briefing pedia 3:2).

**Correção:** `loading={index === 0 ? "eager" : "lazy"}` em `CASES`; `loading="lazy"` em `STORIES`; converter para AVIF/WebP com `srcset`; remover os 887 KB não usados; substituir `sv-orcamento` por uma exportação <350 KB.

### 7.12 Página longa no mobile

22.256 px em 390×844 (26,4 telas), com `#produto` + `#modulos` + `#como-funciona` somando ~7.600 px de seções sticky. O usuário percorre três “trilhos” de scroll antes de chegar a planos/contato. Não é bug, mas é atrito: reduzir `min-height` no mobile e/ou trocar os carrosséis sticky por snap-scroll reduz o custo.

### 7.13 Outros achados menores

- **Dot mint do botão Menu:** `.lv-menu-btn::before` aparece como uma gota solta abaixo do círculo em 360/390/768. Se for intencional, documentar; se não, corrigir `overflow`/posição.
- **CTA dos planos:** no card “Equipe”, o CTA fica visivelmente mais baixo que nos cards Solo/Pro (a captura de 1440 mostra o desalinhamento); alinhar ao rodapé com `margin-top:auto`.
- **Menu do herói em 901–1120 px:** o sheet do `PendulumWipeHero` tem links + “Começar grátis”, mas **não tem “Entrar”**; a barra do herói tem. Um usuário que já tem conta precisa fechar o menu para entrar. Adicionar “Entrar no app” ao sheet.
- **Input focus ring** de auth: ver P1-14.
- **Dark mode:** existe `data-theme` e o toggle do app; não auditado neste recorte. O `/entrar` e a landing são sempre claros.
- **CSS morto:** `landing.css` tem dois blocos de auth (linhas 2799 e 3977), incluindo `lv-auth__beforeafter`, `lv-auth__list`, `lv-auth__demo` que não são usados no markup atual. Limpar reduz dívida e evita regressão de especificidade.

---

## 8. Landing: herói, navegação, menu e fotos

### 8.1 Herói

**O que funciona:** a ideia de comparar “antes/depois” com o pêndulo é original; o charm é focável, aceita setas e tem rótulo “ARRASTE”; o CTA “Começar grátis” e a tagline aparecem no rodapé; o hero ocupa 100svh sem overflow.

**O que falha:**

1. **Conteúdo recortado** (P0): o wipe atinge título, nav, tagline e CTA. Em 390, o CTA é metade preto/metade creme; em 1440, “Histórias” e “Perguntas” ficam creme sobre parede clara.
2. **Contraste:** o texto creme da face escura fica sobre a parede clara da foto; 1,11:1 medido na captura.
3. **Charm fora da tela:** 4/8 a 5/8 das amostras no mobile; em 360, o print não mostra nem o charm nem “ARRASTE”.
4. **Copy fragmentada:** duas frases diferentes no mesmo `h1` (dois `<h1>`), sem transição; o usuário lê “A GENTE LAVADO?”.
5. **A foto “suja”** é sutil demais em 390; a faixa de antes/depois fica estreita e o conceito não se lê.

**Correção de produto:** separar foto e conteúdo; usar uma única copy; colocar o CTA/nav fora do clip; limitar a amplitude; no mobile, considerar um comparador estático com handle de 44 px.

### 8.2 Navegação fixa

**Funciona:** em ≤900 px a `LandingNav` é a única navegação (a barra do herói é oculta em `landing.css:3653`); o botão tem 48 px, o logo 48 px, o menu tem `aria-expanded`, `aria-controls`, `inert` no fundo, body lock, ESC, foco preso e retorno ao botão (medido: “Abrir menu”).

**Falha:** o link “Entrar” fica invisível sobre seções claras (P1-9). Em 1024, a barra do herói tem “Entrar”, mas o sheet não tem (P2). O ponto mint do botão parece um badge solto (P2).

### 8.3 Menu mobile

**Funciona:** abre em 390 e 768; fundo líquido; links grandes; fecha por “X”, ESC e clique no link; body `overflow: hidden`; `main`, `header` e `footer` recebem `inert`; foco inicial no link “Lavô”; Shift+Tab do primeiro vai ao CTA (trap); após ESC o foco volta ao botão “Abrir menu”. O `axe` não encontrou violação A/AA no menu aberto.

**Observações:** não há `role="dialog"`/`aria-modal` no `.lv-menu`; como ele usa `inert` no resto e prende foco, não é um bloqueio, mas o padrão de dialog seria mais explícito. O menu não tem link “Entrar” visível no topo, apenas no rodapé; em 390, o usuário precisa rolar dentro do menu (ele cabe, então é só hierarquia).

### 8.4 Fotos: coerência com o briefing

O repositório tem um briefing de arte específico em `docs/PROMPTS-IMAGENS.md`. Comparando o briefing com os arquivos reais:

| Arquivo | Uso | Briefing | Real | Veredito |
|---|---|---|---|---|
| `public/landing/auth-lounge.jpg` | Login | 4:5, 1200×1500, AC com persiana real, canto superior esquerdo calmo | **1600×900 (16:9)**, AC flutuando/sem tubulação, ventilar irregular, plantas fundidas, sem pessoas | **Artificial e fora da proporção**; trocar |
| `public/landing/header-sujo.jpg` / `header-limpo.jpg` | Herói | 16:9, 1920×1080, mesmo enquadramento, sujeira honesta | **1152×864 (4:3)**, manchas pintadas, AC sem detalhe, parede vazia | **Par sintético**; baixa resolução; regerar em 1920/2400 |
| `ph-equipamentos.jpg` | Módulo 07 e serviço 06 | 3:2, 1500×1000, split + sofá, composição própria | **750×1000 (3:4)**, quase idêntico a `ph-contratos` | **Repetido e recortado**; uma imagem distinta para cada módulo |
| `ph-contratos.jpg` | Módulo 08 e serviço 07 | 3:2, cena de manutenção preventiva com pasta/calendário | **750×1000**, mesmo sofá/split deslocado | **Repetido e fora do conceito** |
| `ph-agenda.jpg` | Módulo Agenda | 3:2, mesa com agenda, celular com mapa, chaves | **750×1000**, caderno/óculos/chaves, **sem mapa** | Fora do alt (“mapa de rota”); trocar |
| `ph-clientes.jpg` | Módulo Clientes | 3:2, canto de sala/home office com caderno | **750×1000**, close de sofá e caderno, sem cliente | Genérica; aceitável como textura, fraca como “clientes” |
| `sv-agenda.jpg` | Serviço “A equipe sabe a ordem do dia” | Técnicos de uniforme sálvia carregando equipamento | **Duas camareiras fazendo uma cama de hotel** | **Fora de contexto** (alt confirma “roupa de cama”) |
| `sv-financeiro.jpg` | Serviço “O mês fecha com margem” | Mesa de oficina ao fim do dia, calculadora | **Equipe em escritório de coworking** | Genérica; não é o briefing |
| `sv-checklist.jpg` | Serviço 01 | Profissional limpando sofá com extratora | Close de aspirador/limpeza | Coerente, mas sem pessoa/estofado completo |
| `sv-reforma.jpg` | Serviço 02 | Mãos costurando capa de sofá | Close de máquina de costura | Coerente |
| `sv-orcamento.jpg` | Serviço 03 | Amostra de tecido contra braço de sofá | Close de tecido | Coerente; 389 KB (>350) |
| `st-sala.jpg`, `st-lounge.jpg` | Collage “Feito para quem trabalha” | Oficina/estúdio Lavô | Salas de estar de catálogo imobiliário | **Stock genérico**, sem operação |
| `st-oficina.jpg` | Collage | Bancada de oficina de estofados | **Fábrica têxtil industrial** | **Fora de contexto** |
| `st-marcenaria.jpg` | Collage | Detalhe de pé de sofá | Mãos em marcenaria | Parcialmente coerente |
| `st-luz.jpg` | Collage | Detalhe da persiana do split | **Cortinas, pendentes e abacaxis**; sem split | **Artificial/fora de contexto** |
| `story-preco.jpg` | História “Gestão” | Amostras de tecido, trena | **Mulher limpando batente de porta** | Fora do tema de precificação |
| `story-os.jpg` | História “Operação” | Prancheta de oficina | **Funcionária de fábrica de confecção** | Fora de contexto |
| `story-pix.jpg` | História “Financeiro” | Celular e comprovante | Sala de estar de apartamento | Fora de contexto |
| `story-fotos.jpg` | História “Qualidade” | Antes/depois de braço de sofá | Sofá com tablet | Genérica |

**Fato:** `auth-resultado.jpg`, `auth-rotina.jpg`, `sofa.jpg`, `sofa-sujo.jpg` e `app-financeiro.png` não são usados no código; somam **887 KB**. `auth-rotina.jpg` (mãos com luvas) talvez seja mais coerente para o login do que a sala vazia.

**Inferência:** as imagens com AC sem tubulação, plantas fundidas, perspectiva impossível e cenas de “hotel” parecem geradas por IA; não há metadados de proveniência no repositório. O briefing pedia explicitamente textura real, sem artefatos e sem “cheap stock-photo smile”. O estado atual não cumpre o próprio aceite.

---

## 9. `/entrar` × referência de design

### 9.1 Qual referência existe

- Não há imagem de referência de `/entrar` em `docs/reference` (os 8 PNGs são telas internas do produto) nem em `public`.
- O `docs/PLANO-DESENVOLVIMENTO.md` (Fase 3) define: card de **540 px**, padding, **raio 26 px**, título, **botão pill**, **foto full-bleed no rodapé da coluna esquerda**, gradiente e legenda; aceite de diff <2% e Lighthouse a11y ≥95.
- O `docs/PROMPTS-IMAGENS.md` define a foto de login em **4:5 (1200×1500)**, com split de persiana real e canto superior esquerdo calmo.
- O README diz que o acesso foi “redesenhado no mesmo padrão da landing”.
- O deploy público `https://lavo-six.vercel.app/entrar` é a única referência visual executável disponível.

### 9.2 O que diverge

| Dimensão | Referência / spec | `/entrar` local | Avaliação |
|---|---|---|---|
| Card | 540 px, raio 26, pill, foto full-bleed, gradiente, legenda | **540 px, raio 26, submit pill 60 px, foto full-bleed, gradiente e legenda** | **Fiel ao checklist escrito** |
| Espaçamento | padding do card; foto no rodapé | padding 44 px em 1440, 24×20 em 390; card 719 px de altura; foto 744×445 em 1440 | Card alto; a foto local está 21 px mais baixa/curta que o deploy (455/445 vs 434/466) |
| Tipografia | “título” + padrão da landing | Baloo 2 57,6/44,64 px; Onest 15,68/14,72/10,88 px | Coerente com a landing; **2 `<h1>`** e footer de 10,88 px |
| Card mobile | aceite em 390×844 | card começa em 665 px; `#email` em **851 px** (7 px abaixo da viewport) | **Não atende** à experiência mobile esperada |
| Foto | 4:5, 1200×1500, AC real, composição calma | **1600×900 (16:9)**, IA, AC flutuando, sem pessoas | **Diverge da spec e da qualidade** |
| Cores | DS: `--bg #F6F9F8`, `--surface #FFF`, `--border #E1EAE6`, `--primary #064D45`; landing: beige/menta | `#F4F0E7`, `#FFFEFA`, `#E4DED1`, `#0B2A24`, `#47D7B8` **hardcoded** | Coerente com a landing; **fora dos tokens** |
| Foco | visível AA | outline mint **1,58:1**; input 2 px a 28% | **Falha** |
| Fontes de input | legibilidade/zoom | **14,72 px** | **Falha** no iOS |
| Alvos | 44 px | olho 32; “Voltar” 21; “Esqueci” 19 | **Falha** |

### 9.3 Comparação com o deploy público

Medições do mesmo navegador:

| Medida | Local 1440 | Deploy 1440 | Local 390 | Deploy 390 |
|---|---:|---:|---:|---:|
| Card | 817, 95, 540×719 | 817, 99, 540×711 | 20, 665, 340×667 | 20, 672, 340×663 |
| Foto | y 455, 744×445 | y 434, 744×466 | y 366, 380×236 | y 373, 380×236 |
| `#email` topo | 313 | 312 | 851 | 858 |
| Input | 14,72 px | 14,72 px | 14,72 px | 14,72 px |
| Footer | 10,88 px | 10,88 px | 10,88 px | 10,88 px |
| `<h1>` | 2 | 2 | 2 | 2 |

**Veredito de fidelidade:** alta na arquitetura e no vocabulário visual; **não é pixel-idêntica** e a diferença de 21 px na foto/card em 1440 é visível em um diff. O deploy não deve ser usado como prova de aceite <2% sem alinhamento e sem definir qual versão é a aprovada. A referência escrita da foto (4:5) **não foi cumprida**.

### 9.4 Ajustes concretos de CSS

```css
/* 1. Formulário visível no mobile/tablet */
@media (max-width: 980px) {
  .lv-auth__aside { padding: 18px var(--pad) 0; }
  .lv-auth__photo { display: none; } /* ou height: 140px; min-height: 140px; */
  .lv-auth__aside-copy { gap: 14px; }
  .lv-auth__pitch > p:last-child { display: none; }
  .lv-auth__display { font-size: clamp(1.9rem, 7vw, 2.5rem); line-height: 1.02; }
  .lv-auth__main { padding-top: 14px; }
}

/* 2. Sem zoom no iOS */
.lv-auth__form .lv-field input,
.lv-auth__form .lv-field select { font-size: 1rem; min-height: 48px; }

/* 3. Foco visível em superfície clara */
.lv :focus-visible { outline-color: #0a6a5b; }
.lv-auth__form .lv-field input:focus-visible {
  outline: 2px solid #0a6a5b;
  outline-offset: 1px;
}

/* 4. Alvos */
.lv-auth__top a,
.lv-auth__meta a { display: inline-flex; align-items: center; min-height: 44px; }
.lv-auth__eye { width: 44px; height: 44px; top: 16px; }
.lv-auth__foot { font-size: 0.75rem; color: #4b5f58; }

/* 5. Card mais próximo do deploy e do DS */
.lv-auth__card {
  padding: clamp(24px, 2.6vw, 34px);
  border-radius: var(--r-modal);
  box-shadow: var(--elev-2);
}
```

Se a decisão for alinhar `/entrar` ao **produto**, e não à landing:

```css
.lv-auth {
  --auth-bg: var(--bg);
  --auth-card: var(--surface);
  --auth-line: var(--border);
}
.lv-auth__aside { background: var(--panel-dark); }
.lv-auth__card { border-radius: var(--r-card); }
.lv-auth__form .lv-field label { font-family: var(--font-manrope); }
.lv-auth__submit { border-radius: var(--r-field); background: var(--primary); color: var(--on-primary); }
```

Essa troca reduz a coerência com a landing; a decisão precisa estar registrada em `DECISIONS.md`.

---

## 10. O que passou (evidência positiva)

- **Sem overflow horizontal de página** em todas as 55 combinações de rota × viewport.
- **Zero erro de console** nas 55 cargas; nenhum `pageerror`.
- **Nenhuma imagem distorcida**: todas as imagens usam `object-fit: cover` ou `contain`; os problemas são crop de composição e resolução.
- **Menu da landing:** abre/fecha, `body` lock, `inert` no fundo, foco preso, ESC devolve foco ao botão “Abrir menu”.
- **Menu do herói (1024):** `role="dialog"`, `aria-modal`, ESC, foco preso, `body` lock e foco de retorno ao botão “Menu”.
- **Drawer do app:** Radix prende foco, `body` lock e fecha com ESC; **falha apenas o retorno de foco** (P1-11).
- **Modal de estoque:** 348×551 em 390, cabe sem scroll interno; fecha e devolve foco ao botão “Nova movimentação”.
- **Formulários:** erro de login aparece com `role="alert"`; recuperação inválida mostra erro de campo com `aria-invalid`/`aria-describedby`; sucesso da recuperação mostra `role="status"` com resposta genérica.
- **Foco visível** em todos os controles do app e da landing; o problema é a **cor** do anel em superfícies claras (P1-14), não a ausência de outline.
- **Hover:** CTA do herói levanta 2 px; CTA do plano levanta 2 px; links do herói ganham sublinhado; links do footer mudam de cor; submit do login muda de fundo. O `pwh-tool` (Entrar do herói) não apresentou mudança no teste, mas o CSS tem `:hover`; revisar se for crítico.
- **`prefers-reduced-motion`:** o `LandingMotion` transforma carrosséis sticky em faixas estáticas, remove animações e deixa os textos dos passos legíveis; a landing cai de 22.256 para 17.361 px em 390. O herói, porém, continua partido (P0).
- **Estados vazios/erro:** o kanban em `/ordens?visao=kanban` mostra “Nenhuma OS nesta etapa” em coluna vazia; o `ErrorState`/`EmptyState` existem no DS.
- **Responsivo do app:** a sidebar vira drawer, a bottom nav aparece até 960 px, os cards de cliente/orçamento/OS substituem tabelas no mobile, o kanban empilha colunas sem overflow em 390.

---

## 11. Capturas e arquivos criados

### 11.1 Estrutura das capturas

Todas em `D:\Lavô\.data\ui\shots` (179 capturas por viewport + 2 da referência publicada):

| Pasta | Conteúdo |
|---|---|
| `360x800/` | landing (hero + 15 seções + full), auth (top/full), app (7 top/full), drawer, modal, dropdowns |
| `390x844/` | landing (hero + 10 seções + full), auth (top/full), app (7 top/full), menu da landing, drawer, modal, kanban, erros, reduced |
| `768x1024/` | landing (hero + 10 seções + full), auth, app |
| `1024x768/` | landing (hero + 10 seções + full), auth, app, menu do herói |
| `1440x900/` | landing (hero + 15 seções + full), auth, app |

- Landing: `site-hero.png`, `site-manifesto.png`, `site-produto-topo.png`, `site-produto-meio.png`, `site-produto-fim.png`, `site-modulos-inicio.png`, `site-modulos-meio.png`, `site-recursos.png`, `site-metodo.png`, `site-planos.png`, `site-sobre.png`, `site-historias.png`, `site-faq.png`, `site-contato.png`, `site-rodape.png`, `site-full.png`.
- Auth: `entrar-top.png`, `entrar-full.png`, `cadastro-top.png`, `cadastro-full.png`, `recuperar-top.png`, `recuperar-full.png`.
- App: `painel-top/full.png`, `clientes-top/full.png`, `orcamentos-top/full.png`, `ordens-top/full.png`, `agenda-top/full.png`, `financeiro-top/full.png`, `configuracoes-top/full.png`.
- Interação: `site-menu-hero-aberto.png` (1024), `site-menu-nav-aberto.png` (390), `drawer-menu-app.png` (390/360), `modal-estoque.png` (390), `ordens-quadro.png` (390), `entrar-erro.png`, `recuperar-erro.png`, `recuperar-sucesso.png`, `dropdown-notificacoes.png`, `dropdown-usuario.png`, `site-reduced-hero.png`, `site-reduced-full.png`.
- Referência publicada: `ref-1440x900-entrar.png`, `ref-390x844-entrar.png`.

O índice completo, com dimensão e KB de cada arquivo, está em **[`capturas-ui.md`](./capturas-ui.md)**.

### 11.2 Dados e scripts

- Métricas: `.data/ui/audit/metrics-{360x800,390x844,768x1024,1024x768,1440x900}.json`.
- Script principal: `.data/ui/audit.mjs` (capturas + medições + testes de menu/drawer/modal/foco).
- Axe: `.data/ui/axe.mjs`, `.data/ui/axe2.mjs`, `.data/ui/axe3.mjs`, `.data/ui/axe-menus.mjs`.
- Comparações: `.data/ui/diff-login.py`, `.data/ui/diff-login2.py`, `.data/ui/probe-live-ref.mjs`, `.data/ui/probe-ref-live.mjs`.
- Medições específicas: `.data/ui/measure-auth.mjs`, `measure-images.mjs`, `measure-sections.mjs`, `probe-charm.mjs`, `probe-eyebrow.mjs`, `probe-ref-rects.mjs`, `probe-skip` (via `test-skip.mjs`), `test-tables.mjs`, `test-kanban.mjs`, `test-dropdowns.mjs`, `test-drawer360.mjs`, `test-auth-errors.mjs`, `test-recover-success.mjs`, `test-reduced*.mjs`, `test-hover2.mjs`.
- Índice de capturas: `docs/auditoria/capturas-ui.md`.
- Este relatório: `docs/auditoria/UI-RESPONSIVIDADE.md`.

**Nenhum arquivo em `app/`, `components/`, `styles/`, `server/` ou `public/` foi criado ou alterado por esta auditoria.** As únicas escritas ocorreram em `.data/ui/` e `docs/auditoria/`.

---

## 12. Ordem sugerida de correção

1. **P0-1** — separar conteúdo do wipe do herói; capturar novamente 360/390/768/1024/1440.
2. **P1-2, P1-3, P1-14** — login: formulário acima da dobra, inputs 16 px, foco visível; revalidar 390 e 768.
3. **P1-4, P1-5, P1-12** — financeiro: tabela em largura total/cards, wrapper focável, corrigir encoding; testar 360/768/1024/1440.
4. **P1-6, P1-7, P1-8** — carrosséis e contraste do método/FAQ; reexecutar axe na landing.
5. **P1-9, P1-11, P1-13** — nav “Entrar”, retorno de foco do drawer, skip link.
6. **P1-15 + P2-11** — imagens do herói em 2×, AVIF/WebP/srcset, lazy correto; trocar as fotos fora do briefing.
7. **P2** — alvos, dois h1, nome acessível, sidebar curta, busca truncada, copy e assets mortos.

**Critério de saída:** axe sem `critical`/`serious` em `/site`, `/entrar`, `/painel`, `/clientes`, `/ordens`, `/agenda`, `/financeiro` e `/configuracoes`; nenhum overflow; formulário visível em 390×844; menu/drawer/modal com foco devolvido; textos sem mojibake; hero legível em todas as larguras.
