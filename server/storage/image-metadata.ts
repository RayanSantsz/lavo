/**
 * Remoção de metadados de imagem sem dependência externa.
 *
 * Fotos de interiores podem carregar GPS, data, modelo do aparelho e nome do
 * autor no EXIF/XMP. O cliente já reencoda JPEG no canvas, mas isso não é
 * garantia: qualquer requisição direta ao server action pode enviar o arquivo
 * original. Aqui a limpeza acontece no servidor, antes de gravar.
 *
 * Estratégia conservadora:
 * - JPEG: remove APP1/APP3–APP13/APP15 e COM; preserva APP0 (JFIF), APP2 (ICC)
 *   e APP14 (Adobe), que carregam informação de cor necessária para exibir.
 * - PNG: remove eXIf, tEXt, iTXt, zTXt e tIME; preserva iCCP/IDAT.
 * - WebP: remove EXIF e XMP; preserva ICCP e os chunks de imagem.
 *
 * Arquivo malformado é rejeitado (falha fechada) em vez de gravado com metadado.
 */
export type StrippableImageType = "image/jpeg" | "image/png" | "image/webp";

function malformed(type: StrippableImageType): never {
  throw new Error(`Não foi possível validar a estrutura da imagem ${type}. Envie novamente.`);
}

function readU32BE(data: Uint8Array, offset: number): number {
  return (
    ((data[offset] ?? 0) << 24) |
    ((data[offset + 1] ?? 0) << 16) |
    ((data[offset + 2] ?? 0) << 8) |
    (data[offset + 3] ?? 0)
  ) >>> 0;
}

function readU32LE(data: Uint8Array, offset: number): number {
  return (
    ((data[offset] ?? 0) |
      ((data[offset + 1] ?? 0) << 8) |
      ((data[offset + 2] ?? 0) << 16) |
      ((data[offset + 3] ?? 0) << 24)) >>>
    0
  );
}

function writeU32LE(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

function ascii(data: Uint8Array, offset: number, length: number): string {
  let text = "";
  for (let index = 0; index < length; index += 1) {
    text += String.fromCharCode(data[offset + index] ?? 0);
  }
  return text;
}

const JPEG_METADATA_MARKERS = new Set([
  0xe1, // APP1: EXIF, XMP
  0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xeb, 0xec, // APP3–APP12
  0xed, // APP13: IPTC/Photoshop
  0xef, // APP15
  0xfe, // COM
]);

function stripJpeg(data: Uint8Array): Uint8Array {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) malformed("image/jpeg");

  const out: number[] = [0xff, 0xd8];
  let index = 2;

  while (index < data.length) {
    if (data[index] !== 0xff) malformed("image/jpeg");

    // Marcadores podem ter bytes de preenchimento 0xFF antes do código.
    while (data[index + 1] === 0xff) index += 1;
    const marker = data[index + 1];
    if (marker === undefined) malformed("image/jpeg");

    // EOI
    if (marker === 0xd9) {
      out.push(0xff, 0xd9);
      return Uint8Array.from(out);
    }

    // SOS: o resto é fluxo comprimido; não há metadado estruturado depois.
    if (marker === 0xda) {
      for (let cursor = index; cursor < data.length; cursor += 1) out.push(data[cursor]!);
      return Uint8Array.from(out);
    }

    // Marcadores sem campo de tamanho.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(0xff, marker);
      index += 2;
      continue;
    }

    if (index + 3 >= data.length) malformed("image/jpeg");
    const length = ((data[index + 2] ?? 0) << 8) | (data[index + 3] ?? 0);
    if (length < 2 || index + 2 + length > data.length) malformed("image/jpeg");

    if (!JPEG_METADATA_MARKERS.has(marker)) {
      for (let cursor = index; cursor < index + 2 + length; cursor += 1) out.push(data[cursor]!);
    }

    index += 2 + length;
  }

  return Uint8Array.from(out);
}

const PNG_REMOVED_CHUNKS = new Set(["eXIf", "tEXt", "iTXt", "zTXt", "tIME"]);

function stripPng(data: Uint8Array): Uint8Array {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (data.length < 8 || signature.some((byte, index) => data[index] !== byte)) {
    malformed("image/png");
  }

  const out: number[] = [...signature];
  let index = 8;

  while (index + 12 <= data.length) {
    const length = readU32BE(data, index);
    if (length > 0x7fffffff) malformed("image/png");
    const chunkEnd = index + 12 + length;
    if (chunkEnd > data.length) malformed("image/png");

    const type = ascii(data, index + 4, 4);
    if (!PNG_REMOVED_CHUNKS.has(type)) {
      for (let cursor = index; cursor < chunkEnd; cursor += 1) out.push(data[cursor]!);
    }
    index = chunkEnd;
  }

  if (index !== data.length) malformed("image/png");
  return Uint8Array.from(out);
}

const WEBP_REMOVED_CHUNKS = new Set(["EXIF", "XMP "]);

function stripWebp(data: Uint8Array): Uint8Array {
  if (data.length < 12 || ascii(data, 0, 4) !== "RIFF" || ascii(data, 8, 4) !== "WEBP") {
    malformed("image/webp");
  }

  const chunks: number[][] = [];
  let index = 12;

  while (index + 8 <= data.length) {
    const type = ascii(data, index, 4);
    const size = readU32LE(data, index + 4);
    if (size > 0x7fffffff) malformed("image/webp");
    const padded = size + (size % 2);
    const chunkEnd = index + 8 + padded;
    if (chunkEnd > data.length) malformed("image/webp");

    if (!WEBP_REMOVED_CHUNKS.has(type)) {
      const chunk: number[] = [];
      for (let cursor = index; cursor < chunkEnd; cursor += 1) chunk.push(data[cursor]!);
      chunks.push(chunk);
    }
    index = chunkEnd;
  }

  if (index !== data.length) malformed("image/webp");

  const payloadLength = 4 + chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out: number[] = [];
  out.push(0x52, 0x49, 0x46, 0x46); // RIFF
  out.push(...writeU32LE(payloadLength));
  out.push(0x57, 0x45, 0x42, 0x50); // WEBP
  for (const chunk of chunks) out.push(...chunk);
  return Uint8Array.from(out);
}

export function stripImageMetadata(data: Uint8Array, type: StrippableImageType): Uint8Array {
  if (data.byteLength === 0) throw new Error("A imagem está vazia.");
  if (type === "image/jpeg") return stripJpeg(data);
  if (type === "image/png") return stripPng(data);
  return stripWebp(data);
}
