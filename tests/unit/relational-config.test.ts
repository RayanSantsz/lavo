import { afterEach, describe, expect, it } from "vitest";
import {
  assertSafeRelationalUrl,
  resolveDbProvider,
  resolveRelationalFlags,
} from "@/server/db/relational/config";

const originalEnv = { ...process.env };

afterEach(() => {
  process.env.LAVO_ALLOW_REMOTE_TEST_DB = originalEnv.LAVO_ALLOW_REMOTE_TEST_DB;
  if (originalEnv.LAVO_ALLOW_REMOTE_TEST_DB === undefined) delete process.env.LAVO_ALLOW_REMOTE_TEST_DB;
});

describe("resolução do provider", () => {
  it("mantém file como default fora de produção com banco configurado", () => {
    expect(resolveDbProvider({ nodeEnv: "test", hasDatabaseUrl: false, allowTestDb: false })).toBe(
      "file",
    );
    expect(resolveDbProvider({ nodeEnv: "development", hasDatabaseUrl: true, allowTestDb: false })).toBe(
      "file",
    );
    expect(
      resolveDbProvider({
        requested: "file",
        nodeEnv: "production",
        hasDatabaseUrl: true,
        allowTestDb: false,
      }),
    ).toBe("file");
  });

  it("falha explícito em produção quando há DATABASE_URL e a flag foi omitida ou inválida", () => {
    expect(() =>
      resolveDbProvider({ nodeEnv: "production", hasDatabaseUrl: true, allowTestDb: false }),
    ).toThrow(/LAVO_DB_PROVIDER=postgres ou relational/);
    expect(() =>
      resolveDbProvider({
        requested: "postgresql",
        nodeEnv: "production",
        hasDatabaseUrl: true,
        allowTestDb: false,
      }),
    ).toThrow(/inválido/);
  });

  it("postgres não abre banco em teste sem opt-in", () => {
    expect(
      resolveDbProvider({
        requested: "postgres",
        nodeEnv: "test",
        hasDatabaseUrl: false,
        allowTestDb: false,
      }),
    ).toBe("file");
    expect(
      resolveDbProvider({
        requested: "postgres",
        nodeEnv: "test",
        hasDatabaseUrl: true,
        allowTestDb: true,
      }),
    ).toBe("postgres");
  });

  it("relational exige URL e opt-in explícito em teste", () => {
    expect(() =>
      resolveDbProvider({
        requested: "relational",
        nodeEnv: "production",
        hasDatabaseUrl: false,
        allowTestDb: false,
      }),
    ).toThrow(/DATABASE_URL/);

    expect(() =>
      resolveDbProvider({
        requested: "relational",
        nodeEnv: "test",
        hasDatabaseUrl: true,
        allowTestDb: false,
      }),
    ).toThrow(/LAVO_TEST_DB/);

    expect(
      resolveDbProvider({
        requested: "relational",
        nodeEnv: "test",
        hasDatabaseUrl: true,
        allowTestDb: true,
      }),
    ).toBe("relational");
  });

  it("relational é o provider de produção quando solicitado", () => {
    expect(
      resolveDbProvider({
        requested: "relational",
        nodeEnv: "production",
        hasDatabaseUrl: true,
        allowTestDb: false,
      }),
    ).toBe("relational");
  });
});

describe("flags do espelho", () => {
  it("strict é o default fora de produção e desliga com 0 explícito", () => {
    expect(resolveRelationalFlags({ nodeEnv: "development" }).strict).toBe(true);
    expect(resolveRelationalFlags({ nodeEnv: "production" }).strict).toBe(false);
    expect(resolveRelationalFlags({ nodeEnv: "production", strict: "1" }).strict).toBe(true);
    expect(resolveRelationalFlags({ nodeEnv: "development", strict: "0" }).strict).toBe(false);
  });

  it("shadow e verify são opt-in", () => {
    expect(resolveRelationalFlags({}).shadow).toBe(false);
    expect(resolveRelationalFlags({ shadow: "1" }).shadow).toBe(true);
    expect(resolveRelationalFlags({ verify: "1" }).verify).toBe(true);
  });
});

describe("guarda de URL", () => {
  const local = "postgresql://lavo_app@127.0.0.1:55432/lavo_staging";
  const remote = "postgresql://lavo_app@db.example.com:5432/lavo";

  it("aceita staging local", () => {
    expect(() => assertSafeRelationalUrl(local, "test")).not.toThrow();
  });

  it("recusa host remoto em teste sem opt-in", () => {
    delete process.env.LAVO_ALLOW_REMOTE_TEST_DB;
    expect(() => assertSafeRelationalUrl(remote, "test")).toThrow(/host local/);
  });

  it("aceita host remoto com opt-in consciente", () => {
    process.env.LAVO_ALLOW_REMOTE_TEST_DB = "1";
    expect(() => assertSafeRelationalUrl(remote, "test")).not.toThrow();
  });

  it("recusa protocolo que não é Postgres", () => {
    expect(() => assertSafeRelationalUrl("mysql://x", "production")).toThrow(/postgres/);
  });
});
