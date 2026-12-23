/**
 * Comparador canônico de snapshots (mesma regra do importador e do roteiro de
 * staging): ordena chaves, ordena coleções por id, normaliza null/undefined e
 * `-0`. Divergência é reportada por caminho, nunca por valor (evita PII).
 */
import { createHash } from "node:crypto";

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isInsideJsonBlob(pathParts: Array<string | number>) {
  return pathParts.some((part) => part === "before" || part === "after" || part === "checklist");
}

function sortKeyFor(value: unknown, pathParts: Array<string | number>): unknown {
  if (isObject(value)) {
    if (typeof value.id === "string") return value.id;
    if (pathParts[pathParts.length - 1] === "maintenanceContractEquipment") {
      return `${value.contractId}|${value.equipmentId}`;
    }
    if (pathParts[pathParts.length - 1] === "stageHistory") {
      return `${value.at}|${value.by}|${value.stage}`;
    }
    if (pathParts[pathParts.length - 1] === "invoices") return value.id;
  }
  return JSON.stringify(value);
}

function shouldSortArray(pathParts: Array<string | number>) {
  if (isInsideJsonBlob(pathParts)) return false;
  const last = pathParts[pathParts.length - 1];
  if (last === "segments" || last === "services") return false;
  if (pathParts.length === 1) return true;
  return last === "items" || last === "stageHistory" || last === "invoices";
}

export function canonicalize(value: unknown, pathParts: Array<string | number> = []): unknown {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) {
    const items = value.map((entry, index) => canonicalize(entry, [...pathParts, index]));
    if (shouldSortArray(pathParts)) {
      items.sort((left, right) =>
        String(sortKeyFor(left, pathParts)).localeCompare(String(sortKeyFor(right, pathParts))),
      );
    }
    return items;
  }
  if (isObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = canonicalize(value[key], [...pathParts, key]);
    }
    return out;
  }
  if (typeof value === "number" && Object.is(value, -0)) return 0;
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

export function hashCanonical(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function shortHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);
}

/** Caminhos divergentes; valores viram hash curto para não vazar PII. */
export function diffCanonical(source: unknown, target: unknown, limit = 40): string[] {
  const left = canonicalize(source);
  const right = canonicalize(target);
  const out: string[] = [];

  function walk(a: unknown, b: unknown, pathLabel: string) {
    if (out.length >= limit) return;
    if (a === null && b === null) return;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) {
        out.push(`${pathLabel}: tamanho ${a.length} na origem, ${b.length} no banco`);
      }
      const length = Math.min(a.length, b.length);
      for (let index = 0; index < length && out.length < limit; index += 1) {
        walk(a[index], b[index], `${pathLabel}[${index}]`);
      }
      return;
    }
    if (isObject(a) && isObject(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const key of [...keys].sort()) {
        if (out.length >= limit) return;
        walk(a[key], b[key], pathLabel ? `${pathLabel}.${key}` : key);
      }
      return;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      out.push(
        `${pathLabel || "<raiz>"}: origem ${a === undefined ? "<ausente>" : shortHash(a)} ` +
          `× banco ${b === undefined ? "<ausente>" : shortHash(b)}`,
      );
    }
  }

  walk(left, right, "");
  return out;
}
