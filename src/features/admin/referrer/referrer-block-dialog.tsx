import { useToast } from '@kore-io/design';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useAdminReferrersControllerBlockV1,
  useAdminReferrersControllerUnblockV1,
} from '../../../shared/api/generated/admin/admin';
import { ApiError } from '../../../shared/api/http-client';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { ReasonDialog } from './reason-dialog';
import { useRefreshReferrer } from './use-refresh-referrer';

/**
 * Bloquear e Desbloquear quem indica (Backoffice - cobrança RN08; decisões 68 e 423(11)): o
 * acesso e o cadastro.
 */
export function ReferrerBlockDialog({
  referrerId,
  name,
  blocked,
  returnFocusRef,
  onClose,
}: {
  referrerId: string;
  name: string;
  /** Como estava ao abrir: o Dialog não muda de ação se o detalhe for relido. */
  blocked: boolean;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const refresh = useRefreshReferrer(referrerId);
  const action = blocked ? 'unblock' : 'block';
  const finish = () => {
    refresh();
    onClose();
  };
  const lock = useRequestLock();
  const mutation = {
    onSuccess: () => {
      showToast({ tone: 'success', message: t(`referrer.${action}.done`) });
      finish();
    },
    onError: (error: unknown) => {
      lock.release();
      showError();
      // Alguém chegou antes (409), a conta foi excluída (403) ou o cadastro sumiu (404).
      if (error instanceof ApiError && [403, 404, 409].includes(error.status)) finish();
    },
  };
  const block = useAdminReferrersControllerBlockV1({ mutation });
  const unblock = useAdminReferrersControllerUnblockV1({ mutation });
  const request = blocked ? unblock : block;
  return (
    <ReasonDialog
      title={t(`referrer.${action}.title`, { name })}
      description={t(`referrer.${action}.description`, { name })}
      hint={t(`referrer.${action}.hint`)}
      confirm={t(`referrer.${action}.confirm`)}
      destructive={!blocked}
      pending={request.isPending}
      onConfirm={(reason) => lock.run(() => request.mutate({ id: referrerId, data: { reason } }))}
      onClose={onClose}
      returnFocusRef={returnFocusRef}
    />
  );
}
