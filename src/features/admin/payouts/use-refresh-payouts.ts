import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  getAdminInsightsControllerAlertsV1QueryKey,
  getAdminPayoutsControllerListV1QueryKey,
  getAdminReferrersReadControllerDetailV1QueryKey,
  getAdminReferrersReadControllerListV1QueryKey,
} from '../../../shared/api/generated/admin/admin';

/** Depois de mexer num repasse: a fila, quem indica (lista e detalhe) e os Alertas. */
export function useRefreshPayouts() {
  const queryClient = useQueryClient();
  return useCallback(
    (referrerId: string) => {
      for (const queryKey of [
        getAdminPayoutsControllerListV1QueryKey(),
        getAdminReferrersReadControllerDetailV1QueryKey(referrerId),
        getAdminReferrersReadControllerListV1QueryKey(),
        getAdminInsightsControllerAlertsV1QueryKey(),
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
    [queryClient],
  );
}
