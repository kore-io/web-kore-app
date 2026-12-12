import { Button, Dialog } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { coupleInSentence } from './deletion-texts';
import type { useCancelAccountDeletion } from './use-cancel-account-deletion';

/** A confirmação de ficar só com o casamento ao cancelar (Conta RN09; Pena E3). */
export function SoleOwnerDialog({
  cancel,
}: {
  cancel: ReturnType<typeof useCancelAccountDeletion>;
}) {
  const { t } = useTranslation('account');
  const weddings = cancel.soleOwnerWeddings;
  const one = weddings.length === 1 ? weddings[0]?.name : undefined;
  return (
    <Dialog
      open={cancel.confirming}
      onOpenChange={(open) => !open && cancel.dismiss()}
      title={t('deletion.soleOwner.title')}
      description={
        one !== undefined
          ? t('deletion.soleOwner.text', { count: 1, couple: coupleInSentence(one) })
          : t('deletion.soleOwner.text', { count: weddings.length })
      }
      actions={
        <>
          <Button variant="secondary" onClick={cancel.dismiss}>
            {t('deletion.soleOwner.back')}
          </Button>
          <Button disabled={cancel.pending} onClick={cancel.confirm}>
            {t('deletion.soleOwner.confirm')}
          </Button>
        </>
      }
    >
      {one === undefined && (
        <ul className="kore-account-banner__list">
          {weddings.map((wedding) => (
            <li key={wedding.weddingId}>{wedding.name}</li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
