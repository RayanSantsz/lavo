import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { canReadPhotoInDb } from "@/server/auth/scope";
import { readDbForTenant } from "@/server/db/store";
import {
  isAllowedImageType,
  isUploadKeyForTenant,
  readUploadFile,
} from "@/server/storage/local";
import { withRequestCache } from "@/server/db/request-cache";

export const dynamic = "force-dynamic";

/**
 * Entrega a foto com isolamento por tenant: outra organização recebe 404,
 * nunca 403 (não vaza a existência do registro).
 *
 * Defesa em profundidade:
 * - id com tamanho limitado (não vira busca/CPU com payload gigante);
 * - a chave gravada precisa começar pelo segmento do tenant da sessão;
 * - Content-Type só de imagem permitida;
 * - cache privado e sem armazenamento (foto de interior é dado pessoal).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withRequestCache(() => handlePhoto(_request, params));
}

async function handlePhoto(_request: Request, params: Promise<{ id: string }>) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  }

  const { id } = await params;
  if (!id || id.length > 128) {
    return NextResponse.json({ error: "Foto não encontrada." }, { status: 404 });
  }

  const db = await readDbForTenant(user.tenantId);
  const photo = db.photos.find((entry) => entry.id === id && entry.tenantId === user.tenantId);

  if (!photo) {
    return NextResponse.json({ error: "Foto não encontrada." }, { status: 404 });
  }
  // Técnico (orders:read:own) só acessa foto de OS atribuída a ele ou de
  // orçamento que originou uma OS sua. Resto responde 404, sem vazar existência.
  if (!canReadPhotoInDb(user.role, user.id, db, user.tenantId, photo)) {
    return NextResponse.json({ error: "Foto não encontrada." }, { status: 404 });
  }
  if (!isAllowedImageType(photo.contentType) || !isUploadKeyForTenant(photo.key, user.tenantId)) {
    return NextResponse.json({ error: "Foto não encontrada." }, { status: 404 });
  }

  const data = await readUploadFile(photo.key);
  if (!data) {
    return NextResponse.json({ error: "Arquivo da foto não encontrado." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": photo.contentType,
      "Content-Length": String(data.byteLength),
      "Content-Disposition": `inline; filename="foto-${photo.id}.${photo.contentType.split("/")[1]}"`,
      "Cache-Control": "private, no-store, max-age=0",
      Pragma: "no-cache",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
