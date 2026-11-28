import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  getMyReferrerControllerReferrerV1QueryKey,
  getReferrerCommissionsControllerListV1QueryKey,
} from '../../../shared/api/generated/planner/planner';
import {
  getPayoutDataControllerListPixKeysV1QueryKey,
  getPayoutsControllerListV1QueryKey,
} from '../../../shared/api/generated/referral/referral';

/**
 * Relê o que os Dados para receber mudam: o painel (os dados completos), as chaves, os
 * repasses (a troca em carência) e as comissões (a autoindicação roda de novo com o CPF,
 * Comissões RN03).
 */
export function usePayoutDataRefresh() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    for (const queryKey of [
      getMyReferrerControllerReferrerV1QueryKey(),
      getPayoutDataControllerListPixKeysV1QueryKey(),
      getPayoutsControllerListV1QueryKey(),
      getReferrerCommissionsControllerListV1QueryKey(),
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  }, [queryClient]);
}
