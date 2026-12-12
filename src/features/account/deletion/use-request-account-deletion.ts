import { useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import {
  getMeControllerMeV1QueryKey,
  getMeDeletionControllerGetPreviewV1QueryKey,
  useMeDeletionControllerRequestV1,
} from '../../../shared/api/generated/me/me';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { dayMonthIn } from '../../../shared/date-texts';
import { useOneRequest } from '../../../shared/hooks/use-one-request';
import { useRequestReauth } from '../../access/hooks/use-request-reauth';
import { ACCESS_TIMEZONE } from './deletion-texts';

/** O que o pedido recusou e a tela mostra ao lado do botão (Pena W2a). */
export type DeletionFailure =
  | { kind: 'mismatch' }
  | { kind: 'invalidSuccessor' }
  | { kind: 'notAllowed' }
  | { kind: 'scheduled' }
  | { kind: 'recentAccessChange'; availableAt: string }
  | { kind: 'generic' };

/**
 * O pedido de exclusão da conta (Conta RN08; Pena W2a): o e-mail digitado vai para a API, que
 * confere de novo. Com login velho (`403 REAUTH_REQUIRED`), leva ao Entrar e volta a esta tela
 * sem repetir o pedido. No sucesso, o Toast com a data, tudo relido (a faixa global aparece) e a
 * volta para a Minha conta.
 */
export function useRequestAccountDeletion() {
  const { t } = useTranslation('account');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const requestReauth = useRequestReauth();
  const request = useOneRequest(useMeDeletionControllerRequestV1());
  const [failure, setFailure] = useState<DeletionFailure>();
  // Depois do sucesso a tela sai: um segundo clique (duplo) não pede de novo.
  const done = useRef(false);

  return {
    pending: request.isPending,
    failure,
    clearFailure: () => setFailure(undefined),
    submit({ email, successorUserId }: { email: string; successorUserId?: string }) {
      if (done.current) return;
      setFailure(undefined);
      request.mutate(
        { data: { email, ...(successorUserId && { successorUserId }) } },
        {
          onSuccess: ({ accessEndsAt }) => {
            done.current = true;
            void queryClient.invalidateQueries();
            showToast({
              tone: 'success',
              message: t('deletion.done', {
                date: dayMonthIn({ at: accessEndsAt, timezone: ACCESS_TIMEZONE, now: new Date() }),
              }),
            });
            void navigate(paths.account, { replace: true });
          },
          onError: (error) => {
            const code = apiErrorCode({ error });
            if (code === 'REAUTH_REQUIRED') {
              requestReauth({ message: t('deletion.confirm.reauth') });
            } else if (code === 'EMAIL_CONFIRMATION_MISMATCH') {
              setFailure({ kind: 'mismatch' });
            } else if (code === 'INVALID_SUCCESSOR') {
              // A pessoa escolhida saiu: a prévia relida tira o nome da lista.
              void queryClient.invalidateQueries({
                queryKey: getMeDeletionControllerGetPreviewV1QueryKey(),
              });
              setFailure({ kind: 'invalidSuccessor' });
            } else if (code === 'ACCOUNT_DELETION_NOT_ALLOWED') {
              setFailure({ kind: 'notAllowed' });
            } else if (code === 'ACCOUNT_DELETION_SCHEDULED') {
              // Pedida em outro aparelho: o /me relido leva a página à Minha conta.
              void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
              setFailure({ kind: 'scheduled' });
            } else if (code === 'RECENT_ACCESS_CHANGE' && error instanceof ApiError) {
              const body = error.body as { availableAt?: unknown } | undefined;
              setFailure(
                typeof body?.availableAt === 'string'
                  ? { kind: 'recentAccessChange', availableAt: body.availableAt }
                  : { kind: 'generic' },
              );
            } else {
              setFailure({ kind: 'generic' });
            }
          },
        },
      );
    },
  };
}
