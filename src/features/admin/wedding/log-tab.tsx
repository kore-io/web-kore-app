import { EmptyState } from '@kore-io/design';
import { FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AdminWeddingLogResponse } from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { Pagination } from '../../../shared/components/pagination';
import { LogAction } from '../log/log-action';
import { logActor } from '../log/log-actor';
import { TabState } from './tab-state';
import { useLastPage, useTabPage } from './use-tab-page';
import { fullDay, hourOf, NO_DATA } from './wedding-texts';

/**
 * A aba Log do detalhe (Backoffice - acesso RN06; Voz, página 07; decisões 320(2) e 395(9)):
 * as ações do casamento, a mais nova primeiro, 50 por página, com quem agiu e o IP em hash.
 */
export function LogTab({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation('admin');
  const [page, setPage] = useTabPage();
  return (
    <TabState weddingId={weddingId} tab="log" page={page} loading={t('log.loading')}>
      {(log, busy) => <Entries log={log} busy={busy} page={page} setPage={setPage} />}
    </TabState>
  );
}

function Entries({
  log,
  busy,
  page,
  setPage,
}: {
  log: AdminWeddingLogResponse;
  busy: boolean;
  page: number;
  setPage: (page: number) => void;
}) {
  const { t } = useTranslation('admin');
  useLastPage({ data: log, page, setPage, busy });
  if (log.total === 0) return <EmptyState icon={<FileText />} title={t('log.empty')} />;
  const header = {
    when: t('log.columns.when'),
    who: t('log.columns.who'),
    action: t('log.columns.action'),
    detail: t('log.columns.detail'),
    ip: t('log.columns.ip'),
  };
  const columns = [
    { id: 'when', header: header.when, size: { minRem: 9, maxPx: 168 } },
    { id: 'who', header: header.who },
    { id: 'action', header: header.action },
    { id: 'detail', header: header.detail },
    { id: 'ip', header: header.ip, size: { minRem: 6, maxPx: 112 } },
  ];
  return (
    <div className="kore-admin-wedding__results" aria-busy={busy}>
      <DataTable label={t('wedding.tabs.log')} columns={columns} wide>
        {log.items.map((entry) => {
          const who = logActor({ actor: entry.actor, actorKind: entry.actorKind, t });
          const reason = reasonOf(entry.data);
          return (
            <DataTableRow key={entry.id}>
              <DataTableCell label={header.when}>
                {t('log.when', { date: fullDay(entry.createdAt), time: hourOf(entry.createdAt) })}
              </DataTableCell>
              <DataTableCell label={header.who}>
                <span className="kore-admin-log__who">
                  <span>{who.name ?? NO_DATA}</span>
                  {who.role && <span className="kore-admin-log__role">{who.role}</span>}
                </span>
              </DataTableCell>
              <DataTableCell primary>
                <LogAction action={entry.action} />
              </DataTableCell>
              <DataTableCell label={header.detail}>
                {reason && (
                  <span className="kore-admin-log__detail" title={reason}>
                    {reason}
                  </span>
                )}
              </DataTableCell>
              <DataTableCell label={header.ip}>
                {entry.ipHashShort && `#${entry.ipHashShort}`}
              </DataTableCell>
            </DataTableRow>
          );
        })}
      </DataTable>
      {log.total > log.pageSize && (
        <Pagination
          page={log.page}
          pageSize={log.pageSize}
          total={log.total}
          onPageChange={setPage}
          labels={{
            navigation: t('log.pagination'),
            summary: (range) => t('weddings.pagination.summary', range),
            previous: t('weddings.pagination.previous'),
            next: t('weddings.pagination.next'),
          }}
        />
      )}
    </div>
  );
}

/** O motivo escrito na ação; o resto dos dados fica para a linha expandida do E29. */
function reasonOf(data: unknown): string | null {
  const reason = (data as { reason?: unknown } | null)?.reason;
  return typeof reason === 'string' && reason !== '' ? reason : null;
}
