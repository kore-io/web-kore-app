import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  getAdminInsightsControllerAlertsV1QueryKey,
  getAdminPaymentsControllerDetailV1QueryKey,
  getAdminPaymentsControllerListV1QueryKey,
  getAdminWeddingsControllerDetailV1QueryKey,
} from '../../../shared/api/generated/admin/admin';

/** Depois de mexer em dinheiro: o pagamento, a lista, o casamento e os Alertas são relidos. */
export function useRefreshBilling() {
  const queryClient = useQueryClient();
  return useCallback(
    ({ paymentId, weddingId }: { paymentId?: string; weddingId: string }) =>
      Promise.all(
        [
          ...(paymentId ? [getAdminPaymentsControllerDetailV1QueryKey(paymentId)] : []),
          getAdminPaymentsControllerListV1QueryKey(),
          getAdminWeddingsControllerDetailV1QueryKey(weddingId),
          getAdminInsightsControllerAlertsV1QueryKey(),
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
    [queryClient],
  );
}
