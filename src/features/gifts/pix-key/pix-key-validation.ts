import type { TFunction } from 'i18next';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import type {
  PixKeyDataBodyKeyType,
  WeddingPixKeyResponseRecentAccessChangeCause,
} from '../../../shared/api/generated/model';
import { isReauthRequired } from '../../access/reauth';
import { taxIdBody } from '../../planner/payout-data/tax-id';

export type CouplePixKeyType = PixKeyDataBodyKeyType;

export const COUPLE_PIX_KEY_TYPES: readonly CouplePixKeyType[] = [
  'random',
  'cpf',
  'cnpj',
  'email',
  'phone',
];

export const HOLDER_MAX_LENGTH = 80;
export const CITY_MAX_LENGTH = 60;
export const QR_MAX_BYTES = 4 * 1024 * 1024;
export const QR_ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RANDOM_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * DDDs ativos no Brasil (ANATEL; cópia do kernel da API em
 * `api-kore-api/src/shared/kernel/pix/pix-key.ts`, G1 RN02).
 */
const VALID_BR_DDDS = new Set([
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
  '17',
  '18',
  '19',
  '21',
  '22',
  '24',
  '27',
  '28',
  '31',
  '32',
  '33',
  '34',
  '35',
  '37',
  '38',
  '41',
  '42',
  '43',
  '44',
  '45',
  '46',
  '47',
  '48',
  '49',
  '51',
  '53',
  '54',
  '55',
  '61',
  '62',
  '63',
  '64',
  '65',
  '66',
  '67',
  '68',
  '69',
  '71',
  '73',
  '74',
  '75',
  '77',
  '79',
  '81',
  '82',
  '83',
  '84',
  '85',
  '86',
  '87',
  '88',
  '89',
  '91',
  '92',
  '93',
  '94',
  '95',
  '96',
  '97',
  '98',
  '99',
]);

/** Remove acentos (NFD) e confere se resta ao menos uma letra ou número latino (RN02 e RN17). */
export function hasLatinAlphanumeric({ value }: { value: string }): boolean {
  const cleaned = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .trim();
  return cleaned.length > 0;
}

/**
 * Celular do Brasil (G1 RN02): só `+55` com DDD válido e 9 dígitos (começando em 9).
 * Recusa fixo (10 dígitos) e números de outros países (ex.: `+351...`).
 */
export function normalizeBrazilianCellphone({ value }: { value: string }): string | null {
  const trimmed = value.trim();
  if (trimmed.startsWith('+') && !trimmed.startsWith('+55')) {
    return null;
  }
  const digits = trimmed.replace(/\D/g, '');
  let national: string;
  if (digits.length === 13 && digits.startsWith('55')) {
    national = digits.slice(2);
  } else if (digits.length === 11 && !trimmed.startsWith('+')) {
    national = digits;
  } else {
    return null;
  }
  const ddd = national.slice(0, 2);
  if (!VALID_BR_DDDS.has(ddd) || national[2] !== '9') {
    return null;
  }
  return `+55${national}`;
}

export interface CouplePixKeyFormValues {
  keyType: CouplePixKeyType;
  key: string;
  holderName: string;
  city: string;
}

export const EMPTY_COUPLE_PIX_KEY: CouplePixKeyFormValues = {
  keyType: 'random',
  key: '',
  holderName: '',
  city: '',
};

export interface CouplePixKeyFieldErrors {
  key?: string;
  holderName?: string;
  city?: string;
}

export interface NormalizedCouplePixKey {
  keyType: CouplePixKeyType;
  key: string;
  holderName: string;
  city: string;
}

/** Valida apenas Nome do titular e Cidade (usado em cadastro, troca e Mudar nome ou cidade). */
export function validateHolderAndCity({
  holderName,
  city,
  t,
}: {
  holderName: string;
  city: string;
  t: TFunction<'gifts'>;
}): {
  errors: Pick<CouplePixKeyFieldErrors, 'holderName' | 'city'>;
  holderName: string;
  city: string;
} {
  const cleanHolder = holderName.trim();
  const cleanCity = city.trim();
  const errors: Pick<CouplePixKeyFieldErrors, 'holderName' | 'city'> = {};

  if (!cleanHolder) {
    errors.holderName = t('pixKey.errors.holderEmpty');
  } else if (cleanHolder.length > HOLDER_MAX_LENGTH) {
    errors.holderName = t('pixKey.errors.holderTooLong');
  } else if (!hasLatinAlphanumeric({ value: cleanHolder })) {
    errors.holderName = t('pixKey.errors.holderNoLatin');
  }

  if (!cleanCity) {
    errors.city = t('pixKey.errors.cityEmpty');
  } else if (cleanCity.length > CITY_MAX_LENGTH) {
    errors.city = t('pixKey.errors.cityTooLong');
  } else if (!hasLatinAlphanumeric({ value: cleanCity })) {
    errors.city = t('pixKey.errors.cityNoLatin');
  }

  return { errors, holderName: cleanHolder, city: cleanCity };
}

/** Valida e normaliza a chave Pix no formato do DICT + titular + cidade (G1 RN02). */
export function validateCouplePixKey({
  values,
  t,
}: {
  values: CouplePixKeyFormValues;
  t: TFunction<'gifts'>;
}): { data: NormalizedCouplePixKey | null; errors: CouplePixKeyFieldErrors } {
  const {
    errors: holderErrors,
    holderName,
    city,
  } = validateHolderAndCity({
    holderName: values.holderName,
    city: values.city,
    t,
  });
  const errors: CouplePixKeyFieldErrors = { ...holderErrors };
  const rawKey = values.key.trim();
  let normalizedKey: string | null = null;

  if (!rawKey) {
    errors.key = t('pixKey.errors.keyEmpty');
  } else {
    switch (values.keyType) {
      case 'cpf':
      case 'cnpj': {
        const parsed = taxIdBody({ value: rawKey });
        if (parsed && parsed.taxIdType === values.keyType) {
          normalizedKey = parsed.taxId;
        } else {
          errors.key = t(`pixKey.errors.${values.keyType}`);
        }
        break;
      }
      case 'email': {
        const lowered = rawKey.toLowerCase();
        if (lowered.length <= 77 && EMAIL_PATTERN.test(lowered)) {
          normalizedKey = lowered;
        } else {
          errors.key = t('pixKey.errors.email');
        }
        break;
      }
      case 'phone': {
        normalizedKey = normalizeBrazilianCellphone({ value: rawKey });
        if (!normalizedKey) {
          errors.key = t('pixKey.errors.phone');
        }
        break;
      }
      case 'random': {
        const lowered = rawKey.toLowerCase();
        if (RANDOM_KEY_PATTERN.test(lowered)) {
          normalizedKey = lowered;
        } else {
          errors.key = t('pixKey.errors.random');
        }
        break;
      }
    }
  }

  if (errors.key || errors.holderName || errors.city || !normalizedKey) {
    return { data: null, errors };
  }

  return {
    data: {
      keyType: values.keyType,
      key: normalizedKey,
      holderName,
      city,
    },
    errors: {},
  };
}

/** Valida tipo e tamanho de imagem do QR no cliente antes do upload (G1 RN03; decisão 383). */
export function validateQrImageFile({
  file,
  t,
}: {
  file: File;
  t: TFunction<'gifts'>;
}): string | null {
  if (file.size > QR_MAX_BYTES) {
    return t('pixKey.qrReader.tooLarge');
  }
  const allowed = QR_ALLOWED_MIME_TYPES as readonly string[];
  if (file.type && !allowed.includes(file.type)) {
    return t('pixKey.qrReader.format');
  }
  return null;
}

/** Confere se a trava de 48 h bloqueia a operação (decisão 383(2): 1ª chave olha só access_email). */
export function isAccessLockActive({
  until,
  cause,
  operation,
  now,
}: {
  until: string | null | undefined;
  cause: WeddingPixKeyResponseRecentAccessChangeCause | undefined;
  operation: 'first' | 'change' | 'holder';
  now: Date;
}): boolean {
  if (!until) return false;
  if (new Date(until) <= now) return false;
  if (operation === 'first' && cause === 'owners') return false;
  return true;
}

export type PixKeyMutationFailure =
  | { kind: 'reauth' }
  | { kind: 'recentAccessChange'; availableAt: string }
  | { kind: 'changePending' }
  | { kind: 'rateLimited'; message: string }
  | { kind: 'field'; field: keyof CouplePixKeyFieldErrors; message: string }
  | { kind: 'generic' };

/** Mapeia erros das rotas de escrita e prévia da chave Pix do casal (G1 RN02, RN04, RN05, RN07). */
export function mapCouplePixKeyError({
  error,
  keyType,
  isPreview = false,
  t,
}: {
  error: unknown;
  keyType?: CouplePixKeyType;
  isPreview?: boolean;
  t: TFunction<'gifts'>;
}): PixKeyMutationFailure {
  if (isReauthRequired({ error })) return { kind: 'reauth' };

  const code = apiErrorCode({ error });
  if (code === 'RECENT_ACCESS_CHANGE' && error instanceof ApiError) {
    const body = error.body as { availableAt?: unknown } | undefined;
    if (typeof body?.availableAt === 'string') {
      return { kind: 'recentAccessChange', availableAt: body.availableAt };
    }
  }
  if (code === 'PIX_KEY_CHANGE_PENDING') {
    return { kind: 'changePending' };
  }
  if ((error instanceof ApiError && error.status === 429) || code === 'RATE_LIMITED') {
    return {
      kind: 'rateLimited',
      message: isPreview ? t('pixKey.errors.previewRateLimited') : t('pixKey.errors.rateLimited'),
    };
  }
  if (error instanceof ApiError && error.status === 400) {
    const body = error.body as { errors?: Array<{ path?: string; code?: string }> } | undefined;
    const first = body?.errors?.[0];
    const firstPath = first?.path;
    const firstCode = first?.code;
    if (firstPath === 'holderName') {
      const message =
        firstCode === 'MAX_LENGTH'
          ? t('pixKey.errors.holderTooLong')
          : firstCode === 'IS_NOT_EMPTY'
            ? t('pixKey.errors.holderEmpty')
            : t('pixKey.errors.holderNoLatin');
      return { kind: 'field', field: 'holderName', message };
    }
    if (firstPath === 'city') {
      const message =
        firstCode === 'MAX_LENGTH'
          ? t('pixKey.errors.cityTooLong')
          : firstCode === 'IS_NOT_EMPTY'
            ? t('pixKey.errors.cityEmpty')
            : t('pixKey.errors.cityNoLatin');
      return { kind: 'field', field: 'city', message };
    }
    return {
      kind: 'field',
      field: 'key',
      message: keyType ? t(`pixKey.errors.${keyType}`) : t('pixKey.errors.unknownKey'),
    };
  }
  return { kind: 'generic' };
}

/** Mapeia erros da leitura de QR / copia e cola (`POST …/pix-key/read-qr`, G1 RN03; 381(9); 383). */
export function mapQrReadError({
  error,
  source = 'image',
  t,
}: {
  error: unknown;
  source?: 'image' | 'copyPaste';
  t: TFunction<'gifts'>;
}): string | null {
  const code = apiErrorCode({ error });
  if (code === 'PIX_QR_DYNAMIC') return t('pixKey.qrReader.dynamic');
  if (code === 'PIX_QR_UNREADABLE') return t('pixKey.qrReader.unreadable');
  if (code === 'PIX_QR_INVALID') return t('pixKey.qrReader.invalid');
  if (error instanceof ApiError && error.status === 413) return t('pixKey.qrReader.tooLarge');
  if (error instanceof ApiError && error.status === 400) {
    return source === 'copyPaste' ? t('pixKey.qrReader.invalid') : t('pixKey.qrReader.format');
  }
  if ((error instanceof ApiError && error.status === 429) || code === 'RATE_LIMITED') {
    return t('pixKey.qrReader.rateLimited');
  }
  return null;
}
