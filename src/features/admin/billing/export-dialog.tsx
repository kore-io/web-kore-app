import { Button, Dialog } from '@kore-io/design';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { getAdminPaymentsControllerExportV1Url } from '../../../shared/api/generated/admin/admin';
import { downloadFile } from '../../../shared/api/download-file';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { MonthField } from './month-field';
import { monthPeriod } from './payments-params';

/**
 * Exportar CSV (Cobrança RN07; decisão 419(15)): o mês, já o da lista. Ao baixar, o Dialog
 * fecha; na falha, o aviso genérico e o Dialog fica.
 */
export function ExportDialog({
  initialMonth,
  now,
  onClose,
  returnFocusRef,
}: {
  initialMonth: string;
  now: Date;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation('admin');
  const showGenericError = useGenericErrorToast();
  const formId = useId();
  const [month, setMonth] = useState(initialMonth);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await downloadFile({ path: getAdminPaymentsControllerExportV1Url(monthPeriod(month)) });
      onClose();
    } catch {
      showGenericError();
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={t('billing.export.title')}
      description={t('billing.export.description')}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            {t('billing.export.cancel')}
          </Button>
          <Button type="submit" form={formId} disabled={busy} aria-busy={busy || undefined}>
            {t('billing.export.confirm')}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(event) => void submit(event)}>
        <MonthField month={month} now={now} onChange={setMonth} />
      </form>
    </Dialog>
  );
}
