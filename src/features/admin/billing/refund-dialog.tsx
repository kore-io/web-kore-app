import { Alert, Button, Dialog, Spinner, useToast } from '@kore-io/design';
import { useEffect, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  adminPaymentsControllerDetailV1,
  useAdminPaymentsControllerDetailV1,
  useAdminPaymentsControllerRefundPaymentV1,
} from '../../../shared/api/generated/admin/admin';
import type { AdminPaymentDetailResponse } from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { formatCents } from '../../../shared/money';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { MoneyDialog } from './money-dialog';
import { refundBlockText, refundDescription } from './refund-texts';
import { useRefreshBilling } from './use-refresh-billing';

/**
 * O Reembolsar (Cobrança RN05; decisões 420 e 427), sempre integral: o texto sai da prévia do
 * detalhe, lida ao abrir.
 */
export function RefundDialog({
  paymentId,
  returnFocusRef,
  onClose,
}: {
  paymentId: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  // Sempre relido ao abrir: a prévia tem de ser a de agora.
  const detail = useAdminPaymentsControllerDetailV1(paymentId, {
    query: { refetchOnMount: 'always' },
  });
  const payment = detail.isFetchedAfterMount ? detail.data : undefined;
  const gone = payment !== undefined && !payment.refundPreview;
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);

  if (payment?.refundPreview) {
    return (
      <Confirm payment={payment} {...(returnFocusRef && { returnFocusRef })} onClose={onClose} />
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      role="dialog"
      {...(returnFocusRef && { returnFocusRef })}
      title={t('refund.button')}
      actions={
        <Button type="button" variant="secondary" onClick={onClose}>
          {t('weddings.reason.cancel')}
        </Button>
      }
    >
      {detail.isError ? (
        <LoadErrorNotice onRetry={() => void detail.refetch()} />
      ) : (
        <div className="kore-admin-billing__loading">
          <Spinner label={t('billing.detail.loading')} />
        </div>
      )}
    </Dialog>
  );
}

function Confirm({
  payment,
  returnFocusRef,
  onClose,
}: {
  payment: AdminPaymentDetailResponse;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const refresh = useRefreshBilling();
  const preview = payment.refundPreview;
  const finish = () => {
    void refresh({ paymentId: payment.id, weddingId: payment.weddingId });
    onClose();
  };
  const lock = useRequestLock();
  const refund = useAdminPaymentsControllerRefundPaymentV1({
    mutation: {
      onSuccess: () => {
        showToast({ tone: 'success', message: t('refund.done') });
        finish();
      },
      onError: async (error: unknown) => {
        lock.release();
        const code = apiErrorCode({ error });
        // Alguém chegou antes: o motivo que o botão passaria a mostrar (420(12)).
        const reason =
          code === 'PAYMENT_DISPUTED'
            ? 'disputed'
            : code === 'REFUND_ALREADY_REQUESTED'
              ? 'already_requested'
              : null;
        if (reason) {
          showToast({
            tone: 'danger',
            message: refundBlockText({ t, block: { reason, date: null } }),
          });
          return finish();
        }
        // O código vale também para a cortesia que veio depois: o motivo é o da releitura.
        if (code === 'REFUND_NOT_LAST_EXTENSION') {
          const fresh = await adminPaymentsControllerDetailV1(payment.id).catch(() => null);
          if (fresh?.refundBlock) {
            showToast({
              tone: 'danger',
              message: refundBlockText({ t, block: fresh.refundBlock }),
            });
          } else showError();
          return finish();
        }
        if (code === 'GATEWAY_UNAVAILABLE') {
          showToast({ tone: 'danger', message: t('refund.gatewayDown') });
          return;
        }
        showError();
        if (error instanceof ApiError && (error.status === 409 || error.status === 404)) finish();
      },
    },
  });
  if (!preview) return null;
  const publication = preview.items.some((item) => item.kind === 'publication');
  return (
    <MoneyDialog
      title={t('refund.title', {
        value: formatCents({ cents: preview.totalCents }),
        couple: payment.coupleNames?.replace(' & ', ' e ') ?? t('billing.erased'),
      })}
      description={refundDescription({ t, payment, preview })}
      reason="optional"
      hint={t(publication ? 'refund.hint.publication' : 'refund.hint.extension')}
      confirm={t('refund.button')}
      destructive
      pending={refund.isPending}
      notice={payment.pastGatewayWindow && <Alert tone="warning">{t('refund.pastWindow')}</Alert>}
      onConfirm={(reason) =>
        lock.run(() => refund.mutate({ id: payment.id, data: reason ? { reason } : {} }))
      }
      onClose={onClose}
      {...(returnFocusRef && { returnFocusRef })}
    />
  );
}
