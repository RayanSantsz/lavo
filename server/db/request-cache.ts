import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Cache por requisição para código fora do render dos Server Components
 * (route handlers e ações). O React `cache` cobre o RSC; nas rotas de API não
 * há dispatcher, então o mesmo documento era lido várias vezes por chamada.
 */
const storage = new AsyncLocalStorage<Map<string, Promise<unknown>>>();

export function withRequestCache<T>(fn: () => Promise<T>): Promise<T> {
  if (storage.getStore()) return fn();
  return storage.run(new Map(), fn);
}

export function memoizeRequest<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const store = storage.getStore();
  if (!store) return fn();
  const cached = store.get(key);
  if (cached) return cached as Promise<T>;
  const promise = fn();
  store.set(key, promise);
  return promise;
}
