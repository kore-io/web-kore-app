import {
  FROZEN_REASON,
  FROZEN_TOAST,
  frozenError,
  withDeletion,
} from '../../../../tests/account-freeze';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

/*
 * A confirmação da chave pelo link do e-mail (Repasse RN03; 244(4); 318, item 14; 359(5)(6)):
 * a rota neutra leva à área, o POST vai uma vez, e o Toast ou o estado do link.
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

const me = {
  user: { id: 'u1', name: 'Juliana Prado', email: 'juliana@prado.com.br', platformRole: 'none' },
  activeProfile: 'planner',
  authenticatedAt: '2026-11-14T12:00:00Z',
  memberships: [],
  profiles: ['planner'],
  lastProfileOnDevice: 'planner',
  planner: { organization: 'Prado Assessoria', weddingsCount: 2 },
  referrer: null,
  plannerSignupEnabled: true,
};

const referrer = {
  referralCode: 'juliana-prado',
  link: 'https://kore.com.br/i/juliana-prado',
  discountPercent: 10,
  ratePercent: 20,
  balances: { availableCents: 0, pendingCents: 0, receivedCents: 0, inPayoutCents: 0 },
  taxIdMasked: '***.982.247-**',
  pixKeyMasked: null,
  payoutDataComplete: false,
};

function api({
  confirm,
  items = [],
  meBody = () => me,
  cancel,
  meDelay = 0,
}: {
  /** O /me relido demora (a rede): a releitura fica em andamento. */
  meDelay?: number;
  meBody?: () => object;
  cancel?: () => void;
  confirm: () => Response;
  items?: Record<string, unknown>[];
}) {
  const posts: unknown[] = [];
  let reads = 0;
  mockApi(({ method, path, body }) => {
    if (path === '/v1/me') {
      reads += 1;
      if (reads === 1 || !meDelay) return Response.json(meBody());
      return new Promise<Response>((resolve) =>
        setTimeout(() => resolve(Response.json(meBody())), meDelay),
      );
    }
    if (path === '/v1/me/referrer') return Response.json(referrer);
    if (path === '/v1/me/referrer/pix-keys') return Response.json({ items });
    if (method === 'POST' && path === '/v1/me/referrer/pix-keys/confirm') {
      posts.push(body);
      return confirm();
    }
    if (method === 'POST' && path === '/v1/me/deletion/cancel') {
      cancel?.();
      return new Response(null, { status: 204 });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return posts;
}

describe('Confirmar a chave pelo link do e-mail', () => {
  it('a rota neutra leva à área; a primeira chave: o POST uma vez e "Chave Pix confirmada."', async () => {
    const posts = api({
      confirm: () =>
        Response.json({ id: 'k1', status: 'active', activeFrom: '2026-11-28T15:00:00.000Z' }),
    });
    const { router } = renderRoute({ url: '/dados-para-receber/confirmar?token=abc' });
    const region = await screen.findByRole('region', { name: /^Avisos/ });
    expect(await within(region).findByText('Chave Pix confirmada.')).toBeInTheDocument();
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/cerimonialista/dados-para-receber'),
    );
    expect(posts).toEqual([{ token: 'abc' }]);
  });

  it('a troca: o Toast com a data em que a nova chave vale (359(5))', async () => {
    api({
      confirm: () =>
        Response.json({
          id: 'k2',
          status: 'pending_activation',
          activeFrom: '2026-09-28T17:00:00.000Z',
        }),
    });
    renderRoute({ url: '/cerimonialista/dados-para-receber/confirmar?token=abc' });
    const region = await screen.findByRole('region', { name: /^Avisos/ });
    expect(
      await within(region).findByText(
        /^Troca confirmada\. A nova chave vale a partir de 28 de set\.( de 2026)? às 14h\. Até lá, os repasses ficam em espera\.$/,
      ),
    ).toBeInTheDocument();
  });

  it.each([
    {
      name: 'com chave anterior',
      items: [{ id: 'k1', status: 'active' }],
      activeFrom: '2026-09-28T17:00:00.000Z',
      toast:
        /^Seu e-\u2060mail foi trocado há pouco\. Por segurança, a chave nova vale a partir de 28 de set\.( de 2026)? às 14h\. Até lá, vale a anterior\.$/,
    },
    {
      name: 'primeira chave',
      items: [],
      activeFrom: '2026-09-28T17:00:00.000Z',
      toast:
        /^Seu e-\u2060mail foi trocado há pouco\. Por segurança, a chave vale a partir de 28 de set\.( de 2026)? às 14h\. Até lá, não dá para receber repasse\.$/,
    },
    {
      name: 'sem activeFrom',
      items: [{ id: 'k1', status: 'active' }],
      activeFrom: null,
      toast:
        /^Seu e-\u2060mail foi trocado há pouco\. Mesmo depois de confirmada, a chave pode demorar alguns dias para valer\.$/,
    },
  ])(
    'na janela da troca do e-mail ($name): o Toast com a data do Cancelar, sem as 48 h (Conta RN04)',
    async ({ items, activeFrom, toast }) => {
      api({
        items: [...items, { id: 'k2', status: 'pending_activation', cause: 'email_change' }],
        confirm: () => Response.json({ id: 'k2', status: 'pending_activation', activeFrom }),
      });
      renderRoute({ url: '/cerimonialista/dados-para-receber/confirmar?token=abc' });
      const region = await screen.findByRole('region', { name: /^Avisos/ });
      expect(await within(region).findByText(toast)).toBeInTheDocument();
      expect(within(region).queryByText(/Troca confirmada\./)).toBeNull();
    },
  );

  it('o link vencido (410): "Este link venceu. Informe a chave de novo em Dados para receber." e Ir para Dados para receber', async () => {
    const user = userEvent.setup();
    api({
      confirm: () => apiError({ status: 410, body: { error: 'PIX_KEY_LINK_EXPIRED' } }),
    });
    const { router } = renderRoute({
      url: '/cerimonialista/dados-para-receber/confirmar?token=abc',
    });
    expect(
      await screen.findByText('Este link venceu. Informe a chave de novo em Dados para receber.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ir para Dados para receber' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/cerimonialista/dados-para-receber'),
    );
  });

  it('o link que não confirma nenhuma chave (404): o título, o apoio e o botão (318, item 14)', async () => {
    api({ confirm: () => apiError({ status: 404, body: { error: 'PIX_KEY_NOT_FOUND' } }) });
    renderRoute({ url: '/cerimonialista/dados-para-receber/confirmar?token=abc' });
    expect(await screen.findByText('Este link não confirma nenhuma chave')).toBeInTheDocument();
    expect(
      screen.getByText(
        'A chave pode já ter sido confirmada ou cancelada. Veja a situação em Dados para receber.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ir para Dados para receber' })).toBeInTheDocument();
  });

  it('a rota neutra /dados-para-receber leva a Dados para receber da área (359(6))', async () => {
    api({ confirm: () => new Response(null, { status: 500 }) });
    const { router } = renderRoute({ url: '/dados-para-receber' });
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/cerimonialista/dados-para-receber'),
    );
  });
});

describe('Confirmar a chave com a exclusão da conta agendada (Conta RN09)', () => {
  it('o link não confirma: o motivo com a data e o atalho do Cancelar', async () => {
    const posts = api({ meBody: () => withDeletion(me), confirm: () => Response.json({}) });
    renderRoute({ url: '/cerimonialista/dados-para-receber/confirmar?token=abc' });
    expect(await screen.findByText(FROZEN_REASON)).toBeInTheDocument();
    expect(posts).toHaveLength(0);
  });
});

describe('Confirmar a chave: a exclusão pedida em outro aparelho (409 em corrida)', () => {
  const URL_LINK = '/cerimonialista/dados-para-receber/confirmar?token=abc';
  const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

  it('um POST só, o Toast e o motivo; depois do Cancelar, o link vai de novo uma vez', async () => {
    const user = userEvent.setup();
    let current: object = me;
    let canceled = false;
    const posts = api({
      meDelay: 100,
      meBody: () => current,
      confirm: () => {
        if (canceled) {
          return Response.json({ id: 'k1', status: 'active', activeFrom: '2026-11-28T15:00:00Z' });
        }
        current = withDeletion(me);
        return frozenError();
      },
      cancel: () => {
        canceled = true;
        current = me;
      },
    });
    renderRoute({ url: URL_LINK });
    expect(await screen.findByText(FROZEN_REASON)).toBeInTheDocument();
    await settle();
    expect(posts).toHaveLength(1);
    expect(screen.getAllByText(FROZEN_TOAST)).toHaveLength(1);
    await user.click(document.querySelector('.kore-frozen__cancel') as HTMLElement);
    expect(await screen.findByText('Chave Pix confirmada.')).toBeInTheDocument();
    expect(posts).toHaveLength(2);
  });

  it('se o /me relido não traz a exclusão, o erro genérico, sem reenviar nem girar', async () => {
    const posts = api({ confirm: frozenError });
    renderRoute({ url: URL_LINK });
    expect(await screen.findByText('Não foi possível continuar')).toBeInTheDocument();
    await settle();
    expect(posts).toHaveLength(1);
  });
});
