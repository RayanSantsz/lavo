import { describe, expect, it, vi } from "vitest";
import { isPoolExhaustedError, retryPoolConnect } from "@/server/db/pool-retry";

function poolExhausted() {
  return Object.assign(new Error("(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15"), {
    code: "XX000",
  });
}

describe("retryPoolConnect", () => {
  it("reconhece apenas o erro de esgotamento do pooler em modo sessão", () => {
    expect(isPoolExhaustedError(poolExhausted())).toBe(true);
    expect(isPoolExhaustedError(Object.assign(new Error("password authentication failed"), { code: "28P01" }))).toBe(false);
    expect(isPoolExhaustedError(Object.assign(new Error("relation does not exist"), { code: "XX000" }))).toBe(false);
    expect(isPoolExhaustedError(null)).toBe(false);
    expect(isPoolExhaustedError("EMAXCONNSESSION")).toBe(false);
  });

  it("repete a conexão com espera crescente e devolve o cliente quando uma vaga libera", async () => {
    const client = { id: "client-1" };
    const connect = vi
      .fn<() => Promise<typeof client>>()
      .mockRejectedValueOnce(poolExhausted())
      .mockRejectedValueOnce(poolExhausted())
      .mockResolvedValueOnce(client);
    const sleep = vi.fn(async (_ms: number) => undefined);

    await expect(retryPoolConnect(connect, { sleep })).resolves.toBe(client);
    expect(connect).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([150, 300]);
  });

  it("não repete erros que não sejam de pool cheio", async () => {
    const error = Object.assign(new Error("password authentication failed"), { code: "28P01" });
    const connect = vi.fn(async () => {
      throw error;
    });
    const sleep = vi.fn(async (_ms: number) => undefined);

    await expect(retryPoolConnect(connect, { sleep })).rejects.toBe(error);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("desiste após o número máximo de tentativas e propaga o último erro", async () => {
    const last = poolExhausted();
    const connect = vi
      .fn<() => Promise<never>>()
      .mockRejectedValueOnce(poolExhausted())
      .mockRejectedValueOnce(poolExhausted())
      .mockRejectedValueOnce(last);
    const sleep = vi.fn(async (_ms: number) => undefined);

    await expect(retryPoolConnect(connect, { attempts: 3, baseDelayMs: 100, sleep })).rejects.toBe(last);
    expect(connect).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([100, 200]);
  });
});
