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
      const detail = getAdminReferrersReadControllerDetailV1QueryKey(referrerId);
      // As abas fechadas do cadastro saem do cache, como no useRefreshReferrer.
      queryClient.removeQueries({ queryKey: detail, type: 'inactive' });
      for (const queryKey of [
        getAdminPayoutsControllerListV1QueryKey(),
        detail,
        getAdminReferrersReadControllerListV1QueryKey(),
        getAdminInsightsControllerAlertsV1QueryKey(),
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
    [queryClient],
  );
}
