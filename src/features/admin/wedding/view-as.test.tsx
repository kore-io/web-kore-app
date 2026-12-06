import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminWeddingGeneralResponse } from '../../../shared/api/generated/model';
import { generalDetail, WEDDING_ID, weddingGeneral } from './wedding-fixtures';

/*
 * Abrir o Ver como o casal pelo detalhe (Backoffice - acesso RN08; Voz, página 09; decisões 77
 * e 403(10)).
 */

afterEach(() => vi.unstubAllGlobals());

const me = (supportSession: object | null) => ({
  user: { id: 'u1', name: 'Bruno Tavares', email: 'bruno@kore.com.br', platformRole: 'support' },
  activeProfile: null,
  authenticatedAt: '2026-11-14T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
  supportSession,
});

const NO_OWNER = 'O casal ainda não aceitou o convite.';
const generic = 'Não foi possível continuar. Confira sua conexão e tente de novo.';

function api({
  wedding = {},
  act,
  holdMe,
}: {
  wedding?: Partial<AdminWeddingGeneralResponse>;
  act?: () => Response;
  /** Segura a resposta do /me que vem depois de abrir a sessão, até o teste soltar. */
  holdMe?: Promise<void>;
} = {}) {
  const writes: { path: string; body: unknown }[] = [];
  const reads: string[] = [];
  let started = false;
  mockApi(({ method, path, body }) => {
    const { pathname } = new URL(path, 'http://api.test');
    if (pathname === '/v1/me') {
      const answer = () =>
        Response.json(
          me(
            started
              ? {
                  supportSessionId: 's1',
                  weddingId: WEDDING_ID,
                  coupleNames: 'Ana & Marcos',
                  partnerNames: ['Ana', 'Marcos'],
                  lifecycle: { status: 'published', blocked: false, deletionScheduledFor: null },
                  startedAt: '2026-11-14T17:00:00.000Z',
                  expiresAt: '2026-11-14T17:30:00.000Z',
                }
              : null,
          ),
        );
      return started && holdMe ? holdMe.then(answer) : answer();
    }
    if (pathname === '/v1/admin/alerts') {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (method === 'POST') {
      writes.push({ path, body });
      if (act) return act();
      started = true;
      return Response.json(
        {
          supportSessionId: 's1',
          weddingId: WEDDING_ID,
          startedAt: '2026-11-14T17:00:00.000Z',
          expiresAt: '2026-11-14T17:30:00.000Z',
        },
        { status: 201 },
      );
    }
    if (pathname === `/v1/admin/weddings/${WEDDING_ID}`) {
      reads.push(path);
      return Response.json(generalDetail(wedding));
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { writes, reads };
}

const open = async () => {
  const view = renderRoute({ url: `/admin/casamentos/${WEDDING_ID}` });
  await screen.findByRole('heading', { level: 1 });
  return view;
};
const button = () => screen.getByRole('button', { name: 'Ver como o casal' });
const dialog = () => screen.getByRole('dialog');
const confirm = () => within(dialog()).getByRole('button', { name: 'Abrir' });
const reason = () => within(dialog()).getByRole('textbox', { name: 'Motivo' });

describe('Ver como o casal, pelo detalhe (RN08)', () => {
  it('sem dono, desabilitado com o motivo', async () => {
    api({
      wedding: {
        people: (weddingGeneral().people ?? []).filter((person) => person.role !== 'owner'),
      },
    });
    await open();
    expect(button()).toBeDisabled();
    expect(button()).toHaveAccessibleDescription(NO_OWNER);
  });

  it.each(['published', 'expired'] as const)('com dono (%s), habilitado', async (status) => {
    api({ wedding: { status, blocked: status === 'expired' } });
    await open();
    expect(button()).toBeEnabled();
  });

  it('com o motivo de 10 caracteres, abre a sessão e vai às telas do casal', async () => {
    const { writes } = api();
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(button());
    expect(
      screen.getByRole('dialog', { name: 'Ver como Ana e Marcos' }),
    ).toHaveAccessibleDescription(
      'Você vê as telas do casal sem poder alterar nada. O início e o fim ficam no log com o motivo.',
    );
    expect(reason()).toHaveAccessibleDescription(
      'Fica no log da aplicação. Por exemplo: casal não achou o envio de convites.',
    );
    await expectNoA11yViolations({ container: dialog() });
    await user.type(reason(), '  123456789  ');
    expect(confirm()).toBeDisabled();
    await user.clear(reason());
    await user.type(reason(), ' 1234567890 ');
    await user.click(confirm());
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/admin/ver-como/${WEDDING_ID}`),
    );
    expect(writes).toEqual([
      {
        path: `/v1/admin/weddings/${WEDDING_ID}/support-sessions`,
        body: { reason: '1234567890' },
      },
    ]);
    // A área abre com a sessão que o /me passou a trazer.
    expect(
      await screen.findByText('Você está vendo como Ana e Marcos · Somente leitura'),
    ).toBeInTheDocument();
  });

  it('dois toques seguidos no Abrir mandam um pedido só (430)', async () => {
    const { writes } = api();
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(button());
    await user.type(reason(), '1234567890');
    fireEvent.click(confirm());
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/admin/ver-como/${WEDDING_ID}`),
    );
    expect(writes).toHaveLength(1);
  });

  it('só vai às telas do casal depois de reler o /me, que traz a sessão', async () => {
    let release = () => {};
    const holdMe = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { writes } = api({ holdMe });
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(button());
    await user.type(reason(), 'O casal pediu ajuda.');
    await user.click(confirm());
    await waitFor(() => expect(writes).toHaveLength(1));
    // Com o /me ainda a caminho, a tela não muda: a área abriria sem a sessão.
    expect(confirm()).toHaveAttribute('aria-busy', 'true');
    expect(router.state.location.pathname).toBe(`/admin/casamentos/${WEDDING_ID}`);
    release();
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/admin/ver-como/${WEDDING_ID}`),
    );
  });

  it.each([
    [409, 'NO_OWNER', NO_OWNER],
    [404, 'WEDDING_NOT_FOUND', generic],
  ])('%i %s: o aviso, o Dialog fecha e a ficha é relida', async (status, error, text) => {
    const { reads } = api({ act: () => apiError({ status, body: { error } }) });
    const user = userEvent.setup();
    await open();
    await user.click(button());
    await user.type(reason(), 'O casal pediu ajuda.');
    const before = reads.length;
    await user.click(confirm());
    expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
  });

  it('na outra falha, o Dialog fica com o motivo', async () => {
    api({ act: () => apiError({ status: 500, body: { error: 'INTERNAL_ERROR' } }) });
    const user = userEvent.setup();
    await open();
    await user.click(button());
    await user.type(reason(), 'O casal pediu ajuda.');
    await user.click(confirm());
    expect(await screen.findByText(generic)).toBeInTheDocument();
    expect(reason()).toHaveValue('O casal pediu ajuda.');
  });
});
