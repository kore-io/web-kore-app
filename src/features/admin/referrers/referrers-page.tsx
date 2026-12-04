import { Button, EmptyState, PageHeader, Spinner } from '@kore-io/design';
import { keepPreviousData } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useAdminReferrersReadControllerListV1 } from '../../../shared/api/generated/admin/admin';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { Pagination, paginationRange } from '../../../shared/components/pagination';
import { useAdminTitle } from '../layout/use-admin-title';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import { AreaTabs } from './area-tabs';
import { ReferrersFilters } from './referrers-filters';
import { ReferrersList } from './referrers-list';
import {
  isFiltering,
  listParams,
  readView,
  writeView,
  type ReferrersView,
} from './referrers-params';

/**
 * Cerimonialistas no Backoffice (`/admin/cerimonialistas`; Backoffice - cobrança RN08; Voz,
 * página 11; decisões 69, 266(1) e 423): os filtros e a lista com 25 por página, por nome.
 * Admin e suporte; só o Admin tem as abas Cerimonialistas | Repasses.
 */
export function AdminReferrersPage() {
  const { t } = useTranslation('admin');
  useAdminTitle(t('nav.planners'));
  const me = useMeControllerMeV1();
  const admin = me.data?.user.platformRole === 'admin';
  const [search, setSearch] = useSearchParams();
  const read = readView(search);
  // O suporte não filtra por repasse: a API recusaria (decisão 69).
  const view = { ...read, hasPayout: admin ? read.hasPayout : undefined };
  const list = useAdminReferrersReadControllerListV1(listParams(view), {
    query: { enabled: me.data !== undefined, placeholderData: keepPreviousData },
  });
  useRefetchFailureToast(list);
  const data = list.data;
  // Cada mudança parte do endereço de agora, e não do último desenho (como na Cobrança).
  const address = useRef(search);
  useEffect(() => {
    address.current = search;
  }, [search]);
  const change = (patch: Partial<ReferrersView>) => {
    address.current = writeView({ ...readView(address.current), ...patch });
    setSearch(address.current, { replace: true });
  };

  // A página que ficou além do fim (um endereço antigo) volta à última.
  const pages = data ? paginationRange({ ...data, page: view.page }).pages : 1;
  const beyond =
    data !== undefined && !list.isPlaceholderData && data.total > 0 && view.page > pages;
  useEffect(() => {
    if (beyond)
      setSearch((current) => writeView({ ...readView(current), page: pages }), { replace: true });
  }, [beyond, pages, setSearch]);

  return (
    <div className="kore-admin-referrers">
      <PageHeader
        title={t('nav.planners')}
        {...(data &&
          data.total > 0 && { description: t('referrers.count', { count: data.total }) })}
      />
      {admin && <AreaTabs current="referrers" />}
      <ReferrersFilters
        view={view}
        admin={admin}
        onChange={(patch) => change({ ...patch, page: 1 })}
      />
      {!data ? (
        list.isError ? (
          <LoadErrorNotice onRetry={() => void list.refetch()} />
        ) : (
          <div className="kore-admin-referrers__loading">
            <Spinner label={t('referrers.loading')} />
          </div>
        )
      ) : data.total === 0 ? (
        isFiltering(view) ? (
          <EmptyState
            icon={<Users />}
            title={t('referrers.noResults')}
            description={t('referrers.noResultsHint')}
            action={
              <Button
                onClick={() =>
                  change({
                    q: undefined,
                    status: undefined,
                    hasPayout: undefined,
                    city: undefined,
                    page: 1,
                  })
                }
              >
                {t('referrers.clear')}
              </Button>
            }
          />
        ) : (
          <EmptyState icon={<Users />} title={t('referrers.empty')} />
        )
      ) : (
        <div className="kore-admin-referrers__results" aria-busy={list.isPlaceholderData}>
          <ReferrersList referrers={data.items} />
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPageChange={(page) => change({ page })}
            labels={{
              navigation: t('referrers.pagination.navigation'),
              summary: (range) => t('referrers.pagination.summary', range),
              previous: t('referrers.pagination.previous'),
              next: t('referrers.pagination.next'),
            }}
          />
        </div>
      )}
    </div>
  );
}
