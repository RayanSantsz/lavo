// @vitest-environment node
/**
 * Contrato de contraste WCAG 2.2 AA dos tokens (fonte única: `styles/tokens.css`).
 *
 * Limiares: 4,5:1 para texto normal e 3:1 para borda de controle (SC 1.4.3 / 1.4.11).
 * Os pares são lidos do CSS em tempo de execução — token novo não passa despercebido,
 * e o teste nunca fica "verde" porque alguém esqueceu de atualizar um literal.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const cssPath = path.join(process.cwd(), "styles", "tokens.css");
const css = readFileSync(cssPath, "utf8");

type Decls = Record<string, string>;
type Rgb = [number, number, number];

function parseBlocks(source: string) {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks: Array<{ selector: string; decls: Decls }> = [];
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(clean)) !== null) {
    const selector = (match[1] ?? "").trim();
    const body = match[2] ?? "";
    const decls: Decls = {};
    for (const chunk of body.split(";")) {
      const separator = chunk.indexOf(":");
      if (separator === -1) continue;
      const prop = chunk.slice(0, separator).trim();
      const value = chunk.slice(separator + 1).trim();
      if (prop.startsWith("--") && value) decls[prop] = value;
    }
    blocks.push({ selector, decls });
  }
  return blocks;
}

function parseColor(value: string): Rgb {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) throw new Error(`Cor não suportada no teste de contraste: "${value}"`);
  let hex = match[1]!;
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((char) => char + char)
      .join("");
  }
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ];
}

/** sRGB → luminância relativa, conforme WCAG 2.2 (canal linearizado). */
function relativeLuminance([r, g, b]: Rgb) {
  const linear = [r, g, b].map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrastRatio(foreground: string, background: string) {
  const a = relativeLuminance(parseColor(foreground));
  const b = relativeLuminance(parseColor(background));
  const [lighter, darker] = a > b ? [a, b] : [b, a];
  return (lighter + 0.05) / (darker + 0.05);
}

const blocks = parseBlocks(css);
const lightDecls = blocks.find((block) => block.selector === ":root")?.decls;
const darkDecls = blocks.find((block) => /^\[data-theme=["']?dark["']?\]$/.test(block.selector))?.decls;

if (!lightDecls) throw new Error("Bloco :root não encontrado em styles/tokens.css");
if (!darkDecls) throw new Error('Bloco [data-theme="dark"] não encontrado em styles/tokens.css');

const LIGHT: Decls = lightDecls;
const DARK: Decls = { ...lightDecls, ...darkDecls };

function token(theme: Decls, name: string) {
  const value = theme[`--${name}`];
  if (!value) throw new Error(`Token --${name} ausente`);
  return value;
}

function ratioFor(theme: Decls, foreground: string, background: string) {
  return contrastRatio(token(theme, foreground), token(theme, background));
}

interface Pair {
  id: string;
  fg: string;
  bg: string;
  min: number;
}

const TEXT_PAIRS: Pair[] = [
  { id: "fg/bg", fg: "text", bg: "bg", min: 4.5 },
  { id: "fg/surface", fg: "text", bg: "surface", min: 4.5 },
  { id: "fg-soft/surface", fg: "text-soft", bg: "surface", min: 4.5 },
  { id: "fg-soft/canvas", fg: "text-soft", bg: "bg", min: 4.5 },
  { id: "fg-muted/surface", fg: "text-muted", bg: "surface", min: 4.5 },
  { id: "accent/bg", fg: "accent", bg: "bg", min: 4.5 },
  { id: "primary/on-primary", fg: "primary", bg: "on-primary", min: 4.5 },
  { id: "danger/on-danger", fg: "danger", bg: "on-danger", min: 4.5 },
  { id: "success/tone-success", fg: "success", bg: "tone-success", min: 4.5 },
  { id: "warning/tone-warning", fg: "warning", bg: "tone-warning", min: 4.5 },
  { id: "danger/tone-danger", fg: "danger", bg: "tone-danger", min: 4.5 },
  { id: "info/tone-info", fg: "info", bg: "tone-info", min: 4.5 },
  { id: "accent/tone-accent", fg: "accent", bg: "tone-accent", min: 4.5 },
  { id: "on-tone-neutral/tone-neutral", fg: "on-tone-neutral", bg: "tone-neutral", min: 4.5 },
];

describe("conversão sRGB → luminância (WCAG)", () => {
  it("preto sobre branco é 21:1 e cores iguais são 1:1", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#0e7c73", "#0e7c73")).toBeCloseTo(1, 10);
  });

  it("é simétrico", () => {
    expect(contrastRatio("#44554f", "#ffffff")).toBeCloseTo(
      contrastRatio("#ffffff", "#44554f"),
      10,
    );
  });

  it("expande hex de 3 dígitos", () => {
    expect(contrastRatio("#fff", "#000")).toBeCloseTo(21, 5);
  });

  it("falha alto quando o token não é hex", () => {
    expect(() => contrastRatio("rgb(0 0 0)", "#ffffff")).toThrow(/Cor não suportada/);
  });
});

describe.each([
  ["claro", LIGHT],
  ["escuro", DARK],
] as const)("contraste WCAG — tema %s", (themeName, theme) => {
  for (const pair of TEXT_PAIRS) {
    const ratio = ratioFor(theme, pair.fg, pair.bg);
    it(`${pair.id} ≥ ${pair.min}:1 (medido ${ratio.toFixed(2)}:1)`, () => {
      expect(ratio).toBeGreaterThanOrEqual(pair.min);
    });
  }

  it(`control-border/surface ≥ 3:1 (medido ${ratioFor(theme, "control-border", "surface").toFixed(2)}:1)`, () => {
    expect(ratioFor(theme, "control-border", "surface")).toBeGreaterThanOrEqual(3);
  });
});

describe("tokens obrigatórios", () => {
  it("o tema escuro herda o restante do tema claro", () => {
    for (const pair of TEXT_PAIRS) {
      expect(token(LIGHT, pair.fg)).toBeTruthy();
      expect(token(LIGHT, pair.bg)).toBeTruthy();
      expect(token(DARK, pair.fg)).toBeTruthy();
      expect(token(DARK, pair.bg)).toBeTruthy();
    }
  });
});
