import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  getAdminInsightsControllerAlertsV1QueryKey,
  getAdminReferrersReadControllerDetailV1QueryKey,
  getAdminReferrersReadControllerListV1QueryKey,
} from '../../../shared/api/generated/admin/admin';

/**
 * Depois de uma ação: o detalhe, a lista e os Alertas são relidos. Quem quer fechar só com a
 * ficha relida espera o que ele devolve.
 */
export function useRefreshReferrer(referrerId: string) {
  const queryClient = useQueryClient();
  return useCallback((): unknown => {
    const detail = getAdminReferrersReadControllerDetailV1QueryKey(referrerId);
    // As abas fechadas saem do cache: o cabeçalho delas é o de antes da ação.
    queryClient.removeQueries({ queryKey: detail, type: 'inactive' });
    for (const queryKey of [
      getAdminReferrersReadControllerListV1QueryKey(),
      getAdminInsightsControllerAlertsV1QueryKey(),
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
    return queryClient.invalidateQueries({ queryKey: detail });
  }, [queryClient, referrerId]);
}
