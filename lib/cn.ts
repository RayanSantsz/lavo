import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge não conhece nossos tokens semânticos. Sem o mapeamento
 * abaixo, classes como `text-body` (tamanho) e `text-on-primary` (cor)
 * entram no mesmo grupo e uma delas é descartada.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: ["brand", "display", "title", "heading", "subtitle", "body", "caption"],
        },
      ],
      "text-color": [
        {
          text: [
            "fg",
            "fg-soft",
            "fg-muted",
            "on-primary",
            "on-danger",
            "on-dark",
            "on-dark-soft",
            "on-tone-neutral",
            "primary",
            "primary-hover",
            "accent",
            "accent-hover",
            "success",
            "warning",
            "danger",
            "danger-hover",
            "info",
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
