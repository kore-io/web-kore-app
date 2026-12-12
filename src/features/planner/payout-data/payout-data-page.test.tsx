import {
  expectFrozen,
  FROZEN_TOAST,
  frozenError,
  SCHEDULED_DELETION,
} from '../../../../tests/account-freeze';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

/*
 * Dados para receber (Repasse RN02, RN03 e RN09; Penpot 07 e 15; decisões 244, 302(5), 318,
 * 358 e 359): o Alert enquanto falta algum dado, o cadastro do CPF ou CNPJ e da primeira
 * chave, a confirmação pelo e-mail, a troca, a carência, Cancelar troca e o Histórico.
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

const URL = '/cerimonialista/dados-para-receber';

const me = {
  user: {
    id: 'u1',
    name: 'Juliana Prado',
    email: 'juliana@pradoassessoria.com.br',
    platformRole: 'none',
  },
  activeProfile: 'planner',
  authenticatedAt: '2026-11-14T12:00:00Z',
  memberships: [],
  profiles: ['planner'],
  lastProfileOnDevice: 'planner',
  planner: { organization: 'Prado Assessoria', weddingsCount: 2 },
  referrer: null,
  plannerSignupEnabled: true,
};

const referrer = (overrides: Record<string, unknown> = {}) => ({
  referralCode: 'juliana-prado',
  link: 'https://kore.com.br/i/juliana-prado',
  discountPercent: 10,
  ratePercent: 20,
  balances: { availableCents: 6162, pendingCents: 0, receivedCents: 0, inPayoutCents: 0 },
  taxIdMasked: null,
  pixKeyMasked: null,
  payoutDataComplete: false,
  ...overrides,
});

const key = (overrides: Record<string, unknown> = {}) => ({
  id: 'k1',
  keyType: 'email',
  keyMasked: 'jul***@pradoassessoria.com.br',
  status: 'active',
  createdAt: '2026-07-03T17:00:00.000Z',
  confirmExpiresAt: '2026-07-03T17:30:00.000Z',
  confirmedAt: '2026-07-03T17:05:00.000Z',
  activeFrom: '2026-07-03T17:05:00.000Z',
  replacedAt: null,
  canceledAt: null,
  ...overrides,
});

/** O app junta o "e-mail" com o word joiner, para não quebrar no hífen. */
const em = (text: string) => text.replaceAll('-mail', '-\u2060mail');

const MISSING = 'Cadastre seu CPF ou CNPJ e sua chave Pix para receber.';
const COMPLETE = { taxIdMasked: '***.982.247-**', payoutDataComplete: true };

type Handler = () => Response;

/**
 * A API com estado: o /me, o referrer e as chaves (relidos depois de cada ação), o PUT do
 * documento, o POST e o DELETE da chave. Guarda as escritas mandadas.
 */
function api({
  initial = referrer(),
  keys = [],
  put = () => Response.json({ taxIdType: 'cpf', taxIdMasked: '***.982.247-**' }),
  post = () =>
    Response.json(
      {
        id: 'k2',
        firstKey: true,
        emailMasked: 'jul***@pradoassessoria.com.br',
        confirmExpiresAt: '2099-01-01T00:00:00.000Z',
      },
      { status: 201 },
    ),
  remove = () => new Response(null, { status: 204 }),
  emailChange = null,
  deletion = null,
}: {
  /** O `user.deletion` do /me (Conta RN09). */
  deletion?: object | null;
  initial?: object;
  keys?: object[];
  put?: Handler;
  post?: Handler;
  remove?: Handler;
  /** O `user.emailChange` do /me (a janela da troca do e-mail, Conta RN04). */
  emailChange?: object | null;
} = {}) {
  const sent: { method: string; path: string; body: unknown }[] = [];
  let current = initial;
  let items = keys;
  mockApi(({ method, path, body }) => {
    if (path === '/v1/me')
      return Response.json({ ...me, user: { ...me.user, emailChange, deletion } });
    if (method === 'GET' && path === '/v1/me/referrer') return Response.json(current);
    if (method === 'GET' && path === '/v1/me/referrer/pix-keys') return Response.json({ items });
    if (method === 'GET') return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    sent.push({ method, path, body });
    if (method === 'PUT' && path === '/v1/me/referrer/tax-id') {
      const response = put();
      if (response.ok) current = { ...current, taxIdMasked: '***.982.247-**' };
      return response;
    }
    if (method === 'POST' && path === '/v1/me/referrer/pix-keys') {
      const response = post();
      if (response.ok) {
        items = [
          key({
            id: 'k2',
            keyType: 'phone',
            keyMasked: '(19) 9****-7730',
            status: 'pending_confirmation',
            createdAt: '2026-11-28T17:00:00.000Z',
            confirmExpiresAt: '2099-01-01T00:00:00.000Z',
            confirmedAt: null,
            activeFrom: null,
          }),
          ...items,
        ];
      }
      return response;
    }
    if (method === 'DELETE' && path.startsWith('/v1/me/referrer/pix-keys/')) {
      const response = remove();
      if (response.ok) items = items.filter((item) => (item as { id: string }).id !== 'k2');
      return response;
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return sent;
}

async function findTaxId() {
  return screen.findByRole('textbox', { name: 'CPF ou CNPJ' });
}

/** O cadastro completo: o CPF, o tipo Celular e a chave. */
async function fillAll(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await findTaxId(), '52998224725');
  await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo de chave' }), 'Celular');
  await user.type(screen.getByRole('textbox', { name: 'Chave Pix' }), '(19) 98812-7730');
}

describe('Dados para receber: o cadastro', () => {
  it('sem os dados: o Alert sem o Cadastrar, o CPF, o Tipo de chave e a Chave Pix com as ajudas (Penpot 07; 358(2); 359(1))', async () => {
    api();
    const { container } = renderRoute({ url: URL });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Dados para receber' }),
    ).toBeInTheDocument();
    const taxId = await findTaxId();
    expect(screen.getByText(MISSING)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cadastrar' })).toBeNull();
    expect(taxId).toHaveAttribute('placeholder', '000.000.000-00');
    expect(taxId).toHaveAccessibleDescription('O CPF ou CNPJ de quem recebe a comissão.');
    const type = screen.getByRole('combobox', { name: 'Tipo de chave' });
    expect(
      within(type)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['CPF', 'CNPJ', em('E-mail'), 'Celular', 'Aleatória']);
    const pixKey = screen.getByRole('textbox', { name: 'Chave Pix' });
    expect(pixKey).toHaveAttribute(
      'placeholder',
      em('E-mail, telefone, CPF, CNPJ ou chave aleatória'),
    );
    expect(pixKey).toHaveAccessibleDescription('O repasse vai para esta chave.');
    expect(screen.getByRole('button', { name: 'Salvar dados' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('Salvar dados: o PUT e o POST, o CPF mascarado e "Confirmar a chave pelo e-mail" (359(2)(3))', async () => {
    const user = userEvent.setup();
    const sent = api();
    renderRoute({ url: URL });
    await fillAll(user);
    expect(await findTaxId()).toHaveValue('529.982.247-25');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    expect(await screen.findByText(em('Confirmar a chave pelo e-mail'))).toBeInTheDocument();
    expect(
      screen.getByText(
        'Enviamos um link para jul***@pradoassessoria.com.br. Ele vale por 30 minutos.',
      ),
    ).toBeInTheDocument();
    expect(sent).toEqual([
      {
        method: 'PUT',
        path: '/v1/me/referrer/tax-id',
        body: { taxIdType: 'cpf', taxId: '52998224725' },
      },
      {
        method: 'POST',
        path: '/v1/me/referrer/pix-keys',
        body: { keyType: 'phone', key: '(19) 98812-7730' },
      },
    ]);
    expect(screen.getByRole('heading', { level: 2, name: 'CPF' })).toBeInTheDocument();
    expect(screen.getByText('***.982.247-**')).toBeInTheDocument();
    expect(
      screen.getByText('Para mudar o CPF ou o CNPJ, escreva para suporte@kore.com.br.'),
    ).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Chave Pix' });
    expect(within(card).getByText('(19) 9****-7730')).toBeInTheDocument();
    expect(within(card).getByText('Celular')).toBeInTheDocument();
    expect(within(card).getByText('Aguardando confirmação')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'CPF ou CNPJ' })).toBeNull();
  });

  it('o CNPJ alfanumérico vai em maiúsculas', async () => {
    const user = userEvent.setup();
    const sent = api({
      put: () => Response.json({ taxIdType: 'cnpj', taxIdMasked: '**.ABC.345/01DE-**' }),
    });
    renderRoute({ url: URL });
    await user.type(await findTaxId(), '12abc34501de35');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo de chave' }), em('E-mail'));
    await user.type(screen.getByRole('textbox', { name: 'Chave Pix' }), 'juliana@prado.com.br');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    await waitFor(() =>
      expect(sent[0]?.body).toEqual({ taxIdType: 'cnpj', taxId: '12ABC34501DE35' }),
    );
  });

  it('os inválidos: os erros nos campos, pelo tipo da chave, sem chamar a API', async () => {
    const user = userEvent.setup();
    const sent = api();
    renderRoute({ url: URL });
    const taxId = await findTaxId();
    await user.type(taxId, '52998224724');
    await user.type(screen.getByRole('textbox', { name: 'Chave Pix' }), '123');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    expect(taxId).toHaveAccessibleDescription('Este CPF ou CNPJ não é válido. Confira os números.');
    expect(taxId).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('textbox', { name: 'Chave Pix' })).toHaveAccessibleDescription(
      'Esta chave não é um CPF válido. Confira os números.',
    );
    expect(sent).toEqual([]);
  });

  it.each([
    ['CNPJ', '123', 'Esta chave não é um CNPJ válido. Confira os números.'],
    [em('E-mail'), 'juliana@', em('Este e-mail não é válido. Confira o endereço.')],
    [
      'Celular',
      '1988127730',
      'Este telefone não é válido. Use DDD + número, ex.: (19) 99999-9999.',
    ],
    [
      'Aleatória',
      'abc',
      'Esta chave aleatória não é válida. Copie a chave inteira no app do seu banco.',
    ],
  ])(
    'a chave do tipo %s inválida: o texto do tipo (318, item 16)',
    async (type, value, message) => {
      const user = userEvent.setup();
      api({ initial: referrer({ taxIdMasked: '***.982.247-**' }) });
      renderRoute({ url: URL });
      await user.selectOptions(
        await screen.findByRole('combobox', { name: 'Tipo de chave' }),
        type,
      );
      const field = screen.getByRole('textbox', { name: 'Chave Pix' });
      await user.type(field, value);
      await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
      expect(field).toHaveAccessibleDescription(message);
    },
  );

  it.each([
    [
      '400',
      () => apiError({ status: 400, body: { error: 'BAD_REQUEST' } }),
      'Este CPF ou CNPJ não é válido. Confira os números.',
    ],
    [
      '409 TAX_ID_IN_USE',
      () => apiError({ status: 409, body: { error: 'TAX_ID_IN_USE' } }),
      'Este CPF ou CNPJ já está em outra conta do Kore. Se ele é seu, escreva para suporte@kore.com.br.',
    ],
  ])('o %s do CPF: o texto no campo, e a chave não é pedida', async (_name, put, message) => {
    const user = userEvent.setup();
    const sent = api({ put });
    renderRoute({ url: URL });
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'CPF ou CNPJ' })).toHaveAccessibleDescription(
        message,
      ),
    );
    expect(sent.map((request) => request.method)).toEqual(['PUT']);
  });

  it('o 409 TAX_ID_LOCKED: o Toast e o documento já cadastrado relido (318, item 15)', async () => {
    const user = userEvent.setup();
    let locked = false;
    mockApi(({ method, path }) => {
      if (path === '/v1/me') return Response.json(me);
      if (path === '/v1/me/referrer') {
        return Response.json(referrer(locked ? { taxIdMasked: '***.982.247-**' } : {}));
      }
      if (path === '/v1/me/referrer/pix-keys') return Response.json({ items: [] });
      if (method === 'PUT') {
        locked = true;
        return apiError({ status: 409, body: { error: 'TAX_ID_LOCKED' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    renderRoute({ url: URL });
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(
      await within(region).findByText(
        'O CPF ou CNPJ já está cadastrado e não pode ser mudado aqui. Para mudar, escreva para suporte@kore.com.br.',
      ),
    ).toBeInTheDocument();
    expect(await screen.findByText('***.982.247-**')).toBeInTheDocument();
  });

  it('o 429 do CPF: o Toast de Erro sem o tempo (o contrato não o traz; 244(3))', async () => {
    const user = userEvent.setup();
    api({ put: () => apiError({ status: 429, body: { error: 'RATE_LIMITED' } }) });
    renderRoute({ url: URL });
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(
      await within(region).findByText('Você tentou muitas vezes. Espere um pouco e tente de novo.'),
    ).toBeInTheDocument();
  });

  it('o 429 repetido: um Toast por vez (Crivo, E17)', async () => {
    const user = userEvent.setup();
    api({ put: () => apiError({ status: 429, body: { error: 'RATE_LIMITED' } }) });
    renderRoute({ url: URL });
    await fillAll(user);
    const save = screen.getByRole('button', { name: 'Salvar dados' });
    await user.click(save);
    const region = screen.getByRole('region', { name: /^Avisos/ });
    const text = 'Você tentou muitas vezes. Espere um pouco e tente de novo.';
    expect(await within(region).findByText(text)).toBeInTheDocument();
    await user.click(save);
    await waitFor(() => expect(save).not.toHaveAttribute('aria-busy'));
    expect(within(region).getAllByText(text)).toHaveLength(1);
  });

  it('a chave recusada depois do CPF: o CPF fica gravado e o erro fica no campo da chave (359(2))', async () => {
    const user = userEvent.setup();
    api({ post: () => apiError({ status: 400, body: { error: 'BAD_REQUEST' } }) });
    renderRoute({ url: URL });
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    expect(await screen.findByText('***.982.247-**')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Chave Pix' })).toHaveAccessibleDescription(
        'Este telefone não é válido. Use DDD + número, ex.: (19) 99999-9999.',
      ),
    );
    expect(screen.queryByRole('textbox', { name: 'CPF ou CNPJ' })).toBeNull();
  });

  it('o 403 REAUTH_REQUIRED da primeira chave: o Entrar com o aviso de cadastrar (RN03)', async () => {
    const user = userEvent.setup();
    api({
      initial: referrer({ taxIdMasked: '***.982.247-**' }),
      post: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }),
    });
    const { router } = renderRoute({ url: URL });
    await user.type(await screen.findByRole('textbox', { name: 'Chave Pix' }), '52998224725');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(
      await screen.findByText('Por segurança, entre de novo para cadastrar a chave.'),
    ).toBeInTheDocument();
  });

  it('o 409 RECENT_ACCESS_CHANGE: o Alert da trava de 48 h com a data (253(2); 264(A))', async () => {
    const user = userEvent.setup();
    api({
      initial: referrer({ taxIdMasked: '***.982.247-**' }),
      post: () =>
        apiError({
          status: 409,
          body: { error: 'RECENT_ACCESS_CHANGE', availableAt: '2026-11-16T17:00:00.000Z' },
        }),
    });
    renderRoute({ url: URL });
    await user.type(await screen.findByRole('textbox', { name: 'Chave Pix' }), '52998224725');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    expect(await screen.findByText('Não dá para cadastrar a chave Pix agora')).toBeInTheDocument();
    expect(
      screen.getByText(
        em(
          'Por segurança, a chave Pix só pode ser cadastrada 48 horas depois da troca do e-mail de acesso. Disponível a partir de 16 de nov. às 14h.',
        ),
      ),
    ).toBeInTheDocument();
  });

  it('Voltar, aberto pelo endereço: vai a Comissões', async () => {
    const user = userEvent.setup();
    api();
    const { router } = renderRoute({ url: URL });
    await findTaxId();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista/comissoes'));
  });

  it('a falha da leitura: o aviso com o Tentar de novo', async () => {
    mockApi(({ path }) =>
      path === '/v1/me'
        ? Response.json(me)
        : apiError({ status: 503, body: { error: 'UNAVAILABLE' } }),
    );
    renderRoute({ url: URL });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });
});

describe('Dados para receber: a chave cadastrada (Penpot 15)', () => {
  it('com o CNPJ e a chave ativa: os cartões, o selo Ativa, Trocar chave e o Histórico, sem o Alert', async () => {
    api({ initial: referrer({ ...COMPLETE, taxIdMasked: '**.222.333/0001-**' }), keys: [key()] });
    const { container } = renderRoute({ url: URL });
    expect(await screen.findByRole('heading', { level: 2, name: 'CNPJ' })).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Chave Pix' });
    expect(within(card).getByText('jul***@pradoassessoria.com.br')).toBeInTheDocument();
    expect(within(card).getByText(em('E-mail'))).toBeInTheDocument();
    expect(within(card).getByText('Ativa')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Trocar chave' })).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Histórico de trocas' })).toHaveAttribute(
      'href',
      '/cerimonialista/dados-para-receber/historico',
    );
    expect(screen.queryByText(MISSING)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar dados' })).toBeNull();
    await expectNoA11yViolations({ container });
  });

  it('Trocar chave na janela da troca do e-mail: o Dialog com a data do Cancelar, sem as 48 h (Conta RN04)', async () => {
    const user = userEvent.setup();
    api({
      initial: referrer(COMPLETE),
      keys: [key()],
      emailChange: { availableAt: null, cancelableUntil: '2099-03-05T17:00:00.000Z' },
    });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Trocar chave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Trocar chave Pix' });
    expect(
      within(dialog).getByText(
        /^Seu e-\u2060mail foi trocado há pouco\. Por segurança, a chave nova vale a partir de 5 de mar\. de 2099 às 14h\. Até lá, vale a anterior\.$/,
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/48 horas/)).toBeNull();
  });

  it('Trocar chave: o Dialog com o aviso das 48 h, o POST e "Confirmar a troca pelo e-mail"', async () => {
    const user = userEvent.setup();
    const sent = api({ initial: referrer(COMPLETE), keys: [key()] });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Trocar chave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Trocar chave Pix' });
    expect(
      within(dialog).getByText(
        'A nova chave passa a valer 48 horas depois da confirmação. Até lá, não dá para pedir repasse, e um pedido em andamento fica retido.',
      ),
    ).toBeInTheDocument();
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Tipo de chave' }),
      'Celular',
    );
    await user.type(within(dialog).getByRole('textbox', { name: 'Chave' }), '19988127730');
    await user.click(within(dialog).getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText(em('Confirmar a troca pelo e-mail'))).toBeInTheDocument();
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/v1/me/referrer/pix-keys',
        body: { keyType: 'phone', key: '19988127730' },
      },
    ]);
    const card = screen.getByRole('region', { name: 'Chave Pix' });
    expect(within(card).getByText('Ativa')).toBeInTheDocument();
    expect(within(card).getByText('Aguardando confirmação')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Cancelar troca' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Trocar chave com a sessão antiga: o Entrar com o aviso de trocar (RN03)', async () => {
    const user = userEvent.setup();
    api({
      initial: referrer(COMPLETE),
      keys: [key()],
      post: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }),
    });
    const { router } = renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Trocar chave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Trocar chave Pix' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Chave' }), '52998224725');
    await user.click(within(dialog).getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(
      await screen.findByText('Por segurança, entre de novo para trocar a chave.'),
    ).toBeInTheDocument();
  });

  it('Trocar chave com a troca recente do e-mail de acesso: a trava no Dialog', async () => {
    const user = userEvent.setup();
    api({
      initial: referrer(COMPLETE),
      keys: [key()],
      post: () =>
        apiError({
          status: 409,
          body: { error: 'RECENT_ACCESS_CHANGE', availableAt: '2026-11-16T17:00:00.000Z' },
        }),
    });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Trocar chave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Trocar chave Pix' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Chave' }), '52998224725');
    await user.click(within(dialog).getByRole('button', { name: 'Continuar' }));
    expect(
      await within(dialog).findByText('Não dá para trocar a chave Pix agora'),
    ).toBeInTheDocument();
  });

  it('a troca em carência: o selo "Vale a partir de", "Até lá, os repasses ficam em espera." e Cancelar troca com o Toast', async () => {
    const user = userEvent.setup();
    const sent = api({
      initial: referrer(COMPLETE),
      keys: [
        key({
          id: 'k2',
          keyType: 'phone',
          keyMasked: '(19) 9****-7730',
          status: 'pending_activation',
          createdAt: '2026-09-26T17:00:00.000Z',
          activeFrom: '2026-09-28T17:00:00.000Z',
        }),
        key(),
      ],
    });
    renderRoute({ url: URL });
    const card = await screen.findByRole('region', { name: 'Chave Pix' });
    expect(within(card).getByText('Vale a partir de 28/09 às 14h')).toBeInTheDocument();
    expect(within(card).getByText('Até lá, os repasses ficam em espera.')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Trocar chave' })).toBeNull();
    await user.click(within(card).getByRole('button', { name: 'Cancelar troca' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Cancelar a troca da chave?' });
    expect(within(dialog).getByText('A chave atual continua valendo.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar troca' }));
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(await within(region).findByText('Troca cancelada.')).toBeInTheDocument();
    expect(sent).toEqual([
      { method: 'DELETE', path: '/v1/me/referrer/pix-keys/k2', body: undefined },
    ]);
    await waitFor(() => expect(within(card).queryByText('(19) 9****-7730')).toBeNull());
    expect(within(card).getByRole('button', { name: 'Trocar chave' })).toBeInTheDocument();
  });

  it('a janela da troca do e-mail de acesso: a data no lugar de "repasses em espera" (Conta RN04)', async () => {
    api({
      initial: referrer(COMPLETE),
      keys: [
        key({
          id: 'k2',
          keyType: 'phone',
          keyMasked: '(19) 9****-7730',
          status: 'pending_activation',
          cause: 'email_change',
          createdAt: '2026-09-26T17:00:00.000Z',
          activeFrom: '2026-09-28T17:00:00.000Z',
        }),
        key(),
      ],
    });
    renderRoute({ url: URL });
    const card = await screen.findByRole('region', { name: 'Chave Pix' });
    expect(
      within(card).getByText(
        'Seu e-\u2060mail foi trocado há pouco. Por segurança, a chave nova vale a partir de 28/09 às 14h. Até lá, vale a anterior.',
      ),
    ).toBeInTheDocument();
    expect(within(card).queryByText('Até lá, os repasses ficam em espera.')).toBeNull();
  });

  it('a janela da troca do e-mail sem chave anterior e sem data: os textos próprios', async () => {
    api({
      initial: referrer(COMPLETE),
      keys: [
        key({
          id: 'k2',
          status: 'pending_activation',
          cause: 'email_change',
          activeFrom: '2026-09-28T17:00:00.000Z',
        }),
      ],
    });
    renderRoute({ url: URL });
    const card = await screen.findByRole('region', { name: 'Chave Pix' });
    expect(
      within(card).getByText(
        'Seu e-\u2060mail foi trocado há pouco. Por segurança, a chave vale a partir de 28/09 às 14h. Até lá, não dá para receber repasse.',
      ),
    ).toBeInTheDocument();
  });

  it('a primeira chave esperando o link: sem o Alert do cadastro e com Cancelar cadastro, sem Toast (360)', async () => {
    const user = userEvent.setup();
    const sent = api({
      initial: referrer({ taxIdMasked: '***.982.247-**' }),
      keys: [
        key({
          id: 'k2',
          keyType: 'phone',
          keyMasked: '(19) 9****-7730',
          status: 'pending_confirmation',
          confirmExpiresAt: '2099-01-01T00:00:00.000Z',
          confirmedAt: null,
          activeFrom: null,
        }),
      ],
    });
    renderRoute({ url: URL });
    expect(await screen.findByText(em('Confirmar a chave pelo e-mail'))).toBeInTheDocument();
    expect(screen.queryByText(MISSING)).toBeNull();
    const card = screen.getByRole('region', { name: 'Chave Pix' });
    await user.click(within(card).getByRole('button', { name: 'Cancelar cadastro' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Cancelar o cadastro da chave?',
    });
    expect(
      within(dialog).getByText(
        'O link enviado deixa de valer. Depois você pode cadastrar a chave de novo.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Voltar' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar cadastro' }));
    expect(await screen.findByRole('textbox', { name: 'Chave Pix' })).toBeInTheDocument();
    expect(screen.getByText(MISSING)).toBeInTheDocument();
    expect(sent).toEqual([
      { method: 'DELETE', path: '/v1/me/referrer/pix-keys/k2', body: undefined },
    ]);
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(within(region).queryByText('Troca cancelada.')).toBeNull();
  });

  it('o pedido da primeira chave vencido: o formulário volta para pedir de novo', async () => {
    api({
      initial: referrer({ taxIdMasked: '***.982.247-**' }),
      keys: [key({ status: 'pending_confirmation', confirmExpiresAt: '2020-01-01T00:00:00.000Z' })],
    });
    renderRoute({ url: URL });
    expect(await screen.findByRole('textbox', { name: 'Chave Pix' })).toBeInTheDocument();
    expect(screen.queryByText(em('Confirmar a chave pelo e-mail'))).toBeNull();
  });
});

describe('Histórico de trocas', () => {
  it('Data · Chave antiga · Chave nova · Situação, com o tipo entre parênteses, e Voltar', async () => {
    const user = userEvent.setup();
    api({
      initial: referrer(COMPLETE),
      keys: [
        key({
          id: 'k3',
          keyType: 'phone',
          keyMasked: '(19) 9****-7730',
          status: 'pending_activation',
          createdAt: '2026-09-26T17:00:00.000Z',
          activeFrom: '2026-09-28T17:00:00.000Z',
        }),
        key({
          id: 'k4',
          keyType: 'random',
          keyMasked: 'a1b2…c3d4',
          status: 'pending_confirmation',
          createdAt: '2026-08-01T17:00:00.000Z',
          confirmExpiresAt: '2026-08-01T17:30:00.000Z',
          confirmedAt: null,
          activeFrom: null,
        }),
        key({ id: 'k2', status: 'active' }),
        key({
          id: 'k1',
          keyType: 'cpf',
          keyMasked: '***.456.789-**',
          status: 'replaced',
          createdAt: '2026-05-10T17:00:00.000Z',
        }),
      ],
    });
    const { router } = renderRoute({ url: '/cerimonialista/dados-para-receber/historico' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Histórico de trocas' }),
    ).toBeInTheDocument();
    await screen.findByText('(19) 9****-7730 (celular)');
    const rows = screen.getAllByRole('row');
    const texts = rows.slice(1).map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    );
    // Cada célula traz o rótulo do cartão (só para o celular) antes do valor.
    expect(texts[0]).toEqual([
      '26/09',
      em('Chave antigajul***@pradoassessoria.com.br (e-mail)'),
      'Chave nova(19) 9****-7730 (celular)',
      'SituaçãoVale a partir de 28/09 às 14h',
    ]);
    expect(texts[1]?.slice(1)).toEqual([
      'Chave antiga***.456.789-** (CPF)',
      em('Chave novajul***@pradoassessoria.com.br (e-mail)'),
      'SituaçãoAtiva',
    ]);
    // O pedido que venceu sem a confirmação não entra (sugestão do Crivo no E18).
    expect(texts).toHaveLength(3);
    expect(screen.queryByText(/a1b2…c3d4/)).toBeNull();
    expect(texts[2]?.slice(1)).toEqual([
      'Chave antiga—',
      'Chave nova***.456.789-** (CPF)',
      'SituaçãoSubstituída',
    ]);
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/cerimonialista/dados-para-receber'),
    );
  });
});

describe('Dados para receber com a exclusão da conta agendada (Conta RN09)', () => {
  it('o cadastro da chave fica congelado; nem o clique nem o Enter escrevem', async () => {
    const user = userEvent.setup();
    const sent = api({ deletion: SCHEDULED_DELETION });
    renderRoute({ url: URL });
    await fillAll(user);
    await user.keyboard('{Enter}');
    expectFrozen(screen.getByRole('button', { name: 'Salvar dados' }));
    expect(sent).toHaveLength(0);
  });

  it('o Trocar chave fica congelado e não abre o Dialog', async () => {
    const sent = api({
      deletion: SCHEDULED_DELETION,
      initial: referrer({ ...COMPLETE, pixKeyMasked: 'jul***@pradoassessoria.com.br' }),
      keys: [key()],
    });
    renderRoute({ url: URL });
    expectFrozen(await screen.findByRole('button', { name: 'Trocar chave' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).toHaveLength(0);
  });
});

describe('O convite ou a chave com a exclusão pedida em outro aparelho (409 em corrida)', () => {
  it('o Trocar chave fecha o Dialog e mostra o Toast', async () => {
    const user = userEvent.setup();
    api({ initial: referrer(COMPLETE), keys: [key()], post: frozenError });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Trocar chave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Trocar chave Pix' });
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Tipo de chave' }),
      'Celular',
    );
    await user.type(within(dialog).getByRole('textbox', { name: 'Chave' }), '19988127730');
    await user.click(within(dialog).getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText(FROZEN_TOAST)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
