import { describe, expect, it } from 'vitest';
import { ApiError } from '../../../shared/api/http-client';
import { i18n } from '../../../shared/i18n/i18n';
import {
  EMPTY_COUPLE_PIX_KEY,
  hasLatinAlphanumeric,
  isAccessLockActive,
  mapCouplePixKeyError,
  mapQrReadError,
  normalizeBrazilianCellphone,
  QR_MAX_BYTES,
  validateCouplePixKey,
  validateQrImageFile,
} from './pix-key-validation';

const t = i18n.getFixedT('pt-BR', 'gifts');

describe('validação e erros da Chave Pix do casal (G1 RN02, RN03, RN05; 383)', () => {
  it('valida e normaliza os 5 tipos de chave no formato DICT (RN02)', () => {
    const random = validateCouplePixKey({
      values: {
        keyType: 'random',
        key: '123E4567-E12B-12D1-A456-426655440000',
        holderName: 'Ana Beatriz Moreira',
        city: 'São Paulo',
      },
      t,
    });
    expect(random.data).toEqual({
      keyType: 'random',
      key: '123e4567-e12b-12d1-a456-426655440000',
      holderName: 'Ana Beatriz Moreira',
      city: 'São Paulo',
    });

    const email = validateCouplePixKey({
      values: {
        keyType: 'email',
        key: 'Ana@Exemplo.COM',
        holderName: 'Ana',
        city: 'Campinas',
      },
      t,
    });
    expect(email.data?.key).toBe('ana@exemplo.com');

    const longEmail = validateCouplePixKey({
      values: {
        keyType: 'email',
        key: `${'a'.repeat(66)}@exemplo.com`,
        holderName: 'Ana',
        city: 'Campinas',
      },
      t,
    });
    expect(longEmail.data).toBeNull();
    expect(longEmail.errors.key).toBe('Este e-\u2060mail não é válido. Confiram o endereço.');

    const cpf = validateCouplePixKey({
      values: {
        keyType: 'cpf',
        key: '529.982.247-25',
        holderName: 'Ana',
        city: 'Campinas',
      },
      t,
    });
    expect(cpf.data?.key).toBe('52998224725');

    const badCpf = validateCouplePixKey({
      values: {
        keyType: 'cpf',
        key: '111.111.111-11',
        holderName: 'Ana',
        city: 'Campinas',
      },
      t,
    });
    expect(badCpf.errors.key).toBe('Esta chave não é um CPF válido. Confiram os números.');

    const cnpj = validateCouplePixKey({
      values: {
        keyType: 'cnpj',
        key: '11.222.333/0001-81',
        holderName: 'Ana',
        city: 'Campinas',
      },
      t,
    });
    expect(cnpj.data?.key).toBe('11222333000181');
  });

  it('aceita só celular brasileiro (+55, DDD válido e 9 dígitos) e recusa fixo ou estrangeiro (RN02)', () => {
    expect(normalizeBrazilianCellphone({ value: '(19) 99999-3310' })).toBe('+5519999993310');
    expect(normalizeBrazilianCellphone({ value: '+55 11 98765-4321' })).toBe('+5511987654321');
    // Telefone de fora e fixo de 10 dígitos são recusados
    expect(normalizeBrazilianCellphone({ value: '+351 912 345 678' })).toBeNull();
    expect(normalizeBrazilianCellphone({ value: '(19) 3234-5678' })).toBeNull();
    expect(normalizeBrazilianCellphone({ value: '(20) 99999-3310' })).toBeNull();
  });

  it('valida titular (80), cidade (60; decisão 383) e letra/número latino (RN02 e RN17)', () => {
    expect(hasLatinAlphanumeric({ value: 'Conceição' })).toBe(true);
    expect(hasLatinAlphanumeric({ value: '*** 😀 ---' })).toBe(false);

    const empty = validateCouplePixKey({ values: EMPTY_COUPLE_PIX_KEY, t });
    expect(empty.errors).toEqual({
      key: 'Informem a chave Pix.',
      holderName: 'Informem o nome de quem recebe.',
      city: 'Informem a cidade.',
    });

    const tooLong = validateCouplePixKey({
      values: {
        keyType: 'random',
        key: '123e4567-e12b-12d1-a456-426655440000',
        holderName: 'A'.repeat(81),
        city: 'B'.repeat(61),
      },
      t,
    });
    expect(tooLong.errors.holderName).toBe('O nome passa de 80 caracteres.');
    expect(tooLong.errors.city).toBe('A cidade passa de 60 caracteres.');

    const cityAtLimit = validateCouplePixKey({
      values: {
        keyType: 'random',
        key: '123e4567-e12b-12d1-a456-426655440000',
        holderName: 'Ana',
        city: 'B'.repeat(60),
      },
      t,
    });
    expect(cityAtLimit.data?.city).toHaveLength(60);

    const symbolsOnly = validateCouplePixKey({
      values: {
        keyType: 'random',
        key: '123e4567-e12b-12d1-a456-426655440000',
        holderName: '★★★',
        city: '---',
      },
      t,
    });
    expect(symbolsOnly.errors.holderName).toBe('Escrevam o nome com letras, sem símbolos.');
    expect(symbolsOnly.errors.city).toBe('Escrevam a cidade com letras, sem símbolos.');
  });

  it('valida formato (JPG/PNG/WebP) e tamanho (4 MB) da imagem do QR (RN03; 383)', () => {
    const okWebp = new File([new Uint8Array(100)], 'qr.webp', { type: 'image/webp' });
    expect(validateQrImageFile({ file: okWebp, t })).toBeNull();

    const pdf = new File([new Uint8Array(100)], 'qr.pdf', { type: 'application/pdf' });
    expect(validateQrImageFile({ file: pdf, t })).toBe('Usem uma imagem JPG, PNG ou WebP.');

    const huge = new File([new Uint8Array(QR_MAX_BYTES + 1)], 'qr.png', { type: 'image/png' });
    expect(validateQrImageFile({ file: huge, t })).toBe(
      'Esta imagem passa de 4 MB. Enviem uma menor ou colem o copia e cola.',
    );
  });

  it('aplica a trava de 48 h na 1ª chave só para access_email e nas demais para ambas as causas (383(2))', () => {
    const now = new Date('2026-09-28T12:00:00Z');
    const future = '2026-09-30T12:00:00Z';
    const past = '2026-09-27T12:00:00Z';

    expect(isAccessLockActive({ until: future, cause: 'owners', operation: 'first', now })).toBe(
      false,
    );
    expect(
      isAccessLockActive({ until: future, cause: 'access_email', operation: 'first', now }),
    ).toBe(true);
    expect(isAccessLockActive({ until: future, cause: 'owners', operation: 'change', now })).toBe(
      true,
    );
    expect(isAccessLockActive({ until: future, cause: 'owners', operation: 'holder', now })).toBe(
      true,
    );
    expect(
      isAccessLockActive({ until: past, cause: 'access_email', operation: 'change', now }),
    ).toBe(false);
  });

  it('mapeia erros da API de escrita, prévia e leitura do QR (RN03, RN04, RN05, RN07)', () => {
    expect(
      mapCouplePixKeyError({
        error: new ApiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }),
        t,
      }),
    ).toEqual({ kind: 'reauth' });

    expect(
      mapCouplePixKeyError({
        error: new ApiError({
          status: 409,
          body: {
            error: 'RECENT_ACCESS_CHANGE',
            availableAt: '2026-09-30T14:00:00Z',
            cause: 'owners',
          },
        }),
        t,
      }),
    ).toEqual({ kind: 'recentAccessChange', availableAt: '2026-09-30T14:00:00Z' });

    expect(
      mapCouplePixKeyError({
        error: new ApiError({ status: 429, body: { error: 'RATE_LIMITED' } }),
        isPreview: true,
        t,
      }),
    ).toEqual({
      kind: 'rateLimited',
      message: 'Vocês fizeram muitos testes seguidos. Esperem um pouco e tentem de novo.',
    });

    expect(
      mapCouplePixKeyError({
        error: new ApiError({ status: 429, body: { error: 'RATE_LIMITED' } }),
        t,
      }),
    ).toEqual({
      kind: 'rateLimited',
      message: 'Vocês fizeram muitos pedidos seguidos. Esperem até uma hora e tentem de novo.',
    });

    expect(
      mapQrReadError({
        error: new ApiError({ status: 422, body: { error: 'PIX_QR_DYNAMIC' } }),
        t,
      }),
    ).toBe(
      'Este QR é de cobrança e não traz a chave Pix. Copiem a chave no app do banco e digitem aqui.',
    );
    expect(
      mapQrReadError({
        error: new ApiError({ status: 422, body: { error: 'PIX_QR_UNREADABLE' } }),
        t,
      }),
    ).toBe(
      'Não foi possível ler o QR desta imagem. Enviem uma imagem mais nítida ou digitem a chave.',
    );

    // Bloqueante 5(a): formato oficial da API usa errors[].path (shared/http/validation-errors.ts).
    expect(
      mapCouplePixKeyError({
        error: new ApiError({
          status: 400,
          body: { errors: [{ path: 'holderName', code: 'CUSTOM', params: {} }] },
        }),
        t,
      }),
    ).toEqual({
      kind: 'field',
      field: 'holderName',
      message: 'Escrevam o nome com letras, sem símbolos.',
    });
    expect(
      mapCouplePixKeyError({
        error: new ApiError({
          status: 400,
          body: { errors: [{ path: 'city', code: 'MAX_LENGTH', params: { max: 60 } }] },
        }),
        t,
      }),
    ).toEqual({
      kind: 'field',
      field: 'city',
      message: 'A cidade passa de 60 caracteres.',
    });

    // Bloqueante 5(b): 400 no copia e cola (ex.: > 1000 chars) usa texto de código, não de imagem.
    expect(
      mapQrReadError({
        error: new ApiError({ status: 400, body: { error: 'Bad Request' } }),
        source: 'copyPaste',
        t,
      }),
    ).toBe('Este código não é um Pix. Copiem o código inteiro no app do banco ou digitem a chave.');
    expect(
      mapQrReadError({
        error: new ApiError({ status: 400, body: { error: 'Bad Request' } }),
        source: 'image',
        t,
      }),
    ).toBe('Usem uma imagem JPG, PNG ou WebP.');
    expect(
      mapQrReadError({
        error: new ApiError({ status: 413, body: { error: 'PIX_QR_IMAGE_TOO_LARGE' } }),
        source: 'image',
        t,
      }),
    ).toBe('Esta imagem passa de 4 MB. Enviem uma menor ou colem o copia e cola.');
    expect(
      mapQrReadError({
        error: new ApiError({ status: 422, body: { error: 'PIX_QR_INVALID' } }),
        t,
      }),
    ).toBe('Este código não é um Pix. Copiem o código inteiro no app do banco ou digitem a chave.');
  });
});
