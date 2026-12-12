import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminPaymentDetailResponse } from '../../../shared/api/generated/model';
import { putFile } from '../../site-images/put-file';
import { PAYMENT_ID, paymentDetail } from './payments-fixtures';

/*
 * As ações de dinheiro no detalhe do pagamento (Cobrança RN05 e RN11; Voz, Backoffice;
 * decisões 262, 318, 420, 423 e 427).
 */

vi.mock('../../site-images/put-file', () => ({ putFile: vi.fn() }));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-09-26T15:00:00Z'), toFake: ['Date'] });
  vi.mocked(putFile).mockReset().mockResolvedValue();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const me = {
  user: { id: 'u1', name: 'Renata Lima', email: 'renata.lima@kore.com.br', platformRole: 'admin' },
  activeProfile: null,
  authenticatedAt: '2026-09-26T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
};

const preview: NonNullable<AdminPaymentDetailResponse['refundPreview']> = {
  totalCents: 33710,
  items: [
    { code: 'P-0402', kind: 'publication', method: 'card', monthsCovered: 9, amountCents: 33710 },
  ],
  commissions: [
    {
      referrerName: 'Juliana Prado',
      referrerNameAccountDeleted: false,
      totalCents: 6742,
      paidCents: 0,
    },
  ],
  endDateAfter: null,
};

const failed = paymentDetail({
  status: 'refund_requested',
  refund: {
    ...paymentDetail().refund,
    origin: 'admin',
    requestedAt: '2026-09-20T12:00:00.000Z',
    failedAt: '2026-09-21T12:00:00.000Z',
    attempts: 3,
    lastError: 'gateway',
  },
});

function api({
  detail = paymentDetail({ refundPreview: preview }),
  act,
  receipt,
}: {
  detail?: AdminPaymentDetailResponse | (() => AdminPaymentDetailResponse);
  act?: (path: string) => Response | Promise<Response> | undefined;
  receipt?: () => Response;
} = {}) {
  const writes: { path: string; body: unknown }[] = [];
  const reads: string[] = [];
  mockApi(({ method, path, body }) => {
    const { pathname } = new URL(path, 'http://api.test');
    if (pathname === '/v1/me') return Response.json(me);
    if (pathname === '/v1/admin/alerts') {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (method === 'POST') {
      writes.push({ path: pathname, body });
      const answer = act?.(pathname);
      if (answer) return answer;
      if (pathname.endsWith('/receipt-upload')) {
        return Response.json({
          url: 'https://storage.test/put',
          receiptKey: 'refund-receipts/p/abc.pdf',
          headers: { 'Content-Type': 'application/pdf', 'Content-Length': '4' },
          expiresAt: '2026-09-26T16:00:00Z',
        });
      }
      return Response.json({ status: 'refund_requested', refundsPaymentIds: [] }, { status: 202 });
    }
    if (pathname === '/v1/admin/payments') {
      return Response.json({ items: [], page: 1, pageSize: 50, total: 0 });
    }
    if (receipt && pathname.endsWith('/refund/receipt')) return receipt();
    if (pathname === `/v1/admin/payments/${PAYMENT_ID}`) {
      reads.push(path);
      return Response.json(typeof detail === 'function' ? detail() : detail);
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { writes, reads };
}

const open = async () => {
  renderRoute({ url: `/admin/cobranca/${PAYMENT_ID}` });
  await screen.findByRole('dialog', { name: 'Pagamento P-0402' });
};
const button = (name: string) => screen.getByRole('button', { name });
const field = (name: string) => screen.getByLabelText(name, { exact: false, selector: 'textarea' });
const base = `/v1/admin/payments/${PAYMENT_ID}`;
const generic = 'Não foi possível continuar. Confira sua conexão e tente de novo.';
const inDialog = (name: string) => within(screen.getByRole('dialog')).getByRole('button', { name });
const confirmRefund = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(button('Reembolsar'));
  await screen.findByRole('dialog', { name: /^Reembolsar R/ });
  await user.click(inDialog('Reembolsar'));
};
const pdf = (size?: number) => {
  const file = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' });
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
  return file;
};
const openManual = async (user: ReturnType<typeof userEvent.setup>, file = pdf()) => {
  await user.click(button('Registrar reembolso feito por fora'));
  await user.type(field('Motivo'), 'Devolvido por Pix em 20/09.');
  await user.upload(screen.getByLabelText('Comprovante'), file);
};

describe('o Reembolsar (RN05)', () => {
  it('o Dialog da prévia, com o motivo opcional, pede e relê', async () => {
    const { writes, reads } = api();
    const user = userEvent.setup();
    await open();
    await user.click(button('Reembolsar'));
    const dialog = await screen.findByRole('dialog', {
      name: /Reembolsar R\$\s337,10 de Ana e Marcos\?/,
    });
    expect(dialog).toHaveAccessibleDescription(
      /O site volta a rascunho e a comissão de R\$\s67,42 de Juliana Prado é estornada\./,
    );
    expect(field('Motivo (opcional)')).toHaveAccessibleDescription(
      'Fica no log da aplicação. Por exemplo: o casal cancelou o casamento.',
    );
    expect(within(dialog).queryByText(/Passou do prazo/)).not.toBeInTheDocument();
    await expectNoA11yViolations({ container: dialog });
    const before = reads.length;
    await user.click(within(dialog).getByRole('button', { name: 'Reembolsar' }));
    expect(
      await screen.findByText('Reembolso pedido. O status muda quando o gateway confirmar.'),
    ).toBeInTheDocument();
    expect(writes).toEqual([{ path: `${base}/refund`, body: {} }]);
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
  });

  it('fora do prazo do Asaas, o aviso, e o motivo vai sem os espaços', async () => {
    const { writes } = api({
      detail: paymentDetail({ refundPreview: preview, pastGatewayWindow: true }),
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Reembolsar'));
    expect(
      await screen.findByText(
        'Passou do prazo de estorno do Asaas: o estorno vai falhar. Depois, registre o reembolso feito por fora.',
      ),
    ).toBeInTheDocument();
    await user.type(field('Motivo (opcional)'), '  Cobrança em dobro. ');
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Reembolsar' }),
    );
    await waitFor(() => expect(writes[0]?.body).toEqual({ reason: 'Cobrança em dobro.' }));
  });

  it('desabilitado com o motivo; sem prévia nem motivo, sem o botão', async () => {
    api({ detail: paymentDetail({ refundBlock: { reason: 'disputed', date: '2026-11-16' } }) });
    await open();
    expect(button('Reembolsar')).toBeDisabled();
    expect(button('Reembolsar')).toHaveAccessibleDescription(
      'Pagamento contestado: responda pelo Asaas até 16/11/2026.',
    );
  });

  it('sem o que fazer, o detalhe fica só de leitura', async () => {
    api({ detail: paymentDetail() });
    await open();
    expect(screen.queryByRole('button', { name: 'Reembolsar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aplicar mesmo assim' })).not.toBeInTheDocument();
  });

  it.each([
    [409, 'PAYMENT_DISPUTED', 'Pagamento contestado: responda pelo Asaas.'],
    [
      409,
      'REFUND_ALREADY_REQUESTED',
      'Reembolso já pedido. O status muda quando o gateway confirmar.',
    ],
    [409, 'PAYMENT_NOT_PAID', 'Não foi possível continuar. Confira sua conexão e tente de novo.'],
  ])('%i %s: o aviso, o Dialog fecha e a tela relê', async (status, error, message) => {
    const { reads } = api({ act: () => apiError({ status, body: { error } }) });
    const user = userEvent.setup();
    await open();
    await user.click(button('Reembolsar'));
    await screen.findByRole('dialog', { name: /^Reembolsar R/ });
    const before = reads.length;
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Reembolsar' }),
    );
    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: 'Pagamento P-0402' })).toBeInTheDocument(),
    );
    expect(reads.length).toBeGreaterThan(before);
  });

  it.each([
    [
      { reason: 'not_last_extension', date: null } as const,
      'Há uma extensão mais recente. Reembolse a mais recente primeiro.',
    ],
    [
      { reason: 'later_courtesy', date: null } as const,
      'Há uma cortesia depois desta extensão. Por isso ela não pode ser reembolsada sozinha.',
    ],
    [null, 'Não foi possível continuar. Confira sua conexão e tente de novo.'],
  ])('REFUND_NOT_LAST_EXTENSION: o aviso é o do motivo relido (%o)', async (block, message) => {
    let refused = false;
    api({
      detail: () => paymentDetail(refused ? { refundBlock: block } : { refundPreview: preview }),
      act: () => {
        refused = true;
        return apiError({ status: 409, body: { error: 'REFUND_NOT_LAST_EXTENSION' } });
      },
    });
    const user = userEvent.setup();
    await open();
    await confirmRefund(user);
    const toast = await screen.findByText(message, { selector: '.kore-toast__message' });
    expect(toast).toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'Pagamento P-0402' })).toBeInTheDocument();
  });

  it('a prévia é relida ao abrir; se ela sumiu, o Dialog fecha e o botão diz o motivo', async () => {
    let reads = 0;
    api({
      detail: () => {
        reads += 1;
        return paymentDetail(
          reads === 1
            ? { refundPreview: preview }
            : { refundBlock: { reason: 'already_requested', date: null } },
        );
      },
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Reembolsar'));
    await waitFor(() => expect(button('Reembolsar')).toBeDisabled());
    expect(reads).toBe(2);
    expect(screen.getByRole('dialog', { name: 'Pagamento P-0402' })).toBeInTheDocument();
  });

  it('na extensão, a ajuda do Motivo é a da extensão', async () => {
    api({
      detail: paymentDetail({
        kind: 'extension',
        refundPreview: {
          ...preview,
          items: [
            {
              code: 'P-0402',
              kind: 'extension',
              method: 'pix',
              monthsCovered: 1,
              amountCents: 2900,
            },
          ],
        },
      }),
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Reembolsar'));
    await screen.findByRole('dialog', { name: /^Reembolsar R/ });
    expect(field('Motivo (opcional)')).toHaveAccessibleDescription(
      'Fica no log da aplicação. Por exemplo: extensão comprada por engano.',
    );
    expect(field('Motivo (opcional)')).toHaveAttribute('maxlength', '500');
  });

  it('com o pedido em curso, o Esc não fecha', async () => {
    api({ act: () => new Promise<Response>(() => {}) });
    const user = userEvent.setup();
    await open();
    await confirmRefund(user);
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: /^Reembolsar R/ })).toBeInTheDocument();
  });

  it('com o Asaas fora, o Dialog fica para tentar de novo', async () => {
    api({ act: () => apiError({ status: 503, body: { error: 'GATEWAY_UNAVAILABLE' } }) });
    const user = userEvent.setup();
    await open();
    await user.click(button('Reembolsar'));
    await screen.findByRole('dialog', { name: /^Reembolsar R/ });
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Reembolsar' }),
    );
    expect(
      await screen.findByText('O Asaas não respondeu. Tente de novo em alguns minutos.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: /^Reembolsar R/ })).toBeInTheDocument();
  });
});

const mismatchDetail = paymentDetail({
  applied: false,
  amountCents: 33710,
  mismatch: { receivedCents: 30000 },
});

describe('as ações dos alertas de dinheiro (RN11)', () => {
  it('Aplicar mesmo assim: o texto com os valores e o motivo obrigatório', async () => {
    const { writes } = api({
      detail: mismatchDetail,
      act: () => Response.json({ status: 'applied' }),
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Aplicar mesmo assim'));
    const dialog = screen.getByRole('dialog', { name: 'Aplicar o pagamento P-0402 mesmo assim?' });
    expect(dialog).toHaveAccessibleDescription(
      /O Asaas recebeu R\$\s300,00 de R\$\s337,10\..*Os R\$\s37,10 de diferença não entram\./,
    );
    const confirm = within(dialog).getByRole('button', { name: 'Aplicar mesmo assim' });
    await user.type(field('Motivo'), '123456789');
    expect(confirm).toBeDisabled();
    await user.type(field('Motivo'), '0');
    await user.click(confirm);
    expect(
      await screen.findByText('Pagamento aplicado. O alerta foi resolvido.'),
    ).toBeInTheDocument();
    expect(writes).toEqual([{ path: `${base}/apply`, body: { reason: '1234567890' } }]);
  });

  it('já sem diferença: o aviso próprio', async () => {
    api({
      detail: mismatchDetail,
      act: () => apiError({ status: 409, body: { error: 'PAYMENT_NOT_MISMATCHED' } }),
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Aplicar mesmo assim'));
    await user.type(field('Motivo'), 'Diferença paga por fora.');
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Aplicar mesmo assim' }),
    );
    expect(
      await screen.findByText('Este pagamento não está com valor diferente. Atualize a tela.'),
    ).toBeInTheDocument();
  });

  it.each([
    ['refund_retried', 'Estorno pedido de novo. O status muda quando o Asaas confirmar.'],
    ['refunded', 'O Asaas já tinha feito este estorno. O status foi atualizado.'],
  ])('Tentar o estorno de novo, sem motivo: %s', async (status, message) => {
    const { writes } = api({ detail: failed, act: () => Response.json({ status }) });
    const user = userEvent.setup();
    await open();
    await user.click(button('Tentar o estorno de novo'));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(button('Tentar o estorno'));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(writes).toEqual([{ path: `${base}/refund/retry`, body: {} }]);
  });

  it('Registrar por fora: o arquivo certo sobe, e o registro leva a chave', async () => {
    const { writes } = api({
      detail: failed,
      act: (path) => (path.endsWith('/manual') ? Response.json({ status: 'refunded' }) : undefined),
    });
    const user = userEvent.setup({ applyAccept: false });
    await open();
    await user.click(button('Registrar reembolso feito por fora'));
    const dialog = screen.getByRole('dialog', {
      name: 'Registrar o reembolso de P-0402 feito por fora',
    });
    expect(screen.getByText('O casal passa a ver Reembolsado.')).toBeInTheDocument();
    await user.type(field('Motivo'), 'Devolvido por Pix em 20/09.');
    const confirm = within(dialog).getByRole('button', { name: 'Registrar reembolso' });
    await user.click(confirm);
    expect(screen.getByText('Anexe o comprovante do reembolso.')).toBeInTheDocument();
    const input = screen.getByLabelText('Comprovante');
    await user.upload(input, new File(['x'], 'a.txt', { type: 'text/plain' }));
    expect(screen.getByText('Use um arquivo PDF, JPG ou PNG de até 10 MB.')).toBeInTheDocument();
    expect(writes).toHaveLength(0);
    const file = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' });
    await user.upload(input, file);
    await user.click(confirm);
    expect(await screen.findByText('Reembolso registrado.')).toBeInTheDocument();
    expect(putFile).toHaveBeenCalledWith({
      url: 'https://storage.test/put',
      blob: file,
      contentType: 'application/pdf',
    });
    expect(writes).toEqual([
      {
        path: `${base}/refund/receipt-upload`,
        body: { contentType: 'application/pdf', sizeBytes: 4 },
      },
      {
        path: `${base}/refund/manual`,
        body: { reason: 'Devolvido por Pix em 20/09.', receipt: 'refund-receipts/p/abc.pdf' },
      },
    ]);
  });

  it('na falha do envio, o Dialog fica com o motivo e nada é registrado', async () => {
    vi.mocked(putFile).mockRejectedValue(new Error('rede'));
    const { writes } = api({ detail: failed });
    const user = userEvent.setup();
    await open();
    await user.click(button('Registrar reembolso feito por fora'));
    await user.type(field('Motivo'), 'Devolvido por Pix em 20/09.');
    await user.upload(
      screen.getByLabelText('Comprovante'),
      new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }),
    );
    await user.click(button('Registrar reembolso'));
    expect(
      await screen.findByText('Não foi possível continuar. Confira sua conexão e tente de novo.'),
    ).toBeInTheDocument();
    expect(field('Motivo')).toHaveValue('Devolvido por Pix em 20/09.');
    expect(writes.map((write) => write.path)).toEqual([`${base}/refund/receipt-upload`]);
  });

  it('Ver comprovante que não existe: o aviso', async () => {
    api({
      detail: paymentDetail({
        status: 'refunded',
        refund: { ...paymentDetail().refund, origin: 'manual', outsideGateway: true },
      }),
      receipt: () => apiError({ status: 404, body: { error: 'REFUND_RECEIPT_NOT_FOUND' } }),
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Ver comprovante'));
    expect(
      await screen.findByText('Comprovante não encontrado. Atualize a tela.'),
    ).toBeInTheDocument();
  });
});

describe('o que cada situação oferece (RN05 e RN11; decisão 262)', () => {
  const requested = paymentDetail({
    status: 'refund_requested',
    refund: { ...failed.refund, failedAt: null },
  });

  it('o estorno pedido e ainda sem falha não tem Tentar de novo nem Registrar por fora', async () => {
    api({ detail: requested });
    await open();
    expect(
      screen.queryByRole('button', { name: 'Tentar o estorno de novo' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Registrar reembolso feito por fora' }),
    ).not.toBeInTheDocument();
  });

  it('sem diferença de valor não tem Aplicar; estornado pelo Asaas não tem comprovante', async () => {
    api({
      detail: paymentDetail({
        status: 'refunded',
        applied: false,
        refund: { ...paymentDetail().refund, origin: 'admin', outsideGateway: false },
      }),
    });
    await open();
    expect(screen.queryByRole('button', { name: 'Aplicar mesmo assim' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver comprovante' })).not.toBeInTheDocument();
  });
});

describe('o comprovante e as recusas (RN11; decisão 420(14))', () => {
  it('10 MB exatos entram; um byte a mais, não', async () => {
    api({ detail: failed });
    const user = userEvent.setup({ applyAccept: false });
    await open();
    await openManual(user, pdf(10_485_761));
    expect(screen.getByText('Use um arquivo PDF, JPG ou PNG de até 10 MB.')).toBeInTheDocument();
    await user.upload(screen.getByLabelText('Comprovante'), pdf(10_485_760));
    expect(
      screen.queryByText('Use um arquivo PDF, JPG ou PNG de até 10 MB.'),
    ).not.toBeInTheDocument();
  });

  it('422 REFUND_RECEIPT_MISSING marca o campo, e o Dialog fica', async () => {
    api({
      detail: failed,
      act: (path) =>
        path.endsWith('/manual')
          ? apiError({ status: 422, body: { error: 'REFUND_RECEIPT_MISSING' } })
          : undefined,
    });
    const user = userEvent.setup();
    await open();
    await openManual(user);
    await user.click(button('Registrar reembolso'));
    expect(await screen.findByText('Anexe o comprovante do reembolso.')).toBeInTheDocument();
    expect(screen.getByLabelText('Comprovante')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(generic)).not.toBeInTheDocument();
  });

  it.each([
    [409, 'REFUND_NOT_REQUESTED', 'Este reembolso não está com falha. Atualize a tela.'],
    [409, 'REFUND_NOT_FAILED', 'Este reembolso não está com falha. Atualize a tela.'],
    [404, 'PAYMENT_NOT_FOUND', generic],
  ])('no Registrar por fora, %i %s: o aviso, fecha e relê', async (status, error, message) => {
    const { reads } = api({
      detail: failed,
      act: (path) => (path.endsWith('/manual') ? apiError({ status, body: { error } }) : undefined),
    });
    const user = userEvent.setup();
    await open();
    await openManual(user);
    const before = reads.length;
    await user.click(button('Registrar reembolso'));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'Pagamento P-0402' })).toBeInTheDocument();
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
  });

  it.each([
    [409, 'REFUND_NOT_FAILED', 'Este reembolso não está com falha. Atualize a tela.'],
    [404, 'PAYMENT_NOT_FOUND', generic],
  ])('no Tentar o estorno, %i %s: o aviso, fecha e relê', async (status, error, message) => {
    const { reads } = api({ detail: failed, act: () => apiError({ status, body: { error } }) });
    const user = userEvent.setup();
    await open();
    await user.click(button('Tentar o estorno de novo'));
    const before = reads.length;
    await user.click(button('Tentar o estorno'));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'Pagamento P-0402' })).toBeInTheDocument();
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
  });

  it.each([
    [503, 'GATEWAY_UNAVAILABLE'],
    [500, 'INTERNAL'],
  ])(
    'no Tentar o estorno, depois do %i o Dialog fica e o pedido sai de novo',
    async (status, error) => {
      const { writes } = api({ detail: failed, act: () => apiError({ status, body: { error } }) });
      const user = userEvent.setup();
      await open();
      await user.click(button('Tentar o estorno de novo'));
      await user.click(button('Tentar o estorno'));
      await waitFor(() => expect(inDialog('Tentar o estorno')).toBeEnabled());
      await user.click(inDialog('Tentar o estorno'));
      await waitFor(() => expect(writes).toHaveLength(2));
    },
  );

  it('no Aplicar, o motivo só de espaços não vale; depois da falha o pedido sai de novo', async () => {
    const { writes } = api({
      detail: mismatchDetail,
      act: () => apiError({ status: 500, body: { error: 'INTERNAL' } }),
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Aplicar mesmo assim'));
    await user.type(field('Motivo'), '            ');
    expect(inDialog('Aplicar mesmo assim')).toBeDisabled();
    await user.type(field('Motivo'), 'Diferença paga por fora.');
    await user.click(inDialog('Aplicar mesmo assim'));
    await screen.findByText(generic);
    await waitFor(() => expect(inDialog('Aplicar mesmo assim')).toBeEnabled());
    await user.click(inDialog('Aplicar mesmo assim'));
    await waitFor(() => expect(writes).toHaveLength(2));
  });

  it('no Registrar por fora, depois da falha no envio o registro sai de novo', async () => {
    vi.mocked(putFile).mockRejectedValueOnce(new Error('rede'));
    api({
      detail: failed,
      act: (path) => (path.endsWith('/manual') ? Response.json({ status: 'refunded' }) : undefined),
    });
    const user = userEvent.setup();
    await open();
    await openManual(user);
    await user.click(button('Registrar reembolso'));
    await screen.findByText(generic);
    await waitFor(() => expect(inDialog('Registrar reembolso')).toBeEnabled());
    await user.click(inDialog('Registrar reembolso'));
    expect(await screen.findByText('Reembolso registrado.')).toBeInTheDocument();
  });
});

describe('um clique, um pedido (430)', () => {
  /** Dois cliques sem o redesenho entre eles: o botão ainda está habilitado no segundo. */
  const twice = (name: string) => {
    const target = within(screen.getByRole('dialog')).getByRole('button', { name });
    fireEvent.click(target);
    fireEvent.click(target);
  };

  it('no Reembolsar', async () => {
    const { writes } = api();
    const user = userEvent.setup();
    await open();
    await user.click(button('Reembolsar'));
    await screen.findByRole('dialog', { name: /^Reembolsar R/ });
    twice('Reembolsar');
    await screen.findByText('Reembolso pedido. O status muda quando o gateway confirmar.');
    expect(writes).toHaveLength(1);
  });

  it('no Reembolsar, depois do Asaas fora, o pedido sai de novo', async () => {
    const { writes } = api({
      act: () => apiError({ status: 503, body: { error: 'GATEWAY_UNAVAILABLE' } }),
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Reembolsar'));
    await screen.findByRole('dialog', { name: /^Reembolsar R/ });
    const confirm = () =>
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Reembolsar' });
    await user.click(confirm());
    await screen.findByText('O Asaas não respondeu. Tente de novo em alguns minutos.');
    await waitFor(() => expect(confirm()).toBeEnabled());
    await user.click(confirm());
    await waitFor(() => expect(writes).toHaveLength(2));
  });

  it('no Aplicar mesmo assim', async () => {
    const { writes } = api({
      detail: paymentDetail({ applied: false, mismatch: { receivedCents: 30000 } }),
      act: () => Response.json({ status: 'applied' }),
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Aplicar mesmo assim'));
    await user.type(field('Motivo'), 'Diferença paga por fora.');
    twice('Aplicar mesmo assim');
    await screen.findByText('Pagamento aplicado. O alerta foi resolvido.');
    expect(writes).toHaveLength(1);
  });

  it('no Tentar o estorno de novo', async () => {
    const { writes } = api({
      detail: failed,
      act: () => Response.json({ status: 'refund_retried' }),
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Tentar o estorno de novo'));
    twice('Tentar o estorno');
    await screen.findByText('Estorno pedido de novo. O status muda quando o Asaas confirmar.');
    expect(writes).toHaveLength(1);
  });

  it('no Registrar por fora', async () => {
    const { writes } = api({
      detail: failed,
      act: (path) => (path.endsWith('/manual') ? Response.json({ status: 'refunded' }) : undefined),
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Registrar reembolso feito por fora'));
    await user.type(field('Motivo'), 'Devolvido por Pix em 20/09.');
    await user.upload(
      screen.getByLabelText('Comprovante'),
      new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }),
    );
    twice('Registrar reembolso');
    await screen.findByText('Reembolso registrado.');
    expect(writes.map((write) => write.path)).toEqual([
      `${base}/refund/receipt-upload`,
      `${base}/refund/manual`,
    ]);
  });
});
