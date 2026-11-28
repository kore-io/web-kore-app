import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../../shared/api/http-client';
import { pixKeyFailure } from './pix-key-errors';

/* A recusa do POST da chave Pix (Repasse RN03): o que a tela faz com cada código. */

const t = ((key: string) => key) as unknown as TFunction<'planner'>;
const fail = (status: number, body: Record<string, unknown>) =>
  pixKeyFailure({ error: new ApiError({ status, body }), t, keyType: 'phone' });

describe('pixKeyFailure', () => {
  it('o 400: o texto do tipo no campo', () => {
    expect(fail(400, { error: 'BAD_REQUEST' })).toEqual({
      kind: 'field',
      message: 'payoutData.pixKey.invalid.phone',
    });
  });

  it('o 403 REAUTH_REQUIRED: o Entrar de novo', () => {
    expect(fail(403, { error: 'REAUTH_REQUIRED' })).toEqual({ kind: 'reauth' });
  });

  it('o 409 RECENT_ACCESS_CHANGE: a trava com a data; sem a data, o aviso genérico', () => {
    expect(
      fail(409, { error: 'RECENT_ACCESS_CHANGE', availableAt: '2026-11-16T17:00:00.000Z' }),
    ).toEqual({ kind: 'recentAccessChange', availableAt: '2026-11-16T17:00:00.000Z' });
    expect(fail(409, { error: 'RECENT_ACCESS_CHANGE' })).toEqual({ kind: 'generic' });
  });

  it('o 409 PIX_KEY_CHANGE_PENDING: a tela relê a chave (outra aba já trocou)', () => {
    expect(
      fail(409, { error: 'PIX_KEY_CHANGE_PENDING', activeFrom: '2026-09-28T17:00:00.000Z' }),
    ).toEqual({ kind: 'changePending' });
  });

  it('o resto, e a falha de rede: o aviso genérico', () => {
    expect(fail(500, { error: 'INTERNAL' })).toEqual({ kind: 'generic' });
    expect(pixKeyFailure({ error: new TypeError('rede'), t, keyType: 'phone' })).toEqual({
      kind: 'generic',
    });
  });
});
