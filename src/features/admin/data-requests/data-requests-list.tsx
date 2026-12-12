import { deletedAccountText } from '../../../shared/deleted-account';
import { useTranslation } from 'react-i18next';
import type { DataSubjectRequestResponse } from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { fullDay } from '../wedding/wedding-texts';
import { receivedDay, respondByDay, stateText } from './data-request-texts';

/**
 * A fila de pedidos do titular (Conta RN19): Pessoa · Recebido em · Responder até · Situação ·
 * Resposta. Na Pessoa, o nome, o e-mail e por onde o pedido entrou. Cartões até 1279.
 */
export function DataRequestsList({ requests }: { requests: DataSubjectRequestResponse[] }) {
  const { t } = useTranslation('admin');
  const header = {
    person: t('dataRequests.columns.person'),
    receivedAt: t('dataRequests.columns.receivedAt'),
    respondBy: t('dataRequests.columns.respondBy'),
    state: t('dataRequests.columns.state'),
    answer: t('dataRequests.columns.answer'),
  };
  const columns = [
    { id: 'person', header: header.person },
    { id: 'receivedAt', header: header.receivedAt, size: { minRem: 6.5, maxPx: 120 } },
    { id: 'respondBy', header: header.respondBy, size: { minRem: 7, maxPx: 128 } },
    { id: 'state', header: header.state },
    { id: 'answer', header: header.answer, size: { minRem: 8, maxPx: 192 } },
  ];
  return (
    <DataTable
      label={t('nav.dataRequests')}
      columns={columns}
      wide
      className="kore-admin-data-requests__table"
    >
      {requests.map((request) => (
        <DataTableRow key={request.id}>
          <DataTableCell primary>
            <span className="kore-admin-data-requests__person">
              <span className="kore-admin-data-requests__name">
                {request.name ?? request.email ?? deletedAccountText()}
              </span>
              {request.name !== null && request.email !== null && (
                <span className="kore-admin-data-requests__meta">{request.email}</span>
              )}
              <span className="kore-admin-data-requests__meta">
                {t(`dataRequests.origin.${request.origin}`)}
              </span>
            </span>
          </DataTableCell>
          <DataTableCell label={header.receivedAt}>{receivedDay(request)}</DataTableCell>
          <DataTableCell label={header.respondBy}>{respondByDay(request.respondBy)}</DataTableCell>
          <DataTableCell label={header.state} className="kore-admin-data-requests__wrap">
            {stateText({ request, t })}
          </DataTableCell>
          <DataTableCell label={header.answer}>
            {request.answeredAt
              ? t('dataRequests.answered', { date: fullDay(request.answeredAt) })
              : t('dataRequests.unanswered')}
          </DataTableCell>
        </DataTableRow>
      ))}
    </DataTable>
  );
}
