# Google Maps no Lavô

O Lavô já monta endereço, link de busca e link de rota sem chave nenhuma. Com a
chave do Google Maps, o perfil do cliente passa a exibir também o **mapa
interativo** no cartão "Localização".

## O que está ligado hoje

| Peça | Onde | Precisa de chave? |
| :--- | :--- | :--- |
| Endereço formatado | `lib/maps.ts` | Não |
| "Abrir no Google Maps" | `app/(app)/clientes/[id]` e mapa | Não |
| "Traçar rota" | `https://www.google.com/maps/dir/?api=1` | Não |
| Mapa embutido | `components/feature/maps/address-map.tsx` | **Sim** |

Sem chave, o cartão mostra o endereço e os dois links. Nada quebra.

## Passo a passo (Google Cloud)

1. Abra <https://console.cloud.google.com/> e crie (ou selecione) um projeto.
2. Ative o faturamento. O Google exige cartão, mas a faixa gratuita mensal
   cobre com folga o uso de um mapa por perfil de cliente.
3. Em **APIs e serviços → Biblioteca**, ative:
   - **Maps Embed API** (obrigatória para o mapa dentro do sistema)
   - **Geocoding API** (opcional, para guardar latitude/longitude e calcular rota)
4. Em **APIs e serviços → Credenciais → Criar credenciais → Chave de API**.
5. Restrinja a chave:
   - **Restrições de aplicativo:** Sites HTTP (referrers)
   - Inclua `http://localhost:3001/*`, `https://lavo-six.vercel.app/*`,
     `https://xn--lav-mna.com/*` (lavô.com) e `https://lavô.com/*`.
   - **Restrições de API:** marque somente `Maps Embed API`
     (e `Geocoding API`, se usar).
6. Copie a chave para `.env.local`:

   ```bash
   NEXT_PUBLIC_GOOGLE_MAPS_API_KEY="AIza..."
   ```

7. Na Vercel: **Project → Settings → Environment Variables**, adicione a mesma
   variável em Production, Preview e Development, e faça um novo deploy.
8. Teste em `/clientes/<id>`: o mapa deve aparecer no cartão "Localização".

## Custo e limites

- O Maps Embed API tem cota gratuita mensal. Defina um **orçamento com alerta**
  no Google Cloud para não ser surpreendido.
- O `NEXT_PUBLIC_` aparece no HTML; isso é esperado. A proteção real é a
  restrição por referrer e por API.
- Nunca use uma chave sem restrição em produção.

## Erros comuns

| Sintoma | Causa provável |
| :--- | :--- |
| Mapa cinza com "This page can't load Google Maps correctly" | chave inválida, API não ativada ou faturamento pendente |
| `RefererNotAllowedMapError` | domínio fora da lista de referrers |
| Mapa não aparece no deploy | variável não configurada na Vercel ou deploy antigo |
| Cartão mostra só o endereço | `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` vazia |

## Próximo passo (fase de rotas)

Com a **Geocoding API**, o próximo incremento guarda `latitude`/`longitude` no
endereço do cliente e desenha a rota do dia. O campo já existe em
`Address` (`domain/entities.ts`), então não há migração de banco.
