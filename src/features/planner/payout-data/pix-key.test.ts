import { describe, expect, it } from 'vitest';
import { maskEmail, pixKeyBody, pixKeyState } from './pix-key';

/* A chave Pix por tipo (Repasse RN03; decisão 318, item 16; 359(1)). */

describe('pixKeyBody: a chave válida para o tipo', () => {
  it.each([
    ['cpf', '529.982.247-25', '52998224725'],
    ['cnpj', '11.222.333/0001-81', '11222333000181'],
    ['email', ' juliana@prado.com.br ', 'juliana@prado.com.br'],
    ['phone', '(19) 98812-7730', '(19) 98812-7730'],
    ['phone', '+55 19 98812-7730', '+55 19 98812-7730'],
    ['random', '123e4567-e89b-12d3-a456-426614174000', '123e4567-e89b-12d3-a456-426614174000'],
  ] as const)('%s "%s"', (keyType, value, key) => {
    expect(pixKeyBody({ keyType, value })).toEqual({ keyType, key });
  });

  it.each([
    ['cpf', '11.222.333/0001-81'],
    ['cnpj', '529.982.247-25'],
    ['email', 'juliana@prado'],
    ['phone', '(19) 8812-7730'],
    ['random', '123e4567'],
  ] as const)('%s "%s": nulo', (keyType, value) => {
    expect(pixKeyBody({ keyType, value })).toBeNull();
  });
});

it('maskEmail: as 3 primeiras letras e o domínio (244(2))', () => {
  expect(maskEmail({ email: 'juliana@pradoassessoria.com.br' })).toBe(
    'jul***@pradoassessoria.com.br',
  );
});

describe('pixKeyState', () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const item = (status: string, confirmExpiresAt: string | null = null) => ({
    status,
    confirmExpiresAt,
  });

  it('a ativa e a troca em carência', () => {
    const active = item('active');
    const pending = item('pending_activation');
    expect(pixKeyState({ items: [pending, active], now })).toEqual({ active, pending });
  });

  it('o pedido que espera o link conta até vencer', () => {
    const waiting = item('pending_confirmation', '2026-11-28T12:30:00Z');
    const expired = item('pending_confirmation', '2026-11-28T11:30:00Z');
    expect(pixKeyState({ items: [waiting], now }).pending).toBe(waiting);
    expect(pixKeyState({ items: [expired], now }).pending).toBeUndefined();
  });
});
