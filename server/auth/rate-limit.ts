/**
 * Rate limit em memória, por processo.
 *
 * Limitação conhecida: em serverless/múltiplas instâncias cada processo tem seu
 * próprio contador. Serve para encarecer força bruta e abuso casual; a proteção
 * distribuída exige Redis/KV no edge ou no provedor (Piloto/Synapse).
 */
export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export interface RateLimiterOptions {
  limit: number;
  windowMs: number;
  /** Teto de chaves para não transformar o limiter em vetor de memória. */
  maxKeys?: number;
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitDecision;
  reset(): void;
  size(): number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter({
  limit,
  windowMs,
  maxKeys = 10_000,
}: RateLimiterOptions): RateLimiter {
  if (!Number.isFinite(limit) || limit <= 0) throw new Error("limit inválido");
  if (!Number.isFinite(windowMs) || windowMs <= 0) throw new Error("windowMs inválido");

  const buckets = new Map<string, Bucket>();

  function enforceCap() {
    // Descarta as chaves mais antigas por ordem de inserção. Um atacante não
    // consegue crescer a memória sem limite.
    while (buckets.size > maxKeys) {
      const oldest = buckets.keys().next().value;
      if (oldest === undefined) break;
      buckets.delete(oldest);
    }
  }

  function prune(now: number) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
    enforceCap();
  }

  return {
    check(key: string, now = Date.now()): RateLimitDecision {
      prune(now);

      const existing = buckets.get(key);
      if (!existing || existing.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        enforceCap();
        return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterMs: 0 };
      }

      if (existing.count >= limit) {
        return { allowed: false, remaining: 0, retryAfterMs: Math.max(0, existing.resetAt - now) };
      }

      existing.count += 1;
      return {
        allowed: true,
        remaining: Math.max(0, limit - existing.count),
        retryAfterMs: 0,
      };
    },
    reset() {
      buckets.clear();
    },
    size() {
      return buckets.size;
    },
  };
}

/** IP do cliente atrás de proxy. `x-forwarded-for` é confiável apenas atrás do proxy. */
export function getClientIp(headersLike: { get(name: string): string | null }): string {
  const forwarded = headersLike.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headersLike.get("x-real-ip")?.trim() || "unknown";
}
