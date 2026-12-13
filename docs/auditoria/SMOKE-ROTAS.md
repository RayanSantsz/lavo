# Smoke de rotas — Lavô

**Data:** 12/12/2026 · **Ambiente:** servidor local `http://localhost:3100`
**Usuário:** Carla (segunda empresa, owner) · **Método:** Playwright real, sem mock.

## Resumo

| Métrica | Desktop 1440×900 | Mobile 390×844 |
| :--- | :--- | :--- |
| Rotas testadas | 30 | 30 |
| HTTP 200 | 29 | 29 |
| 404 esperado | 1 (`/rota-que-nao-existe`) | 1 |
| Erros de console | 0 (fora o 404 proposital) | 0 |
| Overflow horizontal | 0 | 0 |
| Redirecionamento indevido para login | 0 | 0 |

## Rotas cobertas

**Autenticadas:** painel, clientes (lista, novo, perfil, editar), orçamentos
(lista, novo), ordens (lista, nova, detalhe), agenda, entregas, equipamentos
(lista, novo, detalhe, editar), contratos (lista, novo), estoque, financeiro,
relatórios, configurações, assinatura e ajuda.

**Públicas (sem sessão):** `/site`, `/entrar`, `/cadastro`, `/recuperar`,
`/design-system` e uma rota inexistente para validar o 404.

## Problemas encontrados e corrigidos

O primeiro passe, com o usuário demo, encontrou overflow horizontal em três
telas no mobile. A causa era o mesmo padrão: um `grid` sem coluna base
(`grid-cols-1`) deixava a faixa implícita crescer até o conteúdo.

| Tela | Overflow antes | Correção |
| :--- | :--- | :--- |
| `/estoque` | 199 px | `grid-cols-1` no grid principal |
| `/orcamentos/[id]` | 170 px | `grid-cols-1` no grid de conteúdo |
| `/contratos/novo` | 5 px | `grid-cols-1` na lista de equipamentos |

Depois da correção: `scrollWidth = 380` em um viewport de 390, ou seja, zero
overflow de página. A tabela de estoque continua com rolagem horizontal
interna, que é o comportamento desejado.

## O que este smoke não prova

- Não cria, edita nem exclui dados. Os fluxos de mutação ficam na suíte E2E.
- Não testa pagamento real, e-mail, WhatsApp nem Google Maps com chave.
- Não substitui o teste de segurança nem o de banco.

## Evidências

- `D:\Lavô\.data\smoke-final.json` (desktop)
- `D:\Lavô\.data\smoke-final-mobile.json` (mobile)
- Script: `D:\Lavô\.data\smoke-final.mjs`

## Como repetir

```powershell
cd D:\Lavô
$env:SMOKE_EMAIL="carla@higienizamais.com.br"
$env:SMOKE_PASSWORD="lavo1234"
$env:SMOKE_VIEW="mobile"   # omita para desktop
node .data\smoke-final2.mjs
```
