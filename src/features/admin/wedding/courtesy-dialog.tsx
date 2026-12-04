import { Alert, Select, useToast } from '@kore-io/design';
import { useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdminWeddingsControllerExtendAsCourtesyV1 } from '../../../shared/api/generated/admin/admin';
import type { CourtesyOptionsResponse } from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { numericDate } from '../../../shared/date-texts';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { MoneyDialog } from '../billing/money-dialog';
import { useRefreshBilling } from '../billing/use-refresh-billing';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/**
 * Estender como cortesia (Cobrança RN06; decisão 420(7) e (16) a (18)): de 1 a 12 meses, com o
 * motivo. A nova data e o limite vêm da API.
 */
export function CourtesyDialog({
  weddingId,
  courtesy,
  returnFocusRef,
  onClose,
}: {
  weddingId: string;
  courtesy: CourtesyOptionsResponse;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const refresh = useRefreshBilling();
  const [months, setMonths] = useState(1);
  const [refused, setRefused] = useState<number | null>(null);
  const option = courtesy.options.find((item) => item.months === months);
  const beyond = !option || refused === months;
  const finish = () => {
    void refresh({ weddingId });
    onClose();
  };
  const lock = useRequestLock();
  const extend = useAdminWeddingsControllerExtendAsCourtesyV1({
    mutation: {
      onSuccess: ({ newEndDate }) => {
        showToast({
          tone: 'success',
          message: t('courtesy.done', { date: numericDate(newEndDate) }),
        });
        finish();
      },
      onError: (error: unknown) => {
        lock.release();
        // O limite mudou desde a leitura: o erro fica no campo.
        if (apiErrorCode({ error }) === 'END_DATE_OUT_OF_RANGE') {
          setRefused(months);
          void refresh({ weddingId });
          return;
        }
        showError();
        if (error instanceof ApiError && (error.status === 409 || error.status === 404)) finish();
      },
    },
  });

  return (
    <MoneyDialog
      title={t('courtesy.title')}
      reason="required"
      hint={t('courtesy.hint')}
      confirm={t('courtesy.confirm')}
      pending={extend.isPending}
      blocked={beyond}
      notice={<Alert tone="info">{t('courtesy.notice')}</Alert>}
      onConfirm={(reason) =>
        lock.run(() => extend.mutate({ id: weddingId, data: { months, reason } }))
      }
      onClose={onClose}
      returnFocusRef={returnFocusRef}
    >
      <FormField
        label={t('courtesy.months')}
        {...(beyond && {
          hint: t('courtesy.limit', { date: numericDate(courtesy.maxEndDate) }),
          hintTone: 'danger' as const,
        })}
      >
        {({ id, describedBy, invalid }) => (
          <Select
            id={id}
            value={String(months)}
            aria-invalid={invalid || undefined}
            {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            onChange={(event) => setMonths(Number(event.target.value))}
          >
            {MONTHS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      {!beyond && (
        <p className="kore-admin-wedding__text" aria-live="polite">
          {t('courtesy.newDate', { date: numericDate(option.newEndDate) })}
        </p>
      )}
    </MoneyDialog>
  );
}
