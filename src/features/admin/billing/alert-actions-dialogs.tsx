import { useToast } from '@kore-io/design';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useAdminPaymentsControllerApplyV1,
  useAdminPaymentsControllerRetryRefundV1,
} from '../../../shared/api/generated/admin/admin';
import type { AdminPaymentDetailResponse } from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { formatCents } from '../../../shared/money';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { MoneyDialog } from './money-dialog';
import { useRefreshBilling } from './use-refresh-billing';

interface Props {
  payment: AdminPaymentDetailResponse;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
}

/** A releitura e o fechamento, o aviso próprio de um código e o genérico no resto. */
function useMoneyOutcome({ payment, onClose }: Pick<Props, 'payment' | 'onClose'>) {
  const { t } = useTranslation('admin');
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const refresh = useRefreshBilling();
  const lock = useRequestLock();
  const finish = () => {
    void refresh({ paymentId: payment.id, weddingId: payment.weddingId });
    onClose();
  };
  return {
    lock,
    done(message: string) {
      showToast({ tone: 'success', message });
      finish();
    },
    failed({ error, known }: { error: unknown; known: Record<string, string> }) {
      lock.release();
      const code = apiErrorCode({ error });
      if (code === 'GATEWAY_UNAVAILABLE') {
        showToast({ tone: 'danger', message: t('refund.gatewayDown') });
        return;
      }
      const message = code ? known[code] : undefined;
      if (message) showToast({ tone: 'danger', message });
      else showError();
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) finish();
    },
  };
}

/** Aplicar mesmo assim o valor menor recebido (RN11; decisões 318(19) e 420(3)). */
export function ApplyDialog({ payment, returnFocusRef, onClose }: Props) {
  const { t } = useTranslation('admin');
  const outcome = useMoneyOutcome({ payment, onClose });
  const apply = useAdminPaymentsControllerApplyV1({
    mutation: {
      onSuccess: () => outcome.done(t('refund.apply.done')),
      onError: (error: unknown) =>
        outcome.failed({
          error,
          known: { PAYMENT_NOT_MISMATCHED: t('refund.apply.notMismatched') },
        }),
    },
  });
  const received = payment.mismatch?.receivedCents ?? payment.amountCents;
  return (
    <MoneyDialog
      title={t('refund.apply.title', { code: payment.code })}
      description={t('refund.apply.description', {
        received: formatCents({ cents: received }),
        amount: formatCents({ cents: payment.amountCents }),
        difference: formatCents({ cents: payment.amountCents - received }),
      })}
      reason="required"
      hint={t('refund.apply.hint')}
      confirm={t('refund.apply.button')}
      pending={apply.isPending}
      onConfirm={(reason) =>
        outcome.lock.run(() => apply.mutate({ id: payment.id, data: { reason } }))
      }
      onClose={onClose}
      {...(returnFocusRef && { returnFocusRef })}
    />
  );
}

/** Tentar o estorno de novo, sem motivo (RN11; decisões 318(20) e 420(4) e (5)). */
export function RetryDialog({ payment, returnFocusRef, onClose }: Props) {
  const { t } = useTranslation('admin');
  const outcome = useMoneyOutcome({ payment, onClose });
  const retry = useAdminPaymentsControllerRetryRefundV1({
    mutation: {
      onSuccess: ({ status }) =>
        outcome.done(t(status === 'refunded' ? 'refund.retry.already' : 'refund.retry.done')),
      onError: (error: unknown) =>
        outcome.failed({ error, known: { REFUND_NOT_FAILED: t('refund.notFailed') } }),
    },
  });
  return (
    <MoneyDialog
      title={t('refund.retry.title', { code: payment.code })}
      description={t('refund.retry.description')}
      reason="none"
      confirm={t('refund.retry.confirm')}
      pending={retry.isPending}
      onConfirm={() => outcome.lock.run(() => retry.mutate({ id: payment.id, data: {} }))}
      onClose={onClose}
      {...(returnFocusRef && { returnFocusRef })}
    />
  );
}
