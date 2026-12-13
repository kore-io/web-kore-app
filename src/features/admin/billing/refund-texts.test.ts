import { describe, expect, it } from 'vitest';
import { i18n } from '../../../shared/i18n/i18n';
import type {
  RefundPreviewCommissionResponse,
  RefundPreviewItemResponse,
  RefundPreviewResponse,
} from '../../../shared/api/generated/model';
import { refundBlockText, refundDescription } from './refund-texts';

/* Os textos do Reembolsar (Cobrança RN05; decisões 420(9) e (11), 422(5), 423 e 427). */

const t = i18n.getFixedT('pt-BR', 'admin');
const plain = (text: string) => text.replaceAll('\u00a0', ' ');

const item = (overrides: Partial<RefundPreviewItemResponse> = {}): RefundPreviewItemResponse => ({
  code: 'P-0402',
  kind: 'publication',
  method: 'card',
  monthsCovered: 9,
  amountCents: 33710,
  ...overrides,
});
const extension = (overrides: Partial<RefundPreviewItemResponse> = {}) =>
  item({ kind: 'extension', monthsCovered: 3, amountCents: 8700, ...overrides });
const commission = (
  overrides: Partial<RefundPreviewCommissionResponse> = {},
): RefundPreviewCommissionResponse => ({
  referrerName: 'Juliana Prado',
  referrerNameAccountDeleted: false,
  totalCents: 6742,
  paidCents: 0,
  ...overrides,
});

function text({
  items = [item()],
  commissions = [commission()],
  endDateAfter = null,
  method = 'card',
  mismatch = false,
}: Partial<RefundPreviewResponse> & { method?: 'card' | 'pix'; mismatch?: boolean } = {}) {
  const totalCents = items.reduce((sum, each) => sum + each.amountCents, 0);
  return plain(
    refundDescription({
      t,
      payment: { method, mismatch: mismatch ? { receivedCents: totalCents } : null },
      preview: { items, commissions, endDateAfter, totalCents },
    }),
  );
}

describe('o texto do Reembolsar', () => {
  it('publicação: com a comissão, sem ela e com ela já paga', () => {
    expect(text()).toBe(
      'Reembolso integral no cartão. O site volta a rascunho e a comissão de R$ 67,42 de Juliana Prado é estornada. A taxa do gateway não volta.',
    );
    expect(text({ commissions: [] })).toBe(
      'Reembolso integral no cartão. O site volta a rascunho. A taxa do gateway não volta.',
    );
    expect(text({ commissions: [commission({ paidCents: 6742 })] })).toBe(
      'Reembolso integral no cartão. O site volta a rascunho. A comissão de R$ 67,42 de Juliana Prado já foi paga e vira um ajuste de −R$ 67,42 no próximo repasse. A taxa do gateway não volta.',
    );
  });

  it('publicação com extensões na mesma forma: uma e várias, no plural', () => {
    const commissions = [commission({ totalCents: 8482 })];
    expect(text({ items: [item(), extension()], commissions })).toBe(
      'Reembolso integral no cartão: R$ 337,10 da publicação e R$ 87,00 da extensão. O site volta a rascunho e as comissões de R$ 84,82 de Juliana Prado são estornadas. A taxa do gateway não volta.',
    );
    expect(text({ items: [item(), extension(), extension()], commissions: [] })).toBe(
      'Reembolso integral no cartão: R$ 337,10 da publicação e R$ 174,00 de 2 extensões. O site volta a rascunho. A taxa do gateway não volta.',
    );
    expect(
      text({
        items: [item(), extension()],
        commissions: [commission({ totalCents: 8482, paidCents: 8482 })],
      }),
    ).toContain(
      'As comissões de R$ 84,82 de Juliana Prado já foram pagas e viram um ajuste de −R$ 84,82 no próximo repasse.',
    );
    expect(
      text({
        items: [item(), extension()],
        commissions: [commission({ totalCents: 8482, paidCents: 6742 })],
      }),
    ).toContain(
      'O site volta a rascunho. Das comissões de R$ 84,82 de Juliana Prado, R$ 17,40 são estornados e R$ 67,42, já pagos, viram um ajuste de −R$ 67,42 no próximo repasse.',
    );
  });

  it('uma comissão só, paga em parte (524): no singular', () => {
    const commissions = [commission({ paidCents: 1683 })];
    const partial =
      'Da comissão de R$ 67,42 de Juliana Prado, R$ 50,59 são estornados e R$ 16,83, já pagos, viram um ajuste de −R$ 16,83 no próximo repasse.';
    expect(text({ commissions })).toContain(partial);
    expect(text({ items: [extension()], commissions, endDateAfter: '2026-09-18' })).toContain(
      partial,
    );
  });

  it('formas diferentes: da publicação para a extensão, e das extensões entre si', () => {
    expect(text({ items: [item(), extension({ method: 'pix' })], commissions: [] })).toContain(
      'Reembolso integral: R$ 337,10 da publicação, no cartão, e R$ 87,00 da extensão, no Pix.',
    );
    expect(
      text({ items: [item(), extension(), extension({ method: 'pix' })], commissions: [] }),
    ).toContain('Reembolso integral: R$ 424,10 no cartão e R$ 87,00 no Pix. O site');
  });

  it('mais de um indicador: uma frase para cada', () => {
    expect(
      text({
        commissions: [commission(), commission({ referrerName: 'Lucas Andrade', paidCents: 6742 })],
      }),
    ).toBe(
      'Reembolso integral no cartão. O site volta a rascunho. São estornados R$ 67,42 de comissão de Juliana Prado. R$ 67,42 de comissão de Lucas Andrade, já pagos, viram um ajuste de −R$ 67,42 no próximo repasse. A taxa do gateway não volta.',
    );
  });

  it('extensão: a data volta, com a comissão estornada, paga ou nenhuma', () => {
    const base = {
      items: [extension({ method: 'pix' })],
      endDateAfter: '2026-09-18',
      method: 'pix' as const,
    };
    const commissions = [commission({ totalCents: 1740 })];
    expect(text({ ...base, commissions })).toBe(
      'Reembolso integral da extensão de 3 meses no Pix. A data de saída do ar volta a 18/09/2026 e a comissão de R$ 17,40 de Juliana Prado é estornada. A taxa do gateway não volta.',
    );
    expect(
      text({ ...base, commissions: [commission({ totalCents: 1740, paidCents: 1740 })] }),
    ).toBe(
      'Reembolso integral da extensão de 3 meses no Pix. A data de saída do ar volta a 18/09/2026. A comissão de R$ 17,40 de Juliana Prado já foi paga e vira um ajuste de −R$ 17,40 no próximo repasse. A taxa do gateway não volta.',
    );
    expect(
      text({ ...base, items: [extension({ method: 'pix', monthsCovered: 1 })], commissions: [] }),
    ).toBe(
      'Reembolso integral da extensão de 1 mês no Pix. A data de saída do ar volta a 18/09/2026. A taxa do gateway não volta.',
    );
  });

  it('o valor menor recebido e não aplicado: o site não muda', () => {
    expect(text({ items: [item({ amountCents: 30000 })], mismatch: true })).toBe(
      'Reembolso dos R$ 300,00 recebidos no cartão. O site não muda. A taxa do gateway não volta.',
    );
  });

  it.each([
    ['disputed', '2026-11-16', 'Pagamento contestado: responda pelo Asaas até 16/11/2026.'],
    ['disputed', null, 'Pagamento contestado: responda pelo Asaas.'],
    [
      'already_requested',
      '2026-09-20',
      'Reembolso já pedido em 20/09. O status muda quando o gateway confirmar.',
    ],
    ['already_requested', null, 'Reembolso já pedido. O status muda quando o gateway confirmar.'],
    [
      'not_last_extension',
      null,
      'Há uma extensão mais recente. Reembolse a mais recente primeiro.',
    ],
    [
      'later_courtesy',
      null,
      'Há uma cortesia depois desta extensão. Por isso ela não pode ser reembolsada sozinha.',
    ],
  ] as const)('o botão desabilitado: %s %s', (reason, date, expected) => {
    expect(refundBlockText({ t, block: { reason, date } })).toBe(expected);
  });
});

describe('a comissão de um indicador com a conta excluída (Conta RN11)', () => {
  it('"Conta excluída" no lugar do nome', () => {
    const commissions = [commission({ referrerName: '', referrerNameAccountDeleted: true })];
    expect(text({ commissions })).toContain('de Conta excluída é estornada');
  });
});
