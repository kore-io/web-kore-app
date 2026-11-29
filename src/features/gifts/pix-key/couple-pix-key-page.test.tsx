import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

const PIX_KEY_URL = '/app/presentes/chave-pix';
const HISTORY_URL = '/app/presentes/chave-pix/historico';
const PLANNER_URL = '/cerimonialista/casamentos/w1/presentes/chave-pix';

const em = (text: string) => text.replaceAll('-mail', '-\u2060mail');

const coupleMe = (lifecycleOverrides: Record<string, unknown> = {}) => ({
  user: {
    id: 'u-ana',
    name: 'Ana Moreira',
    email: 'ana@exemplo.com',
    platformRole: 'none',
  },
  activeProfile: 'couple',
  authenticatedAt: '2026-09-27T12:00:00Z',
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
  readQr?: (body: unknown) => Response;
  preview?: (body: unknown) => Response;
  requestKey?: (body: unknown) => Response;
  requestHolder?: (body: unknown) => Response;
  cancelKey?: (id: string) => Response;
}) {
  let state = pixKeyState;
  const requests: Array<{ method: string; path: string; body: unknown }> = [];

  mockApi(({ method, path, body }) => {
    if (path === '/v1/me') return Response.json(me);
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

  it('trava de 48 h (RN05; 383(2)) e sessão antiga REAUTH_REQUIRED redirecionando ao Entrar', async () => {
    const user = userEvent.setup();
    setupApi({
      pixKeyState: {
        ...emptyPixState(),
        current: activeKey,
        recentAccessChangeUntil: '2099-09-30T17:00:00Z',
        recentAccessChangeCause: 'owners',
      },
    });
    renderRoute({ url: PIX_KEY_URL });

    expect(await screen.findByText('Não dá para trocar a chave Pix agora')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trocar chave' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mudar nome ou cidade' })).not.toBeInTheDocument();

    // Sessão antiga no Teste o QR da primeira chave leva ao /entrar com o texto exato da Pena
    setupApi({
      preview: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }),
    });
    const { router } = renderRoute({ url: PIX_KEY_URL });
    const keyInput = await screen.findByLabelText('Chave');
    await user.type(keyInput, '123e4567-e12b-12d1-a456-426655440000');
    await user.type(screen.getByLabelText('Nome do titular'), 'Ana Moreira');
    await user.type(screen.getByLabelText('Cidade'), 'São Paulo');
    await user.click(screen.getByRole('button', { name: 'Testar o QR' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entrar');
    });
    expect(
      screen.getByText('Por segurança, entrem de novo para cadastrar a chave.'),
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
});
