import "server-only";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { stripImageMetadata } from "@/server/storage/image-metadata";

/** Limite de 8 MB por foto (contrato de upload). */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

const EXTENSION_BY_TYPE: Record<AllowedImageType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function isAllowedImageType(value: string): value is AllowedImageType {
  return (ALLOWED_IMAGE_TYPES as readonly string[]).includes(value);
}

function uploadRoot(): string {
  const configured = process.env.LAVO_UPLOAD_DIR;
  return configured ? path.resolve(configured) : path.join(process.cwd(), "storage", "uploads");
}

/** Remove acentos, separadores e caracteres de controle do nome enviado. */
export function sanitizeFileName(name: string): string {
  const base = path.basename(name.replace(/\\/g, "/"));
  const normalized = base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[.-]+/, "")
    .slice(0, 80);
  return normalized || "arquivo";
}

/** Valida caminho de arquivo dentro da pasta de uploads (bloqueia traversal). */
export function resolveUploadPath(key: string): string | null {
  const cleaned = key
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part.length > 0 && part !== "." && part !== "..")
    .join("/");
  if (!cleaned) return null;
  const root = uploadRoot();
  const target = path.resolve(root, cleaned);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) return null;
  return target;
}

function startsWithBytes(data: Uint8Array, bytes: number[], offset = 0): boolean {
  if (data.length < offset + bytes.length) return false;
  return bytes.every((byte, index) => data[offset + index] === byte);
}

/**
 * Confere a assinatura real do arquivo. Evita aceitar um executável renomeado
 * para .jpg só porque o `Content-Type` declarado diz "image/jpeg".
 */
export function detectImageType(data: Uint8Array): AllowedImageType | null {
  if (startsWithBytes(data, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWithBytes(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (
    startsWithBytes(data, [0x52, 0x49, 0x46, 0x46]) &&
    String.fromCharCode(...data.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export interface SaveUploadInput {
  tenantId: string;
  contentType: string;
  data: Uint8Array;
  originalName?: string;
}

export interface SavedUpload {
  key: string;
  size: number;
  contentType: AllowedImageType;
}

function sanitizeSegment(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_-]+/g, "");
  if (!cleaned) throw new Error("Identificador de tenant inválido para upload.");
  return cleaned.slice(0, 80);
}

/**
 * Defesa em profundidade para leitura: a chave gravada no banco precisa
 * pertencer ao tenant da sessão. Sem isso, um registro corrompido (ou uma
 * escrita futura com bug) poderia apontar para o arquivo de outra organização.
 */
export function isUploadKeyForTenant(key: string, tenantId: string): boolean {
  if (!key || !tenantId) return false;
  const segments = key.replace(/\\/g, "/").split("/").filter(Boolean);
  if (segments.length !== 2 || segments.some((segment) => segment === "." || segment === "..")) {
    return false;
  }
  try {
    return segments[0] === sanitizeSegment(tenantId);
  } catch {
    return false;
  }
}

/**
 * Grava o arquivo em `storage/uploads/<tenantId>/<uuid>.<ext>`.
 * A chave nunca carrega o nome original do arquivo.
 */
export async function saveUploadFile(input: SaveUploadInput): Promise<SavedUpload> {
  const displayName = sanitizeFileName(input.originalName ?? "foto");

  if (input.data.byteLength === 0) {
    throw new Error(`O arquivo "${displayName}" está vazio. Selecione outra foto.`);
  }
  if (input.data.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("A foto deve ter no máximo 8 MB.");
  }
  if (!isAllowedImageType(input.contentType)) {
    throw new Error("Envie uma imagem JPG, PNG ou WebP.");
  }

  const detected = detectImageType(input.data);
  if (!detected) {
    throw new Error(`O arquivo "${displayName}" não é uma imagem JPG, PNG ou WebP válida.`);
  }
  if (detected !== input.contentType) {
    throw new Error("O conteúdo do arquivo não corresponde ao tipo informado. Envie a imagem novamente.");
  }

  // Remove EXIF/XMP/IPTC antes de persistir. A foto original nunca vai ao disco.
  const sanitized = stripImageMetadata(input.data, detected);

  const key = `${sanitizeSegment(input.tenantId)}/${randomUUID()}.${EXTENSION_BY_TYPE[detected]}`;
  const target = resolveUploadPath(key);
  if (!target) throw new Error("Não foi possível determinar o caminho do arquivo.");

  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, sanitized);

  return { key, size: sanitized.byteLength, contentType: detected };
}

/** Lê o arquivo pela chave. Devolve null se não existir ou estiver fora da raiz. */
export async function readUploadFile(key: string): Promise<Uint8Array | null> {
  const target = resolveUploadPath(key);
  if (!target) return null;
  try {
    const data = await fs.readFile(target);
    return new Uint8Array(data);
  } catch {
    return null;
  }
}
