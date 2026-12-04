import { Alert, useToast } from '@kore-io/design';
import { useMutation } from '@tanstack/react-query';
import { useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  adminPaymentsControllerAuthorizeReceiptUploadV1,
  adminPaymentsControllerManualRefundV1,
} from '../../../shared/api/generated/admin/admin';
import {
  RefundReceiptUploadBodyContentType as ContentType,
  type AdminPaymentDetailResponse,
} from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { putFile } from '../../site-images/put-file';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { MoneyDialog } from './money-dialog';
import { useRefreshBilling } from './use-refresh-billing';

/** PDF, JPG ou PNG, até 10 MB (RN11; decisão 259(1)). */
const MAX_BYTES = 10_485_760;
const TYPES: readonly string[] = Object.values(ContentType);

type FileError = 'invalid' | 'missing';

/**
 * Registrar o reembolso feito por fora (RN11; decisões 262, 318(21) e 420(14)): o motivo e o
 * comprovante, que sobe direto para o armazenamento antes do registro.
 */
export function ManualRefundDialog({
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
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<FileError | null>(null);
  const finish = () => {
    void refresh({ paymentId: payment.id, weddingId: payment.weddingId });
    onClose();
  };
  const lock = useRequestLock();
  const record = useMutation({
    mutationFn: async ({ reason, receipt }: { reason: string; receipt: File }) => {
      const contentType = receipt.type as ContentType;
      const upload = await adminPaymentsControllerAuthorizeReceiptUploadV1(payment.id, {
        contentType,
        sizeBytes: receipt.size,
      });
      await putFile({ url: upload.url, blob: receipt, contentType });
      await adminPaymentsControllerManualRefundV1(payment.id, {
        reason,
        receipt: upload.receiptKey,
      });
    },
    onSuccess: () => {
      showToast({ tone: 'success', message: t('refund.manual.done') });
      finish();
    },
    onError: (error: unknown) => {
      lock.release();
      const code = apiErrorCode({ error });
      if (code === 'REFUND_RECEIPT_MISSING') return setFileError('missing');
      if (code === 'REFUND_NOT_FAILED' || code === 'REFUND_NOT_REQUESTED') {
        showToast({ tone: 'danger', message: t('refund.notFailed') });
        return finish();
      }
      // A falha no envio fica no Dialog, com o motivo e o arquivo (420(14)).
      showError();
      if (error instanceof ApiError && error.status === 404) finish();
    },
  });

  return (
    <MoneyDialog
      title={t('refund.manual.title', { code: payment.code })}
      description={t('refund.manual.description')}
      reason="required"
      hint={t('refund.manual.hint')}
      confirm={t('refund.manual.confirm')}
      pending={record.isPending}
      notice={<Alert tone="warning">{t('refund.manual.notice')}</Alert>}
      onConfirm={(reason) => {
        if (!file) return setFileError('missing');
        lock.run(() => record.mutate({ reason, receipt: file }));
      }}
      onClose={onClose}
      {...(returnFocusRef && { returnFocusRef })}
    >
      <FormField
        label={t('refund.manual.file')}
        hint={fileError ? t(`refund.manual.${fileError}`) : t('refund.manual.fileHint')}
        {...(fileError && { hintTone: 'danger' as const })}
      >
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            type="file"
            className="kore-admin-billing__file"
            accept={TYPES.join(',')}
            aria-invalid={invalid || undefined}
            {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            onChange={(event) => {
              const chosen = event.target.files?.[0] ?? null;
              const valid =
                chosen !== null && TYPES.includes(chosen.type) && chosen.size <= MAX_BYTES;
              setFile(valid ? chosen : null);
              setFileError(chosen && !valid ? 'invalid' : null);
            }}
          />
        )}
      </FormField>
    </MoneyDialog>
  );
}
