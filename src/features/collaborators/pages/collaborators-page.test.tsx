import {
  expectFrozen,
  FROZEN_TOAST,
  frozenError,
  withDeletion,
} from '../../../../tests/account-freeze';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { getWeddingMembersControllerRemoveV1MutationKey } from '../../../shared/api/generated/memberships/memberships';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

// O relógio fixo em 2026: o "Desde 05/08" leva o ano quando ele não é o corrente (decisão 274).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-16T15:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const lifecycle = {
  status: 'published',
  endDate: null,
  graceUntil: null,
  expiredAt: null,
  deletionScheduledFor: null,
  blocked: false,
};

const membership = (weddingId: string, role: string, weddingName: string) => ({
  weddingId,
  role,
  weddingName,
  eventDate: '2027-01-30',
  city: 'Campinas',
  state: 'SP',
  lifecycle,
});

const coupleMe = {
  user: { id: 'u1', name: 'Ana Beatriz Moreira', email: 'ana@exemplo.com', platformRole: 'none' },
  activeProfile: 'couple',
  authenticatedAt: '2026-11-14T12:00:00Z',
  memberships: [membership('w1', 'owner', 'Ana & Marcos')],
  profiles: ['couple'],
  lastProfileOnDevice: 'couple',
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
  identities: [{ provider: 'email' }],
};

const plannerMe = {
  ...coupleMe,
  user: { id: 'u3', name: 'Juliana Prado', email: 'juliana@exemplo.com', platformRole: 'none' },
  activeProfile: 'planner',
  memberships: [membership('w1', 'collaborator', 'Ana & Marcos')],
  profiles: ['planner'],
  lastProfileOnDevice: 'planner',
  planner: { organization: 'Prado Assessoria', weddingsCount: 1 },
};

const members = ({
  meId,
  withPlanner = true,
  withSecondOwner = true,
  pendingInvitations = [],
}: {
  meId: string;
  withPlanner?: boolean;
  withSecondOwner?: boolean;
  pendingInvitations?: object[];
}) => ({
  members: [
    { id: 'm1', name: 'Ana Beatriz Moreira', role: 'owner', since: '2026-08-01T12:00:00Z' },
    { id: 'm2', name: 'Marcos Vinícius Rocha', role: 'owner', since: '2026-08-11T12:00:00Z' },
    {
      id: 'm3',
      name: 'Juliana Prado',
      role: 'collaborator',
      kind: 'planner',
      since: '2026-08-05T12:00:00Z',
    },
    {
      id: 'm4',
      name: 'Lucas Dias',
      role: 'collaborator',
      kind: 'seller',
      since: '2026-07-01T12:00:00Z',
    },
  ]
    .filter((member) => withPlanner || member.id !== 'm3')
    .filter((member) => withSecondOwner || member.id !== 'm2')
    .map((member) => ({ ...member, isMe: member.id === meId })),
  pendingInvitations,
});

type Call = { method: string; path: string; body?: unknown };

function api({
  me,
  meId,
  remove,
  send,
  withPlanner,
  withSecondOwner,
  pendingInvitations,
  site,
}: {
  me: object;
  meId: string;
  remove?: () => Response;
  send?: () => Response;
  withPlanner?: boolean;
  withSecondOwner?: boolean;
  pendingInvitations?: object[];
  site?: { status: string; plannerCredit: object | null; showPlannerCredit: boolean };
}) {
  const calls: Call[] = [];
  mockApi(({ method, path, body }) => {
    if (path === '/v1/me') return Response.json(me);
    if (path === '/v1/weddings/w1/memberships') {
      return Response.json(
        members({
          meId,
          ...(withPlanner !== undefined && { withPlanner }),
          ...(withSecondOwner !== undefined && { withSecondOwner }),
          ...(pendingInvitations && { pendingInvitations }),
        }),
      );
    }
    if (site && path === '/v1/weddings/w1/site') return Response.json(site);
    if (method === 'POST' && path === '/v1/weddings/w1/access-invitations') {
      calls.push({ method, path, body });
      return send?.() ?? Response.json({ invitations: [] }, { status: 201 });
    }
    if (path === '/v1/me/weddings/w1') {
      return Response.json({ partnerNames: ['Ana Beatriz', 'Marcos'], status: 'published' });
    }
    if (method === 'DELETE') {
      calls.push({ method, path });
      return remove?.() ?? new Response(null, { status: 204 });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return calls;
}

describe('Colaboradores › versão do casal (Papéis RN02, RN06a; decisões 270 e 271; Penpot 23)', () => {
  it('o Casal e a Cerimonialista com o "Desde", os rodapés e sem o vendedor', async () => {
    api({ me: coupleMe, meId: 'm1' });
    const { container } = renderRoute({ url: '/app/colaboradores' });
    expect(await screen.findByRole('heading', { name: 'Colaboradores', level: 1 })).toBeVisible();
    expect(screen.getByText('Quem tem acesso a este casamento.')).toBeInTheDocument();
    const couple = await screen.findByRole('region', { name: 'Casal' });
    expect(within(couple).getByText('Ana Beatriz Moreira')).toBeInTheDocument();
    expect(within(couple).getByText('Marcos Vinícius Rocha')).toBeInTheDocument();
    expect(
      within(couple).getByText(
        'Vocês têm as mesmas permissões: publicar, pagar e trocar a chave Pix.',
      ),
    ).toBeInTheDocument();
    const planner = screen.getByRole('region', { name: 'Cerimonialista' });
    expect(within(planner).getByText('Juliana Prado')).toBeInTheDocument();
    expect(within(planner).getByText('Desde 05/08')).toBeInTheDocument();
    expect(
      within(planner).getByText(
        'Quem faz o cerimonial monta o site e cuida da lista. Publicar, pagar e a chave Pix são do casal.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Lucas Dias')).toBeNull();
    expect(
      within(
        screen.getAllByRole('navigation', { name: 'Menu principal' })[0] as HTMLElement,
      ).getByRole('link', { name: 'Colaboradores' }),
    ).toHaveAttribute('aria-current', 'page');
    await expectNoA11yViolations({ container });
  });

  it('Remover: a confirmação, o DELETE e o Toast (decisão 271(3))', async () => {
    const user = userEvent.setup();
    const calls = api({ me: coupleMe, meId: 'm1' });
    renderRoute({ url: '/app/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Remover Juliana Prado' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Remover Juliana Prado?' });
    expect(
      within(dialog).getByText(
        'Juliana Prado perde o acesso a este casamento. O site e a lista continuam como estão.',
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Remover' }));
    expect(
      await screen.findByText('Juliana Prado não tem mais acesso ao casamento.'),
    ).toBeInTheDocument();
    expect(calls).toEqual([{ method: 'DELETE', path: '/v1/weddings/w1/memberships/m3' }]);
  });

  it('o 409 RECENT_ACCESS_CHANGE: o texto da RN06a com a data em que libera', async () => {
    const user = userEvent.setup();
    api({
      me: coupleMe,
      meId: 'm1',
      remove: () =>
        apiError({
          status: 409,
          body: { error: 'RECENT_ACCESS_CHANGE', availableAt: '2026-11-16T17:00:00Z' },
        }),
    });
    renderRoute({ url: '/app/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Remover Juliana Prado' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remover' }),
    );
    expect(
      await screen.findByText(
        'Não dá para remover ninguém do casamento agora. Por segurança, isso só pode ser feito 48 horas depois da troca do e-\u2060mail de acesso. Disponível a partir de 16 de nov. às 14h.',
      ),
    ).toBeInTheDocument();
  });
});

describe('Colaboradores › Convidar cerimonialista do casal (Convites de acesso RN02; decisões 276 e 277)', () => {
  const emailBox = (dialog: HTMLElement) =>
    within(dialog).getByRole('textbox', { name: /^E-⁠?mail$/ });

  it('sem cerimonialista: o vazio, o Dialog, as validações do app, o POST e o Toast', async () => {
    const user = userEvent.setup();
    const calls = api({ me: coupleMe, meId: 'm1', withPlanner: false });
    const { container } = renderRoute({ url: '/app/colaboradores' });
    const planners = await screen.findByRole('region', { name: 'Cerimonialista' });
    expect(
      within(planners).getByText('Este casamento ainda não tem cerimonialista.'),
    ).toBeInTheDocument();
    expect(within(planners).queryByText(/Quem faz o cerimonial/)).toBeNull();
    await expectNoA11yViolations({ container });
    await user.click(within(planners).getByRole('button', { name: 'Convidar cerimonialista' }));
    const dialog = screen.getByRole('dialog', { name: 'Convidar cerimonialista' });
    expect(dialog).toHaveAccessibleDescription(
      'Quem aceitar monta o site e cuida da lista com vocês. O convite vale por 30 dias.',
    );
    // Rascunho: sem o aviso da assinatura (decisão 277).
    expect(within(dialog).queryByText(/O site já está no ar/)).toBeNull();
    await user.type(emailBox(dialog), 'juliana');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    expect(emailBox(dialog)).toHaveAccessibleDescription('Informe um e-⁠mail válido.');
    // O próprio e-mail só no app (decisão 277).
    await user.clear(emailBox(dialog));
    await user.type(emailBox(dialog), 'ANA@exemplo.com');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    expect(emailBox(dialog)).toHaveAccessibleDescription(
      'Este é o e-⁠mail da sua conta. Use o e-⁠mail de quem faz o cerimonial.',
    );
    expect(calls).toEqual([]);
    await user.clear(emailBox(dialog));
    await user.type(emailBox(dialog), 'juliana@prado.com.br');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    expect(
      await screen.findByText('Convite enviado para juliana@prado.com.br.'),
    ).toBeInTheDocument();
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/v1/weddings/w1/access-invitations',
        body: { kind: 'planner', emails: ['juliana@prado.com.br'] },
      },
    ]);
  });

  // Sem cerimonialista (o único caso em que o Convidar cerimonialista existe), a API
  // devolve o plannerCredit nulo e a preferência do casal na raiz (decisão 277(A)).
  it.each([
    ['publicado, assinatura não ocultada', 'published', true, true],
    ['depois do evento (ainda no ar)', 'post_event', true, true],
    ['na carência (ainda no ar)', 'grace', true, true],
    ['publicado, assinatura ocultada pelo casal', 'published', false, false],
    ['rascunho', 'draft', true, false],
  ])(
    'o aviso da assinatura no Dialog: %s (C7-6; decisão 277(A))',
    async (_, status, showPlannerCredit, shown) => {
      const user = userEvent.setup();
      api({
        me: coupleMe,
        meId: 'm1',
        withPlanner: false,
        site: { status, plannerCredit: null, showPlannerCredit },
      });
      renderRoute({ url: '/app/colaboradores' });
      await user.click(await screen.findByRole('button', { name: 'Convidar cerimonialista' }));
      const dialog = screen.getByRole('dialog', { name: 'Convidar cerimonialista' });
      const notice =
        'O site já está no ar. Quando a cerimonialista aceitar, a assinatura da assessoria aparece no rodapé. Para ocultar, vão em Site › Editor › Dados básicos.';
      if (shown) expect(await within(dialog).findByText(notice)).toBeInTheDocument();
      else expect(within(dialog).queryByText(notice)).toBeNull();
    },
  );

  it('já tem cerimonialista (409 PLANNER_ALREADY): fecha, relê e avisa', async () => {
    const user = userEvent.setup();
    api({
      me: coupleMe,
      meId: 'm1',
      withPlanner: false,
      send: () => apiError({ status: 409, body: { error: 'PLANNER_ALREADY' } }),
    });
    renderRoute({ url: '/app/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Convidar cerimonialista' }));
    const dialog = screen.getByRole('dialog', { name: 'Convidar cerimonialista' });
    await user.type(emailBox(dialog), 'bia@exemplo.com');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    expect(
      await screen.findByText(
        'Este casamento já tem cerimonialista. Atualize a tela para ver quem colabora.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Convidar cerimonialista' })).toBeNull();
  });

  describe('o 409 WEDDING_DELETION_SCHEDULED em corrida: o texto da exclusão agendada (Retenção RN05; 318(12))', () => {
    const SCHEDULED =
      'Indisponível enquanto a exclusão está agendada. Cancelem a exclusão para voltar a editar.';

    it('no Convidar, no lugar do erro do envio', async () => {
      const user = userEvent.setup();
      api({
        me: coupleMe,
        meId: 'm1',
        withPlanner: false,
        send: () => apiError({ status: 409, body: { error: 'WEDDING_DELETION_SCHEDULED' } }),
      });
      renderRoute({ url: '/app/colaboradores' });
      await user.click(await screen.findByRole('button', { name: 'Convidar cerimonialista' }));
      const dialog = screen.getByRole('dialog', { name: 'Convidar cerimonialista' });
      await user.type(emailBox(dialog), 'bia@exemplo.com');
      await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
      expect(await screen.findByText(SCHEDULED)).toBeInTheDocument();
    });

    it('no Reenviar convite pendente', async () => {
      const user = userEvent.setup();
      api({
        me: coupleMe,
        meId: 'm1',
        withPlanner: false,
        pendingInvitations: [
          {
            id: 'i9',
            kind: 'planner',
            email: 'juliana@prado.com.br',
            expiresAt: '2026-12-16T15:00:00Z',
          },
        ],
        send: () => apiError({ status: 409, body: { error: 'WEDDING_DELETION_SCHEDULED' } }),
      });
      renderRoute({ url: '/app/colaboradores' });
      const planners = await screen.findByRole('region', { name: 'Cerimonialista' });
      await user.click(await within(planners).findByRole('button', { name: 'Reenviar convite' }));
      expect(await screen.findByText(SCHEDULED)).toBeInTheDocument();
    });
  });

  it('o convite pendente: "vale até", Reenviar e Cancelar convite sem confirmação', async () => {
    const user = userEvent.setup();
    const calls = api({
      me: coupleMe,
      meId: 'm1',
      withPlanner: false,
      pendingInvitations: [
        {
          id: 'i9',
          kind: 'planner',
          email: 'juliana@prado.com.br',
          expiresAt: '2026-12-16T15:00:00Z',
        },
      ],
    });
    renderRoute({ url: '/app/colaboradores' });
    const planners = await screen.findByRole('region', { name: 'Cerimonialista' });
    expect(await within(planners).findByText('juliana@prado.com.br')).toBeInTheDocument();
    expect(within(planners).getByText('Convite enviado · vale até 16/12')).toBeInTheDocument();
    expect(within(planners).queryByRole('button', { name: 'Convidar cerimonialista' })).toBeNull();
    await user.click(within(planners).getByRole('button', { name: 'Reenviar convite' }));
    expect(
      await screen.findByText('Convite reenviado para juliana@prado.com.br.'),
    ).toBeInTheDocument();
    await user.click(within(planners).getByRole('button', { name: 'Cancelar convite' }));
    expect(await screen.findByText('Convite cancelado.')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/v1/weddings/w1/access-invitations',
        body: { kind: 'planner', emails: ['juliana@prado.com.br'] },
      },
      { method: 'DELETE', path: '/v1/weddings/w1/access-invitations/i9' },
    ]);
  });

  it('na janela da troca do e-mail, cancelar o convite (a pessoa convidada) não é travado (Conta, A2)', async () => {
    const user = userEvent.setup();
    const calls = api({
      me: {
        ...coupleMe,
        user: {
          ...coupleMe.user,
          emailChange: { availableAt: null, cancelableUntil: '2099-03-05T17:00:00.000Z' },
        },
      },
      meId: 'm1',
      withPlanner: false,
      pendingInvitations: [
        {
          id: 'i9',
          kind: 'planner',
          email: 'juliana@prado.com.br',
          expiresAt: '2026-12-16T15:00:00Z',
        },
      ],
    });
    renderRoute({ url: '/app/colaboradores' });
    const planners = await screen.findByRole('region', { name: 'Cerimonialista' });
    const cancel = await within(planners).findByRole('button', { name: 'Cancelar convite' });
    expect(cancel).toBeEnabled();
    await user.click(cancel);
    expect(await screen.findByText('Convite cancelado.')).toBeInTheDocument();
    expect(screen.queryByText(/48 horas/)).toBeNull();
    expect(calls).toEqual([{ method: 'DELETE', path: '/v1/weddings/w1/access-invitations/i9' }]);
  });

  it('o "vale até" com o ano quando não é o atual, e o vencido (decisão 277)', async () => {
    api({
      me: coupleMe,
      meId: 'm1',
      withPlanner: false,
      pendingInvitations: [
        {
          id: 'i9',
          kind: 'planner',
          email: 'juliana@prado.com.br',
          expiresAt: '2027-01-05T15:00:00Z',
        },
      ],
    });
    renderRoute({ url: '/app/colaboradores' });
    expect(await screen.findByText('Convite enviado · vale até 05/01/2027')).toBeInTheDocument();
  });

  it('o convite vencido mostra "O convite venceu."', async () => {
    api({
      me: coupleMe,
      meId: 'm1',
      withPlanner: false,
      pendingInvitations: [
        {
          id: 'i9',
          kind: 'planner',
          email: 'juliana@prado.com.br',
          expiresAt: '2026-11-10T15:00:00Z',
        },
      ],
    });
    renderRoute({ url: '/app/colaboradores' });
    expect(await screen.findByText('O convite venceu.')).toBeInTheDocument();
  });

  it('cancelar um convite que já não está pendente (409 NOT_PENDING) avisa e relê', async () => {
    const user = userEvent.setup();
    api({
      me: coupleMe,
      meId: 'm1',
      withPlanner: false,
      remove: () => apiError({ status: 409, body: { error: 'NOT_PENDING' } }),
      pendingInvitations: [
        {
          id: 'i9',
          kind: 'planner',
          email: 'juliana@prado.com.br',
          expiresAt: '2026-12-16T15:00:00Z',
        },
      ],
    });
    renderRoute({ url: '/app/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Cancelar convite' }));
    expect(
      await screen.findByText(
        'Este convite já não está pendente. Atualize a tela para ver como ficou.',
      ),
    ).toBeInTheDocument();
  });
});

describe('Colaboradores › Convidar a outra pessoa (Navegação da Área do Casal; decisões 279 e 284)', () => {
  const emailBox = (dialog: HTMLElement) =>
    within(dialog).getByRole('textbox', { name: /^E-⁠?mail da outra pessoa$/ });

  it('com os dois donos, sem o Convidar a outra pessoa', async () => {
    api({ me: coupleMe, meId: 'm1' });
    renderRoute({ url: '/app/colaboradores' });
    const couple = await screen.findByRole('region', { name: 'Casal' });
    expect(within(couple).queryByRole('button', { name: 'Convidar a outra pessoa' })).toBeNull();
  });

  it('com um dono só: o Dialog, o próprio e-mail, o POST com kind partner e o Toast', async () => {
    const user = userEvent.setup();
    const calls = api({ me: coupleMe, meId: 'm1', withSecondOwner: false });
    const { container } = renderRoute({ url: '/app/colaboradores' });
    const couple = await screen.findByRole('region', { name: 'Casal' });
    await expectNoA11yViolations({ container });
    // Com um dono só, o rodapé fala com quem lê (decisão 284(1)).
    expect(
      within(couple).getByText('Você pode publicar, pagar e trocar a chave Pix.'),
    ).toBeInTheDocument();
    expect(within(couple).queryByText(/Vocês têm as mesmas permissões/)).toBeNull();
    await user.click(within(couple).getByRole('button', { name: 'Convidar a outra pessoa' }));
    const dialog = screen.getByRole('dialog', { name: 'Convidar a outra pessoa do casal' });
    expect(dialog).toHaveAccessibleDescription(
      'A outra pessoa do casal vai ter o próprio login, com as mesmas permissões que você. O convite vale por 30 dias.',
    );
    expect(within(dialog).queryByText(/O site já está no ar/)).toBeNull();
    await user.type(emailBox(dialog), 'ana@exemplo.com');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    expect(emailBox(dialog)).toHaveAccessibleDescription(
      'Este é o e-⁠mail da sua conta. Use o e-⁠mail da outra pessoa do casal.',
    );
    expect(calls).toEqual([]);
    await user.clear(emailBox(dialog));
    await user.type(emailBox(dialog), 'marcos@exemplo.com');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    expect(await screen.findByText('Convite enviado para marcos@exemplo.com.')).toBeInTheDocument();
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/v1/weddings/w1/access-invitations',
        body: { kind: 'partner', emails: ['marcos@exemplo.com'] },
      },
    ]);
  });

  it('o casal já completo (409 OWNERS_FULL): fecha, relê e avisa', async () => {
    const user = userEvent.setup();
    api({
      me: coupleMe,
      meId: 'm1',
      withSecondOwner: false,
      send: () => apiError({ status: 409, body: { error: 'OWNERS_FULL' } }),
    });
    renderRoute({ url: '/app/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Convidar a outra pessoa' }));
    const dialog = screen.getByRole('dialog', { name: 'Convidar a outra pessoa do casal' });
    await user.type(emailBox(dialog), 'marcos@exemplo.com');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    expect(
      await screen.findByText(
        'Este casamento já tem as duas pessoas do casal. Atualize a tela para ver quem tem acesso.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Convidar a outra pessoa do casal' })).toBeNull();
  });

  it('o convite da outra pessoa pendente no cartão Casal: "vale até", Reenviar e Cancelar', async () => {
    const user = userEvent.setup();
    const calls = api({
      me: coupleMe,
      meId: 'm1',
      withSecondOwner: false,
      pendingInvitations: [
        {
          id: 'p7',
          kind: 'partner',
          email: 'marcos@exemplo.com',
          expiresAt: '2026-12-16T15:00:00Z',
        },
      ],
    });
    renderRoute({ url: '/app/colaboradores' });
    const couple = await screen.findByRole('region', { name: 'Casal' });
    expect(await within(couple).findByText('marcos@exemplo.com')).toBeInTheDocument();
    expect(within(couple).getByText('Convite enviado · vale até 16/12')).toBeInTheDocument();
    expect(within(couple).queryByRole('button', { name: 'Convidar a outra pessoa' })).toBeNull();
    await user.click(within(couple).getByRole('button', { name: 'Reenviar convite' }));
    expect(
      await screen.findByText('Convite reenviado para marcos@exemplo.com.'),
    ).toBeInTheDocument();
    await user.click(within(couple).getByRole('button', { name: 'Cancelar convite' }));
    expect(await screen.findByText('Convite cancelado.')).toBeInTheDocument();
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/v1/weddings/w1/access-invitations',
        body: { kind: 'partner', emails: ['marcos@exemplo.com'] },
      },
      { method: 'DELETE', path: '/v1/weddings/w1/access-invitations/p7' },
    ]);
  });
});

describe('Colaboradores › versão da colaboradora (Papéis RN03; Colaboradora RN05; Penpot 17)', () => {
  it('a lista em leitura, Convidar e Remover desabilitados com o motivo', async () => {
    api({ me: plannerMe, meId: 'm3' });
    const { container } = renderRoute({ url: '/cerimonialista/casamentos/w1/colaboradores' });
    expect(await screen.findByRole('heading', { name: 'Colaboradores', level: 1 })).toBeVisible();
    expect(screen.queryByText('Quem tem acesso a este casamento.')).toBeNull();
    const planner = screen.getByRole('region', { name: 'Cerimonialista' });
    expect(within(planner).getByText('Desde 05/08')).toBeInTheDocument();
    for (const name of ['Convidar cerimonialista', 'Remover']) {
      const button = within(planner).getByRole('button', { name });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription(
        'Só o casal pode convidar ou remover quem colabora.',
      );
    }
    expect(screen.queryByText('Lucas Dias')).toBeNull();
    await expectNoA11yViolations({ container });
  });

  it('sem dono (o casal ainda não aceitou), o Sair não aparece (RN05; Meus casamentos RN10)', async () => {
    mockApi(({ path }) => {
      if (path === '/v1/me') return Response.json(plannerMe);
      if (path === '/v1/weddings/w1/memberships') {
        return Response.json({
          members: [
            {
              id: 'm3',
              name: 'Juliana Prado',
              role: 'collaborator',
              kind: 'planner',
              since: '2026-08-05T12:00:00Z',
              isMe: true,
            },
          ],
          pendingInvitations: [],
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    renderRoute({ url: '/cerimonialista/casamentos/w1/colaboradores' });
    const planners = await screen.findByRole('region', { name: 'Cerimonialista' });
    expect(within(planners).getByText('Juliana Prado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sair deste casamento' })).toBeNull();
  });

  it('Sair deste casamento: a confirmação, o próprio vínculo e Meus casamentos (RN05)', async () => {
    const user = userEvent.setup();
    const calls = api({ me: plannerMe, meId: 'm3' });
    const { router } = renderRoute({ url: '/cerimonialista/casamentos/w1/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Sair deste casamento' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Sair de Ana Beatriz e Marcos?' });
    await user.click(within(dialog).getByRole('button', { name: 'Sair do casamento' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista'));
    expect(
      await screen.findByText('Você saiu do casamento de Ana Beatriz e Marcos.'),
    ).toBeInTheDocument();
    expect(calls).toEqual([{ method: 'DELETE', path: '/v1/weddings/w1/memberships/m3' }]);
    expect(screen.queryByText('Este casamento não está mais disponível.')).toBeNull();
  });

  describe('Sair não é perder o acesso (Colaboradora RN05 e RN07)', () => {
    const GONE = 'Este casamento não está mais disponível.';
    const LEFT = 'Você saiu do casamento de Ana Beatriz e Marcos.';
    const gone = () => apiError({ status: 404, body: { error: 'WEDDING_NOT_FOUND' } });

    /** A API que muda com a saída: o /me perde o vínculo, e o casamento passa a 404. */
    async function leaveWith({ answer }: { answer: () => Response | Promise<Response> }) {
      const user = userEvent.setup();
      const state = { left: false, down: false, meReads: 0 };
      mockApi(async ({ method, path }) => {
        if (path === '/v1/me') {
          state.meReads += 1;
          if (state.down) return apiError({ status: 500, body: { error: 'X' } });
          return Response.json(state.left ? { ...plannerMe, memberships: [] } : plannerMe);
        }
        if (method === 'DELETE') return answer();
        if (path === '/v1/weddings/w1/memberships') {
          return state.left ? gone() : Response.json(members({ meId: 'm3' }));
        }
        if (path === '/v1/me/weddings/w1') {
          return Response.json({ partnerNames: ['Ana Beatriz', 'Marcos'], weddingId: 'w1' });
        }
        return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
      });
      const view = renderRoute({ url: '/cerimonialista/casamentos/w1/colaboradores' });
      await user.click(await screen.findByRole('button', { name: 'Sair deste casamento' }));
      const confirm = await screen.findByRole('button', { name: 'Sair do casamento' });
      return { ...view, state, confirm: () => user.click(confirm) };
    }
    const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    it('o /me relido sem o vínculo, com a moldura ainda na tela: só o aviso da saída', async () => {
      const { router, state, confirm } = await leaveWith({
        answer: () => {
          state.left = true;
          return new Response(null, { status: 204 });
        },
      });
      // A troca de tela demora mais que o /me: a moldura recebe o /me sem o vínculo.
      const navigate = router.navigate.bind(router);
      vi.spyOn(router, 'navigate').mockImplementation(async (...args: unknown[]) => {
        await new Promise((resolve) => setTimeout(resolve, 40));
        return (navigate as (...rest: unknown[]) => Promise<void>)(...args);
      });
      await confirm();
      expect(await screen.findByText(LEFT)).toBeInTheDocument();
      await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista'));
      await settle();
      expect(screen.queryByText(GONE)).toBeNull();
    });

    it('uma leitura do casamento volta 404 antes da resposta da saída: só o aviso da saída', async () => {
      let finish = (): void => undefined;
      const { router, state, confirm, queryClient } = await leaveWith({
        answer: () =>
          new Promise<Response>((resolve) => {
            finish = () => resolve(new Response(null, { status: 204 }));
          }),
      });
      await confirm();
      state.left = true;
      await act(() => queryClient.invalidateQueries({ queryKey: ['/v1/weddings/w1/memberships'] }));
      expect(screen.queryByText(GONE)).toBeNull();
      act(() => finish());
      expect(await screen.findByText(LEFT)).toBeInTheDocument();
      await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista'));
      expect(screen.queryByText(GONE)).toBeNull();
    });

    it('o casal removeu antes: a saída recebe o 404, e vale a perda de acesso', async () => {
      const { router, confirm } = await leaveWith({ answer: gone });
      await confirm();
      expect(await screen.findByText(GONE)).toBeInTheDocument();
      await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista'));
      expect(screen.queryByText(LEFT)).toBeNull();
    });

    it('a saída falha: quem fica ainda é avisado se perder o acesso depois', async () => {
      const { router, state, confirm, queryClient } = await leaveWith({
        answer: () => apiError({ status: 500, body: { error: 'X' } }),
      });
      await confirm();
      expect((await screen.findAllByText(/^Não foi possível continuar/)).length).toBeGreaterThan(0);
      expect(screen.queryByText(GONE)).toBeNull();
      state.left = true;
      await act(() => queryClient.invalidateQueries({ queryKey: ['/v1/weddings/w1/memberships'] }));
      expect(await screen.findByText(GONE)).toBeInTheDocument();
      await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista'));
    });

    /** Uma resposta que só sai quando o teste manda. */
    function held() {
      let send: (response: Response) => void = () => undefined;
      const answer = () => new Promise<Response>((resolve) => (send = resolve));
      return { answer, send: (response: Response) => act(() => send(response)) };
    }

    it('o 404 de uma leitura com o Sair no ar, e o Sair falha: avisa a perda sem outra leitura', async () => {
      const { answer, send } = held();
      const { router, state, confirm, queryClient } = await leaveWith({ answer });
      await confirm();
      state.left = true;
      await act(() => queryClient.invalidateQueries({ queryKey: ['/v1/weddings/w1/memberships'] }));
      await settle();
      expect(screen.queryByText(GONE)).toBeNull();
      send(apiError({ status: 500, body: { error: 'X' } }));
      expect(await screen.findByText(GONE)).toBeInTheDocument();
      await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista'));
    });

    it('a API cai: o Sair e a releitura do /me falham, e a tela fica, só com o aviso', async () => {
      const { router, state, confirm, queryClient } = await leaveWith({
        answer: () => {
          state.down = true;
          return apiError({ status: 500, body: { error: 'X' } });
        },
      });
      const before = state.meReads;
      await confirm();
      await waitFor(() => expect(state.meReads).toBeGreaterThan(before));
      await waitFor(() => expect(queryClient.getQueryState(['/v1/me'])?.status).toBe('error'));
      await settle();
      const region = screen.getByRole('region', { name: /^Avisos/ });
      expect(within(region).getByText(/^Não foi possível continuar/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Sair deste casamento' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/cerimonialista/casamentos/w1/colaboradores');
    });

    it('sem nenhum /me guardado, a falha mostra o Tentar de novo no lugar da tela', async () => {
      mockApi(() => apiError({ status: 500, body: { error: 'X' } }));
      renderRoute({ url: '/cerimonialista/casamentos/w1/colaboradores' });
      expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    });

    it('o Sair de outro casamento no ar não segura o aviso deste', async () => {
      const { state, queryClient } = await leaveWith({ answer: gone });
      const other = queryClient.getMutationCache().build(queryClient, {
        mutationKey: getWeddingMembersControllerRemoveV1MutationKey(),
        mutationFn: () => new Promise<void>(() => undefined),
      });
      act(() => void other.execute({ weddingId: 'w2', id: 'm9' }));
      state.left = true;
      await act(() => queryClient.invalidateQueries({ queryKey: ['/v1/weddings/w1/memberships'] }));
      expect(await screen.findByText(GONE)).toBeInTheDocument();
    });

    it('o /me sem o vínculo chega antes da resposta do Sair: "Você saiu", e não a perda', async () => {
      const { answer, send } = held();
      const { router, state, confirm, queryClient } = await leaveWith({ answer });
      await confirm();
      state.left = true;
      await act(() => queryClient.invalidateQueries({ queryKey: ['/v1/me'] }));
      await settle();
      expect(screen.queryByText(GONE)).toBeNull();
      expect(router.state.location.pathname).toBe('/cerimonialista/casamentos/w1/colaboradores');
      send(new Response(null, { status: 204 }));
      expect(await screen.findByText(LEFT)).toBeInTheDocument();
      await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista'));
      await settle();
      expect(screen.queryByText(GONE)).toBeNull();
    });

    it('o /me sem o vínculo chega antes, e o Sair falha: vale a perda de acesso', async () => {
      const { answer, send } = held();
      const { router, state, confirm, queryClient } = await leaveWith({ answer });
      await confirm();
      state.left = true;
      await act(() => queryClient.invalidateQueries({ queryKey: ['/v1/me'] }));
      await settle();
      send(apiError({ status: 500, body: { error: 'X' } }));
      expect(await screen.findByText(GONE)).toBeInTheDocument();
      await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista'));
      expect(screen.queryByText(LEFT)).toBeNull();
    });
  });
});

describe('Colaboradores no casamento bloqueado (Bloqueado RN02 a RN04)', () => {
  const LOCKED = 'Indisponível enquanto o site está bloqueado.';
  const blockedMe = {
    ...coupleMe,
    memberships: [
      { ...membership('w1', 'owner', 'Ana & Marcos'), lifecycle: { ...lifecycle, blocked: true } },
    ],
  };

  it('Remover a cerimonialista desabilitado com o motivo', async () => {
    api({ me: blockedMe, meId: 'm1' });
    renderRoute({ url: '/app/colaboradores' });
    const remove = await screen.findByRole('button', { name: 'Remover Juliana Prado' });
    expect(remove).toBeDisabled();
    expect(remove).toHaveAccessibleDescription(LOCKED);
  });

  it('sem cerimonialista, o Convidar desabilitado com o motivo', async () => {
    api({ me: blockedMe, meId: 'm1', withPlanner: false });
    renderRoute({ url: '/app/colaboradores' });
    const invite = await screen.findByRole('button', { name: /^Convidar/ });
    expect(invite).toBeDisabled();
    expect(invite).toHaveAccessibleDescription(LOCKED);
  });

  it('o 403 WEDDING_BLOCKED em corrida ao remover: o Toast com o motivo', async () => {
    const user = userEvent.setup();
    api({
      me: coupleMe,
      meId: 'm1',
      remove: () => Response.json({ error: 'WEDDING_BLOCKED' }, { status: 403 }),
    });
    renderRoute({ url: '/app/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Remover Juliana Prado' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Remover Juliana Prado?' });
    await user.click(within(dialog).getByRole('button', { name: 'Remover' }));
    const region = await screen.findByRole('region', { name: /^Avisos/ });
    expect(await within(region).findByText(LOCKED)).toBeInTheDocument();
    expect(within(region).queryByText(/^Não foi possível continuar/)).toBeNull();
  });
});

describe('Colaboradores com a exclusão da conta agendada (Conta RN09)', () => {
  it('o convite do reserva ao casal e o Reenviar ficam congelados; o Cancelar o convite segue', async () => {
    const calls = api({
      me: withDeletion(coupleMe),
      meId: 'm1',
      withSecondOwner: false,
      pendingInvitations: [
        {
          id: 'i1',
          kind: 'partner',
          email: 'marcos@exemplo.com',
          expiresAt: '2099-12-20T15:00:00Z',
        },
      ],
    });
    renderRoute({ url: '/app/colaboradores' });
    expectFrozen(await screen.findByRole('button', { name: 'Reenviar convite' }));
    expect(screen.getByRole('button', { name: 'Cancelar convite' })).not.toHaveAttribute(
      'aria-disabled',
    );
    expect(calls).toEqual([]);
  });
});

describe('O convite ou a chave com a exclusão pedida em outro aparelho (409 em corrida)', () => {
  it('o convite do reserva ao casal fecha o Dialog e mostra o Toast', async () => {
    const user = userEvent.setup();
    api({ me: coupleMe, meId: 'm1', withSecondOwner: false, send: frozenError });
    renderRoute({ url: '/app/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Convidar a outra pessoa' }));
    const dialog = screen.getByRole('dialog', { name: 'Convidar a outra pessoa do casal' });
    await user.type(within(dialog).getByRole('textbox'), 'marcos@exemplo.com');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    expect(await screen.findByText(FROZEN_TOAST)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
