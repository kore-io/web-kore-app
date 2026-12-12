import { Button } from '@kore-io/design';
import { useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { AdminPersonResponseDeletionState } from '../../../shared/api/generated/model';
import { DeleteAccountDialog, type DeletionChecks } from './delete-account-dialog';

/**
 * O pedido de exclusão na ficha de uma pessoa (Conta RN18 e RN19): com pedido, o estado, que o
 * suporte também lê; sem, o Excluir a conta, só do Admin.
 */
export function DeleteAccountAction({
  admin,
  deletionState,
  userId,
  name,
  checks,
  describedBy,
  fallbackRef,
  onDone,
}: {
  admin: boolean;
  deletionState: AdminPersonResponseDeletionState | null;
  userId: string;
  name: string;
  checks: DeletionChecks;
  /** O id de quem é a conta, quando a tela tem mais de um botão igual. */
  describedBy?: string;
  fallbackRef: RefObject<HTMLElement | null>;
  onDone: () => unknown;
}) {
  const { t } = useTranslation('admin');
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      {deletionState ? (
        <p className="kore-admin-wedding__meta">{t(`accountDeletion.state.${deletionState}`)}</p>
      ) : (
        admin && (
          <div className="kore-admin-wedding__action">
            <Button
              ref={button}
              variant="secondary"
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
              onClick={() => setOpen(true)}
            >
              {t('accountDeletion.button')}
            </Button>
          </div>
        )
      )}
      {open && (
        <DeleteAccountDialog
          userId={userId}
          name={name}
          checks={checks}
          openerRef={button}
          fallbackRef={fallbackRef}
          onDone={onDone}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
