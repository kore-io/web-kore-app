import { Button, Dialog, Textarea } from '@kore-io/design';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../../shared/components/form-field';

/** O motivo, sem os espaços das pontas, como a API conta. */
export const REASON_MIN = 10;
export const REASON_MAX = 500;

/**
 * Uma ação do Admin com o motivo obrigatório, que fica no log (Backoffice - cobrança RN08):
 * bloquear e desbloquear o cadastro e a comissão. O exemplo vai na ajuda, que não some ao
 * digitar (402).
 */
export function ReasonDialog({
  title,
  description,
  hint,
  confirm,
  destructive,
  pending,
  onConfirm,
  onClose,
  returnFocusRef,
}: {
  title: string;
  description: string;
  hint: string;
  confirm: string;
  destructive: boolean;
  pending: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation('admin');
  const formId = useId();
  const [reason, setReason] = useState('');
  const short = reason.trim().length < REASON_MIN;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (short || pending) return;
    onConfirm(reason.trim());
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={title}
      description={description}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant={destructive ? 'destructive' : 'primary'}
            disabled={short || pending}
            aria-busy={pending || undefined}
          >
            {confirm}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit}>
        <FormField label={t('weddings.reason.label')} hint={hint}>
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              rows={3}
              required
              value={reason}
              maxLength={REASON_MAX}
              onChange={(event) => setReason(event.target.value)}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            />
          )}
        </FormField>
      </form>
    </Dialog>
  );
}
