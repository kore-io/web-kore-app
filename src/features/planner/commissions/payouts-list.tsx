import { Badge, type BadgeTone } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { paths } from '../../../app/paths';
import type { PayoutResponse } from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { DEFAULT_TIMEZONE, dayAndTimeIn } from '../../../shared/date-texts';
import { formatCents } from '../../../shared/money';

/** Solicitado e Em processamento em azul, Pago em verde, Recusado em vermelho, Retido em amarelo. */
const STATUS_TONES: Record<PayoutResponse['status'], BadgeTone> = {
  requested: 'info',
  processing: 'info',
  paid: 'success',
  rejected: 'danger',
  held: 'warning',
};

/** "26/09/2026": as datas dos repasses levam o ano (Voz, Comissões). */
function fullDate({ at }: { at: string }): string {
  const { day } = dayAndTimeIn({ at, timezone: DEFAULT_TIMEZONE });
  const [year, month, date] = day.split('-');
  return `${date}/${month}/${year}`;
}

/** A classe da linha de um repasse, para a tela levar a ela (o aberto, no `PAYOUT_OPEN`). */
function payoutRowClass(payoutId: string): string {
  return `kore-commissions__payout-${payoutId}`;
}

/**
 * Leva à linha do repasse (247(2)): rola até ela e põe o foco nela, para o leitor de tela
 * ler a situação. Sem a linha na tela (a lista ainda relendo), não faz nada.
 */
export function showPayoutRow(payoutId: string): void {
  const row = document.querySelector<HTMLElement>(`.${CSS.escape(payoutRowClass(payoutId))}`);
  if (!row) return;
  row.setAttribute('tabindex', '-1');
  row.scrollIntoView({ block: 'center' });
  row.focus();
}

/** A legenda do selo: o processamento, o motivo da retenção ou a recusa (RN06, RN07, RN09). */
function StatusCaption({
  item,
  showRetry,
}: {
  item: PayoutResponse;
  /** "você pode pedir de novo agora": só no recusado mais recente, com o pedido possível. */
  showRetry: boolean;
}) {
  const { t } = useTranslation('planner');
  if (item.status === 'processing') {
    return <span className="kore-commissions__caption">{t('commissions.payouts.processing')}</span>;
  }
  if (item.status === 'held' && item.holdReason) {
    return (
      <span className="kore-commissions__caption">
        {t(`commissions.payouts.held.${item.holdReason}`)}
      </span>
    );
  }
  if (item.status === 'rejected') {
    return (
      <>
        {item.rejectReason && (
          <span className="kore-commissions__caption">{item.rejectReason}</span>
        )}
        {showRetry && (
          <span className="kore-commissions__caption">{t('commissions.payouts.rejected')}</span>
        )}
        <Link className="kore-commissions__payout-data" to={paths.plannerPayoutData}>
          {t('commissions.payouts.payoutData')}
        </Link>
      </>
    );
  }
  return null;
}

/**
 * Comissões › Repasses (Repasse RN09; Voz, Fatia 4, itens 4, 5 e 7): Pedido · Pago · Valor ·
 * Status · Comprovante, o mais novo primeiro, com as datas com o ano; nos cartões, "Pedido em
 * … · pago em …". O selo Solicitado · Em processamento · Pago · Recusado · Retido, com a
 * legenda de cada um; Ver comprovante quando o comprovante existe; o vazio "Você ainda não
 * pediu nenhum repasse.".
 */
export function PayoutsList({
  items,
  canRequest,
}: {
  items: PayoutResponse[];
  /**
   * O Pedir repasse está habilitado. Sem isso, o recusado não promete "você pode pedir de novo
   * agora" (RN07; a regra da 347(1), bloqueante do Crivo no E19): o motivo do Admin e o link
   * ficam sempre.
   */
  canRequest: boolean;
}) {
  // A lista vem do mais novo para o mais antigo: o primeiro recusado é o mais recente.
  const latestRejected = items.find((item) => item.status === 'rejected')?.id;
  const { t } = useTranslation('planner');
  const header = {
    requested: t('commissions.payouts.header.requested'),
    paid: t('commissions.payouts.header.paid'),
    amount: t('commissions.payouts.header.amount'),
    status: t('commissions.payouts.header.status'),
    receipt: t('commissions.payouts.header.receipt'),
  };

  return (
    <section className="kore-commissions__payouts" aria-labelledby="kore-commissions-payouts">
      <h2 id="kore-commissions-payouts" className="kore-commissions__title">
        {t('commissions.payouts.title')}
      </h2>
      {items.length === 0 ? (
        <p className="kore-commissions__payouts-empty">{t('commissions.payouts.empty')}</p>
      ) : (
        <DataTable
          label={t('commissions.payouts.title')}
          columns={[
            { id: 'requested', header: header.requested, size: 'sm' },
            { id: 'paid', header: header.paid, size: 'sm' },
            { id: 'amount', header: header.amount, size: 'sm', align: 'end' },
            { id: 'status', header: header.status },
            { id: 'receipt', header: header.receipt, size: 'sm' },
          ]}
        >
          {items.map((item) => {
            const requested = fullDate({ at: item.requestedAt });
            const paid = item.paidAt ? fullDate({ at: item.paidAt }) : null;
            return (
              <DataTableRow key={item.id} className={payoutRowClass(item.id)}>
                <DataTableCell
                  primary
                  cardText={
                    paid
                      ? t('commissions.payouts.card', { requested, paid })
                      : t('commissions.payouts.cardRequested', { requested })
                  }
                >
                  {requested}
                </DataTableCell>
                <DataTableCell label={header.paid}>{paid ?? '—'}</DataTableCell>
                <DataTableCell label={header.amount} align="end">
                  {formatCents({ cents: item.amountCents })}
                </DataTableCell>
                <DataTableCell label={header.status}>
                  <span className="kore-commissions__status">
                    <Badge tone={STATUS_TONES[item.status]}>
                      {t(`commissions.payouts.status.${item.status}`)}
                    </Badge>
                    <StatusCaption
                      item={item}
                      showRetry={canRequest && item.id === latestRejected}
                    />
                  </span>
                </DataTableCell>
                <DataTableCell label={header.receipt}>
                  {item.receiptUrl ? (
                    <a
                      className="kore-commissions__receipt"
                      href={item.receiptUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t('commissions.payouts.receipt')}
                    </a>
                  ) : (
                    '—'
                  )}
                </DataTableCell>
              </DataTableRow>
            );
          })}
        </DataTable>
      )}
    </section>
  );
}
