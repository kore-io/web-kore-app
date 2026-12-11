/**
 * Detector de "parece uma chave Pix" (Agradecimento RN11; decisões 473(9), 484(6), T4 e T5).
 * Roda no app: o servidor não detecta, só registra o "Salvar assim". Acha, em qualquer ponto do
 * texto: CPF e CNPJ com dígito verificador, celular com DDD, e-mail e chave aleatória (UUID).
 * Telefone fixo, datas, CEP e valores não disparam. Falso positivo só pede confirmação.
 */

const CPF = /(?<![0-9A-Za-z])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![0-9A-Za-z])/g;
// O CNPJ de letras e números (a partir de 2026): 12 caracteres e 2 dígitos.
const CNPJ =
  /(?<![0-9A-Za-z])[0-9A-Z]{2}\.?[0-9A-Z]{3}\.?[0-9A-Z]{3}\/?[0-9A-Z]{4}-?\d{2}(?![0-9A-Za-z])/g;
const MOBILE =
  /(?<![0-9A-Za-z])(?:\+?55[\s-]?)?(?:\(0?[1-9]\d\)|0?[1-9]\d)[\s.-]?9[\s.-]?\d{4}[\s.-]?\d{4}(?![0-9A-Za-z])/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/;
const RANDOM_KEY =
  /(?<![0-9A-Fa-f-])[0-9a-fA-F]{8}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{12}(?![0-9A-Fa-f-])/;

const value = (char: string) => char.charCodeAt(0) - 48;

/** Dígito verificador do módulo 11 com pesos de 2 em diante, da direita para a esquerda. */
function check({ chars, weightLimit }: { chars: string[]; weightLimit: number }): number {
  let sum = 0;
  let weight = 2;
  for (let index = chars.length - 1; index >= 0; index -= 1) {
    sum += value(chars[index] ?? '0') * weight;
    weight = weight === weightLimit ? 2 : weight + 1;
  }
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

export function isValidCpf(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1+$/.test(digits)) return false;
  const chars = [...digits];
  const first = check({ chars: chars.slice(0, 9), weightLimit: 11 });
  const second = check({ chars: chars.slice(0, 10), weightLimit: 11 });
  return first === Number(chars[9]) && second === Number(chars[10]);
}

export function isValidCnpj(raw: string): boolean {
  const chars = [...raw.replace(/[./-]/g, '')];
  if (chars.length !== 14 || /^(.)\1+$/.test(chars.join(''))) return false;
  // Os dois últimos são dígitos; os pesos vão de 2 a 9.
  if (!/^\d{2}$/.test(chars.slice(12).join(''))) return false;
  const first = check({ chars: chars.slice(0, 12), weightLimit: 9 });
  const second = check({
    chars: chars.slice(0, 13).map((c, i) => (i === 12 ? String(first) : c)),
    weightLimit: 9,
  });
  return first === Number(chars[12]) && second === Number(chars[13]);
}

function anyValid({
  text,
  pattern,
  valid,
}: {
  text: string;
  pattern: RegExp;
  valid: (raw: string) => boolean;
}) {
  return [...text.matchAll(pattern)].some((match) => valid(match[0]));
}

/** O DDD existe de 11 a 99; o 9 depois dele é o celular (o fixo começa com 2 a 5). */
function isMobile(raw: string): boolean {
  const digits = raw.replace(/\D/g, '').replace(/^55(?=\d{11}$|0?\d{11}$)/, '');
  const local = digits.replace(/^0/, '');
  return /^[1-9]\d9\d{8}$/.test(local) && Number(local.slice(0, 2)) >= 11;
}

export function looksLikePixKey(text: string): boolean {
  if (!text) return false;
  return (
    EMAIL.test(text) ||
    RANDOM_KEY.test(text) ||
    anyValid({ text, pattern: CPF, valid: isValidCpf }) ||
    anyValid({ text, pattern: CNPJ, valid: isValidCnpj }) ||
    anyValid({ text, pattern: MOBILE, valid: isMobile })
  );
}
