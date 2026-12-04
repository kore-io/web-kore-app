import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../../../../tests/render-route';
import { siteWith } from '../../site/sections/section-test-fixtures';
import { useMembership } from './use-membership';

vi.mock('../../../app/area', async (original) => ({
  ...(await original<typeof import('../../../app/area')>()),
  useArea: () => ({ support: true }),
}));

/* O vínculo do Ver como o casal (Backoffice - acesso RN08; decisões 316(12) e 403). */

const WEDDING = '22222222-2222-4222-8222-222222222222';

afterEach(() => vi.unstubAllGlobals());

describe('o vínculo no Ver como o casal', () => {
  it('é o de quem colabora, montado com a sessão de suporte e o site', async () => {
    mockApi(({ path }) =>
      path === '/v1/me'
        ? Response.json({
            memberships: [],
            supportSession: {
              weddingId: WEDDING,
              coupleNames: 'Ana & Marcos',
              lifecycle: { status: 'published' },
            },
          })
        : Response.json(siteWith()),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useMembership({ weddingId: WEDDING }), { wrapper });
    await waitFor(() => expect(result.current).toBeDefined());
    expect(result.current).toMatchObject({
      weddingId: WEDDING,
      role: 'collaborator',
      weddingName: 'Ana & Marcos',
    });
  });
});
