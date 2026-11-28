import type { TFunction } from 'i18next';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { isReauthRequired } from '../../access/reauth';
import type { PixKeyType } from './pix-key';

/**
 * O que fazer com a recusa do POST /v1/me/referrer/pix-keys (Repasse RN03), no cadastro da
 * primeira chave e no Trocar chave Pix:
 * - `400`: o erro do tipo no campo (decisão 318, item 16);
 * - `403 REAUTH_REQUIRED`: o Entrar de novo, com o texto da primeira chave ou da troca;
 * - `409 RECENT_ACCESS_CHANGE`: o Alert da trava de 48 h, com a data (253(2); 264(A));
 * - `409 PIX_KEY_CHANGE_PENDING`: outra aba já trocou; a tela relê a chave;
 * - o resto: o aviso genérico no Toast.
 */
export type PixKeyFailure =
  | { kind: 'field'; message: string }
  | { kind: 'reauth' }
  | { kind: 'recentAccessChange'; availableAt: string }
  | { kind: 'changePending' }
  | { kind: 'generic' };

/** O texto do erro da chave pelo tipo escolhido (decisão 318, item 16). */
export function invalidPixKeyMessage({
  t,
  keyType,
}: {
  t: TFunction<'planner'>;
  keyType: PixKeyType;
}): string {
  return t(`payoutData.pixKey.invalid.${keyType}`);
}

export function pixKeyFailure({
  error,
  t,
  keyType,
}: {
  error: unknown;
  t: TFunction<'planner'>;
  keyType: PixKeyType;
}): PixKeyFailure {
  if (isReauthRequired({ error })) return { kind: 'reauth' };
  const code = apiErrorCode({ error });
  if (code === 'RECENT_ACCESS_CHANGE' && error instanceof ApiError) {
    const body: unknown = error.body;
    const availableAt =
      typeof body === 'object' && body !== null && 'availableAt' in body
        ? String(body.availableAt)
        : null;
    if (availableAt) return { kind: 'recentAccessChange', availableAt };
  }
  if (code === 'PIX_KEY_CHANGE_PENDING') return { kind: 'changePending' };
  if (error instanceof ApiError && error.status === 400) {
    return { kind: 'field', message: invalidPixKeyMessage({ t, keyType }) };
  }
  return { kind: 'generic' };
}
