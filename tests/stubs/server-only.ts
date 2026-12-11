/**
 * Stub de `server-only` para testes.
 *
 * O pacote real lança erro ao ser importado fora do runtime de Server Components.
 * Nos testes precisamos importar `server/db/store.ts` e `server/data/queries.ts`.
 * O alias fica em `vitest.config.ts`.
 */
export {};
