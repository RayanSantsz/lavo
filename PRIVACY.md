# Privacidade e LGPD

A política publicada ao usuário está em [`/privacidade`](app/(legal)/privacidade/page.tsx) (e os
termos em `/termos`). Este documento é o resumo técnico para quem desenvolve e opera o Lavô.

## Papéis

- **Empresa contratante (tenant):** controladora dos dados dos seus clientes e da sua operação.
- **Lavô:** operadora desses dados (trata para prestar o serviço); controladora dos dados de
  cadastro e uso da própria plataforma.

## Dados tratados

Usuários da conta (nome, e-mail, telefone, função, hash de senha), clientes da contratante (nome,
CPF/CNPJ, telefone, e-mail, endereço, observações), operação (orçamentos, OS, peças, etapas,
checklists, medições, agenda, contratos), fotos, financeiro (pagamentos, faturas, despesas),
auditoria e logs técnicos. Mapa completo em [`docs/SECURITY.md`](docs/SECURITY.md) §4.

## Regras para código

- Minimização: colete só o necessário e não envie dados pessoais para logs, auditoria ou
  ferramentas externas.
- Auditoria sem PII: guarde `customerId` e campos alterados, não nome/telefone.
- Consentimento: marcar concede; desmarcar **revoga** (`source: "revogacao"`).
- Exportação do titular: `GET /api/clientes/[id]/exportar` (JSON, `customers:write`, escopado ao
  tenant, sem token público nem chave de storage).
- Retenção: cliente com soft delete há mais de 30 dias é pseudonimizado e tem locais/fotos/notas
  removidos; financeiro 5 anos; auditoria 2 anos (5 se financeiro). Execução:
  `node scripts/lgpd-expurgo.mjs` (dry-run) e `--apply` (aprovação do dono).
- Incidente com dado pessoal: conter, avaliar risco, registrar sem PII, comunicar a contratante e
  avaliar comunicação à ANPD/titulares conforme o prazo vigente; acionar o jurídico do dono.

## Contato

Dúvidas de privacidade: canal de suporte da conta ou `contato@lavoservicos.com.br`. A empresa contratante
indica seu encarregado (DPO). O texto legal publicado deve ser revisto pelo jurídico do dono antes
do go-live.
