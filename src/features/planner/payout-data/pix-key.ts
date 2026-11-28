import type { RequestPixKeyBodyKeyType } from '../../../shared/api/generated/model';
import { taxIdBody } from './tax-id';

/**
 * A chave Pix dos Dados para receber (Repasse RN03): a conferência por tipo antes do POST,
 * com o erro de cada tipo (decisão 318, item 16). A API normaliza para o formato do DICT
 * (o telefone em E.164, o e-mail e a aleatória em minúsculas); o app manda o que foi digitado.
 */

export type PixKeyType = RequestPixKeyBodyKeyType;

export const PIX_KEY_TYPES: readonly PixKeyType[] = ['cpf', 'cnpj', 'email', 'phone', 'random'];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RANDOM_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O celular com DDD: 11 dígitos, com ou sem o +55, como no exemplo "(19) 99999-9999". */
function validPhone({ value }: { value: string }): boolean {
  const digits = value.replace(/\D/g, '');
  const national = digits.length === 13 && digits.startsWith('55') ? digits.slice(2) : digits;
  return /^[1-9]{2}9\d{8}$/.test(national);
}

/** A chave pronta para o POST, ou nulo quando ela não é válida para o tipo. */
export function pixKeyBody({
  keyType,
  value,
}: {
  keyType: PixKeyType;
  value: string;
}): { keyType: PixKeyType; key: string } | null {
  const key = value.trim();
  switch (keyType) {
    case 'cpf':
    case 'cnpj': {
      const body = taxIdBody({ value: key });
      return body?.taxIdType === keyType ? { keyType, key: body.taxId } : null;
    }
    case 'email':
      return key.length <= 77 && EMAIL.test(key) ? { keyType, key } : null;
    case 'phone':
      return validPhone({ value: key }) ? { keyType, key } : null;
    case 'random':
      return RANDOM_KEY.test(key) ? { keyType, key } : null;
  }
}

/** A chave do e-mail da conta mascarada como a API faz (decisão 244(2)): "jul***@prado.com.br". */
export function maskEmail({ email }: { email: string }): string {
  const at = email.lastIndexOf('@');
  if (at < 0) return email;
  return `${[...email.slice(0, at)].slice(0, 3).join('')}***${email.slice(at)}`;
}

/**
 * O estado da chave a partir do GET /v1/me/referrer/pix-keys (da mais nova para a mais
 * antiga): a ativa e o pedido em andamento. O pedido que espera o link e já venceu não conta:
 * ela pode pedir de novo.
 */
export function pixKeyState<T extends { status: string; confirmExpiresAt: string | null }>({
  items,
  now,
}: {
  items: T[];
  now: Date;
}): { active: T | undefined; pending: T | undefined } {
  const active = items.find((item) => item.status === 'active');
  const pending = items.find(
    (item) =>
      item.status === 'pending_activation' ||
      (item.status === 'pending_confirmation' &&
        (item.confirmExpiresAt === null || new Date(item.confirmExpiresAt) > now)),
  );
  return { active, pending };
}
