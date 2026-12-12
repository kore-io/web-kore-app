import { EmptyState } from '@kore-io/design';
import { Banknote } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  AdminReferrerDetailResponse,
  AdminReferrerPixKeyResponse,
  AdminReferrerPayoutResponse,
} from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { ValueList, ValueRow } from '../../../shared/components/value-list';
import { formatCents } from '../../../shared/money';
import { ClosingBadge } from '../payouts/closing-badge';
import { PayoutOutcome } from '../payouts/payout-outcome';
import { PayoutStatusBadge } from '../payouts/payout-status';
import { fullDay, NO_DATA } from '../wedding/wedding-texts';
import { TabContent } from './tab-content';

/**
 * A aba Repasses do detalhe, só leitura e só do Admin (Backoffice - cobrança RN09; Voz, página
 * 11; decisão 424): a Chave Pix mascarada com o Histórico de trocas, e os repasses.
 */
export function PayoutsTab() {
  const { t } = useTranslation('admin');
  return (
    <TabContent
      pick={(detail) => detail.payouts}
      loading={t('payoutQueue.loading')}
      pagination={t('payoutQueue.pagination')}
    >
      {(payouts, detail) => (
        <>
          {/* Quantos são, só para o leitor de tela (424(17)). */}
          <p role="status" className="kore-admin-payouts__sr-only">
            {payouts.total > 0 ? t('payoutQueue.count', { count: payouts.total }) : ''}
          </p>
          {payouts.total === 0 ? (
            <EmptyState icon={<Banknote />} title={t('referrer.payouts.empty')} titleAs="h2" />
          ) : (
            <Payouts payouts={payouts.items} />
          )}
          <PixKey detail={detail} />
        </>
      )}
    </TabContent>
  );
}

/** A chave que vale hoje e as trocas, com os textos do Histórico de quem indica. */
function PixKey({ detail }: { detail: AdminReferrerDetailResponse }) {
  const { t } = useTranslation('admin');
  const { t: tPlanner } = useTranslation('planner');
  const history = detail.pixKeyHistory ?? [];
  const text = (key: AdminReferrerPixKeyResponse) =>
    `${key.pixKeyMasked} (${tPlanner(`payoutData.pixKey.typesInline.${key.pixKeyType}`)})`;
  const current = history.find((key) => key.replacedAt === null);
  const header = {
    date: tPlanner('payoutData.history.date'),
    old: tPlanner('payoutData.history.old'),
    new: tPlanner('payoutData.history.new'),
    status: tPlanner('payoutData.history.status'),
  };
  return (
    <>
      <div className="kore-admin-referrer__pix">
        <ValueList className="kore-admin-referrer__balances">
          <ValueRow
            label={t('referrer.payouts.pixKey')}
            value={current ? text(current) : (detail.referrer.pixKeyMasked ?? NO_DATA)}
          />
        </ValueList>
        <p className="kore-admin-referrer__meta">{t('referrer.payouts.pixKeyHint')}</p>
      </div>
      {history.length > 0 && (
        <>
          <h2 className="kore-admin-referrer__heading">{t('referrer.payouts.history')}</h2>
          <DataTable
            label={t('referrer.payouts.history')}
            columns={[
              { id: 'date', header: header.date, size: { minRem: 6, maxPx: 120 } },
              { id: 'old', header: header.old },
              { id: 'new', header: header.new },
              { id: 'status', header: header.status, size: { minRem: 8, maxPx: 160 } },
            ]}
          >
            {history.map((key, index) => {
              // A lista vem da mais nova para a mais antiga: a seguinte é a que ela trocou.
              const old = history[index + 1];
              return (
                <DataTableRow key={`${key.pixKeyMasked}-${key.activeFrom ?? index}`}>
                  <DataTableCell primary>
                    {key.activeFrom ? fullDay(key.activeFrom) : NO_DATA}
                  </DataTableCell>
                  <DataTableCell label={header.old} className="kore-admin-referrer__wrap">
                    {old ? text(old) : NO_DATA}
                  </DataTableCell>
                  <DataTableCell label={header.new} className="kore-admin-referrer__wrap">
                    {text(key)}
                  </DataTableCell>
                  <DataTableCell label={header.status}>
                    {tPlanner(
                      key.replacedAt === null
                        ? 'payoutData.pixKey.status.active'
                        : 'payoutData.pixKey.status.replaced',
                    )}
                  </DataTableCell>
                </DataTableRow>
              );
            })}
          </DataTable>
        </>
      )}
    </>
  );
}

function Payouts({ payouts }: { payouts: AdminReferrerPayoutResponse[] }) {
  const { t } = useTranslation('admin');
  const header = {
    amount: t('payoutQueue.columns.amount'),
    requestedAt: t('payoutQueue.columns.requestedAt'),
    closedAt: t('payoutQueue.columns.closedAt'),
    status: t('payoutQueue.columns.status'),
    outcome: t('payoutQueue.columns.outcome'),
  };
  const columns = [
    { id: 'amount', header: header.amount },
    { id: 'requestedAt', header: header.requestedAt, size: { minRem: 6, maxPx: 120 } },
    { id: 'closedAt', header: header.closedAt, size: { minRem: 7, maxPx: 160 } },
    { id: 'status', header: header.status, size: { minRem: 9.5, maxPx: 200 } },
    { id: 'outcome', header: header.outcome },
  ];
  return (
    <DataTable label={t('referrer.tabs.payouts')} columns={columns}>
      {payouts.map((payout) => {
        const closed = payout.paidAt ?? payout.rejectedAt;
        return (
          <DataTableRow key={payout.id}>
            <DataTableCell primary>
              {formatCents({ cents: payout.amountCents })}
              {payout.closing && <ClosingBadge />}
            </DataTableCell>
            <DataTableCell label={header.requestedAt}>{fullDay(payout.requestedAt)}</DataTableCell>
            <DataTableCell label={header.closedAt}>
              {closed ? fullDay(closed) : NO_DATA}
            </DataTableCell>
            <DataTableCell label={header.status}>
              <PayoutStatusBadge status={payout.status} />
            </DataTableCell>
            <DataTableCell label={header.outcome} className="kore-admin-referrer__wrap">
              <PayoutOutcome payout={payout} />
            </DataTableCell>
          </DataTableRow>
        );
      })}
    </DataTable>
  );
}
