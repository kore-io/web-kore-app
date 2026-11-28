import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

/*
 * Dados para receber (Repasse RN02 e RN09; Penpot 07 e 15; decisões 244(3), 318 e 358): o
 * Alert enquanto falta algum dado, o cadastro do CPF ou CNPJ e o documento mascarado.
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

const MISSING = 'Cadastre seu CPF ou CNPJ e sua chave Pix para receber.';

/** A API: o /me, o referrer (relido depois do PUT) e o PUT do documento. */
function api({
  initial = referrer(),
  put = () => Response.json({ taxIdType: 'cpf', taxIdMasked: '***.982.247-**' }),
}: { initial?: object; put?: () => Response } = {}) {
  const sent: unknown[] = [];
  let current = initial;
  mockApi(({ method, path, body }) => {
    if (path === '/v1/me') return Response.json(me);
    if (path === '/v1/me/referrer') return Response.json(current);
    if (method === 'PUT' && path === '/v1/me/referrer/tax-id') {
      sent.push(body);
      const response = put();
      if (response.ok) current = { ...current, taxIdMasked: '***.982.247-**' };
      return response;
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return sent;
}

async function findField() {
  return screen.findByRole('textbox', { name: 'CPF ou CNPJ' });
}

describe('Dados para receber', () => {
  it('sem os dados: o Alert sem o Cadastrar, o campo com a ajuda e Salvar dados (Penpot 07; 358(2))', async () => {
    api();
    const { container } = renderRoute({ url: URL });
    expect(await screen.findByRole('heading', { level: 1, name: 'Dados para receber' }));
    const field = await findField();
    expect(screen.getByText(MISSING)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cadastrar' })).toBeNull();
    expect(field).toHaveAttribute('placeholder', '000.000.000-00');
    expect(field).toHaveAccessibleDescription('O CPF ou CNPJ de quem recebe a comissão.');
    expect(screen.getByRole('button', { name: 'Salvar dados' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('Salvar dados: a máscara, o PUT sem a pontuação e o documento mascarado, sem Toast (358(3))', async () => {
    const user = userEvent.setup();
    const sent = api();
    renderRoute({ url: URL });
    const field = await findField();
    await user.type(field, '52998224725');
    expect(field).toHaveValue('529.982.247-25');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'CPF' })).toBeInTheDocument();
    expect(screen.getByText('***.982.247-**')).toBeInTheDocument();
    expect(
      screen.getByText('Para mudar o CPF ou o CNPJ, escreva para suporte@kore.com.br.'),
    ).toBeInTheDocument();
    expect(sent).toEqual([{ taxIdType: 'cpf', taxId: '52998224725' }]);
    expect(screen.queryByRole('textbox', { name: 'CPF ou CNPJ' })).toBeNull();
    // Sem a chave Pix, o Alert continua.
    expect(screen.getByText(MISSING)).toBeInTheDocument();
  });

  it('o CNPJ alfanumérico vai em maiúsculas', async () => {
    const user = userEvent.setup();
    const sent = api({
      put: () => Response.json({ taxIdType: 'cnpj', taxIdMasked: '**.ABC.345/01DE-**' }),
    });
    renderRoute({ url: URL });
    await user.type(await findField(), '12abc34501de35');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    await waitFor(() => expect(sent).toEqual([{ taxIdType: 'cnpj', taxId: '12ABC34501DE35' }]));
  });

  it('o número inválido: o erro no campo, sem chamar a API', async () => {
    const user = userEvent.setup();
    const sent = api();
    renderRoute({ url: URL });
    const field = await findField();
    await user.type(field, '52998224724');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    expect(field).toHaveAccessibleDescription('Este CPF ou CNPJ não é válido. Confira os números.');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(sent).toEqual([]);
  });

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
  ])('o %s: o texto no campo', async (_name, put, message) => {
    const user = userEvent.setup();
    api({ put });
    renderRoute({ url: URL });
    const field = await findField();
    await user.type(field, '52998224725');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    await waitFor(() => expect(field).toHaveAccessibleDescription(message));
  });

  it('o 409 TAX_ID_LOCKED: o Toast e o documento já cadastrado relido (318, item 15)', async () => {
    const user = userEvent.setup();
    let locked = false;
    mockApi(({ method, path }) => {
      if (path === '/v1/me') return Response.json(me);
      if (path === '/v1/me/referrer') {
        return Response.json(referrer(locked ? { taxIdMasked: '***.982.247-**' } : {}));
      }
      if (method === 'PUT') {
        locked = true;
        return apiError({ status: 409, body: { error: 'TAX_ID_LOCKED' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    renderRoute({ url: URL });
    await user.type(await findField(), '52998224725');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(
      await within(region).findByText(
        'O CPF ou CNPJ já está cadastrado e não pode ser mudado aqui. Para mudar, escreva para suporte@kore.com.br.',
      ),
    ).toBeInTheDocument();
    expect(await screen.findByText('***.982.247-**')).toBeInTheDocument();
  });

  it('o 429: o Toast de Erro sem o tempo (o contrato não o traz; 244(3))', async () => {
    const user = userEvent.setup();
    api({ put: () => apiError({ status: 429, body: { error: 'RATE_LIMITED' } }) });
    renderRoute({ url: URL });
    await user.type(await findField(), '52998224725');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(
      await within(region).findByText('Você tentou muitas vezes. Espere um pouco e tente de novo.'),
    ).toBeInTheDocument();
  });

  it('com o CNPJ e a chave: o rótulo CNPJ e sem o Alert', async () => {
    api({
      initial: referrer({
        taxIdMasked: '**.222.333/0001-**',
        pixKeyMasked: 'jul***@pradoassessoria.com.br',
        payoutDataComplete: true,
      }),
    });
    renderRoute({ url: URL });
    expect(await screen.findByRole('heading', { level: 2, name: 'CNPJ' })).toBeInTheDocument();
    expect(screen.getByText('**.222.333/0001-**')).toBeInTheDocument();
    expect(screen.queryByText(MISSING)).toBeNull();
  });

  it('Voltar, aberto pelo endereço: vai a Comissões', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) => {
      if (path === '/v1/me') return Response.json(me);
      if (path === '/v1/me/referrer') return Response.json(referrer());
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    const { router } = renderRoute({ url: URL });
    await findField();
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
