import { Button, Dialog, Textarea } from '@kore-io/design';
import { useId, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../../shared/components/form-field';

export const REASON_MIN = 10;
export const REASON_MAX = 500;

/**
 * O Dialog de uma ação de dinheiro (Cobrança RN05, RN06 e RN11): o texto, o Motivo (obrigatório,
 * opcional ou nenhum), o que mais a ação pedir e os dois botões. O exemplo vai na ajuda, que não
 * some ao digitar (402).
 */
export function MoneyDialog({
  title,
  description,
  reason,
  hint,
  confirm,
  destructive = false,
  pending,
  blocked = false,
  children,
  notice,
  onConfirm,
  onClose,
  returnFocusRef,
}: {
  title: string;
  description?: ReactNode;
  reason: 'required' | 'optional' | 'none';
  hint?: string;
  confirm: string;
  destructive?: boolean;
  pending: boolean;
  /** Falta algo além do motivo. */
  blocked?: boolean;
  /** Os campos antes do Motivo. */
  children?: ReactNode;
  /** O que vem depois do Motivo. */
  notice?: ReactNode;
  onConfirm: (reason: string) => void;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation('admin');
  const formId = useId();
  const [text, setText] = useState('');
  const disabled = pending || blocked || (reason === 'required' && text.trim().length < REASON_MIN);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disabled) onConfirm(text.trim());
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      role="dialog"
      stackActions
      {...(returnFocusRef && { returnFocusRef })}
      title={title}
      {...(description !== undefined && { description })}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant={destructive ? 'destructive' : 'primary'}
            disabled={disabled}
            aria-busy={pending || undefined}
          >
            {confirm}
          </Button>
        </>
      }
    >
      <form id={formId} className="kore-admin-billing__form" noValidate onSubmit={submit}>
        {children}
        {reason !== 'none' && (
          <FormField
            label={t(reason === 'optional' ? 'refund.optionalReason' : 'weddings.reason.label')}
            {...(hint !== undefined && { hint })}
          >
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                rows={3}
                required={reason === 'required'}
                value={text}
                maxLength={REASON_MAX}
                onChange={(event) => setText(event.target.value)}
                {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
              />
            )}
          </FormField>
        )}
        {notice}
      </form>
    </Dialog>
  );
}
