import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { meFor, profileUnderTest } from '../../../../tests/profile';
import { apiError, mockApi, renderAreaScreen } from '../../../../tests/render-route';
import { formatCents } from '../../../shared/money';

// O jsdom não tem canvas: o QR vem pronto (o qrcode desenha no navegador de verdade).
vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn(async () => 'data:image/png;base64,UVI=') },
}));

const me = {
  user: { id: 'u1', name: 'Ana Beatriz Moreira', email: 'ana@exemplo.com', platformRole: 'none' },
  activeProfile: 'couple',
  authenticatedAt: '2026-11-24T12:00:00Z',
  memberships: [
    {
      weddingId: 'w1',
      role: 'owner',
      weddingName: 'Ana & Marcos',
      eventDate: '2026-11-14',
      city: 'Campinas',
      state: 'SP',
      timezone: 'America/Sao_Paulo',
      lifecycle: {
        status: 'draft',
        endDate: null,
        graceUntil: null,
        expiredAt: null,
        paidThrough: null,
        deletionScheduledFor: null,
        blocked: false,
      },
    },
  ],
  profiles: ['couple'],
  lastProfileOnDevice: 'couple',
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
};

const PENDING = {
  paymentId: 'p1',
  kind: 'publication',
  method: 'pix',
  amountCents: 32699,
  // 15h em UTC é meio-dia em São Paulo, no dia do relógio fixo.
  dueAt: '2026-11-25T15:00:00Z',
  pixCopyPaste: '00020126LOCALPIX',
  // A data pedida, no pendente desde o #213 (324(3)).
  endDate: '2027-03-14',
  underReview: false,
};
const UNDER_REVIEW = { ...PENDING, underReview: true };
const WITHOUT_CODE = { ...PENDING, pixCopyPaste: null };
const RETURNED = {
  paymentId: 'p1',
  kind: 'publication',
  endDate: '2027-03-14',
  amountCents: 32699,
  returnedAt: '2026-11-25T13:00:00Z',
};
const EXPIRED_TEXT = 'Este código Pix venceu. Gerem um novo para pagar.';
const REVIEW_TITLE = 'O banco está analisando o Pix';
const REVIEW_TEXT =
  'Essa análise pode levar até 72 horas. O site vai ao ar quando o dinheiro chegar. Não paguem de novo.';
const NO_CODE = 'O código Pix está a caminho. Ele aparece aqui sozinho, sem precisar gerar outro.';

/** O billing a cada consulta: a função recebe o número da consulta (1, 2, …). */
function mockPix({
  billing = () => ({ status: 'draft', pendingPayment: PENDING }),
}: {
  billing?: (call: number) => {
    status: string;
    pendingPayment: unknown;
    returnedPix?: unknown;
    publicationSource?: string;
    payments?: unknown[];
  };
} = {}) {
  let calls = 0;
  mockApi(({ path }) => {
    if (path === '/v1/me') return Response.json(meFor(me));
    if (path === '/v1/weddings/w1/billing') {
      calls += 1;
      return Response.json({
        publishedAt: null,
        endDate: null,
        paidThrough: null,
        graceUntil: null,
        expiredAt: null,
        purgeAt: null,
        publicationSource: null,
        awaitingPayment: true,
        returnedPix: null,
        payments: [],
        payer: null,
        ...billing(calls),
      });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
}

const URL_PIX = '/app/cobranca/pix';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-25T14:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Pagar com Pix (Publicar RN03, RN07, RN11 e RN13; Penpot 21, A3)', () => {
  it('o valor, o QR, o copia e cola, a espera e a validade no fuso do casamento', async () => {
    mockPix();
    renderAreaScreen({ url: URL_PIX });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Pagar com Pix' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(formatCents({ cents: 32699 }).replace(/\u00a0/g, ' ')),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Abram o app do banco e leiam o QR Code, ou copiem o código.'),
    ).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'QR Code do Pix' })).toHaveAttribute(
      'src',
      'data:image/png;base64,UVI=',
    );
    expect(
      screen.getByRole('textbox', {
        name: 'Abram o app do banco e leiam o QR Code, ou copiem o código.',
      }),
    ).toHaveValue('00020126LOCALPIX');
    expect(screen.getByRole('status')).toHaveTextContent('Aguardando a confirmação do pagamento');
    expect(screen.getByText('O código vale até 25 de nov. às 12h.')).toBeInTheDocument();
    expect(
      screen.getByText('O site vai ao ar assim que o pagamento for confirmado.'),
    ).toBeInTheDocument();
  });

  it('Copiar código copia o copia e cola e mostra o Toast', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    mockPix();
    renderAreaScreen({ url: URL_PIX });
    await user.click(await screen.findByRole('button', { name: 'Copiar código' }));
    expect(writeText).toHaveBeenCalledWith('00020126LOCALPIX');
    expect(await screen.findByText('Código copiado.')).toBeInTheDocument();
  });

  it('o dueAt que chega com a tela aberta vira o vencido na hora, sem consulta nova', async () => {
    // Vence 1 s depois do relógio fixo; o billing não muda.
    mockPix({
      billing: () => ({
        status: 'draft',
        pendingPayment: { ...PENDING, dueAt: '2026-11-25T14:00:01Z' },
      }),
    });
    renderAreaScreen({ url: URL_PIX });
    await screen.findByRole('button', { name: 'Copiar código' });
    vi.setSystemTime(new Date('2026-11-25T14:00:02Z'));
    expect(
      await screen.findByText(
        'Este código Pix venceu. Gerem um novo para pagar.',
        {},
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
  });

  it('a área de transferência negada deixa o código selecionado no campo', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {
      throw new Error('negado');
    });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    mockPix();
    renderAreaScreen({ url: URL_PIX });
    await user.click(await screen.findByRole('button', { name: 'Copiar código' }));
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus());
    expect(screen.queryByText('Código copiado.')).toBeNull();
  });

  it('a confirmação leva ao Dashboard com o Toast (RN13)', async () => {
    mockPix({
      billing: (call) =>
        call === 1
          ? { status: 'draft', pendingPayment: PENDING }
          : { status: 'published', pendingPayment: null, payments: [{ id: 'p1', status: 'paid' }] },
    });
    const { router } = renderAreaScreen({ url: URL_PIX });
    await screen.findByRole('button', { name: 'Copiar código' });
    // O polling de 5 s: o tempo de verdade (o Date é o único falso).
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'), { timeout: 7000 });
    expect(screen.getByText('Pagamento confirmado. O site está no ar.')).toBeInTheDocument();
  }, 10_000);

  it('o dueAt passado: o vencido e o Gerar novo Pix volta ao Publicar com o pendente (324)', async () => {
    const user = userEvent.setup();
    vi.setSystemTime(new Date('2026-11-25T16:00:00Z'));
    mockPix();
    const { router } = renderAreaScreen({ url: URL_PIX, state: { endDate: '2027-02-14' } });
    expect(
      await screen.findByText('Este código Pix venceu. Gerem um novo para pagar.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar código' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Gerar novo Pix' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/cobranca/publicar'));
    // A data do pendente vale sobre a da navegação.
    expect(router.state.location.state).toEqual({
      method: 'pix',
      endDate: '2027-03-14',
      replacesPaymentId: 'p1',
    });
  });

  it('o pendente que some sem o site publicado também é o vencido (RN11), sem o replaces', async () => {
    const user = userEvent.setup();
    mockPix({
      billing: (call) =>
        call === 1
          ? { status: 'draft', pendingPayment: PENDING }
          : { status: 'draft', pendingPayment: null },
    });
    const { router } = renderAreaScreen({ url: URL_PIX });
    await screen.findByRole('button', { name: 'Copiar código' });
    expect(
      await screen.findByText(
        'Este código Pix venceu. Gerem um novo para pagar.',
        {},
        { timeout: 7000 },
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gerar novo Pix' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/cobranca/publicar'));
    expect(router.state.location.state).toEqual({ method: 'pix', endDate: '2027-03-14' });
  }, 10_000);

  it('o mesmo pendente com o dueAt que passa vira o vencido, com o replaces (RN11)', async () => {
    mockPix({
      billing: (call) => ({
        status: 'draft',
        pendingPayment: call === 1 ? PENDING : { ...PENDING, dueAt: '2026-11-25T13:00:00Z' },
      }),
    });
    renderAreaScreen({ url: URL_PIX });
    await screen.findByRole('button', { name: 'Copiar código' });
    expect(
      await screen.findByText(
        'Este código Pix venceu. Gerem um novo para pagar.',
        {},
        { timeout: 7000 },
      ),
    ).toBeInTheDocument();
  }, 10_000);

  it('Pagar com cartão volta ao Publicar no cartão, com o pendente a trocar (RN07; 324)', async () => {
    const user = userEvent.setup();
    mockPix();
    const { router } = renderAreaScreen({ url: URL_PIX, state: { endDate: '2027-02-14' } });
    await user.click(await screen.findByRole('button', { name: 'Pagar com cartão' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/cobranca/publicar'));
    expect(router.state.location.state).toEqual({
      method: 'card',
      endDate: '2027-03-14',
      replacesPaymentId: 'p1',
    });
  });

  it('a extensão: a nova data vale na confirmação, que leva a Pagamentos com o Toast da data (E11)', async () => {
    const EXTENSION = { ...PENDING, paymentId: 'x1', kind: 'extension', endDate: '2027-05-14' };
    mockPix({
      billing: (call) =>
        call === 1
          ? { status: 'published', pendingPayment: EXTENSION }
          : {
              status: 'published',
              pendingPayment: null,
              endDate: '2027-05-14',
              payments: [{ id: 'x1', status: 'paid' }],
            },
    });
    const { router } = renderAreaScreen({ url: URL_PIX });
    expect(
      await screen.findByText('A nova data vale assim que o pagamento for confirmado.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/cobranca'), {
      timeout: 7000,
    });
    expect(screen.getByText('O site fica no ar até 14 de mai. de 2027.')).toBeInTheDocument();
  }, 10_000);

  it('a extensão: o Pagar com cartão volta à tela da data, com o pendente a trocar (E11; 324)', async () => {
    const user = userEvent.setup();
    const EXTENSION = { ...PENDING, paymentId: 'x1', kind: 'extension', endDate: '2027-05-14' };
    mockPix({ billing: () => ({ status: 'published', pendingPayment: EXTENSION }) });
    const { router } = renderAreaScreen({ url: URL_PIX });
    const visited: [string, unknown][] = [];
    router.subscribe((state) => visited.push([state.location.pathname, state.location.state]));
    await user.click(await screen.findByRole('button', { name: 'Pagar com cartão' }));
    // A 1ª navegação; o /me deste teste está em rascunho, e a tela da data devolve a Pagamentos.
    await waitFor(() =>
      expect(visited[0]).toEqual([
        '/app/cobranca/data-de-saida',
        { method: 'card', endDate: '2027-05-14', replacesPaymentId: 'x1' },
      ]),
    );
  });

  it('sem Pix pendente, o Publicar', async () => {
    mockPix({ billing: () => ({ status: 'draft', pendingPayment: null }) });
    const { router } = renderAreaScreen({ url: URL_PIX });
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/cobranca/publicar'));
  });

  it('a colaboradora vai ao Publicar, na versão dela (decisão 323)', async () => {
    profileUnderTest.current = 'planner';
    mockPix();
    const { router } = renderAreaScreen({ url: URL_PIX });
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/cobranca/publicar'));
  });

  /** Nada na tela que crie outra cobrança (516(2)). */
  function expectNoNewCharge() {
    const main = screen.getByRole('heading', { level: 1 }).closest('.kore-pix') as HTMLElement;
    expect(within(main).queryAllByRole('button')).toEqual([]);
    expect(within(main).queryAllByRole('link')).toEqual([]);
    expect(within(main).queryByRole('textbox')).toBeNull();
    expect(within(main).queryByRole('img', { name: 'QR Code do Pix' })).toBeNull();
    expect(screen.queryByText(/^O código vale até/)).toBeNull();
  }

  it.each([
    ['com o código', UNDER_REVIEW],
    ['vencido', { ...UNDER_REVIEW, dueAt: '2026-11-25T13:00:00Z' }],
    ['sem o código', { ...UNDER_REVIEW, pixCopyPaste: null }],
  ])('em análise no banco, %s: o aviso, e nada que crie outra cobrança (516)', async (_, pix) => {
    mockPix({ billing: () => ({ status: 'draft', pendingPayment: pix }) });
    const { container } = renderAreaScreen({ url: URL_PIX });
    expect(await screen.findByText(REVIEW_TITLE)).toBeInTheDocument();
    expect(screen.getByText(REVIEW_TEXT)).toBeInTheDocument();
    expect(
      screen.getByText(formatCents({ cents: 32699 }).replace(/\u00a0/g, ' ')),
    ).toBeInTheDocument();
    expect(screen.queryByText(EXPIRED_TEXT)).toBeNull();
    expect(screen.queryByText(NO_CODE)).toBeNull();
    expectNoNewCharge();
    await expectNoA11yViolations({ container });
  });

  it('em análise na extensão: a nova data vale quando o dinheiro chegar (516)', async () => {
    mockPix({
      billing: () => ({
        status: 'published',
        pendingPayment: { ...UNDER_REVIEW, kind: 'extension' },
      }),
    });
    renderAreaScreen({ url: URL_PIX });
    expect(
      await screen.findByText(
        'Essa análise pode levar até 72 horas. A nova data vale quando o dinheiro chegar. Não paguem de novo.',
      ),
    ).toBeInTheDocument();
    expectNoNewCharge();
  });

  it('a análise que chega com a tela aberta é anunciada, e a confirmação festeja', async () => {
    mockPix({
      billing: (call) =>
        call === 1
          ? { status: 'draft', pendingPayment: PENDING }
          : call === 2
            ? { status: 'draft', pendingPayment: UNDER_REVIEW }
            : {
                status: 'published',
                pendingPayment: null,
                payments: [{ id: 'p1', status: 'paid' }],
              },
    });
    const { router, container } = renderAreaScreen({ url: URL_PIX });
    await screen.findByRole('button', { name: 'Copiar código' });
    const live = container.querySelector('[aria-live="polite"].kore-pix__announcement');
    expect(live).toBeEmptyDOMElement();
    await waitFor(() => expect(live).toHaveTextContent(`${REVIEW_TITLE}. ${REVIEW_TEXT}`), {
      timeout: 7000,
    });
    expectNoNewCharge();
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'), { timeout: 7000 });
    expect(screen.getByText('Pagamento confirmado. O site está no ar.')).toBeInTheDocument();
  }, 15_000);

  it('sem código: a espera, sem criar outro; o código aparece sozinho e é anunciado (516)', async () => {
    mockPix({
      billing: (call) => ({
        status: 'draft',
        pendingPayment: call === 1 ? WITHOUT_CODE : PENDING,
      }),
    });
    const { container } = renderAreaScreen({ url: URL_PIX });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(NO_CODE));
    expectNoNewCharge();
    await expectNoA11yViolations({ container });
    expect(
      await screen.findByRole('button', { name: 'Copiar código' }, { timeout: 7000 }),
    ).toBeInTheDocument();
    expect(container.querySelector('.kore-pix__announcement')).toHaveTextContent(
      'Abram o app do banco e leiam o QR Code, ou copiem o código.',
    );
  }, 10_000);

  it('sem código e com o prazo passado: ainda nada que crie outra cobrança (516)', async () => {
    mockPix({
      billing: () => ({
        status: 'draft',
        pendingPayment: { ...WITHOUT_CODE, dueAt: '2026-11-25T13:00:00Z' },
      }),
    });
    renderAreaScreen({ url: URL_PIX });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(NO_CODE));
    expectNoNewCharge();
  });

  const NOT_GENERATED =
    'O código Pix não foi gerado. Nada foi cobrado. Gerem um novo para continuar.';

  it.each([
    ['Gerar novo Pix', 'pix'],
    ['Pagar com cartão', 'card'],
  ])(
    'o pendente que some sem o código ter chegado não venceu; %s (519(1))',
    async (name, method) => {
      const user = userEvent.setup();
      mockPix({
        billing: (call) => ({ status: 'draft', pendingPayment: call === 1 ? WITHOUT_CODE : null }),
      });
      const { router } = renderAreaScreen({ url: URL_PIX });
      expect(await screen.findByRole('alert', {}, { timeout: 7000 })).toHaveTextContent(
        NOT_GENERATED,
      );
      expect(screen.queryByText(EXPIRED_TEXT)).toBeNull();
      await user.click(screen.getByRole('button', { name }));
      await waitFor(() => expect(router.state.location.pathname).toBe('/app/cobranca/publicar'));
      expect(router.state.location.state).toEqual({ method, endDate: '2027-03-14' });
    },
    10_000,
  );

  it('o código que chegou antes de o pendente sumir venceu, sim (RN11; 519(1))', async () => {
    mockPix({
      billing: (call) => ({
        status: 'draft',
        pendingPayment: call === 1 ? WITHOUT_CODE : call === 2 ? PENDING : null,
      }),
    });
    renderAreaScreen({ url: URL_PIX });
    await screen.findByRole('button', { name: 'Copiar código' }, { timeout: 7000 });
    expect(await screen.findByRole('alert', {}, { timeout: 7000 })).toHaveTextContent(EXPIRED_TEXT);
    expect(screen.queryByText(NOT_GENERATED)).toBeNull();
  }, 15_000);

  it('o pendente que some devolvido é o devolvido, e não o vencido; o Gerar novo Pix vai sem o replaces (513; 516)', async () => {
    const user = userEvent.setup();
    mockPix({
      billing: (call) =>
        call === 1
          ? { status: 'draft', pendingPayment: UNDER_REVIEW }
          : { status: 'draft', pendingPayment: null, returnedPix: RETURNED },
    });
    const { router, container } = renderAreaScreen({ url: URL_PIX });
    await screen.findByText(REVIEW_TITLE);
    const alert = await screen.findByRole('alert', {}, { timeout: 7000 });
    expect(alert).toHaveTextContent('O banco devolveu o Pix');
    expect(alert).toHaveTextContent(
      'O valor volta para a conta de quem pagou. Vocês podem pagar de novo.',
    );
    expect(screen.queryByText(EXPIRED_TEXT)).toBeNull();
    expect(screen.queryByText(REVIEW_TITLE)).toBeNull();
    await expectNoA11yViolations({ container });
    await user.click(screen.getByRole('button', { name: 'Gerar novo Pix' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/cobranca/publicar'));
    expect(router.state.location.state).toEqual({ method: 'pix', endDate: '2027-03-14' });
  }, 10_000);

  it('o devolvido da extensão, pelo endereço direto: sem festejar, e o cartão volta à data (516)', async () => {
    const user = userEvent.setup();
    mockPix({
      billing: () => ({
        status: 'published',
        pendingPayment: null,
        returnedPix: { ...RETURNED, kind: 'extension', endDate: '2027-05-14' },
      }),
    });
    const { router } = renderAreaScreen({ url: URL_PIX });
    expect(await screen.findByRole('alert')).toHaveTextContent('O banco devolveu o Pix');
    expect(screen.queryByText('Pagamento confirmado. O site está no ar.')).toBeNull();
    const visited: [string, unknown][] = [];
    router.subscribe((state) => visited.push([state.location.pathname, state.location.state]));
    await user.click(screen.getByRole('button', { name: 'Pagar com cartão' }));
    await waitFor(() =>
      expect(visited[0]).toEqual([
        '/app/cobranca/data-de-saida',
        { method: 'card', endDate: '2027-05-14' },
      ]),
    );
  });

  it('o endereço direto com o site já no ar vai ao Dashboard sem festejar', async () => {
    mockPix({ billing: () => ({ status: 'published', pendingPayment: null }) });
    const { router } = renderAreaScreen({ url: URL_PIX });
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(screen.queryByText('Pagamento confirmado. O site está no ar.')).toBeNull();
  });

  it('o devolvido que vira cortesia vai ao Dashboard sem festejar um pagamento', async () => {
    mockPix({
      billing: (call) =>
        call === 1
          ? { status: 'draft', pendingPayment: UNDER_REVIEW }
          : call === 2
            ? { status: 'draft', pendingPayment: null, returnedPix: RETURNED }
            : { status: 'published', pendingPayment: null, publicationSource: 'courtesy' },
    });
    const { router } = renderAreaScreen({ url: URL_PIX });
    await screen.findByRole('alert', {}, { timeout: 7000 });
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'), { timeout: 7000 });
    expect(screen.queryByText('Pagamento confirmado. O site está no ar.')).toBeNull();
  }, 15_000);

  it('no ar sem o Pix acompanhado estar pago não festeja (RN13)', async () => {
    mockPix({
      billing: () => ({
        status: 'published',
        pendingPayment: null,
        payments: [
          { id: 'p1', status: 'refunded' },
          { id: 'p9', status: 'paid' },
        ],
      }),
    });
    const { router } = renderAreaScreen({
      url: URL_PIX,
      state: { kind: 'publication', paymentId: 'p1' },
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(screen.queryByText('Pagamento confirmado. O site está no ar.')).toBeNull();
  });

  it('pago antes da 1ª consulta, vindo do Publicar, festeja', async () => {
    mockPix({
      billing: () => ({
        status: 'published',
        pendingPayment: null,
        payments: [{ id: 'p1', status: 'paid' }],
      }),
    });
    const { router } = renderAreaScreen({
      url: URL_PIX,
      state: { kind: 'publication', paymentId: 'p1' },
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(screen.getByText('Pagamento confirmado. O site está no ar.')).toBeInTheDocument();
  });

  it('sem violações de acessibilidade', async () => {
    mockPix();
    const { container } = renderAreaScreen({ url: URL_PIX });
    await screen.findByRole('img', { name: 'QR Code do Pix' });
    await expectNoA11yViolations({ container });
  });
});
