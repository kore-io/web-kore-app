import { deletedAccountText } from '../../../shared/deleted-account';
import { Button, EmptyState, PageHeader, Spinner } from '@kore-io/design';
import { keepPreviousData } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLocation, useSearchParams } from 'react-router';
import { useAdminInsightsControllerLogsV1 } from '../../../shared/api/generated/admin/admin';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { Pagination } from '../../../shared/components/pagination';
import { useAdminTitle } from '../layout/use-admin-title';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import { useLastPage } from '../wedding/use-tab-page';
import { LogFilters, type LogNames } from './log-filters';
import {
  isFilteringLog,
  isPeriodInverted,
  logPeriod,
  readLogView,
  writeLogView,
  type LogView,
} from './log-params';
import { LogTable } from './log-table';

/**
 * O Log da aplicação (`/admin/log`; Backoffice - acesso RN11; Voz, páginas 17 e 18; decisão
 * 415): os filtros e os registros, 50 por página, do mais novo ao mais antigo. Admin e
 * suporte; o que é de dinheiro a API não manda ao suporte.
 */
export function AdminLogPage() {
  const { t } = useTranslation('admin');
  useAdminTitle(t('nav.log'));
  const me = useMeControllerMeV1();
  const role = me.data?.user.platformRole === 'admin' ? 'admin' : 'support';
  const [search, setSearch] = useSearchParams();
  const view = readLogView(search);
  const inverted = isPeriodInverted(view);
  const log = useAdminInsightsControllerLogsV1(
    {
      page: view.page,
      ...(view.action && { action: view.action }),
      ...(view.userId && { userId: view.userId }),
      ...(view.system && { actorKind: 'system' as const }),
      ...(view.weddingId && { weddingId: view.weddingId }),
      ...logPeriod(view),
    },
    // Ao filtrar ou trocar de página, a lista de antes fica até a nova chegar.
    { query: { placeholderData: keepPreviousData, enabled: !inverted } },
  );
  useRefetchFailureToast(log);
  const data = log.data;

  // Os nomes escolhidos vão no estado da navegação, que o navegador guarda ao recarregar e ao
  // voltar. Num endereço aberto de fora, vêm das linhas da lista.
  const location = useLocation();
  const kept = (location.state ?? {}) as LogNames;
  const row = (match: (item: NonNullable<typeof data>['items'][number]) => boolean) =>
    data?.items.find(match);
  const userRow = view.userId ? row((item) => item.actorUserId === view.userId) : undefined;
  const weddingRow = view.weddingId ? row((item) => item.weddingId === view.weddingId) : undefined;
  const names: LogNames = {
    user: !view.userId
      ? undefined
      : kept.user?.id === view.userId
        ? kept.user
        : userRow?.actor?.accountDeleted
          ? { id: view.userId, name: deletedAccountText() }
          : userRow?.actor?.name
            ? { id: view.userId, name: userRow.actor.name }
            : undefined,
    wedding: !view.weddingId
      ? undefined
      : kept.wedding?.id === view.weddingId
        ? kept.wedding
        : weddingRow?.coupleNames
          ? { id: view.weddingId, name: weddingRow.coupleNames }
          : undefined,
  };
  const change = (next: LogView, chosen: LogNames = names) =>
    setSearch(writeLogView(next), {
      replace: true,
      state: {
        ...(chosen.user && chosen.user.id === next.userId && { user: chosen.user }),
        ...(chosen.wedding && chosen.wedding.id === next.weddingId && { wedding: chosen.wedding }),
      },
    });

  useLastPage({
    data: data ?? { total: 0, pageSize: 1 },
    page: view.page,
    setPage: (page) => change({ ...view, page }),
    busy: inverted || !data || log.isPlaceholderData,
  });

  // Um filtro do endereço que nenhuma linha nomeia continua à vista no campo, para se saber
  // que ele vale e poder limpá-lo (426(2)). Não vai ao estado da navegação.
  const answered = Boolean(data) && !log.isPlaceholderData;
  const unnamed = (id: string | undefined, found: boolean, name: string) =>
    id && answered && !found ? { id, name } : undefined;
  const shownNames: LogNames = {
    user: names.user ?? unnamed(view.userId, Boolean(userRow), t('log.filters.userNotFound')),
    wedding:
      names.wedding ??
      unnamed(view.weddingId, Boolean(weddingRow), t('log.filters.weddingNotFound')) ??
      // As linhas dele existem, sem o nome: o casamento foi apagado.
      (weddingRow && view.weddingId ? { id: view.weddingId, name: t('log.purged') } : undefined),
  };

  return (
    <div className="kore-admin-log">
      <PageHeader title={t('nav.log')} description={t('log.subtitle')} />
      <LogFilters
        role={role}
        view={view}
        names={shownNames}
        onChange={(patch, chosen) =>
          change({ ...view, ...patch, page: 1 }, { ...names, ...chosen })
        }
      />
      {inverted ? null : !data ? (
        log.isError ? (
          <LoadErrorNotice onRetry={() => void log.refetch()} />
        ) : (
          <div className="kore-admin-log__loading">
            <Spinner label={t('log.loading')} />
          </div>
        )
      ) : data.total === 0 ? (
        isFilteringLog(view) ? (
          <EmptyState
            icon={<FileText />}
            title={t('log.noEntries')}
            description={t('log.noEntriesHint')}
            action={<Button onClick={() => change({ page: 1 }, {})}>{t('weddings.clear')}</Button>}
          />
        ) : (
          <EmptyState icon={<FileText />} title={t('log.noEntries')} />
        )
      ) : (
        <div className="kore-admin-log__results" aria-busy={log.isPlaceholderData}>
          <LogTable label={t('nav.log')} entries={data.items} variant="application" />
          {data.total > data.pageSize && (
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPageChange={(page) => change({ ...view, page })}
              labels={{
                navigation: t('log.pagination'),
                summary: (range) => t('weddings.pagination.summary', range),
                previous: t('weddings.pagination.previous'),
                next: t('weddings.pagination.next'),
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
