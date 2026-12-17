# QA de telas — execução automática

**Gerado em:** 17/12/2026, 00:13:44  
**Ambiente:** `http://localhost:3301`  
**Usuário:** `marcos@lavo.com.br`  
**Autenticação:** sessão válida  
**Método:** Playwright, somente leitura, sem criar ou alterar dados.

## Resumo

| Largura | Rotas | Verdes | Erros de console | Overflow |
| ---: | ---: | ---: | ---: | ---: |
| 390 px | 35 | 35 | 0 | 0 |
| 768 px | 35 | 35 | 0 | 0 |
| 1440 px | 37 | 37 | 0 | 0 |

**Total:** 107/107 rotas sem erro.

## Login

- `<h1>` na tela: **1** (esperado: 1).
- Fonte do input: **16 px** (esperado: 16 px ou mais, sem zoom no iOS).

## Menu mobile da landing

| Item | Resultado |
| :--- | :--- |
| Botão de menu visível em 390 px | sim |
| Abre o painel | sim |
| Efeito líquido montado | sim |
| Escape devolve o foco ao botão | sim |

## 404 em detalhe inexistente

| Rota | Status | Esperado |
| :--- | ---: | ---: |
| `/clientes/00000000-0000-0000-0000-000000000000` | 404 | 404 |
| `/orcamentos/00000000-0000-0000-0000-000000000000` | 404 | 404 |
| `/ordens/00000000-0000-0000-0000-000000000000` | 404 | 404 |
| `/equipamentos/00000000-0000-0000-0000-000000000000` | 404 | 404 |
| `/contratos/00000000-0000-0000-0000-000000000000` | 404 | 404 |

> **Status:** corrigido na Fase 1. Os `loading.tsx` de segmento foram removidos e `/orcamentos/[id]` passou a chamar `notFound()`; as cinco rotas inexistentes respondem 404 no build de produção.

## Falhas

Nenhuma.

## Rotas testadas

- `/site` — Landing
- `/entrar` — Login
- `/cadastro` — Cadastro
- `/recuperar` — Recuperar senha
- `/termos` — Termos de uso
- `/privacidade` — Política de privacidade
- `/design-system` — Design system
- `/` — Painel
- `/clientes` — Clientes
- `/clientes/novo` — Novo cliente
- `/orcamentos` — Orçamentos
- `/orcamentos/novo` — Novo orçamento
- `/ordens` — Ordens de serviço
- `/ordens/nova` — Nova OS
- `/agenda` — Agenda
- `/entregas` — Entregas
- `/equipamentos` — Equipamentos
- `/equipamentos/novo` — Novo equipamento
- `/contratos` — Contratos
- `/contratos/novo` — Novo contrato
- `/estoque` — Estoque
- `/financeiro` — Financeiro
- `/relatorios` — Relatórios
- `/configuracoes` — Configurações
- `/assinatura` — Assinatura
- `/ajuda` — Ajuda
- `/clientes/cus_92b89bb6-7d7a-4ac0-921e-f64e9c2f344a` — Detalhe do cliente
- `/clientes/cus_92b89bb6-7d7a-4ac0-921e-f64e9c2f344a/editar` — Editar cliente
- `/orcamentos/qte_cc4fbd52-4e2f-490e-927a-ff5713235736` — Detalhe do orçamento
- `/orcamentos/qte_cc4fbd52-4e2f-490e-927a-ff5713235736/pdf` — Orçamento em PDF
- `/ordens/os_2113` — Detalhe da OS
- `/equipamentos/eqp_01` — Detalhe do equipamento
- `/equipamentos/eqp_01/editar` — Editar equipamento
- `/contratos/ctr_01` — Detalhe do contrato
- `/contratos/ctr_01/editar` — Editar contrato
- `/contratos/ctr_01/pmoc` — PMOC do contrato
- `/orcamento/aEx-EddySdMl5HMEU7yloUTe6aIvibaR` — Link público do orçamento

## Limites

- Não testa criação, edição nem exclusão (isso é papel da suíte E2E, que hoje grava no banco demo).
- As páginas de impressão (`/pdf` e `/pmoc`) são testadas a partir de 1024 px; no celular elas rolam de propósito, como uma folha A4.
- Não testa pagamento real, e-mail, WhatsApp nem Google Maps com chave.
- Rotas autenticadas falham se forem redirecionadas para `/entrar`.

## Como repetir

```powershell
cd D:\Lavô
npm run qa:telas
```
