import { Badge, Button, PageHeader, Spinner, type BadgeTone } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import type { PixKeyResponse } from '../../../shared/api/generated/model';
import { usePayoutDataControllerListPixKeysV1 } from '../../../shared/api/generated/referral/referral';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { DEFAULT_TIMEZONE, dayAndTimeIn } from '../../../shared/date-texts';
import { shortDayTime } from './payout-data-page';

const STATUS_TONES: Record<PixKeyResponse['status'], BadgeTone> = {
  active: 'success',
  pending_activation: 'warning',
  pending_confirmation: 'warning',
  replaced: 'neutral',
  canceled: 'neutral',
};

/**
 * A chave que valia quando esta foi pedida: a ativa ou a substituída mais recente antes dela
 * (a lista vem da mais nova para a mais antiga). A primeira chave não tem antiga.
 */
function previousKey({
  items,
  index,
}: {
  items: PixKeyResponse[];
  index: number;
}): PixKeyResponse | undefined {
  return items
    .slice(index + 1)
    .find((item) => item.status === 'active' || item.status === 'replaced');
}

/**
 * O pedido que esperava o link e venceu não entra: ele não virou troca, e a situação dele não
 * tem nome (sugestão do Crivo no E18). O cartão já oferece pedir de novo.
 */
function shownItems({ items, now }: { items: PixKeyResponse[]; now: Date }): PixKeyResponse[] {
  return items.filter(
    (item) =>
      item.status !== 'pending_confirmation' ||
      item.confirmExpiresAt === null ||
      new Date(item.confirmExpiresAt) > now,
  );
}

/**
 * Histórico de trocas (`/cerimonialista/dados-para-receber/historico`; Repasse RN03; Penpot
 * 15; Voz): Data · Chave antiga · Chave nova · Situação, com a chave e o tipo entre parênteses
 * ("jul***@pradoassessoria.com.br (e-mail)"), e Voltar. A situação é Ativa, Substituída ou
 * Cancelada; a troca em carência mostra "Vale a partir de 28/09 às 14h" e a que espera o link,
 * "Aguardando confirmação".
 */
export function PixKeyHistoryPage() {
  const { t } = useTranslation('planner');
  const navigate = useNavigate();
  const pixKeys = usePayoutDataControllerListPixKeysV1();
  const header = {
    date: t('payoutData.history.date'),
    old: t('payoutData.history.old'),
    new: t('payoutData.history.new'),
    status: t('payoutData.history.status'),
  };
  const keyText = (item: PixKeyResponse) =>
    `${item.keyMasked} (${t(`payoutData.pixKey.typesInline.${item.keyType}`)})`;

  return (
    <div className="kore-payout-data">
      <PageHeader title={t('payoutData.history.title')} />
      {pixKeys.isError ? (
        <LoadErrorNotice onRetry={() => void pixKeys.refetch()} />
      ) : !pixKeys.data ? (
        <div className="kore-payout-data__loading">
          <Spinner label={t('payoutData.loading')} />
        </div>
      ) : (
        <DataTable
          label={t('payoutData.history.title')}
          columns={[
            { id: 'date', header: header.date, size: 'xs' },
            { id: 'old', header: header.old },
            { id: 'new', header: header.new },
            { id: 'status', header: header.status, size: 'lg' },
          ]}
        >
          {shownItems({ items: pixKeys.data.items, now: new Date() }).map((item, index, items) => {
            const old = previousKey({ items, index });
            return (
              <DataTableRow key={item.id}>
                <DataTableCell primary>
                  {dayAndTimeIn({ at: item.createdAt, timezone: DEFAULT_TIMEZONE }).date}
                </DataTableCell>
                <DataTableCell label={header.old}>{old ? keyText(old) : '—'}</DataTableCell>
                <DataTableCell label={header.new}>{keyText(item)}</DataTableCell>
                <DataTableCell label={header.status}>
                  <Badge tone={STATUS_TONES[item.status]}>
                    {item.status === 'pending_activation'
                      ? t('payoutData.pixKey.status.activeFrom', {
                          date: shortDayTime({ at: item.activeFrom ?? item.createdAt }),
                        })
                      : t(`payoutData.pixKey.status.${item.status}`)}
                  </Badge>
                </DataTableCell>
              </DataTableRow>
            );
          })}
        </DataTable>
      )}
      <Button
        variant="secondary"
        className="kore-payout-data__back"
        onClick={() => void navigate(paths.plannerPayoutData)}
      >
        {t('payoutData.back')}
      </Button>
    </div>
  );
}
