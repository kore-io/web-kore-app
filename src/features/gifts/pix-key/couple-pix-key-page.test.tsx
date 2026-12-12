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
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

const PIX_KEY_URL = '/app/presentes/chave-pix';
const HISTORY_URL = '/app/presentes/chave-pix/historico';
const PLANNER_URL = '/cerimonialista/casamentos/w1/presentes/chave-pix';
const PLANNER_HISTORY_URL = '/cerimonialista/casamentos/w1/presentes/chave-pix/historico';

const em = (text: string) => text.replaceAll('-mail', '-\u2060mail');

const coupleMe = (
  lifecycleOverrides: Record<string, unknown> = {},
  { authenticatedAt = new Date().toISOString() }: { authenticatedAt?: string } = {},
) => ({
  user: {
    id: 'u-ana',
    name: 'Ana Moreira',
    email: 'ana@exemplo.com',
    platformRole: 'none',
  },
  activeProfile: 'couple',
  authenticatedAt,
  memberships: [
    {
      weddingId: 'w1',
      weddingName: 'Ana & Marcos',
      role: 'owner',
      eventDate: '2026-11-14',
      city: 'Campinas',
      state: 'SP',
      timezone: 'America/Sao_Paulo',
      lifecycle: {
        status: 'published',
        blocked: false,
        deletionScheduledFor: null,
        endDate: '2026-12-31',
        paidThrough: '2026-12-31',
        graceUntil: null,
        expiredAt: null,
        purgeAt: null,
        ...lifecycleOverrides,
      },
    },
  ],
  profiles: ['couple'],
  lastProfileOnDevice: 'couple',
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
});

const plannerMe = () => ({
  user: {
    id: 'u-juliana',
    name: 'Juliana Prado',
    email: 'juliana@prado.com.br',
    platformRole: 'none',
  },
  activeProfile: 'planner',
  authenticatedAt: '2026-09-27T12:00:00Z',
  memberships: [
    {
      weddingId: 'w1',
      weddingName: 'Ana & Marcos',
      role: 'collaborator',
      eventDate: '2026-11-14',
      city: 'Campinas',
      state: 'SP',
      timezone: 'America/Sao_Paulo',
      lifecycle: {
        status: 'published',
        blocked: false,
        deletionScheduledFor: null,
        endDate: '2026-12-31',
        paidThrough: '2026-12-31',
        graceUntil: null,
        expiredAt: null,
        purgeAt: null,
      },
    },
  ],
  profiles: ['planner'],
  lastProfileOnDevice: 'planner',
  planner: { organization: 'Prado Assessoria', weddingsCount: 1 },
  referrer: null,
  plannerSignupEnabled: true,
});

const siteStub = {
  id: 'w1',
  status: 'published',
  slug: 'ana-e-marcos',
  timezone: 'America/Sao_Paulo',
  siteUpdatedAt: '2026-09-20T12:00:00Z',
  songQuestion: { enabled: false, prompt: '' },
  sections: [],
};

const emptyPixState = () => ({
  restricted: false,
  current: null,
  pending: null,
  changeInProgressUntil: null,
  history: [],
  recentAccessChangeUntil: null,
  recentAccessChangeCause: null,
});

const activeKey = {
  keyType: 'email',
  keyMasked: 'ana***@exemplo.com',
  holderName: 'Ana Beatriz Moreira',
  city: 'São Paulo',
  activeFrom: '2026-09-01T14:00:00Z',
};

beforeEach(() => {
  vi.spyOn(globalThis.URL, 'createObjectURL').mockReturnValue('blob:mock-qr-svg');
  vi.spyOn(globalThis.URL, 'revokeObjectURL').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setupApi({
  me = coupleMe(),
  pixKeyState = emptyPixState(),
  readQr,
  preview,
  requestKey,
  requestHolder,
  cancelKey,
}: {
  me?: Record<string, unknown>;
  pixKeyState?: Record<string, unknown>;
  readQr?: (body: unknown) => Response | Promise<Response>;
  preview?: (body: unknown) => Response | Promise<Response>;
  requestKey?: (body: unknown) => Response | Promise<Response>;
  requestHolder?: (body: unknown) => Response | Promise<Response>;
  cancelKey?: (id: string) => Response | Promise<Response>;
}) {
  let state = pixKeyState;
  const requests: Array<{ method: string; path: string; body: unknown }> = [];

  const fetchMock = mockApi(({ method, path, body }) => {
    if (path === '/v1/me') return Response.json(me);
    if (path === '/v1/auth/logout-all' && method === 'POST') {
      requests.push({ method, path, body });
      return new Response(null, { status: 204 });
    }
    if (path.startsWith('/v1/me/notifications/unread-count')) {
      return Response.json({ unreadCount: 0 });
    }
    if (path === '/v1/weddings/w1/site') return Response.json(siteStub);
    if (path === '/v1/weddings/w1/pix-key' && method === 'GET') {
      return Response.json(state);
    }
    if (path === '/v1/weddings/w1/pix-key/read-qr' && method === 'POST') {
      requests.push({ method, path, body });
      return readQr
        ? readQr(body)
        : Response.json({
            keyType: 'random',
            key: '123e4567-e12b-12d1-a456-426655440000',
            holderName: 'ANA BEATRIZ MOREIRA',
            city: 'SAO PAULO',
          });
    }
    if (path === '/v1/weddings/w1/pix-key/preview' && method === 'POST') {
      requests.push({ method, path, body });
      return preview
        ? preview(body)
        : Response.json({
            qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
            copyPaste: '000201...',
          });
    }
    if (path === '/v1/weddings/w1/pix-key' && method === 'POST') {
      requests.push({ method, path, body });
      if (requestKey) return requestKey(body);
      state = {
        ...state,
        pending: {
          id: 'pk-1',
          kind: state.current ? 'change' : 'first',
          status: 'pending_confirmation',
          keyType: 'random',
          keyMasked: '123e…0000',
          holderName: 'Ana Beatriz Moreira',
          city: 'São Paulo',
          activeFrom: null,
          requestedAt: '2026-09-27T14:00:00Z',
          confirmExpiresAt: '2099-09-27T14:30:00Z',
          requestedBy: { firstName: 'Ana', emailMasked: 'ana***@exemplo.com', isMe: true },
        },
      };
      return Response.json(
        {
          id: 'pk-1',
          kind: 'first',
          emailMasked: 'ana***@exemplo.com',
          confirmExpiresAt: '2099-09-27T14:30:00Z',
        },
        { status: 201 },
      );
    }
    if (path === '/v1/weddings/w1/pix-key/holder' && method === 'POST') {
      requests.push({ method, path, body });
      if (requestHolder) return requestHolder(body);
      state = {
        ...state,
        pending: {
          id: 'pk-h1',
          kind: 'holder',
          status: 'pending_confirmation',
          keyType: 'email',
          keyMasked: 'ana***@exemplo.com',
          holderName: 'Ana B. e Marcos',
          city: 'Campinas',
          activeFrom: null,
          requestedAt: '2026-09-27T14:00:00Z',
          confirmExpiresAt: '2099-09-27T14:30:00Z',
          requestedBy: { firstName: 'Ana', emailMasked: 'ana***@exemplo.com', isMe: true },
        },
      };
      return Response.json(
        {
          id: 'pk-h1',
          kind: 'holder',
          emailMasked: 'ana***@exemplo.com',
          confirmExpiresAt: '2099-09-27T14:30:00Z',
        },
        { status: 201 },
      );
    }
    if (path.startsWith('/v1/weddings/w1/pix-key/') && method === 'DELETE') {
      const id = path.split('/').pop() ?? '';
      requests.push({ method, path, body: id });
      if (cancelKey) return cancelKey(id);
      state = { ...state, pending: null };
      return new Response(null, { status: 204 });
    }
    return Response.json({ error: 'NOT_FOUND', message: 'Not found' }, { status: 404 });
  });

  return {
    requests,
    fetchMock,
    setState: (next: Record<string, unknown>) => {
      state = next;
    },
  };
}

describe('Presentes › Chave Pix do casal (G1; decisões 375, 379, 380, 383 e 396)', () => {
  it('cadastro da 1ª chave: padrão Aleatória, aviso CPF, ler QR por copia e cola, Teste o QR e cancelar cadastro', async () => {
    const user = userEvent.setup();
    const { requests } = setupApi({});
    const { container } = renderRoute({ url: PIX_KEY_URL });

    expect(
      await screen.findByText(
        'A lista de presentes só funciona com a chave Pix. O dinheiro vai direto para a conta de vocês.',
      ),
    ).toBeInTheDocument();

    // Padrão é Aleatória (RN02)
    const typeSelect = screen.getByLabelText('Tipo de chave');
    expect(typeSelect).toHaveValue('random');

    // Escolher CPF exibe o Alert de Atenção (RN02)
    await user.selectOptions(typeSelect, 'cpf');
    expect(
      screen.getByText(
        'Esta chave é o seu CPF. Quem abrir a lista de presentes consegue ler o número. Prefiram uma chave aleatória.',
      ),
    ).toBeInTheDocument();

    // Preencher pelo copia e cola (RN03)
    await user.click(screen.getByRole('button', { name: 'Colar o copia e cola' }));
    await user.type(screen.getByLabelText('Copia e cola do Pix'), '000201BRCODE');
    await user.click(screen.getByRole('button', { name: 'Ler o código' }));

    expect(
      await screen.findByText(
        'Os campos foram preenchidos com os dados do QR. Confiram antes de continuar.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'O QR pode trazer o nome e a cidade cortados e sem acentos. Completem o que faltar, como no banco.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Chave')).toHaveValue('123e4567-e12b-12d1-a456-426655440000');

    // Ajusta nome completo e testa o QR (RN04)
    const holderInput = screen.getByLabelText('Nome do titular');
    await user.clear(holderInput);
    await user.type(holderInput, 'Ana Beatriz Moreira');
    await user.click(screen.getByRole('button', { name: 'Testar o QR' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Teste o QR no seu banco' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'QR code de teste do Pix, sem valor' })).toHaveAttribute(
      'src',
      'blob:mock-qr-svg',
    );
    expect(screen.getByText('Nome digitado: Ana Beatriz Moreira')).toBeInTheDocument();

    // "O nome está errado" volta ao formulário preservando os dados digitados
    await user.click(screen.getByRole('button', { name: 'O nome está errado' }));
    expect(screen.getByLabelText('Nome do titular')).toHaveValue('Ana Beatriz Moreira');

    // Testa de novo e confirma com "Deu certo"
    await user.click(screen.getByRole('button', { name: 'Testar o QR' }));
    await user.click(await screen.findByRole('button', { name: 'Deu certo' }));

    // Aguardando confirmação da 1ª chave (RN06)
    expect(await screen.findByText(em('Confirmar a chave pelo e-mail'))).toBeInTheDocument();
    expect(
      screen.getByText('Enviamos um link para ana***@exemplo.com. Ele vale por 30 minutos.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Aguardando confirmação')).toBeInTheDocument();

    await expectNoA11yViolations({ container });

    // Cancelar cadastro no app (RN10): sem Toast, volta ao formulário e mostra destaque Sair de todos
    await user.click(screen.getByRole('button', { name: 'Cancelar cadastro' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Cancelar o cadastro da chave?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar cadastro' }));

    expect(
      await screen.findByText('Se não foi você, saia de todos os aparelhos.'),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.method === 'DELETE')).toBe(true);
  });

  it('Trocar chave na janela da troca do e-mail: o Dialog com a data do Cancelar, sem as 48 h (Conta RN04)', async () => {
    const user = userEvent.setup();
    const base = coupleMe();
    setupApi({
      me: {
        ...base,
        user: {
          ...base.user,
          emailChange: { availableAt: null, cancelableUntil: '2099-03-05T17:00:00.000Z' },
        },
      },
      pixKeyState: { ...emptyPixState(), current: activeKey },
    });
    renderRoute({ url: PIX_KEY_URL });
    await user.click(await screen.findByRole('button', { name: 'Trocar chave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Trocar chave Pix' });
    expect(
      within(dialog).getByText(
        /^Um e-\u2060mail de acesso foi trocado há pouco\. Por segurança, a chave nova vale a partir de 5 de mar\. de 2099 às 14h\. Até lá, o site usa a chave atual\.$/,
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/48 horas/)).toBeNull();
  });

  describe('a janela da troca do e-mail de acesso (Conta RN04; cause email_change)', () => {
    const pendingByEmailChange = (overrides: Record<string, unknown>) => ({
      id: 'pk-2',
      kind: 'change',
      status: 'pending_activation',
      cause: 'email_change',
      keyType: 'random',
      keyMasked: 'a1b2…c3d4',
      holderName: 'Marcos Silva',
      city: 'Campinas',
      activeFrom: '2026-09-29T17:00:00Z',
      requestedAt: '2026-09-27T17:00:00Z',
      confirmExpiresAt: null,
      requestedBy: { firstName: 'Ana', emailMasked: 'ana***@exemplo.com', isMe: true },
      ...overrides,
    });

    it('com chave anterior e activeFrom: a data no lugar das 48 h', async () => {
      setupApi({
        pixKeyState: {
          ...emptyPixState(),
          current: activeKey,
          pending: pendingByEmailChange({}),
          history: [],
        },
      });
      renderRoute({ url: PIX_KEY_URL });
      expect(await screen.findByText('Vale a partir de 29/09 às 14h')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Um e-\u2060mail de acesso foi trocado há pouco. Por segurança, a chave nova vale a partir de 29/09 às 14h. Até lá, o site usa a chave atual.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText('Até lá, o site usa a chave atual.')).toBeNull();
    });

    it('primeira chave: "Até lá, o site fica sem chave Pix."', async () => {
      setupApi({
        pixKeyState: {
          ...emptyPixState(),
          pending: pendingByEmailChange({ kind: 'first' }),
          history: [],
        },
      });
      renderRoute({ url: PIX_KEY_URL });
      expect(
        await screen.findByText(
          'Um e-\u2060mail de acesso foi trocado há pouco. Por segurança, a chave vale a partir de 29/09 às 14h. Até lá, o site fica sem chave Pix.',
        ),
      ).toBeInTheDocument();
    });

    it('sem activeFrom (antes da confirmação): o texto sem data', async () => {
      setupApi({
        pixKeyState: {
          ...emptyPixState(),
          current: activeKey,
          pending: pendingByEmailChange({ status: 'pending_confirmation', activeFrom: null }),
          history: [],
        },
      });
      renderRoute({ url: PIX_KEY_URL });
      expect(
        await screen.findByText(
          'Um e-\u2060mail de acesso foi trocado há pouco. Mesmo depois de confirmada, a chave pode demorar alguns dias para valer.',
        ),
      ).toBeInTheDocument();
    });
  });

  it('chave ativa, troca em carência (RN07/RN08), mudar nome ou cidade e cancelar troca com Toast', async () => {
    const user = userEvent.setup();
    setupApi({
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
        pending: {
          id: 'pk-2',
          kind: 'change',
          status: 'pending_activation',
          keyType: 'random',
          keyMasked: 'a1b2…c3d4',
          holderName: 'Marcos Silva',
          city: 'Campinas',
          activeFrom: '2026-09-29T17:00:00Z',
          requestedAt: '2026-09-27T17:00:00Z',
          confirmExpiresAt: null,
          requestedBy: { firstName: 'Ana', emailMasked: 'ana***@exemplo.com', isMe: true },
        },
        history: [
          {
            id: 'pk-0',
            kind: 'first',
            status: 'active',
            keyType: 'email',
            keyMasked: 'ana***@exemplo.com',
            holderName: 'Ana Beatriz Moreira',
            city: 'São Paulo',
            activeFrom: '2026-09-01T14:00:00Z',
            requestedAt: '2026-09-01T13:55:00Z',
            requestedByName: 'Ana Moreira',
            previousKeyMasked: null,
            canceledAt: null,
            cancelReason: null,
          },
        ],
      },
    });
    const { container } = renderRoute({ url: PIX_KEY_URL });

    expect(await screen.findByText('ana***@exemplo.com')).toBeInTheDocument();
    expect(screen.getByText('Ativa')).toBeInTheDocument();
    expect(screen.getByText('Vale a partir de 29/09 às 14h')).toBeInTheDocument();
    expect(screen.getByText('Até lá, o site usa a chave atual.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Há uma troca de chave em andamento: o nome e a cidade só mudam junto com ela. Para pedir outra mudança, cancelem a troca.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mudar nome ou cidade' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Histórico de trocas' })).toHaveAttribute(
      'href',
      HISTORY_URL,
    );

    await expectNoA11yViolations({ container });

    // Cancelar troca mostra Toast "Troca cancelada." e reabilita Mudar nome ou cidade
    await user.click(screen.getByRole('button', { name: 'Cancelar troca' }));
    const cancelDialog = await screen.findByRole('alertdialog');
    await user.click(within(cancelDialog).getByRole('button', { name: 'Cancelar troca' }));

    expect(await screen.findByText('Troca cancelada.')).toBeInTheDocument();

    // Abrir Mudar nome ou cidade (RN08: sem Teste o QR)
    await user.click(await screen.findByRole('button', { name: 'Mudar nome ou cidade' }));
    const holderDialog = await screen.findByRole('dialog', { name: 'Mudar o nome ou a cidade' });
    const cityField = within(holderDialog).getByLabelText('Cidade');
    await user.clear(cityField);
    await user.type(cityField, 'Campinas');
    await user.click(within(holderDialog).getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByText(em('Confirmar a mudança pelo e-mail'))).toBeInTheDocument();
    expect(screen.getByText('Novo: Ana B. e Marcos · Campinas')).toBeInTheDocument();
  });

  it('trava de 48 h (RN05; 383(2)) esconde ações de escrita e mantém o link do Histórico', async () => {
    setupApi({
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
        history: [
          {
            id: 'pk-1',
            kind: 'first',
            status: 'active',
            keyType: 'email',
            keyMasked: 'ana***@exemplo.com',
            holderName: 'Ana Moreira',
            city: 'São Paulo',
            activeFrom: '2026-09-01T14:00:00Z',
            requestedAt: '2026-09-01T14:00:00Z',
            requestedByName: 'Ana Moreira',
            previousKeyMasked: null,
            canceledAt: null,
            cancelReason: null,
          },
        ],
        recentAccessChangeUntil: '2099-09-30T17:00:00Z',
        recentAccessChangeCause: 'owners',
      },
    });
    renderRoute({ url: PIX_KEY_URL });

    expect(await screen.findByText('Não dá para trocar a chave Pix agora')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trocar chave' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mudar nome ou cidade' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Histórico de trocas' })).toHaveAttribute(
      'href',
      HISTORY_URL,
    );
  });

  it('trava de 48 h sem chave ativa (access_email) mostra Alert "Não dá para cadastrar a chave Pix agora" no lugar do envio (RN05)', async () => {
    setupApi({
      pixKeyState: {
        ...emptyPixState(),
        recentAccessChangeUntil: '2099-09-30T17:00:00Z',
        recentAccessChangeCause: 'access_email',
      },
    });
    renderRoute({ url: PIX_KEY_URL });

    expect(await screen.findByText('Não dá para cadastrar a chave Pix agora')).toBeInTheDocument();
    expect(screen.getByText(/30 de set\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Testar o QR' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Chave')).toBeDisabled();
    expect(screen.getByLabelText('Nome do titular')).toBeDisabled();
    expect(screen.getByLabelText('Cidade')).toBeDisabled();
  });

  it('sessão de 2 horas pede novo login ao abrir o cadastro da primeira chave (RN04, RN05)', async () => {
    const staleAt = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
    setupApi({
      me: coupleMe({}, { authenticatedAt: staleAt }),
    });
    const { router } = renderRoute({ url: PIX_KEY_URL });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entrar');
    });
    expect(
      await screen.findByText('Por segurança, entrem de novo para cadastrar a chave.'),
    ).toBeInTheDocument();
  });

  it('cadastro aberto com 4 minutos segue no formulário quando a sessão passa dos 10 (RN04; 411)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-27T14:00:00Z'));
    const user = userEvent.setup();
    setupApi({
      me: coupleMe({}, { authenticatedAt: '2026-09-27T13:56:00Z' }),
      preview: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }),
    });
    const { router } = renderRoute({ url: PIX_KEY_URL });

    await user.type(await screen.findByLabelText('Chave'), '123e4567-e12b-12d1-a456-426655440000');
    await user.type(screen.getByLabelText('Nome do titular'), 'Ana Moreira');

    // A sessão completa 11 minutos no meio da digitação: nada se perde.
    vi.setSystemTime(new Date('2026-09-27T14:07:00Z'));
    await user.type(screen.getByLabelText('Cidade'), 'São Paulo');

    expect(router.state.location.pathname).toBe(PIX_KEY_URL);
    expect(screen.getByLabelText('Chave')).toHaveValue('123e4567-e12b-12d1-a456-426655440000');
    expect(screen.getByLabelText('Nome do titular')).toHaveValue('Ana Moreira');
    expect(screen.getByLabelText('Cidade')).toHaveValue('São Paulo');

    // Daí em diante, quem pede o novo login é o `403` do servidor (RN05).
    await user.click(screen.getByRole('button', { name: 'Testar o QR' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entrar');
    });
  });

  it('cadastro aberto com a sessão de exatos 5 minutos pede o novo login (RN04, RN05; 411)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-27T14:00:00Z'));
    setupApi({ me: coupleMe({}, { authenticatedAt: '2026-09-27T13:55:00Z' }) });
    const { router } = renderRoute({ url: PIX_KEY_URL });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entrar');
    });
    expect(
      await screen.findByText('Por segurança, entrem de novo para cadastrar a chave.'),
    ).toBeInTheDocument();
  });

  it('Trocar chave e Mudar nome ou cidade: com 4 minutos abre o Dialog, com 5 pede o novo login (411)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-27T14:00:00Z'));
    const user = userEvent.setup();
    setupApi({
      me: coupleMe({}, { authenticatedAt: '2026-09-27T13:56:00Z' }),
      pixKeyState: { ...emptyPixState(), current: activeKey },
    });
    const { router } = renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Trocar chave' }));
    expect(await screen.findByRole('dialog', { name: 'Trocar chave Pix' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PIX_KEY_URL);
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Um minuto depois, o login tem 5 minutos: os dois botões pedem o novo login.
    vi.setSystemTime(new Date('2026-09-27T14:01:00Z'));
    await user.click(screen.getByRole('button', { name: 'Mudar nome ou cidade' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(
      await screen.findByText('Por segurança, entrem de novo para mudar o nome ou a cidade.'),
    ).toBeInTheDocument();
  });

  it('sessão de 2 horas pede novo login ao abrir Trocar chave sem perder dados digitados (RN04, RN05)', async () => {
    const user = userEvent.setup();
    const staleAt = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
    setupApi({
      me: coupleMe({}, { authenticatedAt: staleAt }),
      pixKeyState: { ...emptyPixState(), current: activeKey },
    });
    const { router } = renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Trocar chave' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entrar');
    });
    expect(
      await screen.findByText('Por segurança, entrem de novo para trocar a chave.'),
    ).toBeInTheDocument();
  });

  it('sessão de 2 horas pede novo login ao abrir Mudar nome ou cidade, sem abrir o Dialog (RN04, RN05)', async () => {
    const user = userEvent.setup();
    const staleAt = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
    setupApi({
      me: coupleMe({}, { authenticatedAt: staleAt }),
      pixKeyState: { ...emptyPixState(), current: activeKey },
    });
    const { router } = renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Mudar nome ou cidade' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entrar');
    });
    expect(
      await screen.findByText('Por segurança, entrem de novo para mudar o nome ou a cidade.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('fallback 403 REAUTH_REQUIRED na prévia redireciona ao Entrar (RN05)', async () => {
    const user = userEvent.setup();
    setupApi({
      preview: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }),
    });
    const { router } = renderRoute({ url: PIX_KEY_URL });

    await user.type(await screen.findByLabelText('Chave'), '123e4567-e12b-12d1-a456-426655440000');
    await user.type(screen.getByLabelText('Nome do titular'), 'Ana Moreira');
    await user.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await user.click(screen.getByRole('button', { name: 'Testar o QR' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entrar');
    });
    expect(
      await screen.findByText('Por segurança, entrem de novo para cadastrar a chave.'),
    ).toBeInTheDocument();
  });

  it('colaboradora vê Somente leitura sem histórico e vê a troca em andamento (RN01; 380(2))', async () => {
    setupApi({
      me: plannerMe(),
      pixKeyState: {
        restricted: false,
        current: activeKey,
        pending: null,
        changeInProgressUntil: '2026-09-29T17:00:00Z',
        history: null,
        recentAccessChangeUntil: null,
        recentAccessChangeCause: null,
      },
    });
    const { container } = renderRoute({ url: PLANNER_URL });

    expect(await screen.findByText('Somente leitura')).toBeInTheDocument();
    expect(screen.getByText('ana***@exemplo.com')).toBeInTheDocument();
    expect(screen.getByText('Troca da chave Pix em andamento até 29/09')).toBeInTheDocument();
    expect(
      screen.getByText('Só o casal pode trocar a chave Pix. Peça ao casal.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Histórico de trocas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trocar chave' })).not.toBeInTheDocument();

    await expectNoA11yViolations({ container });
  });

  it('suporte no Ver como o casal recebe EmptyState "Só o admin vê a chave Pix." (RN12)', async () => {
    setupApi({
      pixKeyState: {
        ...emptyPixState(),
        restricted: true,
      },
    });
    renderRoute({ url: PIX_KEY_URL });

    expect(await screen.findByText('Só o admin vê a chave Pix.')).toBeInTheDocument();
  });

  it('Histórico de trocas exibe as 5 colunas, linha de nome/cidade e botão Voltar (RN15)', async () => {
    setupApi({
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
        history: [
          {
            id: 'pk-2',
            kind: 'holder',
            status: 'active',
            keyType: 'email',
            keyMasked: 'ana***@exemplo.com',
            holderName: 'Ana Beatriz Moreira',
            city: 'Campinas',
            activeFrom: '2026-09-10T15:00:00Z',
            requestedAt: '2026-09-10T15:00:00Z',
            requestedByName: 'Marcos Silva',
            previousKeyMasked: 'ana***@exemplo.com',
            canceledAt: null,
            cancelReason: null,
          },
          {
            id: 'pk-1',
            kind: 'first',
            status: 'replaced',
            keyType: 'email',
            keyMasked: 'ana***@exemplo.com',
            holderName: 'Ana Moreira',
            city: 'São Paulo',
            activeFrom: '2026-09-01T14:00:00Z',
            requestedAt: '2026-09-01T14:00:00Z',
            requestedByName: 'Ana Moreira',
            previousKeyMasked: null,
            canceledAt: null,
            cancelReason: null,
          },
        ],
      },
    });
    const { container } = renderRoute({ url: HISTORY_URL });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Histórico de trocas' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Marcos Silva')).toBeInTheDocument();
    expect(screen.getByText('Mesma chave')).toBeInTheDocument();
    expect(screen.getByText('Nome ou cidade: Ana Beatriz Moreira · Campinas')).toBeInTheDocument();
    expect(screen.getByText('Substituída')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeInTheDocument();

    await expectNoA11yViolations({ container });
  });

  it('troca aguardando confirmação vista pela outra pessoa e casamento bloqueado travando escrita (RN07, RN19)', async () => {
    setupApi({
      me: coupleMe({ blocked: true }),
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
        pending: {
          id: 'pk-other',
          kind: 'change',
          status: 'pending_confirmation',
          keyType: 'random',
          keyMasked: 'a1b2…c3d4',
          holderName: 'Marcos Silva',
          city: 'Campinas',
          activeFrom: null,
          requestedAt: '2026-09-27T14:00:00Z',
          confirmExpiresAt: '2099-09-27T14:30:00Z',
          requestedBy: { firstName: 'Marcos', emailMasked: 'mar***@exemplo.com', isMe: false },
        },
      },
    });
    renderRoute({ url: PIX_KEY_URL });

    expect(
      await screen.findByText(
        'Marcos pediu a troca. O link para confirmar foi para mar***@exemplo.com.',
      ),
    ).toBeInTheDocument();
    const cancelBtn = screen.getByRole('button', { name: 'Cancelar troca' });
    expect(cancelBtn).toBeDisabled();
    expect(cancelBtn).toHaveAccessibleDescription('Indisponível enquanto o site está bloqueado.');
  });

  it('exclusão agendada trava o cadastro e as ações da chave com o motivo (RN19)', async () => {
    const deletion = { deletionScheduledFor: '2027-02-25' };
    setupApi({
      me: coupleMe(deletion),
      pixKeyState: { ...emptyPixState(), current: activeKey },
    });
    const activeView = renderRoute({ url: PIX_KEY_URL });
    const changeBtn = await screen.findByRole('button', { name: 'Trocar chave' });
    const holderBtn = screen.getByRole('button', { name: 'Mudar nome ou cidade' });
    expect(changeBtn).toBeDisabled();
    expect(holderBtn).toBeDisabled();
    expect(changeBtn).toHaveAccessibleDescription(
      'Indisponível enquanto a exclusão está agendada.',
    );
    expect(holderBtn).toHaveAccessibleDescription(
      'Indisponível enquanto a exclusão está agendada.',
    );
    activeView.unmount();

    setupApi({
      me: coupleMe(deletion),
      pixKeyState: emptyPixState(),
    });
    renderRoute({ url: PIX_KEY_URL });
    const testBtn = await screen.findByRole('button', { name: 'Testar o QR' });
    expect(testBtn).toBeDisabled();
    expect(testBtn).toHaveAccessibleDescription('Indisponível enquanto a exclusão está agendada.');
  });

  it('colaboradora sem chave ativa vê aviso sem formulário (RN01; 396)', async () => {
    setupApi({
      me: plannerMe(),
      pixKeyState: {
        ...emptyPixState(),
        history: null,
      },
    });
    renderRoute({ url: PLANNER_URL });

    expect(
      await screen.findByText('A lista de presentes só funciona com a chave Pix.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Só o casal pode cadastrar a chave Pix.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Tipo de chave')).not.toBeInTheDocument();
  });

  it('Trocar chave Pix abre Dialog, passa pelo Teste o QR e envia o pedido de troca (RN04, RN07)', async () => {
    const user = userEvent.setup();
    const { requests } = setupApi({
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
      },
    });
    renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Trocar chave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Trocar chave Pix' });
    await user.type(within(dialog).getByLabelText('Chave'), '123e4567-e12b-12d1-a456-426655440000');
    await user.type(within(dialog).getByLabelText('Nome do titular'), 'Marcos Silva');
    await user.type(within(dialog).getByLabelText('Cidade'), 'Campinas');
    await user.click(within(dialog).getByRole('button', { name: 'Testar o QR' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Teste o QR no seu banco' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Nome digitado: Marcos Silva')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Deu certo' }));

    expect(await screen.findByText(em('Confirmar a troca pelo e-mail'))).toBeInTheDocument();
    expect(requests.some((r) => r.path === '/v1/weddings/w1/pix-key/preview')).toBe(true);
    expect(requests.some((r) => r.path === '/v1/weddings/w1/pix-key' && r.method === 'POST')).toBe(
      true,
    );
  });

  it('RN03 enviar imagem do QR envia multipart campo file, preenche os campos e trata 413 do servidor', async () => {
    const user = userEvent.setup({ applyAccept: false });
    let failTooLarge = false;
    const { fetchMock } = setupApi({
      readQr: () =>
        failTooLarge
          ? apiError({ status: 413, body: { error: 'PIX_QR_IMAGE_TOO_LARGE' } })
          : Response.json({
              keyType: 'email',
              key: 'ana.qr@exemplo.com',
              holderName: 'ANA BEATRIZ',
              city: 'CAMPINAS',
            }),
    });
    const { container } = renderRoute({ url: PIX_KEY_URL });

    await screen.findByLabelText('Chave');
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'qr.png', { type: 'image/png' });
    await user.upload(fileInput, pngFile);

    expect(
      await screen.findByText(
        'Os campos foram preenchidos com os dados do QR. Confiram antes de continuar.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Chave')).toHaveValue('ana.qr@exemplo.com');
    expect(screen.getByLabelText('Nome do titular')).toHaveValue('ANA BEATRIZ');
    expect(screen.getByLabelText('Cidade')).toHaveValue('CAMPINAS');

    // Confere que o upload enviou FormData com o campo `file` esperado pelo Multer.
    const uploadCall = fetchMock.mock.calls.find(([input]) =>
      String(input).endsWith('/pix-key/read-qr'),
    );
    const body = uploadCall?.[1]?.body;
    expect(body).toBeInstanceOf(FormData);
    expect((body as FormData).get('file')).toBeInstanceOf(File);

    // 413 devolvido pelo servidor exibe o texto de tamanho.
    failTooLarge = true;
    await user.upload(fileInput, pngFile);
    expect(
      await screen.findByText(
        'Esta imagem passa de 4 MB. Enviem uma menor ou colem o copia e cola.',
      ),
    ).toBeInTheDocument();
  });

  it('RN03 leitura do QR exibe o Spinner "Lendo o QR" enquanto carrega e o texto do 429', async () => {
    const user = userEvent.setup({ applyAccept: false });
    let finishRead: (response: Response) => void = () => undefined;
    setupApi({
      readQr: () =>
        new Promise<Response>((resolve) => {
          finishRead = resolve;
        }),
    });
    const { container } = renderRoute({ url: PIX_KEY_URL });

    await screen.findByLabelText('Chave');
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'qr.png', { type: 'image/png' });
    const upload = user.upload(fileInput, pngFile);

    expect(await screen.findByText('Lendo o QR')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar a imagem do QR' })).toBeDisabled();

    finishRead(apiError({ status: 429, body: { error: 'RATE_LIMITED' } }));
    await upload;

    expect(
      await screen.findByText('Muitas tentativas seguidas. Esperem um pouco e tentem de novo.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Lendo o QR')).not.toBeInTheDocument();
  });

  it('RN05/RN10 cancelar no app com REAUTH_REQUIRED redireciona ao Entrar com texto da troca', async () => {
    const user = userEvent.setup();
    setupApi({
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
        pending: {
          id: 'pk-c1',
          kind: 'change',
          status: 'pending_activation',
          keyType: 'phone',
          keyMasked: '(19) 9****-3310',
          holderName: 'Ana Moreira',
          city: 'Campinas',
          activeFrom: '2099-09-29T17:00:00Z',
          requestedAt: '2026-09-27T17:00:00Z',
          confirmExpiresAt: null,
          requestedBy: { firstName: 'Ana', emailMasked: 'ana***@exemplo.com', isMe: true },
        },
      },
      cancelKey: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }),
    });
    const { router } = renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Cancelar troca' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar troca' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(
      await screen.findByText('Por segurança, entrem de novo para cancelar a troca.'),
    ).toBeInTheDocument();
  });

  it('RN10 cancelar cadastro não mostra Toast; cancelar mudança mostra Toast; 404 e Sair de todos os aparelhos', async () => {
    const user = userEvent.setup();
    const { requests, setState } = setupApi({
      pixKeyState: {
        ...emptyPixState(),
        pending: {
          id: 'pk-f1',
          kind: 'first',
          status: 'pending_confirmation',
          keyType: 'email',
          keyMasked: 'ana***@exemplo.com',
          holderName: 'Ana Moreira',
          city: 'Campinas',
          activeFrom: null,
          requestedAt: '2026-09-27T14:00:00Z',
          confirmExpiresAt: '2099-09-27T14:30:00Z',
          requestedBy: { firstName: 'Ana', emailMasked: 'ana***@exemplo.com', isMe: true },
        },
      },
    });
    const { router } = renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Cancelar cadastro' }));
    const firstDialog = await screen.findByRole('alertdialog');
    await user.click(within(firstDialog).getByRole('button', { name: 'Cancelar cadastro' }));

    // Destaque pós-cancelamento aparece, e NENHUM Toast é disparado (380(5)).
    expect(
      await screen.findByText('Se não foi você, saia de todos os aparelhos.'),
    ).toBeInTheDocument();
    const toastRegion = screen.getByRole('region', { name: /^Avisos/ });
    expect(toastRegion.textContent?.trim()).toBe('');

    // Sair de todos os aparelhos no destaque abre o Dialog e chama POST /v1/auth/logout-all.
    await user.click(screen.getByRole('button', { name: 'Sair de todos os aparelhos' }));
    const signOutDialog = await screen.findByRole('alertdialog', {
      name: 'Sair de todos os aparelhos?',
    });
    await user.click(within(signOutDialog).getByRole('button', { name: 'Sair de todos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(requests.some((r) => r.path === '/v1/auth/logout-all')).toBe(true);

    // Cancelar mudança de nome mostra "Mudança cancelada."
    setState({
      ...emptyPixState(),
      current: activeKey,
      pending: {
        id: 'pk-h1',
        kind: 'holder',
        status: 'pending_confirmation',
        keyType: 'email',
        keyMasked: 'ana***@exemplo.com',
        holderName: 'Ana B. Moreira',
        city: 'Campinas',
        activeFrom: null,
        requestedAt: '2026-09-27T14:00:00Z',
        confirmExpiresAt: '2099-09-27T14:30:00Z',
        requestedBy: { firstName: 'Ana', emailMasked: 'ana***@exemplo.com', isMe: true },
      },
    });
    renderRoute({ url: PIX_KEY_URL });
    await user.click(await screen.findByRole('button', { name: 'Cancelar mudança' }));
    const holderCancelDialog = await screen.findByRole('alertdialog');
    await user.click(within(holderCancelDialog).getByRole('button', { name: 'Cancelar mudança' }));
    expect(await screen.findByText('Mudança cancelada.')).toBeInTheDocument();
  });

  it('RN10 cancelar pedido já removido (404) exibe Toast de pedido fora de andamento', async () => {
    const user = userEvent.setup();
    setupApi({
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
        pending: {
          id: 'pk-gone',
          kind: 'change',
          status: 'pending_confirmation',
          keyType: 'random',
          keyMasked: 'a1b2…c3d4',
          holderName: 'Ana Moreira',
          city: 'Campinas',
          activeFrom: null,
          requestedAt: '2026-09-27T14:00:00Z',
          confirmExpiresAt: '2099-09-27T14:30:00Z',
          requestedBy: { firstName: 'Ana', emailMasked: 'ana***@exemplo.com', isMe: true },
        },
      },
      cancelKey: () => apiError({ status: 404, body: { error: 'PIX_KEY_NOT_FOUND' } }),
    });
    renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Cancelar troca' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar troca' }));
    expect(
      await screen.findByText('Este pedido não está mais em andamento. Atualizem a tela.'),
    ).toBeInTheDocument();
  });

  it('RN05/RN08 Dialog Mudar nome ou cidade exibe trava 409 RECENT_ACCESS_CHANGE e erro 400 por errors[].path', async () => {
    const user = userEvent.setup();
    let mode: 'lock' | 'validation' | 'other' = 'lock';
    setupApi({
      pixKeyState: { ...emptyPixState(), current: activeKey },
      requestHolder: () =>
        mode === 'lock'
          ? apiError({
              status: 409,
              body: {
                error: 'RECENT_ACCESS_CHANGE',
                availableAt: '2099-09-30T17:00:00Z',
                cause: 'owners',
              },
            })
          : apiError({
              status: 400,
              body: {
                errors: [
                  { path: mode === 'validation' ? 'city' : 'outro', code: 'CUSTOM', params: {} },
                ],
              },
            }),
    });
    renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Mudar nome ou cidade' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mudar o nome ou a cidade' });
    await user.click(within(dialog).getByRole('button', { name: 'Continuar' }));
    expect(
      await within(dialog).findByText('Não dá para mudar o nome ou a cidade agora'),
    ).toBeInTheDocument();

    mode = 'validation';
    await user.click(within(dialog).getByRole('button', { name: 'Continuar' }));
    expect(
      await within(dialog).findByText('Escrevam a cidade com letras, sem símbolos.'),
    ).toBeInTheDocument();

    // Um 400 que não é do titular nem da cidade mostra o aviso genérico no alto do Dialog.
    mode = 'other';
    await user.click(within(dialog).getByRole('button', { name: 'Continuar' }));
    expect(
      await within(dialog).findByText(
        'Não foi possível continuar. Confira sua conexão e tente de novo.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/Essa chave não parece válida/)).not.toBeInTheDocument();
  });

  it('RN04/RN07 Deu certo trata 409 PIX_KEY_CHANGE_PENDING e 429, e O nome está errado reabre Trocar chave preservando campos', async () => {
    const user = userEvent.setup();
    let requestOutcome: 'rate' | 'pending' = 'rate';
    setupApi({
      pixKeyState: { ...emptyPixState(), current: activeKey },
      requestKey: () =>
        requestOutcome === 'rate'
          ? apiError({ status: 429, body: { error: 'RATE_LIMITED' } })
          : apiError({ status: 409, body: { error: 'PIX_KEY_CHANGE_PENDING' } }),
    });
    renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Trocar chave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Trocar chave Pix' });
    await user.type(within(dialog).getByLabelText('Chave'), '123e4567-e12b-12d1-a456-426655440000');
    await user.type(within(dialog).getByLabelText('Nome do titular'), 'Marcos Silva');
    await user.type(within(dialog).getByLabelText('Cidade'), 'Campinas');
    await user.click(within(dialog).getByRole('button', { name: 'Testar o QR' }));

    // 1) "O nome está errado" reabre o Dialog Trocar chave com tudo preservado.
    await user.click(await screen.findByRole('button', { name: 'O nome está errado' }));
    const reopened = await screen.findByRole('dialog', { name: 'Trocar chave Pix' });
    expect(within(reopened).getByLabelText('Chave')).toHaveValue(
      '123e4567-e12b-12d1-a456-426655440000',
    );
    expect(within(reopened).getByLabelText('Nome do titular')).toHaveValue('Marcos Silva');
    expect(within(reopened).getByLabelText('Cidade')).toHaveValue('Campinas');

    // 2) Volta ao Teste o QR: 429 mantém a tela e mostra o erro (decisão 398(3)).
    await user.click(within(reopened).getByRole('button', { name: 'Testar o QR' }));
    await user.click(await screen.findByRole('button', { name: 'Deu certo' }));
    expect(
      await screen.findByText(
        'Vocês fizeram muitos pedidos seguidos. Esperem até uma hora e tentem de novo.',
      ),
    ).toBeInTheDocument();

    // 3) 409 PIX_KEY_CHANGE_PENDING fecha o teste e exibe o Toast.
    requestOutcome = 'pending';
    await user.click(screen.getByRole('button', { name: 'Deu certo' }));
    expect(
      await screen.findByText('Já há um pedido em andamento. Vejam a situação em Chave Pix.'),
    ).toBeInTheDocument();
  });

  it('RN01/RN15 colaboradora no Histórico não vê tabela; Histórico vazio; Quem pediu sem nome mostra —; link escondido sem histórico; Sidebar aponta para Presentes', async () => {
    // 1) Sem histórico: link "Histórico de trocas" escondido e Sidebar Presentes -> /app/presentes.
    setupApi({
      pixKeyState: { ...emptyPixState(), current: activeKey, history: [] },
    });
    const first = renderRoute({ url: PIX_KEY_URL });
    expect(await screen.findByText('Ativa')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Histórico de trocas' })).not.toBeInTheDocument();
    const giftsNavLinks = screen.getAllByRole('link', { name: 'Presentes' });
    expect(giftsNavLinks.some((link) => link.getAttribute('href') === '/app/presentes')).toBe(true);
    first.unmount();

    // 2) Histórico aberto pela URL quando vazio mostra "Nenhuma troca registrada."
    setupApi({
      pixKeyState: { ...emptyPixState(), current: activeKey, history: [] },
    });
    const second = renderRoute({ url: HISTORY_URL });
    expect(await screen.findByText('Nenhuma troca registrada.')).toBeInTheDocument();
    second.unmount();

    // 3) Quem pediu sem nome exibe "—"
    setupApi({
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
        history: [
          {
            id: 'pk-anon',
            kind: 'first',
            status: 'active',
            keyType: 'email',
            keyMasked: 'ana***@exemplo.com',
            holderName: 'Ana Moreira',
            city: 'Campinas',
            activeFrom: '2026-09-01T14:00:00Z',
            requestedAt: '2026-09-01T14:00:00Z',
            requestedByName: null,
            previousKeyMasked: 'ana***@antigo.com',
            canceledAt: null,
            cancelReason: null,
          },
        ],
      },
    });
    const third = renderRoute({ url: HISTORY_URL });
    const row = (await screen.findAllByRole('row'))[1];
    expect(row).toBeDefined();
    // Só "Quem pediu" fica sem nome: a chave antiga tem valor, então o "—" é o dessa célula.
    const cells = within(row as HTMLElement).getAllByRole('cell');
    expect(within(cells[1] as HTMLElement).getByText('—')).toBeInTheDocument();
    expect(within(row as HTMLElement).getAllByText('—')).toHaveLength(1);
    expect(within(row as HTMLElement).getByText('ana***@antigo.com')).toBeInTheDocument();
    third.unmount();

    // 4) Colaboradora acessando o endereço do Histórico não vê tabela.
    setupApi({
      me: plannerMe(),
      pixKeyState: {
        restricted: false,
        current: activeKey,
        pending: null,
        changeInProgressUntil: null,
        history: null,
        recentAccessChangeUntil: null,
        recentAccessChangeCause: null,
      },
    });
    renderRoute({ url: PLANNER_HISTORY_URL });
    expect(
      await screen.findByText('Só o casal pode trocar a chave Pix. Peça ao casal.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('dois cliques no Testar o QR (tela principal) mandam um preview só', async () => {
    const user = userEvent.setup();
    const { requests } = setupApi({
      preview: () => new Promise<Response>(() => undefined),
    });
    renderRoute({ url: PIX_KEY_URL });

    await user.type(await screen.findByLabelText('Chave'), '123e4567-e12b-12d1-a456-426655440000');
    await user.type(screen.getByLabelText('Nome do titular'), 'Ana Moreira');
    await user.type(screen.getByLabelText('Cidade'), 'São Paulo');
    const button = screen.getByRole('button', { name: 'Testar o QR' });
    act(() => {
      button.click();
      button.click();
    });
    const previews = () =>
      requests.filter((r) => r.method === 'POST' && r.path === '/v1/weddings/w1/pix-key/preview');
    await waitFor(() => expect(previews()).toHaveLength(1));
    expect(previews()).toHaveLength(1);
  });

  it('dois cliques no Deu certo mandam um pedido de chave só', async () => {
    const user = userEvent.setup();
    const { requests } = setupApi({
      requestKey: () => new Promise<Response>(() => undefined),
    });
    renderRoute({ url: PIX_KEY_URL });

    await user.type(await screen.findByLabelText('Chave'), '123e4567-e12b-12d1-a456-426655440000');
    await user.type(screen.getByLabelText('Nome do titular'), 'Ana Moreira');
    await user.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await user.click(screen.getByRole('button', { name: 'Testar o QR' }));
    const confirm = await screen.findByRole('button', { name: 'Deu certo' });
    act(() => {
      confirm.click();
      confirm.click();
    });
    const posts = () =>
      requests.filter((r) => r.method === 'POST' && r.path === '/v1/weddings/w1/pix-key');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()).toHaveLength(1);
  });

  it('dois cliques no Testar o QR do diálogo Trocar chave mandam um preview só', async () => {
    const user = userEvent.setup();
    const { requests } = setupApi({
      pixKeyState: { ...emptyPixState(), current: activeKey },
      preview: () => new Promise<Response>(() => undefined),
    });
    renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Trocar chave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Trocar chave Pix' });
    await user.type(within(dialog).getByLabelText('Chave'), '123e4567-e12b-12d1-a456-426655440000');
    await user.type(within(dialog).getByLabelText('Nome do titular'), 'Marcos Silva');
    await user.type(within(dialog).getByLabelText('Cidade'), 'Campinas');
    const button = within(dialog).getByRole('button', { name: 'Testar o QR' });
    act(() => {
      button.click();
      button.click();
    });
    const previews = () =>
      requests.filter((r) => r.method === 'POST' && r.path === '/v1/weddings/w1/pix-key/preview');
    await waitFor(() => expect(previews()).toHaveLength(1));
    expect(previews()).toHaveLength(1);
  });

  it('dois cliques no Continuar do diálogo Mudar nome ou cidade mandam um pedido só', async () => {
    const user = userEvent.setup();
    const { requests } = setupApi({
      pixKeyState: { ...emptyPixState(), current: activeKey },
      requestHolder: () => new Promise<Response>(() => undefined),
    });
    renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Mudar nome ou cidade' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mudar o nome ou a cidade' });
    const submit = within(dialog).getByRole('button', { name: 'Continuar' });
    act(() => {
      submit.click();
      submit.click();
    });
    const posts = () =>
      requests.filter((r) => r.method === 'POST' && r.path === '/v1/weddings/w1/pix-key/holder');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()).toHaveLength(1);
  });

  it('dois cliques no cancelar pedido no app mandam um DELETE só', async () => {
    const user = userEvent.setup();
    const { requests } = setupApi({
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
        pending: {
          id: 'pk-c1',
          kind: 'change',
          status: 'pending_confirmation',
          keyType: 'random',
          keyMasked: 'a1b2…c3d4',
          holderName: 'Ana Moreira',
          city: 'Campinas',
          activeFrom: null,
          requestedAt: '2026-09-27T14:00:00Z',
          confirmExpiresAt: '2099-09-27T14:30:00Z',
          requestedBy: { firstName: 'Ana', emailMasked: 'ana***@exemplo.com', isMe: true },
        },
      },
      cancelKey: () => new Promise<Response>(() => undefined),
    });
    renderRoute({ url: PIX_KEY_URL });

    await user.click(await screen.findByRole('button', { name: 'Cancelar troca' }));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', { name: 'Cancelar troca' });
    act(() => {
      confirm.click();
      confirm.click();
    });
    const deletes = () => requests.filter((r) => r.method === 'DELETE');
    await waitFor(() => expect(deletes()).toHaveLength(1));
    expect(deletes()).toHaveLength(1);
  });
});

describe('Chave Pix com a exclusão da conta agendada (Conta RN09)', () => {
  it('o cadastro da primeira chave fica congelado no Testar o QR', async () => {
    const { requests } = setupApi({ me: withDeletion(coupleMe()) });
    renderRoute({ url: PIX_KEY_URL });
    expectFrozen(await screen.findByRole('button', { name: 'Testar o QR' }));
    expect(requests).toEqual([]);
  });

  it('o Trocar chave e o Mudar nome ou cidade ficam congelados, sem abrir o Dialog', async () => {
    const { requests } = setupApi({
      me: withDeletion(coupleMe()),
      pixKeyState: { ...emptyPixState(), current: activeKey },
    });
    renderRoute({ url: PIX_KEY_URL });
    expectFrozen(await screen.findByRole('button', { name: 'Trocar chave' }));
    expectFrozen(screen.getByRole('button', { name: 'Mudar nome ou cidade' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(requests).toEqual([]);
  });
});

describe('O convite ou a chave com a exclusão pedida em outro aparelho (409 em corrida)', () => {
  it('o Mudar nome ou cidade fecha o Dialog e mostra o Toast', async () => {
    const user = userEvent.setup();
    setupApi({
      pixKeyState: { ...emptyPixState(), current: activeKey },
      requestHolder: frozenError,
    });
    renderRoute({ url: PIX_KEY_URL });
    await user.click(await screen.findByRole('button', { name: 'Mudar nome ou cidade' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mudar o nome ou a cidade' });
    await user.clear(within(dialog).getByLabelText('Cidade'));
    await user.type(within(dialog).getByLabelText('Cidade'), 'Campinas');
    await user.click(within(dialog).getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText(FROZEN_TOAST)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('Chave Pix pedida por quem excluiu a conta (Conta RN11)', () => {
  it('o pedido pendente fica só com o título, sem a frase sem o e-mail', async () => {
    const requestedBy = { firstName: null, emailMasked: null, isMe: false, accountDeleted: true };
    setupApi({
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
        pending: {
          id: 'pk-9',
          kind: 'change',
          status: 'pending_confirmation',
          cause: null,
          keyType: 'random',
          keyMasked: 'a1b2…c3d4',
          holderName: 'Marcos Silva',
          city: 'Campinas',
          activeFrom: null,
          requestedAt: '2026-09-27T17:00:00Z',
          confirmExpiresAt: '2099-09-28T17:00:00Z',
          requestedBy,
        },
      },
    });
    renderRoute({ url: PIX_KEY_URL });
    expect(await screen.findByText('Confirmar a troca pelo e-\u2060mail')).toBeInTheDocument();
    expect(screen.queryByText(/O link para confirmar/)).toBeNull();
    expect(screen.queryByText(/foi para/)).toBeNull();
    expect(screen.queryByText(/Enviamos um link/)).toBeNull();
  });
});

describe('o Histórico de chaves com conta excluída (Conta RN11)', () => {
  it('quem pediu sai como "Conta excluída"', async () => {
    setupApi({
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
        history: [
          {
            id: 'h9',
            kind: 'first',
            status: 'active',
            keyType: 'email',
            keyMasked: 'ana***@exemplo.com',
            holderName: 'Ana Beatriz Moreira',
            city: 'São Paulo',
            requestedAt: '2026-09-01T14:00:00Z',
            activeFrom: '2026-09-01T14:00:00Z',
            requestedByName: null,
            requestedByNameAccountDeleted: true,
            previousKeyMasked: null,
            canceledAt: null,
            cancelReason: null,
          },
        ],
      },
    });
    renderRoute({ url: HISTORY_URL });
    expect(await screen.findByText('Conta excluída')).toBeInTheDocument();
  });
});
