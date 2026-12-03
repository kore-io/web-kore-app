import { EmptyState } from '@kore-io/design';
import { FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AdminWeddingLogResponse } from '../../../shared/api/generated/model';
import { Pagination } from '../../../shared/components/pagination';
import { LogTable } from '../log/log-table';
import { TabState } from './tab-state';
import { useLastPage, useTabPage } from './use-tab-page';

/**
 * A aba Log do detalhe (Backoffice - acesso RN06; Voz, página 07; decisões 320(2) e 395(9)):
 * as ações do casamento, a mais nova primeiro, 50 por página, com quem agiu e o IP em hash. O
 * "Ver mais" abre o registro, com o motivo inteiro (decisão 415(7)).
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
  return (
    <div className="kore-admin-wedding__results" aria-busy={busy}>
      <LogTable label={t('wedding.tabs.log')} entries={log.items} variant="wedding" />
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
