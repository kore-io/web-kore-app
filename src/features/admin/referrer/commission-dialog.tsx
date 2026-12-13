import { useToast } from '@kore-io/design';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useAdminReferrersControllerBlockCommissionV1,
  useAdminReferrersControllerUnblockCommissionV1,
} from '../../../shared/api/generated/admin/admin';
import type { AdminReferrerStatementEntryResponse } from '../../../shared/api/generated/model';
import { ApiError } from '../../../shared/api/http-client';
import { splitParts } from '../../../shared/commission-parts';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { formatCents } from '../../../shared/money';
import { isReauthRequired } from '../../access/reauth';
import { useAdminReauth } from '../layout/use-admin-reauth';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { ReasonDialog } from './reason-dialog';
import { useRefreshReferrer } from './use-refresh-referrer';

/**
 * Bloquear e Desbloquear uma comissão (Backoffice - cobrança RN08; decisões 284(3) e 423(12) e
 * (15)). O desbloqueio pede a sessão recente.
 */
export function CommissionDialog({
  referrerId,
  commission,
  returnFocusRef,
  onClose,
  onDone,
}: {
  referrerId: string;
  /** A linha como estava ao abrir. */
  commission: AdminReferrerStatementEntryResponse;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** Antes de fechar com a lista a reler: o botão da linha pode sumir. */
  onDone: () => void;
}) {
  const { t } = useTranslation('admin');
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const reauth = useAdminReauth();
  const refresh = useRefreshReferrer(referrerId);
  const action = commission.status === 'blocked' ? 'unblockCommission' : 'blockCommission';
  const finish = () => {
    onDone();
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
      if (isReauthRequired({ error })) return reauth();
      if (error instanceof ApiError && error.status === 409) {
        showToast({ tone: 'danger', message: t(`referrer.${action}.conflict`) });
        return finish();
      }
      showError();
      if (error instanceof ApiError && error.status === 404) finish();
    },
  };
  const block = useAdminReferrersControllerBlockCommissionV1({ mutation });
  const unblock = useAdminReferrersControllerUnblockCommissionV1({ mutation });
  // Em partes, a ação vale para todas as que estão em aberto no pagamento (524, B4).
  const parts = splitParts(commission.parts);
  const open = parts
    ? parts.pendingCents + parts.availableCents + parts.inPayoutCents
    : commission.amountCents;
  const inPayout = parts ? parts.inPayoutCents > 0 : Boolean(commission.payoutId);
  const request = commission.status === 'blocked' ? unblock : block;
  // O que o Dialog diz antes da frase da ação, ou depois dela.
  const description = [
    action === 'unblockCommission' &&
      commission.weddingBlocked &&
      t('referrer.unblockCommission.weddingBlocked'),
    t(`referrer.${action}.${parts ? 'descriptionParts' : 'description'}`),
    // Bloquear a comissão de um repasse pedido o retém (438(3)).
    action === 'blockCommission' &&
      inPayout &&
      t(`referrer.blockCommission.${parts ? 'inPayoutParts' : 'inPayout'}`),
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <ReasonDialog
      // A API não traz a soma das bloqueadas: em partes, o Desbloquear vai sem valor.
      title={
        parts && action === 'unblockCommission'
          ? t('referrer.unblockCommission.titleParts')
          : t(`referrer.${action}.title`, { value: formatCents({ cents: open }) })
      }
      description={description}
      hint={t(`referrer.${action}.hint`)}
      confirm={t(`referrer.${action}.confirm`)}
      destructive={action === 'blockCommission'}
      pending={request.isPending}
      onConfirm={(reason) =>
        lock.run(() => request.mutate({ id: commission.id, data: { reason } }))
      }
      onClose={onClose}
      returnFocusRef={returnFocusRef}
    />
  );
}
