import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  getAdminInsightsControllerAlertsV1QueryKey,
  getAdminReferrersReadControllerDetailV1QueryKey,
  getAdminReferrersReadControllerListV1QueryKey,
} from '../../../shared/api/generated/admin/admin';

/** Depois de uma ação: o detalhe, a lista e os Alertas são relidos. */
export function useRefreshReferrer(referrerId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    for (const queryKey of [
      getAdminReferrersReadControllerDetailV1QueryKey(referrerId),
      getAdminReferrersReadControllerListV1QueryKey(),
      getAdminInsightsControllerAlertsV1QueryKey(),
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  }, [queryClient, referrerId]);
}
