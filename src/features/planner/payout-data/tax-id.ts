/**
 * O CPF ou CNPJ dos Dados para receber (Repasse RN02): um campo só, com a máscara que segue o
 * que foi digitado. Até 11 dígitos é CPF (000.000.000-00); com letra ou mais de 11 caracteres
 * é CNPJ (00.000.000/0000-00), que pode ser alfanumérico (a API aceita, em maiúsculas).
 */

export type TaxIdType = 'cpf' | 'cnpj';

const CPF_LENGTH = 11;
const CNPJ_LENGTH = 14;

/** Só letras e dígitos, em maiúsculas, até o tamanho do CNPJ. */
export function normalizeTaxId({ value }: { value: string }): string {
  return value
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, CNPJ_LENGTH);
}

/** O tipo pelo que foi digitado: CPF enquanto forem só dígitos e couberem em 11. */
export function taxIdTypeOf({ value }: { value: string }): TaxIdType {
  const raw = normalizeTaxId({ value });
  return /^\d{0,11}$/.test(raw) ? 'cpf' : 'cnpj';
}

/** Aplica a pontuação em `raw` a partir dos tamanhos de cada parte e dos separadores. */
function punctuate({ raw, parts }: { raw: string; parts: [number, string][] }): string {
  let out = '';
  let index = 0;
  for (const [size, separator] of parts) {
    const chunk = raw.slice(index, index + size);
    if (!chunk) break;
    out += chunk;
    index += size;
    if (index < raw.length) out += separator;
  }
  return out;
}

/** A máscara enquanto digita: "529.982.247-25" ou "12.ABC.345/01DE-35". */
export function formatTaxId({ value }: { value: string }): string {
  const raw = normalizeTaxId({ value });
  return taxIdTypeOf({ value: raw }) === 'cpf'
    ? punctuate({
        raw,
        parts: [
          [3, '.'],
          [3, '.'],
          [3, '-'],
          [2, ''],
        ],
      })
    : punctuate({
        raw,
        parts: [
          [2, '.'],
          [3, '.'],
          [3, '/'],
          [4, '-'],
          [2, ''],
        ],
      });
}

/** O dígito verificador do módulo 11 sobre os valores e os pesos. */
function checkDigit({ values, weights }: { values: number[]; weights: number[] }): number {
  const sum = values.reduce((total, value, index) => total + value * (weights[index] ?? 0), 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

function validCpf({ raw }: { raw: string }): boolean {
  if (!/^\d{11}$/.test(raw) || /^(\d)\1{10}$/.test(raw)) return false;
  const digits = [...raw].map(Number);
  const first = checkDigit({ values: digits.slice(0, 9), weights: [10, 9, 8, 7, 6, 5, 4, 3, 2] });
  const second = checkDigit({
    values: digits.slice(0, 10),
    weights: [11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
  });
  return digits[9] === first && digits[10] === second;
}

/**
 * O CNPJ, também o alfanumérico: cada caractere vale o código ASCII menos 48 (os dígitos
 * seguem iguais) e os dois verificadores são dígitos.
 */
function validCnpj({ raw }: { raw: string }): boolean {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(raw) || /^(\d)\1{13}$/.test(raw)) return false;
  const values = [...raw].map((char) => char.charCodeAt(0) - 48);
  const first = checkDigit({
    values: values.slice(0, 12),
    weights: [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  });
  const second = checkDigit({
    values: values.slice(0, 13),
    weights: [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  });
  return values[12] === first && values[13] === second;
}

/** O corpo do PUT /v1/me/referrer/tax-id, ou nulo quando o número não é válido. */
export function taxIdBody({
  value,
}: {
  value: string;
}): { taxIdType: TaxIdType; taxId: string } | null {
  const raw = normalizeTaxId({ value });
  if (raw.length === CPF_LENGTH && validCpf({ raw })) return { taxIdType: 'cpf', taxId: raw };
  if (raw.length === CNPJ_LENGTH && validCnpj({ raw })) return { taxIdType: 'cnpj', taxId: raw };
  return null;
}

/**
 * O tipo de um documento já mascarado pela API ("***.982.247-**" ou "**.222.333/0001-**"),
 * para o rótulo do cartão: o GET /v1/me/referrer só traz a máscara.
 */
export function maskedTaxIdType({ masked }: { masked: string }): TaxIdType {
  return masked.includes('/') ? 'cnpj' : 'cpf';
}
