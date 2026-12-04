import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { getAdminReferrersReadControllerDetailV1QueryKey } from '../../../shared/api/generated/admin/admin';
import { useRefreshPayouts } from './use-refresh-payouts';

describe('a releitura depois de mexer num repasse (435(2))', () => {
  it('a aba fechada do cadastro sai do cache, para não voltar com o cabeçalho de antes', () => {
    const client = new QueryClient();
    const closed = getAdminReferrersReadControllerDetailV1QueryKey('r1', { tab: 'weddings' });
    const other = getAdminReferrersReadControllerDetailV1QueryKey('r2', { tab: 'weddings' });
    client.setQueryData(closed, { tab: 'weddings' });
    client.setQueryData(other, { tab: 'weddings' });
    const { result } = renderHook(() => useRefreshPayouts(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    result.current('r1');
    expect(client.getQueryData(closed)).toBeUndefined();
    expect(client.getQueryData(other)).toBeDefined();
  });
});
