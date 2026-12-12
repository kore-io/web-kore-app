import { Button } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { SoleOwnerDialog } from '../deletion/sole-owner-dialog';
import { useCancelAccountDeletion } from '../deletion/use-cancel-account-deletion';
import type { FrozenAction } from './use-account-freeze';

/**
 * O motivo da ação travada, com o `id` que o botão cita. Na exclusão da conta vem com o atalho
 * Cancelar a exclusão (Pena W2b); na trava do casamento, só o motivo, como antes.
 */
export function ActionReason({
  action,
  id,
  className,
}: {
  action: FrozenAction;
  id: string;
  className?: string;
}) {
  if (action.frozen) {
    return <FrozenNotice id={id} reason={action.reason} {...(className && { className })} />;
  }
  if (!action.locked || !action.reason) return null;
  return (
    <p id={id} className={className ? `kore-write-lock ${className}` : 'kore-write-lock'}>
      {action.reason}
    </p>
  );
}

function FrozenNotice({
  id,
  reason,
  className,
}: {
  id: string;
  reason: string | null;
  className?: string;
}) {
  const { t } = useTranslation('account');
  const cancel = useCancelAccountDeletion();
  return (
    <div className={className ? `kore-frozen ${className}` : 'kore-frozen'}>
      <p id={id} className="kore-write-lock">
        {reason}
      </p>
      <Button
        type="button"
        variant="secondary"
        className="kore-frozen__cancel"
        disabled={cancel.pending}
        onClick={cancel.start}
      >
        {t('frozen.cancel')}
      </Button>
      <SoleOwnerDialog cancel={cancel} />
    </div>
  );
}
