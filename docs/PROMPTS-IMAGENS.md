# Prompts para as fotos do Lavô

Este arquivo é o briefing de direção de arte para gerar (ou fotografar) as
imagens da landing e do login. A ideia é sair do "render de banco de imagens"
e chegar em fotografia editorial de interiores brasileiros, com a mesma luz,
paleta e lente em todas as peças.

## Regra de ouro

Todas as imagens compartilham o mesmo bloco de estilo. Cole o bloco **sempre**
antes do prompt específico. Sem ele, cada foto sai com uma temperatura e uma
lente diferentes.

### Bloco de estilo (copiar em todas)

```text
editorial interior photography, Brazilian middle-class home, warm natural
window light from the left, soft late-afternoon shadows, cream linen sofa with
visible fabric texture, deep forest-green wall (#0B2A24), light oak floor,
mint-teal accents used sparingly, 35mm lens, f/2.8, eye-level camera, shallow
depth of field, realistic materials, fine film grain, muted warm color grade,
no text, no logos, no people looking at camera
```

### Negativo (copiar em todas)

```text
--no text, watermark, logo, deformed furniture, warped cushions, extra legs,
floating objects, plastic skin, oversaturated colors, HDR halo, fisheye,
cluttered background, visible AI artifacts, blurry foreground, duplicate
objects, cheap stock-photo smile, neon lighting
```

> Dica: gere em 2× a resolução final e reduza com nitidez. Para JPG, exporte
> qualidade 82–88 e mantenha abaixo de 350 KB por imagem de landing.

---

## 1. Login — sala com sofá e ar-condicionado

**Arquivo:** `public/landing/auth-lounge.jpg` · **Proporção:** 3:2 paisagem
(1800×1200) · **Uso:** metade esquerda da tela de login, faixa inferior wide.

```text
A calm living room seen from a low three-quarter angle: a cream bouclé sofa
with two linen cushions in the foreground, a slim white split air conditioner
mounted on the deep green wall above it, a large monstera in a terracotta pot
to the right, a black arc floor lamp and a small oak shelf with books and
ceramics to the left, a textured wool rug on light oak floor, curtain edge
with soft daylight on the far right. No people. Wide landscape composition,
with the lower left corner calm enough for a short caption.
```

**Aceite:** o sofá não pode parecer plastificado; o split precisa ter persiana
visível e proporção real (não um bloco branco); a parede verde deve bater com
`#0B2A24`; o corte precisa funcionar em uma faixa larga, não em retrato.

---

## 2. Hero — antes e depois (par)

**Arquivos:** `public/landing/header-sujo.jpg` e `header-limpo.jpg`
**Proporção:** 16:9 (1920×1080) · **Uso:** herói com wipe de pêndulo.

### 2a. Antes (sofá sujo)

```text
Same living room, same camera position and lens as the clean version. The cream
sofa now shows honest wear: dull fabric, faint coffee stain on the seat, slightly
sagging cushions, a throw blanket crumpled, dust visible in the window light.
Late afternoon sun, slightly cooler shadows. No people, no cleaning products.
```

### 2b. Depois (sofá limpo)

```text
Same living room, same camera position and lens. The cream sofa is freshly
cleaned: fabric looks soft and evenly toned, cushions plumped, stain gone, a
folded throw in mint-teal on the armrest, small vase with eucalyptus on the side
table. Warm inviting light, crisp fabric texture. No people, no cleaning products.
```

**Aceite:** as duas imagens precisam alinhar paredes, móveis e perspectiva. Gere
a "limpa" primeiro e use como referência (img2img) para a "suja".

---

## 3. Módulos da landing (8 fotos)

**Proporção:** 3:2 (1500×1000), recorte central · **Uso:** cards do deck.

### 3a. Clientes — `ph-clientes.jpg`

```text
A sunlit corner of a living room used as a small home office: cream sofa,
side table with a closed notebook, a ceramic cup, a fabric swatch book and a
pair of reading glasses. Soft green wall, plant shadow on the wall. Feels like
a real customer visit, not a catalog.
```

### 3b. Orçamentos — `ph-orcamentos.jpg`

```text
Top-down flat lay on an oak workbench: three fabric swatches (cream, sand,
mint), a measuring tape, a clipboard with blank paper, a pencil, a small
upholstery foam sample and scissors. Warm side light, deep green background
edge, no text on the paper.
```

### 3c. Ordens — `ph-ordens.jpg`

```text
An upholstered dining chair mid-restoration in a small workshop: exposed
webbing, a staple gun, rolled cream fabric, wood shavings, warm task lamp.
Hands out of frame. Documentary feel, honest dust, no glamour.
```

### 3d. Agenda — `ph-agenda.jpg`

```text
A dispatcher's desk in the morning: open paper week planner with blank blocks,
a phone showing a map (no readable UI), keys, a small route sketch, a cup of
coffee, a green work glove. Soft window light, shallow depth of field.
```

### 3e. Estoque — `ph-estoque.jpg`

```text
A neatly organized storage shelf: rolled upholstery fabrics in cream and sage,
stacked foam blocks, amber spray bottles with blank labels, folded microfiber
cloths, a labeled bin. Warm workshop light, deep green wall behind.
```

### 3f. Financeiro — `ph-financeiro.jpg`

```text
A small business owner's desk at closing time: calculator, neat paper receipts,
a leather notebook, a pen, coins in a ceramic dish, a laptop edge with no
readable screen. Warm lamp light against cool window light, calm and organized.
```

### 3g. Equipamentos — `ph-equipamentos.jpg`

```text
A bright apartment living room with a modern white split air conditioner above
a cream sofa, remote on the side table, sheer curtain moving slightly, plant in
the corner. Clean, real, no people, no brand marks on the unit.
```

### 3h. Contratos — `ph-contratos.jpg`

```text
A calm preventive-maintenance scene: split air conditioner recently serviced,
a neat folder and a pen on the dining table, a small calendar with blank squares,
cream sofa in the background, soft morning light. Suggests routine, not urgency.
```

---

## 4. Serviços (5 fotos)

**Proporção:** 4:5 (1200×1500), recorte à esquerda · **Uso:** cards que se
sobrepõem no scroll.

### 4a. Checklist — `sv-checklist.jpg`

```text
A professional in a plain sage work shirt cleaning a cream sofa with a compact
extraction machine, seen from the side, face out of frame. Gloved hand, honest
foam line on the fabric, drop cloth on the floor, warm home light. Documentary
style, no logo on clothing.
```

### 4b. Reforma — `sv-reforma.jpg`

```text
Close view of hands (no face) sewing a cream upholstery cover on an industrial
sewing machine in a small workshop, fabric folds, thread spools, warm task lamp,
shallow depth of field. Craft, precision, no glamour.
```

### 4c. Orçamento — `sv-orcamento.jpg`

```text
A fabric swatch being held against a sofa arm by a hand, three options fanned
out, measuring tape on the seat, soft window light. Focus on texture and choice,
not on the person.
```

### 4d. Agenda — `sv-agenda.jpg`

```text
Two technicians in plain sage uniforms carrying a folded drop cloth and a
compact machine through a bright apartment hallway, seen from behind, faces not
visible, morning light, real proportions, no logos.
```

### 4e. Financeiro — `sv-financeiro.jpg`

```text
A quiet end-of-day scene in a small workshop office: open notebook with columns
(no readable numbers), calculator, coffee cup, keys, warm lamp, deep green wall.
Feels like a business that has its month under control.
```

---

## 5. Estúdio / marca (4 fotos)

**Proporção:** 1:1 (1200×1200) · **Uso:** seção "Na prática" e bastidores.

- `st-lounge.jpg`: retrato do sofá cream contra parede verde, luz lateral, sem gente.
- `st-oficina.jpg`: bancada de oficina organizada, ferramentas, tecidos enrolados.
- `st-marcenaria.jpg`: detalhe de pé de sofá de madeira e tecido sendo fixado.
- `st-luz.jpg`: detail da persiana do split com a luz da tarde, poeira fina no ar.

```text
Same editorial style, square crop, one clear subject, lots of negative space,
deep green and cream palette, warm side light, no text, no people.
```

---

## 6. Histórias (4 fotos)

**Proporção:** 4:3 (1200×900) · **Uso:** cards de conteúdo.

- `story-fotos.jpg`: antes/depois de um braço de sofá, mesma luz e ângulo.
- `story-os.jpg`: prancheta de oficina com etapas (sem texto legível).
- `story-pix.jpg`: celular sobre a mesa com comprovante abstrato (sem UI real).
- `story-preco.jpg`: amostras de tecido com etiquetas em branco e trena.

---

## 7. Imagem social (OG)

**Arquivo:** `public/og-lavo.jpg` · **Proporção:** 1200×630 · **Uso:** WhatsApp,
LinkedIn, X.

```text
Wide editorial shot of the cream sofa and green wall from the login image, with
the right third kept calm and dark for a headline overlay. No text baked in.
```

---

## Checklist de aceite (para todas)

- [ ] Mesma paleta: creme `#F8F5EA`, verde `#0B2A24`, menta `#47D7B8`.
- [ ] Mesma luz: janela à esquerda, sombras suaves, sem HDR.
- [ ] Nenhum texto, marca ou logo gerado.
- [ ] Mãos e móveis sem deformação (inspecionar em 200%).
- [ ] Sofá com textura de tecido visível, não plástico.
- [ ] Recorte funciona no mobile (assunto principal no terço central).
- [ ] Peso final < 350 KB e `alt` descritivo em português.

## Onde trocar

| Imagem | Arquivo | Onde aparece |
| :--- | :--- | :--- |
| Login | `public/landing/auth-lounge.jpg` | `app/(auth)/layout.tsx` |
| Hero antes/depois | `public/landing/header-sujo.jpg`, `header-limpo.jpg` | `app/site/page.tsx` |
| Módulos | `public/landing/ph-*.jpg` | `app/site/page.tsx` (`MODULES`) |
| Serviços | `public/landing/sv-*.jpg` | `app/site/page.tsx` (`SERVICES`) |
| Estúdio | `public/landing/st-*.jpg` | `app/site/page.tsx` |
| Histórias | `public/landing/story-*.jpg` | `app/site/page.tsx` |

Depois de trocar, rode `npm run build` e confira a landing em 390 px e 1440 px.
