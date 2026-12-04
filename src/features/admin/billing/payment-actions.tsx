import { Button, useToast } from '@kore-io/design';
import { useCallback, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getAdminPaymentsControllerReceiptV1Url } from '../../../shared/api/generated/admin/admin';
import type { AdminPaymentDetailResponse } from '../../../shared/api/generated/model';
import { apiErrorCode } from '../../../shared/api/http-client';
import { downloadFile } from '../../../shared/api/download-file';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { ApplyDialog, RetryDialog } from './alert-actions-dialogs';
import { ManualRefundDialog } from './manual-refund-dialog';
import { RefundDialog } from './refund-dialog';
import { refundBlockText } from './refund-texts';

type Action = 'refund' | 'apply' | 'retry' | 'manual';

/** Os botões que o pagamento oferece agora (RN05 e RN11); nulo sem nenhum. */
function offered(payment: AdminPaymentDetailResponse) {
  const failed = payment.status === 'refund_requested' && payment.refund.failedAt !== null;
  return {
    refund: payment.refundPreview !== null,
    block: payment.refundPreview === null ? payment.refundBlock : null,
    apply: payment.mismatch !== null,
    failed,
    receipt: payment.refund.outsideGateway,
  };
}

export const hasActions = (payment: AdminPaymentDetailResponse) =>
  Object.values(offered(payment)).some(Boolean);

/**
 * As ações do detalhe do pagamento (RN05 e RN11; decisão 420(8), (11) e (15)). Cada uma abre o
 * seu Dialog no lugar do detalhe.
 */
export function PaymentActions({
  payment,
  onOpen,
}: {
  payment: AdminPaymentDetailResponse;
  onOpen: (action: Action) => void;
}) {
  const { t } = useTranslation('admin');
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const reasonId = useId();
  const [downloading, setDownloading] = useState(false);
  const { refund, block, apply, failed, receipt } = offered(payment);

  async function download() {
    setDownloading(true);
    try {
      await downloadFile({ path: getAdminPaymentsControllerReceiptV1Url(payment.id) });
    } catch (error) {
      if (apiErrorCode({ error }) === 'REFUND_RECEIPT_NOT_FOUND') {
        showToast({ tone: 'danger', message: t('refund.receiptNotFound') });
      } else showError();
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="kore-admin-billing__actions">
      {apply && <Button onClick={() => onOpen('apply')}>{t('refund.apply.button')}</Button>}
      {failed && (
        <>
          <Button onClick={() => onOpen('retry')}>{t('refund.retry.button')}</Button>
          <Button variant="secondary" onClick={() => onOpen('manual')}>
            {t('refund.manual.button')}
          </Button>
        </>
      )}
      {(refund || block) && (
        <Button
          variant="destructive"
          disabled={!refund}
          {...(block && { 'aria-describedby': reasonId })}
          onClick={() => onOpen('refund')}
        >
          {t('refund.button')}
        </Button>
      )}
      {receipt && (
        <Button
          variant="secondary"
          disabled={downloading}
          aria-busy={downloading || undefined}
          onClick={() => void download()}
        >
          {t('refund.receipt')}
        </Button>
      )}
      {block && (
        <p id={reasonId} className="kore-admin-billing__caption">
          {refundBlockText({ t, block })}
        </p>
      )}
    </div>
  );
}

/** O Dialog da ação escolhida no detalhe. */
export function PaymentActionDialog({
  action,
  payment,
  onClose,
}: {
  action: Action;
  payment: AdminPaymentDetailResponse;
  onClose: () => void;
}) {
  const close = useCallback(() => onClose(), [onClose]);
  if (action === 'refund') return <RefundDialog paymentId={payment.id} onClose={close} />;
  if (action === 'apply') return <ApplyDialog payment={payment} onClose={close} />;
  if (action === 'retry') return <RetryDialog payment={payment} onClose={close} />;
  return <ManualRefundDialog payment={payment} onClose={close} />;
}

export type { Action as PaymentAction };
