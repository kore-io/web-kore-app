import { shownName } from '../../../shared/deleted-account';
import type { TFunction } from 'i18next';
import type {
  AdminPaymentDetailResponse,
  RefundBlockResponse,
  RefundPreviewCommissionResponse,
  RefundPreviewItemResponse,
  RefundPreviewResponse,
} from '../../../shared/api/generated/model';
import { numericDate } from '../../../shared/date-texts';
import { formatCents } from '../../../shared/money';

/*
 * Os textos do Reembolsar (Cobrança RN05; Voz, Backoffice; decisões 420(9) e (11), 422(5), 423
 * e 427). Os números vêm da prévia da API; o app não recalcula o que o estorno faria, só soma as
 * linhas dela para a frase.
 */

type T = TFunction<'admin'>;

const money = (cents: number) => formatCents({ cents });
const total = (items: { amountCents: number }[]) =>
  items.reduce((sum, item) => sum + item.amountCents, 0);
const METHODS = ['card', 'pix'] as const;

/** A abertura: de que é o dinheiro e por onde volta, quando há extensões junto. */
function publicationOpening({
  t,
  publication,
  extensions,
}: {
  t: T;
  publication: RefundPreviewItemResponse;
  extensions: RefundPreviewItemResponse[];
}) {
  const method = t(`refund.method.${publication.method}`);
  const first = extensions[0];
  if (!first) return t('refund.opening.plain', { method });
  const parts = {
    publication: money(publication.amountCents),
    extensions: money(total(extensions)),
    method,
    other: t(`refund.method.${first.method}`),
    count: extensions.length,
  };
  if (extensions.some((item) => item.method !== first.method)) {
    // As extensões não têm todas a mesma forma: a soma por forma (423).
    const all = [publication, ...extensions];
    return t('refund.opening.byMethod', {
      card: money(total(all.filter((item) => item.method === METHODS[0]))),
      pix: money(total(all.filter((item) => item.method === METHODS[1]))),
    });
  }
  return first.method === publication.method
    ? t('refund.opening.together', parts)
    : t('refund.opening.apart', parts);
}

const referrerName = (item: RefundPreviewCommissionResponse) =>
  shownName({ name: item.referrerName, accountDeleted: item.referrerNameAccountDeleted });

/**
 * A frase de um indicador entre vários: não depende da contagem (423). Em parte paga, a mesma
 * do indicador único.
 */
function referrerSentence({
  t,
  item,
  count = 2,
}: {
  t: T;
  item: RefundPreviewCommissionResponse;
  /** Uma comissão só, paga em parte (524): "Da comissão de". */
  count?: number;
}) {
  const values = {
    count,
    name: referrerName(item),
    value: money(item.totalCents),
    paid: money(item.paidCents),
    reversed: money(item.totalCents - item.paidCents),
    adjustment: money(-item.paidCents),
  };
  if (item.paidCents === 0) return t('refund.referrer.reversed', values);
  if (item.paidCents >= item.totalCents) return t('refund.referrer.paid', values);
  return t('refund.referrer.partial', values);
}

/** O que acontece com o site (ou com a data) e com as comissões. */
function effects({
  t,
  preview,
  extension,
  plural,
}: {
  t: T;
  preview: RefundPreviewResponse;
  /** O reembolso de uma extensão: mexe na data, e não no site. */
  extension: boolean;
  /** A publicação com extensões: "as comissões". */
  plural: boolean;
}) {
  const date = extension && preview.endDateAfter ? numericDate(preview.endDateAfter) : null;
  const site = extension ? (date ? t('refund.date', { date }) : '') : t('refund.draft');
  const [only, ...others] = preview.commissions;
  if (!only) return [site];
  if (others.length > 0) {
    return [site, ...preview.commissions.map((item) => referrerSentence({ t, item }))];
  }
  const count = plural ? 2 : 1;
  if (only.paidCents === 0) {
    const values = { value: money(only.totalCents), name: referrerName(only), count };
    if (!extension) return [t('refund.draftAndCommission', values)];
    return date
      ? [t('refund.dateAndCommission', { ...values, date })]
      : [referrerSentence({ t, item: only })];
  }
  if (only.paidCents >= only.totalCents) {
    return [
      site,
      t('refund.commissionPaid', {
        value: money(only.totalCents),
        name: referrerName(only),
        adjustment: money(-only.paidCents),
        count,
      }),
    ];
  }
  return [site, referrerSentence({ t, item: only, count })];
}

/** O texto do Dialog do Reembolsar, do que a prévia diz. */
export function refundDescription({
  t,
  payment,
  preview,
}: {
  t: T;
  payment: Pick<AdminPaymentDetailResponse, 'method' | 'mismatch'>;
  preview: RefundPreviewResponse;
}): string {
  // O valor menor recebido e não aplicado: o site não muda.
  if (payment.mismatch) {
    return t('refund.mismatch', {
      value: money(preview.totalCents),
      method: t(`refund.method.${payment.method}`),
    });
  }
  const publication = preview.items.find((item) => item.kind === 'publication');
  const extensions = preview.items.filter((item) => item.kind === 'extension');
  const first = extensions[0];
  const opening = publication
    ? publicationOpening({ t, publication, extensions })
    : first
      ? t('refund.opening.extension', {
          count: first.monthsCovered,
          method: t(`refund.method.${first.method}`),
        })
      : t('refund.opening.plain', { method: t(`refund.method.${payment.method}`) });
  return [
    opening,
    ...effects({
      t,
      preview,
      extension: !publication,
      plural: Boolean(publication) && extensions.length > 0,
    }),
    t('refund.fee'),
  ]
    .filter(Boolean)
    .join(' ');
}

/** Por que o Reembolsar está desabilitado (420(2) e (11)). */
export function refundBlockText({
  t,
  block,
}: {
  t: T;
  block: Pick<RefundBlockResponse, 'reason' | 'date'>;
}): string {
  if (block.reason === 'disputed') {
    return block.date
      ? t('refund.block.disputedUntil', { date: numericDate(block.date) })
      : t('refund.block.disputed');
  }
  if (block.reason === 'already_requested') {
    if (!block.date) return t('refund.block.requested');
    const [, month, day] = block.date.slice(0, 10).split('-');
    return t('refund.block.requestedOn', { date: `${day}/${month}` });
  }
  return t(`refund.block.${block.reason}`);
}
