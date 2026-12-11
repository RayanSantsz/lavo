"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { Camera, Loader2, UploadCloud } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { uploadPhotoAction } from "@/server/actions/orders";
import type { PhotoKind } from "@/domain/entities";
import { cn } from "@/lib/cn";

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;

const kindLabel: Record<PhotoKind, string> = {
  antes: "Foto antes",
  depois: "Foto depois",
  detalhe: "Foto de detalhe",
};

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não foi possível ler a imagem selecionada."));
    };
    image.src = url;
  });
}

/** Redimensiona para no máximo 1600 px no maior lado e reencoda em JPEG antes do upload. */
async function compressImage(file: File): Promise<File> {
  const image = await loadImage(file);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return file;

  context.drawImage(image, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!blob) return file;

  const name = `${file.name.replace(/\.[^.]+$/, "") || "foto"}.jpg`;
  return new File([blob], name, { type: "image/jpeg" });
}

export function PhotoUpload({
  workOrderId,
  kind,
  label,
  disabled = false,
}: {
  workOrderId: string;
  kind: PhotoKind;
  label?: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [preparing, setPreparing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setMessage("Otimizando imagem…");

    let prepared: File;
    try {
      prepared = await compressImage(file);
    } catch {
      setMessage(null);
      setError("Não foi possível processar a imagem. Tente outra foto.");
      return;
    }

    setPreparing(true);
    setMessage(`Enviando ${Math.round(prepared.size / 1024)} KB…`);

    const formData = new FormData();
    formData.set("workOrderId", workOrderId);
    formData.set("kind", kind);
    formData.set("file", prepared);

    startTransition(async () => {
      const result = await uploadPhotoAction({}, formData);
      setPreparing(false);
      if (inputRef.current) inputRef.current.value = "";
      if (result?.error) {
        setMessage(null);
        setError(result.error);
        toast({ title: "Falha no envio da foto", description: result.error, tone: "error" });
        return;
      }
      setMessage(result?.success ?? "Foto enviada.");
      toast({ title: "Foto adicionada", description: `${kindLabel[kind]} salva na OS.` });
      router.refresh();
    });
  }

  const busy = preparing || pending;

  return (
    <div className="flex flex-col gap-1.5">
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="image/*"
        className="peer sr-only"
        disabled={disabled || busy}
        onChange={(event) => {
          void handleFile(event.target.files?.[0]);
        }}
      />
      <label
        htmlFor={inputId}
        aria-disabled={disabled || busy}
        className={cn(
          "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-pill border border-control-border bg-surface px-4 text-body font-semibold text-fg transition-fast hover:bg-surface-hover peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent",
          (disabled || busy) && "pointer-events-none opacity-50",
        )}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : label ? (
          <Camera className="size-4" aria-hidden="true" />
        ) : (
          <UploadCloud className="size-4" aria-hidden="true" />
        )}
        {label ?? "Adicionar foto"}
      </label>
      <p aria-live="polite" className="min-h-4 text-caption text-fg-muted">
        {error ? <span className="text-danger">{error}</span> : message}
      </p>
    </div>
  );
}
