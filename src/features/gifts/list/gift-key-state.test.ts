import { describe, expect, it } from 'vitest';
import type { WeddingPixKeyResponse } from '../../../shared/api/generated/model';
import { giftKeyState } from './gift-key-state';
import { activePixKey, noPixKey, pendingPixKey } from './gifts-test-fixtures';

const state = (pixKey: unknown) =>
  giftKeyState({ pixKey: pixKey as WeddingPixKeyResponse | undefined });

describe('a chave Pix para o site mostrar os presentes (G2 RN08; G1 RN12)', () => {
  it('em vigor, esperando o link, sem chave e carregando', () => {
    expect(state(activePixKey)).toBe('active');
    expect(state(pendingPixKey)).toBe('pending');
    expect(state(noPixKey)).toBe('missing');
    expect(state(undefined)).toBe('unknown');
  });

  it('para quem recebe a chave restrita (o suporte), nada se afirma: sem aviso de sem chave', () => {
    expect(state({ ...noPixKey, restricted: true })).toBe('unknown');
  });
});
