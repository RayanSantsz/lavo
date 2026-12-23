/**
 * O pooler do Supabase em modo sessão aceita 15 clientes simultâneos. Quando
 * instâncias serverless warm seguram conexões, uma conexão nova pode ser
 * recusada com EMAXCONNSESSION por alguns instantes. Uma nova tentativa curta
 * evita transformar essa disputa momentânea em erro de página.
 */
export function isPoolExhaustedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return (
    code === "XX000" &&
    typeof message === "string" &&
    message.includes("max clients reached in session mode")
  );
}

export interface RetryPoolConnectOptions {
  attempts?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function retryPoolConnect<T>(
  connect: () => Promise<T>,
  options: RetryPoolConnectOptions = {},
): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 4);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 150);
  const sleep = options.sleep ?? defaultSleep;
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await connect();
    } catch (error) {
      lastError = error;
      if (!isPoolExhaustedError(error) || attempt === attempts) throw error;
      await sleep(baseDelayMs * 2 ** (attempt - 1));
    }
  }

  throw lastError;
}
