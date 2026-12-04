import { Button, EmptyState, PageHeader, Spinner } from '@kore-io/design';
import { keepPreviousData } from '@tanstack/react-query';
import { Download, Receipt } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useSearchParams } from 'react-router';
import { useAdminPaymentsControllerListV1 } from '../../../shared/api/generated/admin/admin';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { Pagination } from '../../../shared/components/pagination';
import { useAdminTitle } from '../layout/use-admin-title';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import { useLastPage } from '../wedding/use-tab-page';
import { ExportDialog } from './export-dialog';
import { PaymentsFilters } from './payments-filters';
import { PaymentsList } from './payments-list';
import {
  currentMonth,
  isFilteringPayments,
  monthName,
  paymentsQuery,
  readPaymentsView,
  writePaymentsView,
  type PaymentsView,
} from './payments-params';

/**
 * A Cobrança (`/admin/cobranca`; Cobrança RN01, RN03 e RN07; Voz, páginas 15 e 16; decisão
 * 419): os pagamentos do mês, os filtros, 50 por página, e Exportar CSV. Só o Admin. O
 * detalhe abre por cima, no endereço próprio.
 */
export function AdminPaymentsPage() {
  const { t } = useTranslation('admin');
  useAdminTitle(t('nav.billing'));
  // O mês corrente é o de quando a tela abriu.
  const [now] = useState(() => new Date());
  const [search, setSearch] = useSearchParams();
  const view = readPaymentsView({ search, now });
  const payments = useAdminPaymentsControllerListV1(paymentsQuery(view), {
    // Ao filtrar ou trocar de página, a lista de antes fica até a nova chegar.
    query: { placeholderData: keepPreviousData },
  });
  useRefetchFailureToast(payments);
  const data = payments.data;
  // Cada mudança parte do endereço de agora, e não do último desenho: o `setSearch` com função
  // também parte do desenho.
  const address = useRef(search);
  useEffect(() => {
    address.current = search;
  }, [search]);
  const change = (patch: Partial<PaymentsView>) => {
    const current = readPaymentsView({ search: address.current, now });
    address.current = writePaymentsView({ view: { ...current, ...patch }, now });
    setSearch(address.current, { replace: true });
  };

  useLastPage({
    data: data ?? { total: 0, pageSize: 1 },
    page: view.page,
    setPage: (page) => change({ page }),
    busy: !data || payments.isPlaceholderData,
  });

  const [exporting, setExporting] = useState(false);
  const exportButton = useRef<HTMLButtonElement>(null);
  const month = monthName(view.month);

  return (
    <div className="kore-admin-billing">
      <PageHeader
        title={t('nav.billing')}
        {...(data &&
          !payments.isPlaceholderData && {
            description: t('billing.count', { count: data.total, month }),
          })}
        actions={
          <Button
            ref={exportButton}
            variant="secondary"
            className="kore-admin-billing__export"
            onClick={() => setExporting(true)}
          >
            <Download aria-hidden="true" />
            {t('billing.export.title')}
          </Button>
        }
      />
      <PaymentsFilters view={view} now={now} onChange={(patch) => change({ ...patch, page: 1 })} />
      {!data ? (
        payments.isError ? (
          <LoadErrorNotice onRetry={() => void payments.refetch()} />
        ) : (
          <div className="kore-admin-billing__loading">
            <Spinner label={t('billing.loading')} />
          </div>
        )
      ) : data.total === 0 ? (
        isFilteringPayments(view) ? (
          <EmptyState
            icon={<Receipt />}
            title={t('billing.noResults')}
            description={t('billing.noResultsHint')}
            action={
              <Button
                onClick={() =>
                  change({
                    status: undefined,
                    kind: undefined,
                    method: undefined,
                    month: currentMonth(now),
                    page: 1,
                  })
                }
              >
                {t('weddings.clear')}
              </Button>
            }
          />
        ) : (
          <EmptyState icon={<Receipt />} title={t('billing.empty', { month })} />
        )
      ) : (
        <div className="kore-admin-billing__results" aria-busy={payments.isPlaceholderData}>
          <PaymentsList payments={data.items} now={now} />
          {data.total > data.pageSize && (
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPageChange={(page) => change({ page })}
              labels={{
                navigation: t('billing.pagination'),
                summary: (range) => t('weddings.pagination.summary', range),
                previous: t('weddings.pagination.previous'),
                next: t('weddings.pagination.next'),
              }}
            />
          )}
        </div>
      )}
      {exporting && (
        <ExportDialog
          initialMonth={view.month}
          now={now}
          onClose={() => setExporting(false)}
          returnFocusRef={exportButton}
        />
      )}
      <Outlet />
    </div>
  );
}
