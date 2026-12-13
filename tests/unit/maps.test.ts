import { afterEach, describe, expect, it } from "vitest";
import { formatAddress, mapsDirectionsUrl, mapsEmbedUrl, mapsSearchUrl } from "@/lib/maps";
import type { Address } from "@/domain/entities";

const address: Address = {
  cep: "05407-002",
  street: "Rua Teodoro Sampaio",
  number: "1560",
  district: "Pinheiros",
  city: "São Paulo",
  state: "SP",
};

describe("Google Maps", () => {
  const original = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  afterEach(() => {
    if (original === undefined) delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    else process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = original;
  });

  it("formata o endereço em uma linha", () => {
    expect(formatAddress(address)).toBe(
      "Rua Teodoro Sampaio, 1560, Pinheiros, São Paulo, SP, CEP 05407-002",
    );
  });

  it("monta link de busca com o endereço codificado", () => {
    expect(mapsSearchUrl(address)).toContain("https://www.google.com/maps/search/?api=1&query=");
    expect(mapsSearchUrl(address)).toContain(encodeURIComponent("Pinheiros, São Paulo"));
  });

  it("monta link de rota", () => {
    expect(mapsDirectionsUrl(address)).toContain("https://www.google.com/maps/dir/?api=1&destination=");
  });

  it("sem chave, não gera iframe", () => {
    delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    expect(mapsEmbedUrl(address)).toBeNull();
  });

  it("com chave, gera o embed com idioma e região", () => {
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = "test-key";
    const url = mapsEmbedUrl(address);
    expect(url).toContain("https://www.google.com/maps/embed/v1/place?key=test-key");
    expect(url).toContain("language=pt-BR");
    expect(url).toContain("region=BR");
  });
});
