import { useQueryClient } from '@tanstack/react-query';
import {
  getAdminInsightsControllerAlertsV1QueryKey,
  getAdminWeddingsControllerDetailV1QueryKey,
} from '../../../shared/api/generated/admin/admin';

/**
 * Relê a ficha e os alertas, que mudam com a troca do e-mail, com a conferência errada e com
 * a liberação da trava. A promessa acaba com a ficha relida.
 */
export function useRefreshAccessEmail({ weddingId }: { weddingId: string }) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: getAdminInsightsControllerAlertsV1QueryKey() });
    return queryClient.invalidateQueries({
      queryKey: getAdminWeddingsControllerDetailV1QueryKey(weddingId),
    });
  };
}
