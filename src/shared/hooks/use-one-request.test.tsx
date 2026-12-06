import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useOneRequest } from './use-one-request';

function setup() {
  const settle: { resolve: () => void; reject: (error: Error) => void }[] = [];
  const send = vi.fn<(variables: unknown) => Promise<void>>(
    () => new Promise((resolve, reject) => settle.push({ resolve, reject })),
  );
  const onError = vi.fn();
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useOneRequest(useMutation({ mutationFn: send, onError })), {
    wrapper,
  });
  const mutate = (variables: unknown) => act(async () => result.current.mutate(variables));
  return { send, settle, onError, mutate, result };
}

describe('um clique, um pedido nas mutações (430)', () => {
  it('o mesmo pedido a caminho não sai de novo; outro sai', async () => {
    const { send, mutate } = setup();
    await mutate({ id: 'a' });
    await mutate({ id: 'a' });
    expect(send).toHaveBeenCalledTimes(1);
    await mutate({ id: 'b' });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it.each(['resolve', 'reject'] as const)('depois da resposta (%s), sai de novo', async (end) => {
    const { send, settle, onError, mutate } = setup();
    await mutate(undefined);
    await mutate(undefined);
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => settle[0]?.[end](new Error('x')));
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(end === 'reject' ? 1 : 0));
    await mutate(undefined);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('dois arquivos diferentes são dois pedidos', async () => {
    const { send, mutate } = setup();
    await mutate({ file: new File(['a'], 'a.xlsx') });
    await mutate({ file: new File(['bb'], 'b.xlsx') });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('os dois toques no mesmo instante mandam um só', async () => {
    const { send, result } = setup();
    act(() => {
      result.current.mutate(1);
      result.current.mutate(1);
    });
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  });
});
