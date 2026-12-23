// @vitest-environment node
/**
 * O provider de arquivo pode ser carregado em bundles diferentes (ação, rota,
 * página). O cache em memória de um não pode esconder a escrita do outro —
 * foi assim que um logout deixou a API autenticando com sessionVersion velho.
 */
import { describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import { __resetCacheForTests, dbInfo, readDb, resetDb } from "@/server/db/store";

describe("cache do provider de arquivo", () => {
  it("recarrega quando outro bundle grava o arquivo", async () => {
    __resetCacheForTests();
    await resetDb();
    const original = await readDb();
    const info = await dbInfo();
    expect(info.provider).toBe("file");

    const before = original.users.find((user) => user.id === "usr_marcos")?.sessionVersion ?? 0;
    const changed = { ...original, users: original.users.map((user) => (user.id === "usr_marcos" ? { ...user, sessionVersion: before + 7 } : user)) };

    await new Promise((resolve) => setTimeout(resolve, 20));
    await fs.writeFile(info.path, JSON.stringify(changed, null, 2), "utf8");

    const reloaded = await readDb();
    expect(reloaded.users.find((user) => user.id === "usr_marcos")?.sessionVersion).toBe(before + 7);
  });
});
