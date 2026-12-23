import { onlyDigits } from "./masks";

export function isValidCep(value: string) {
  return onlyDigits(value).length === 8;
}

export function isValidPhoneBR(value: string) {
  let digits = onlyDigits(value);
  if (digits.startsWith("55") && digits.length === 13) digits = digits.slice(2);
  if (digits.length !== 11) return false;
  const ddd = Number(digits.slice(0, 2));
  if (ddd < 11 || ddd > 99) return false;
  // Celular: 9 dígitos iniciando em 9, após o DDD.
  return digits[2] === "9";
}

export function normalizePhoneE164(value: string) {
  let digits = onlyDigits(value);
  if (digits.startsWith("55") && digits.length === 13) digits = digits.slice(2);
  return `+55${digits}`;
}

export function isValidCpf(value: string) {
  const digits = onlyDigits(value);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  const calc = (slice: number) => {
    let sum = 0;
    for (let i = 0; i < slice; i += 1) sum += Number(digits[i]) * (slice + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return calc(9) === Number(digits[9]) && calc(10) === Number(digits[10]);
}

export function isValidCnpj(value: string) {
  const digits = onlyDigits(value);
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;
  const calc = (slice: number) => {
    const weights =
      slice === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, weight, index) => acc + Number(digits[index]) * weight, 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return calc(12) === Number(digits[12]) && calc(13) === Number(digits[13]);
}

export function isValidDocument(value: string) {
  const digits = onlyDigits(value);
  if (digits.length === 11) return isValidCpf(digits);
  if (digits.length === 14) return isValidCnpj(digits);
  return false;
}

export function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export const phoneErrorMessage = "Informe o DDD e 9 dígitos.";
export const documentErrorMessage = "Informe um CPF ou CNPJ válido.";
export const cepErrorMessage = "Informe um CEP com 8 dígitos.";
