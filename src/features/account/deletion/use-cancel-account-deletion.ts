import { useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getMeControllerMeV1QueryKey,
  useMeControllerMeV1,
  useMeDeletionControllerCancelV1,
} from '../../../shared/api/generated/me/me';
import { apiErrorCode } from '../../../shared/api/http-client';
import { useOneRequest } from '../../../shared/hooks/use-one-request';
import { useRequestReauth } from '../../access/hooks/use-request-reauth';
import { useErrorMessage } from '../../billing/lifecycle/blocked';

/** Com o casamento neste estado, o site estava no ar antes da exclusão (Retenção RN05). */
const LIVE = ['published', 'post_event', 'grace'];

/**
 * Cancelar a exclusão da conta (Conta RN08 e RN09; Pena W2a): só o botão, com login recente
 * (`403 REAUTH_REQUIRED` leva ao Entrar e volta; entrar de novo não cancela). Com
 * `soleOwnerAfterCancel` preenchido, abre antes a confirmação de ficar só com o casamento (S3).
 * Depois, tudo é relido (a faixa some, o site volta e a escrita também) e o Toast diz se o
 * site voltou ao ar: os casamentos que a exclusão da conta tirou do ar e estavam publicados.
 */
export function useCancelAccountDeletion() {
  const { t } = useTranslation('account');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const requestReauth = useRequestReauth();
  const errorMessage = useErrorMessage();
  const me = useMeControllerMeV1();
  const cancel = useOneRequest(useMeDeletionControllerCancelV1());
  const [confirming, setConfirming] = useState(false);
  // Cancelada, a faixa some quando o /me volta: um segundo clique nesse meio tempo não repete.
  const done = useRef(false);

  const soleOwnerWeddings = me.data?.user.deletion?.soleOwnerAfterCancel ?? [];

  function run() {
    if (done.current) return;
    const backOnline = (me.data?.memberships ?? []).some(
      (membership) =>
        membership.lifecycle.deletionSource === 'account' &&
        LIVE.includes(membership.lifecycle.status),
    );
    cancel.mutate(undefined, {
      onSuccess: () => {
        done.current = true;
        setConfirming(false);
        // O que a exclusão tirou do ar e do alcance volta: tudo é relido, não só o /me.
        void queryClient.invalidateQueries();
        showToast({
          tone: 'success',
          message: backOnline
            ? t('deletionBanner.canceledBackOnline')
            : t('deletionBanner.canceled'),
        });
      },
      onError: (error) => {
        setConfirming(false);
        const code = apiErrorCode({ error });
        if (code === 'REAUTH_REQUIRED') {
          requestReauth({ message: t('deletionBanner.reauthHint') });
          return;
        }
        // Cancelada ou concluída em outro aparelho (S6): o Toast e o /me relido tiram a faixa.
        void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
        showToast({
          tone: 'danger',
          message:
            code === 'NO_ACCOUNT_DELETION' ? t('deletionBanner.noDeletion') : errorMessage(error),
        });
      },
    });
  }

  return {
    pending: cancel.isPending,
    confirming,
    soleOwnerWeddings,
    /** O botão: abre a confirmação do "só com você" ou cancela direto. */
    start: () => (soleOwnerWeddings.length > 0 ? setConfirming(true) : run()),
    confirm: run,
    dismiss: () => setConfirming(false),
  };
}
