import { Button, EmptyState, PageHeader, Spinner } from '@kore-io/design';
import { keepPreviousData } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useSearchParams } from 'react-router';
import { useAdminWeddingsControllerListV1 } from '../../../shared/api/generated/admin/admin';
import type { AdminWeddingRowResponse } from '../../../shared/api/generated/model';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { Pagination, paginationRange } from '../../../shared/components/pagination';
import { useAdminTitle } from '../layout/use-admin-title';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import type { ChosenReferrer } from './referrer-filter';
import { ViewAsDialog } from '../wedding/view-as-dialog';
import { WeddingBlockDialog } from './wedding-block-dialog';
import { WeddingsFilters } from './weddings-filters';
import { WeddingsList } from './weddings-list';
import { isFiltering, listParams, readView, writeView, type WeddingsView } from './weddings-params';

/**
 * Casamentos no Backoffice (`/admin/casamentos`; Backoffice - acesso RN05; Voz, página 05;
 * decisões 251, 258 e 388): os filtros, a lista com 25 por página, do mais novo ao mais
 * antigo, e o Bloquear e Desbloquear. Admin e suporte.
 */
export function AdminWeddingsPage() {
  const { t } = useTranslation('admin');
  useAdminTitle(t('nav.weddings'));
  const [search, setSearch] = useSearchParams();
  const view = readView(search);
  // Ao filtrar ou trocar de página, a lista de antes fica até a nova chegar.
  const list = useAdminWeddingsControllerListV1(listParams(view), {
    query: { placeholderData: keepPreviousData },
  });
  useRefetchFailureToast(list);
  const data = list.data;
  const [target, setTarget] = useState<{
    action: 'block' | 'view';
    wedding: AdminWeddingRowResponse;
    trigger: { current: HTMLElement | null };
  } | null>(null);

  // O nome do indicador escolhido vai no estado da navegação, que o navegador guarda ao
  // recarregar e ao voltar. Num endereço aberto de fora, vem das linhas da lista.
  const location = useLocation();
  const kept = (location.state as { referrer?: ChosenReferrer } | null)?.referrer;
  const fromRows = data?.items.find((item) => item.referrer?.id === view.referrerId)?.referrer;
  const referrer = !view.referrerId
    ? undefined
    : kept?.id === view.referrerId
      ? kept
      : fromRows
        ? { id: fromRows.id, name: fromRows.name }
        : undefined;
  const change = (next: WeddingsView, chosen = referrer) =>
    setSearch(writeView(next), {
      replace: true,
      state: chosen && chosen.id === next.referrerId ? { referrer: chosen } : null,
    });

  // A página que ficou vazia (um bloqueio tirou o último dela, ou um endereço antigo) volta
  // à última.
  const pages = data ? paginationRange({ ...data, page: view.page }).pages : 1;
  const beyond =
    data !== undefined && !list.isPlaceholderData && data.total > 0 && view.page > pages;
  useEffect(() => {
    if (beyond)
      setSearch((current) => writeView({ ...readView(current), page: pages }), {
        replace: true,
        state: location.state as unknown,
      });
  }, [beyond, pages, setSearch, location.state]);

  return (
    <div className="kore-admin-weddings">
      <PageHeader
        title={t('nav.weddings')}
        {...(data && data.total > 0 && { description: t('weddings.count', { count: data.total }) })}
      />
      <WeddingsFilters
        view={view}
        referrer={referrer}
        onChange={(patch, chosen) => change({ ...view, ...patch, page: 1 }, chosen)}
      />
      {!data ? (
        list.isError ? (
          <LoadErrorNotice onRetry={() => void list.refetch()} />
        ) : (
          <div className="kore-admin-weddings__loading">
            <Spinner label={t('weddings.loading')} />
          </div>
        )
      ) : data.total === 0 ? (
        isFiltering(view) ? (
          <EmptyState
            icon={<Heart />}
            title={t('weddings.noResults')}
            action={<Button onClick={() => change({ page: 1 })}>{t('weddings.clear')}</Button>}
          />
        ) : (
          <EmptyState icon={<Heart />} title={t('weddings.empty')} />
        )
      ) : (
        <div className="kore-admin-weddings__results" aria-busy={list.isPlaceholderData}>
          <WeddingsList
            weddings={data.items}
            onViewAs={({ wedding, trigger }) =>
              setTarget({ action: 'view', wedding, trigger: { current: trigger } })
            }
            onToggleBlock={({ wedding, trigger }) =>
              setTarget({ action: 'block', wedding, trigger: { current: trigger } })
            }
          />
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPageChange={(page) => change({ ...view, page })}
            labels={{
              navigation: t('weddings.pagination.navigation'),
              summary: (range) => t('weddings.pagination.summary', range),
              previous: t('weddings.pagination.previous'),
              next: t('weddings.pagination.next'),
            }}
          />
        </div>
      )}
      {target?.action === 'block' && (
        <WeddingBlockDialog
          wedding={target.wedding}
          returnFocusRef={target.trigger}
          onClose={() => setTarget(null)}
        />
      )}
      {target?.action === 'view' && (
        <ViewAsDialog
          weddingId={target.wedding.id}
          couple={target.wedding.coupleNames.replace(' & ', ' e ')}
          returnFocusRef={target.trigger}
          onClose={() => setTarget(null)}
        />
      )}
    </div>
  );
}
