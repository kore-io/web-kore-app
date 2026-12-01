import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearPendingPixKeyConfirm,
  PENDING_CONFIRM_TTL_MS,
  peekPendingPixKeyConfirm,
  savePendingPixKeyConfirm,
} from './pix-key-link-fragment';

describe('o token do link da chave Pix guardado só na passagem pelo Entrar (G1 RN06; 382(3))', () => {
  beforeEach(() => {
    clearPendingPixKeyConfirm();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-27T14:00:00Z'));
  });
  afterEach(() => {
    clearPendingPixKeyConfirm();
    vi.useRealTimers();
  });

  it('vale até 30 minutos e depois sai do aparelho', () => {
    savePendingPixKeyConfirm({ weddingId: 'w1', token: 'tok' });
    vi.setSystemTime(Date.now() + PENDING_CONFIRM_TTL_MS - 1);
    expect(peekPendingPixKeyConfirm()).toEqual({ weddingId: 'w1', token: 'tok' });
    vi.setSystemTime(Date.now() + 1);
    expect(peekPendingPixKeyConfirm()).toBeNull();
    expect(window.sessionStorage.getItem('kore.pixKeyConfirm')).toBeNull();
  });

  it('o guardado sem a hora (de antes) não vale e é apagado', () => {
    window.sessionStorage.setItem(
      'kore.pixKeyConfirm',
      JSON.stringify({ weddingId: 'w1', token: 'tok' }),
    );
    expect(peekPendingPixKeyConfirm()).toBeNull();
    expect(window.sessionStorage.getItem('kore.pixKeyConfirm')).toBeNull();
  });
});
