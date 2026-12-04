import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { apiError, mockApi } from '../../../tests/render-route';
import { usePixCode } from './use-pix-code';

describe('usePixCode (Presentes no site RN10)', () => {
  it('enquanto gera de novo, ou depois de falhar, o código anterior não volta como atual', async () => {
    let next: () => Response | Promise<Response> = () => Response.json({ copyPaste: 'antigo' });
    mockApi(() => next());
    const client = new QueryClient();
    const request = { amountCents: null, attempt: 0 };
    const { result } = renderHook(() => usePixCode({ slug: 's', giftId: 'g1', request }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    await waitFor(() => expect(result.current.code).toEqual({ copyPaste: 'antigo' }));

    const gate: { release?: () => void } = {};
    next = () =>
      new Promise<Response>((resolve) => {
        gate.release = () => resolve(apiError({ status: 503, body: { error: 'X' } }));
      });
    act(() => void client.refetchQueries());
    await waitFor(() => expect(result.current.generating).toBe(true));
    expect(result.current.code).toBeUndefined();
    await act(async () => gate.release?.());
    await waitFor(() => expect(result.current.error).toBe('network'));
  });
});
