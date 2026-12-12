import { Button, EmptyState, PageHeader, Select, Spinner } from '@kore-io/design';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { UserX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import {
  adminDataSubjectControllerListV1,
  getAdminDataSubjectControllerListV1QueryKey,
} from '../../../shared/api/generated/admin/admin';
import type { AdminDataSubjectControllerListV1State } from '../../../shared/api/generated/model';
import { FormField } from '../../../shared/components/form-field';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useAdminTitle } from '../layout/use-admin-title';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import { DataRequestsList } from './data-requests-list';

const STATES = ['cooling_off', 'waiting_hold', 'completed'] as const;

/**
 * Os pedidos do titular (`/admin/pedidos-do-titular`; Conta RN19; só o Admin): a fila das
 * exclusões de conta, do pedido mais novo ao mais antigo, com o filtro por situação no endereço
 * e a continuação pelo cursor da API.
 */
export function AdminDataRequestsPage() {
  const { t } = useTranslation('admin');
  useAdminTitle(t('nav.dataRequests'));
  const [search, setSearch] = useSearchParams();
  const state = STATES.find((item) => item === search.get('state'));
  const change = (next: AdminDataSubjectControllerListV1State | undefined) =>
    setSearch(next ? { state: next } : {}, { replace: true });
  const params = state ? { state } : {};
  const list = useInfiniteQuery({
    queryKey: getAdminDataSubjectControllerListV1QueryKey(params),
    queryFn: ({ pageParam, signal }) =>
      adminDataSubjectControllerListV1(
        { ...params, ...(pageParam && { cursor: pageParam }) },
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    // Ao filtrar, a lista de antes fica até a nova chegar.
    placeholderData: keepPreviousData,
  });
  useRefetchFailureToast(list);
  const requests = list.data?.pages.flatMap((page) => page.items);

  return (
    <div className="kore-admin-data-requests">
      <PageHeader title={t('nav.dataRequests')} description={t('dataRequests.subtitle')} />
      <div className="kore-admin-data-requests__filter">
        <FormField label={t('dataRequests.columns.state')}>
          {({ id }) => (
            <Select
              id={id}
              value={state ?? ''}
              onChange={(event) => change(STATES.find((item) => item === event.target.value))}
            >
              <option value="">{t('dataRequests.filterAll')}</option>
              <option value="cooling_off">{t('dataRequests.state.cooling_off')}</option>
              <option value="waiting_hold">{t('dataRequests.filterWaiting')}</option>
              <option value="completed">{t('dataRequests.state.completed')}</option>
            </Select>
          )}
        </FormField>
      </div>
      {!requests ? (
        list.isError ? (
          <LoadErrorNotice onRetry={() => void list.refetch()} />
        ) : (
          <div className="kore-admin-data-requests__loading">
            <Spinner label={t('dataRequests.loading')} />
          </div>
        )
      ) : requests.length === 0 ? (
        state ? (
          <EmptyState
            icon={<UserX />}
            title={t('dataRequests.noResults')}
            action={<Button onClick={() => change(undefined)}>{t('weddings.clear')}</Button>}
          />
        ) : (
          <EmptyState icon={<UserX />} title={t('dataRequests.empty')} />
        )
      ) : (
        <div className="kore-admin-data-requests__results" aria-busy={list.isPlaceholderData}>
          <DataRequestsList requests={requests} />
          {list.hasNextPage && (
            <div className="kore-admin-data-requests__more">
              <Button
                variant="secondary"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage({ cancelRefetch: false })}
              >
                {t('dataRequests.loadMore')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
