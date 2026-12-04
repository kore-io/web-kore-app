import { Spinner } from '@kore-io/design';
import { keepPreviousData } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdminReferrersReadControllerDetailV1 } from '../../../shared/api/generated/admin/admin';
import type { AdminReferrerDetailResponse } from '../../../shared/api/generated/model';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { Pagination } from '../../../shared/components/pagination';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import { useLastPage, useTabPage } from '../wedding/use-tab-page';

type TabName = 'weddings' | 'commissions' | 'payouts';

/**
 * Uma aba do detalhe, lida pelo `?tab=` da API: o carregamento, a falha com Tentar de novo e a
 * paginação, com a página no endereço. Ao trocar de página, a de antes fica até a nova chegar.
 */
export function TabContent<Data extends { total: number; page: number; pageSize: number }>({
  referrerId,
  tab,
  pick,
  loading,
  pagination,
  children,
}: {
  referrerId: string;
  tab: TabName;
  pick: (detail: AdminReferrerDetailResponse) => Data | undefined;
  /** O que o leitor de tela ouve enquanto carrega, e o nome da paginação. */
  loading: string;
  pagination: string;
  children: (data: Data, detail: AdminReferrerDetailResponse) => ReactNode;
}) {
  const { t } = useTranslation('admin');
  const [page, setPage] = useTabPage();
  const query = useAdminReferrersReadControllerDetailV1(
    referrerId,
    { tab, ...(page > 1 && { page }) },
    { query: { placeholderData: keepPreviousData } },
  );
  useRefetchFailureToast(query);
  const detail = query.data;
  const data = detail && pick(detail);
  useLastPage({
    data: data ?? { total: 0, pageSize: 1 },
    page,
    setPage,
    busy: !data || query.isPlaceholderData,
  });
  if (!detail || !data) {
    if (query.isError) return <LoadErrorNotice onRetry={() => void query.refetch()} />;
    return (
      <div className="kore-admin-referrer__loading">
        <Spinner label={loading} />
      </div>
    );
  }
  return (
    <div className="kore-admin-referrer__results" aria-busy={query.isPlaceholderData}>
      {children(data, detail)}
      {data.total > data.pageSize && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          onPageChange={setPage}
          labels={{
            navigation: pagination,
            summary: (range) => t('weddings.pagination.summary', range),
            previous: t('weddings.pagination.previous'),
            next: t('weddings.pagination.next'),
          }}
        />
      )}
    </div>
  );
}
