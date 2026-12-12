import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getMeControllerMeV1QueryKey,
  useMeDataExportControllerRequestV1,
} from '../../../shared/api/generated/me/me';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { useOneRequest } from '../../../shared/hooks/use-one-request';
import { useRequestReauth } from '../../access/hooks/use-request-reauth';

export type DataExportFailure =
  { kind: 'tooMany' } | { kind: 'recentAccessChange'; availableAt: string } | { kind: 'generic' };

/**
 * O pedido do arquivo (Conta RN21): com login velho (`403 REAUTH_REQUIRED`), leva ao Entrar e
 * volta sem repetir o pedido. No sucesso, `sentTo` é o e-mail mascarado que recebeu o link.
 */
export function useRequestDataExport() {
  const { t } = useTranslation('account');
  const queryClient = useQueryClient();
  const requestReauth = useRequestReauth();
  const request = useOneRequest(useMeDataExportControllerRequestV1());
  const [failure, setFailure] = useState<DataExportFailure>();
  const [sentTo, setSentTo] = useState<string | null>(null);

  return {
    pending: request.isPending,
    failure,
    sentTo,
    submit() {
      setFailure(undefined);
      request.mutate(undefined, {
        onSuccess: ({ emailMasked }) => setSentTo(emailMasked),
        onError: (error) => {
          const code = apiErrorCode({ error });
          const body = error instanceof ApiError ? error.body : undefined;
          const { availableAt } = (body ?? {}) as { availableAt?: unknown };
          if (code === 'REAUTH_REQUIRED') {
            requestReauth({ message: t('export.reauth') });
          } else if (code === 'TOO_MANY_DATA_EXPORTS') {
            setFailure({ kind: 'tooMany' });
          } else if (code === 'RECENT_ACCESS_CHANGE' && typeof availableAt === 'string') {
            setFailure({ kind: 'recentAccessChange', availableAt });
          } else {
            // A exclusão pedida em outro aparelho: o /me relido traz a faixa.
            if (code === 'ACCOUNT_DELETION_SCHEDULED') {
              void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
            }
            setFailure({ kind: 'generic' });
          }
        },
      });
    },
  };
}
