import { Spinner } from '@kore-io/design';
import { keepPreviousData } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useAdminWeddingsControllerDetailV1 } from '../../../shared/api/generated/admin/admin';
import type { AdminWeddingDetailResponse } from '../../../shared/api/generated/model';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';

type TabName = 'numbers' | 'guests' | 'billing' | 'log';

/**
 * Uma aba do detalhe, lida pelo `?tab=` da API só quando aberta: o carregamento, a falha com
 * Tentar de novo e a releitura que falha no Toast. Ao trocar de página, a de antes fica até a
 * nova chegar.
 */
export function TabState<Name extends TabName>({
  weddingId,
  tab,
  page,
  loading,
  children,
}: {
  weddingId: string;
  tab: Name;
  page?: number;
  /** O que o leitor de tela ouve enquanto carrega. */
  loading: string;
  children: (data: NonNullable<AdminWeddingDetailResponse[Name]>, busy: boolean) => ReactNode;
}) {
  const query = useAdminWeddingsControllerDetailV1(
    weddingId,
    { tab, ...(page !== undefined && { page }) },
    { query: { placeholderData: keepPreviousData } },
  );
  useRefetchFailureToast(query);
  const data = query.data?.[tab];
  if (data) return children(data, query.isPlaceholderData);
  if (query.isError) return <LoadErrorNotice onRetry={() => void query.refetch()} />;
  return (
    <div className="kore-admin-wedding__loading">
      <Spinner label={loading} />
    </div>
  );
}
