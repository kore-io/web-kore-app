import { Button, Dialog, Select, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getAdminWeddingsControllerDetailV1QueryKey,
  useAdminWeddingsControllerEraseV1,
} from '../../../shared/api/generated/admin/admin';
import { EraseGuestBodyRequestChannel } from '../../../shared/api/generated/model';
import { ApiError } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

/** Como o pedido chegou: a lista fechada (decisões 256(2) e 264(A)). */
const CHANNELS = Object.values(EraseGuestBodyRequestChannel);

/**
 * Remover os dados de uma pessoa a pedido dela (Backoffice - acesso RN10; Voz; decisões 256 e
 * 264(A)): Admin e suporte, com o meio por onde o pedido chegou. Não dá para desfazer.
 */
export function EraseGuestDialog({
  weddingId,
  guest,
  returnFocusRef,
  onClose,
}: {
  weddingId: string;
  guest: { id: string; name: string };
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const formId = useId();
  const [channel, setChannel] = useState('');
  const [missing, setMissing] = useState(false);

  function finish() {
    // Os convidados e os números mudam: o detalhe inteiro é relido.
    void queryClient.invalidateQueries({
      queryKey: getAdminWeddingsControllerDetailV1QueryKey(weddingId),
    });
    onClose();
  }
  const erase = useOneRequest(
    useAdminWeddingsControllerEraseV1({
      mutation: {
        onSuccess: () => {
          showToast({ tone: 'success', message: t('wedding.erase.done') });
          finish();
        },
        onError: (error: unknown) => {
          showError();
          // A pessoa já não está lá: a lista é relida. Nas outras falhas, o Dialog fica.
          if (error instanceof ApiError && error.status === 404) finish();
        },
      },
    }),
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (erase.isPending) return;
    const chosen = CHANNELS.find((item) => item === channel);
    if (!chosen) {
      setMissing(true);
      return;
    }
    erase.mutate({ id: weddingId, guestId: guest.id, data: { requestChannel: chosen } });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !erase.isPending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={t('wedding.erase.title', { name: guest.name })}
      description={t('wedding.erase.description')}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={erase.isPending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="destructive"
            disabled={erase.isPending}
            aria-busy={erase.isPending || undefined}
          >
            {t('wedding.erase.confirm')}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit}>
        <FormField
          label={t('wedding.erase.channel')}
          {...(missing && {
            hint: t('wedding.erase.channelMissing'),
            hintTone: 'danger' as const,
          })}
        >
          {({ id, describedBy, invalid }) => (
            <Select
              id={id}
              required
              value={channel}
              invalid={invalid}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
              onChange={(event) => {
                setChannel(event.target.value);
                setMissing(false);
              }}
            >
              <option value="" />
              {CHANNELS.map((item) => (
                <option key={item} value={item}>
                  {t(`wedding.erase.channels.${item}`)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      </form>
    </Dialog>
  );
}
