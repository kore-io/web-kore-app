import { waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import {
  clearPendingPixKeyConfirm,
  peekPendingPixKeyConfirm,
  savePendingPixKeyConfirm,
} from './pix-key-link-fragment';

afterEach(() => {
  clearPendingPixKeyConfirm();
  vi.unstubAllGlobals();
});

describe('quem desiste do login deixa o token da chave Pix no aparelho? (sugestão do Crivo no W2)', () => {
  beforeEach(() => {
    clearPendingPixKeyConfirm();
    mockApi(() => apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } }));
  });

  it.each(['/entrar', '/entrar/confirmar', '/entrar/google'])(
    'o token fica enquanto a pessoa está em %s',
    async (url) => {
      savePendingPixKeyConfirm({ weddingId: 'w1', token: 'tok' });
      renderRoute({ url });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(peekPendingPixKeyConfirm()).toEqual({ weddingId: 'w1', token: 'tok' });
    },
  );

  it('sai do aparelho quando a pessoa vai para qualquer outra tela', async () => {
    savePendingPixKeyConfirm({ weddingId: 'w1', token: 'tok' });
    const { router } = renderRoute({ url: '/entrar' });
    await router.navigate('/cadastro');
    await waitFor(() => expect(peekPendingPixKeyConfirm()).toBeNull());
  });
});
