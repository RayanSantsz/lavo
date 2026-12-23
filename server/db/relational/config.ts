/**
 * Flags e configuração do provider relacional.
 *
 * Default preservado: sem `LAVO_DB_PROVIDER`, o app continua em `file`
 * (desenvolvimento/teste) ou `postgres` (jsonb) quando configurado. O modo
 * relacional só liga com opt-in explícito.
 */
export type DbProvider = "file" | "postgres" | "relational";

export interface ProviderInput {
  requested?: string;
  nodeEnv?: string;
  hasDatabaseUrl: boolean;
  /** `LAVO_TEST_DB=1`: permite testar um banco real sob NODE_ENV=test. */
  allowTestDb: boolean;
}

export function resolveDbProvider(input: ProviderInput): DbProvider {
  const requested = (input.requested ?? "").trim().toLowerCase();
  const nodeEnv = input.nodeEnv ?? process.env.NODE_ENV;
  const isTest = nodeEnv === "test";
  const isProduction = nodeEnv === "production";

  if (requested === "relational") {
    if (!input.hasDatabaseUrl) {
      throw new Error("LAVO_DB_PROVIDER=relational exige DATABASE_URL configurada.");
    }
    if (isTest && !input.allowTestDb) {
      throw new Error(
        "LAVO_DB_PROVIDER=relational em NODE_ENV=test exige LAVO_TEST_DB=1 (evita tocar banco por acidente).",
      );
    }
    return "relational";
  }

  if (requested === "postgres") {
    // Comportamento histórico: teste não abre o banco sem opt-in.
    if (isTest && !input.allowTestDb) return "file";
    if (!input.hasDatabaseUrl) {
      throw new Error("LAVO_DB_PROVIDER=postgres exige DATABASE_URL configurada.");
    }
    return "postgres";
  }

  if (requested && requested !== "file") {
    throw new Error(
      `LAVO_DB_PROVIDER inválido: "${input.requested}". Use file, postgres ou relational.`,
    );
  }

  // Em produção com banco configurado, esquecer a flag não pode cair em file
  // silenciosamente (o filesystem da Vercel é efêmero e some a cada deploy).
  if (isProduction && input.hasDatabaseUrl && requested !== "file") {
    throw new Error(
      "Em produção com DATABASE_URL definida, defina LAVO_DB_PROVIDER=postgres ou relational.",
    );
  }

  return "file";
}

export interface RelationalFlags {
  shadow: boolean;
  /** Falha do espelho derruba a transação (staging/CI). */
  strict: boolean;
  /** Confere snapshot × linhas escritas dentro da transação. */
  verify: boolean;
}

export function resolveRelationalFlags(input: {
  shadow?: string;
  strict?: string;
  verify?: string;
  nodeEnv?: string;
}): RelationalFlags {
  const nodeEnv = input.nodeEnv ?? process.env.NODE_ENV;
  const strict =
    input.strict === "1" ? true : input.strict === "0" ? false : nodeEnv !== "production";
  return {
    shadow: input.shadow === "1",
    strict,
    verify: input.verify === "1",
  };
}

export interface RelationalConfig {
  databaseUrl: string;
  schema: string;
  ssl: false | { rejectUnauthorized: boolean };
  max: number;
  /** Troca de role só para ensaio local (ex.: postgres → lavo_app). */
  role: string | null;
  flags: RelationalFlags;
  applicationName: string;
}

const SCHEMA_PATTERN = /^[a-z_][a-z0-9_]{0,62}$/;
const ROLE_PATTERN = /^[a-z_][a-z0-9_]{0,62}$/;
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function env(name: string): string | undefined {
  const value = process.env[name];
  return value == null || value.trim() === "" ? undefined : value.trim();
}

/**
 * Teste nunca aponta para o projeto publicado por acidente. Staging local
 * (127.0.0.1) passa; host remoto exige opt-in explícito.
 */
export function assertSafeRelationalUrl(url: string, nodeEnv?: string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("DATABASE_URL inválida para o provider relacional.");
  }
  if (!parsed.protocol.startsWith("postgres")) {
    throw new Error("DATABASE_URL precisa ser postgres:// ou postgresql://.");
  }
  const envName = nodeEnv ?? process.env.NODE_ENV;
  if (envName === "test") {
    if (!LOCAL_HOSTS.has(parsed.hostname) && process.env.LAVO_ALLOW_REMOTE_TEST_DB !== "1") {
      throw new Error(
        "Recusado: teste relacional exige host local (127.0.0.1/localhost) ou LAVO_ALLOW_REMOTE_TEST_DB=1.",
      );
    }
  }
}

export function relationalConfigFromEnv(): RelationalConfig {
  const databaseUrl = env("LAVO_RELATIONAL_DATABASE_URL") ?? env("DATABASE_URL");
  if (!databaseUrl) {
    throw new Error("Provider relacional exige DATABASE_URL (ou LAVO_RELATIONAL_DATABASE_URL).");
  }
  assertSafeRelationalUrl(databaseUrl);

  const schema = env("LAVO_DB_SCHEMA") ?? "public";
  if (!SCHEMA_PATTERN.test(schema)) {
    throw new Error(`LAVO_DB_SCHEMA inválido: ${schema}. Use [a-z_][a-z0-9_]*.`);
  }

  const role = env("LAVO_DB_ROLE") ?? null;
  if (role && !ROLE_PATTERN.test(role)) {
    throw new Error(`LAVO_DB_ROLE inválido: ${role}. Use [a-z_][a-z0-9_]*.`);
  }

  const ssl = process.env.LAVO_DB_SSL === "disable" ? false : { rejectUnauthorized: false };

  return {
    databaseUrl,
    schema,
    ssl,
    max: 3,
    role,
    flags: resolveRelationalFlags({
      shadow: process.env.LAVO_RELATIONAL_SHADOW,
      strict: process.env.LAVO_RELATIONAL_STRICT,
      verify: process.env.LAVO_RELATIONAL_VERIFY,
    }),
    applicationName: "lavo-web-relational",
  };
}
