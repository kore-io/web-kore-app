import { useFrozenError } from '../../account/freeze/use-account-freeze';
import { Alert, Button, Dialog, useToast } from '@kore-io/design';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useEmailChangeWindow } from '../../account/use-email-change-window';
import {
  usePayoutDataControllerCancelPixKeyV1,
  usePayoutDataControllerRequestPixKeyV1,
} from '../../../shared/api/generated/referral/referral';
import { apiErrorCode } from '../../../shared/api/http-client';
import { DEFAULT_TIMEZONE, dayMonthTimeIn } from '../../../shared/date-texts';
import { useRequestReauth } from '../../access/hooks/use-request-reauth';
import { isReauthRequired } from '../../access/reauth';
import { pixKeyBody } from './pix-key';
import { invalidPixKeyMessage, pixKeyFailure } from './pix-key-errors';
import { EMPTY_PIX_KEY, PixKeyFields } from './pix-key-fields';
import { usePayoutDataRefresh } from './use-payout-data-refresh';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

/**
 * O Dialog "Trocar chave Pix" (Repasse RN03; Voz; 302(5); 316(14)): Tipo de chave e Chave, o
 * aviso das 48 horas e Cancelar · Continuar. Continuar pede a troca, e o link vai por e-mail;
 * a tela passa a "Confirmar a troca pelo e-mail". A sessão antiga vai ao Entrar com "Por
 * segurança, entre de novo para trocar a chave."; a troca recente do e-mail de acesso mostra
 * a trava de 48 h no Dialog.
 */
export function ChangePixKeyDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation('planner');
  const windowUntil = useEmailChangeWindow();
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const formId = useId();
  const refresh = usePayoutDataRefresh();
  const requestReauth = useRequestReauth();
  const request = useOneRequest(usePayoutDataControllerRequestPixKeyV1());
  const handleFrozen = useFrozenError();
  const [values, setValues] = useState(EMPTY_PIX_KEY);
  const [error, setError] = useState<string | null>(null);
  const [blockedUntil, setBlockedUntil] = useState<string | null>(null);

  function close() {
    onOpenChange(false);
    setValues(EMPTY_PIX_KEY);
    setError(null);
    setBlockedUntil(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = pixKeyBody({ keyType: values.keyType, value: values.key });
    if (!body) {
      setError(invalidPixKeyMessage({ t, keyType: values.keyType }));
      return;
    }
    request.mutate(
      { data: body },
      {
        onSuccess: () => {
          refresh();
          close();
        },
        onError: (failure) => {
          if (handleFrozen(failure)) {
            close();
            return;
          }
          const outcome = pixKeyFailure({ error: failure, t, keyType: body.keyType });
          if (outcome.kind === 'field') setError(outcome.message);
          else if (outcome.kind === 'reauth')
            requestReauth({
              message: t('payoutData.reauth.change'),
            });
          else if (outcome.kind === 'recentAccessChange') setBlockedUntil(outcome.availableAt);
          else if (outcome.kind === 'changePending') {
            refresh();
            close();
          } else {
            showToast({
              tone: 'danger',
              message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
            });
          }
        },
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && close()}
      role="dialog"
      stackActions
      title={t('payoutData.changeDialog.title')}
      description={
        // Na janela da troca do e-mail, a chave vale depois do Cancelar, não em 48 h (Conta RN04).
        windowUntil
          ? t('payoutData.emailChange.text', {
              dateTime: dayMonthTimeIn({
                at: windowUntil,
                timezone: DEFAULT_TIMEZONE,
                now: new Date(),
              }),
            })
          : t('payoutData.changeDialog.text')
      }
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            {t('payoutData.changeDialog.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={request.isPending}
            aria-busy={request.isPending || undefined}
          >
            {t('payoutData.changeDialog.submit')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="kore-payout-data__dialog-form"
        noValidate
        onSubmit={handleSubmit}
      >
        {blockedUntil && (
          <Alert tone="warning" title={t('payoutData.recentAccessChange.change.title')}>
            {t('payoutData.recentAccessChange.change.text', {
              date: dayMonthTimeIn({
                at: blockedUntil,
                timezone: DEFAULT_TIMEZONE,
                now: new Date(),
              }),
            })}
          </Alert>
        )}
        <PixKeyFields
          keyLabel={t('payoutData.changeDialog.key')}
          showHelp={false}
          values={values}
          onChange={(next) => {
            setValues(next);
            if (error) setError(null);
          }}
          error={error}
        />
      </form>
    </Dialog>
  );
}

/**
 * Cancelar o pedido de chave em andamento (o DELETE pede a sessão recente):
 * - a troca: "Cancelar a troca da chave?" / "A chave atual continua valendo." / Voltar ·
 *   Cancelar troca, e o Toast "Troca cancelada." (Voz);
 * - a primeira chave esperando o link (360): "Cancelar o cadastro da chave?" / "O link enviado
 *   deixa de valer. Depois você pode cadastrar a chave de novo." / Voltar · Cancelar cadastro,
 *   sem Toast: o formulário volta.
 */
export function CancelChangeDialog({
  open,
  onOpenChange,
  pixKeyId,
  firstKey = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pixKeyId: string;
  /** A primeira chave (sem chave ativa): os textos do cadastro, sem Toast. */
  firstKey?: boolean;
}) {
  const texts = firstKey ? 'payoutData.cancelFirst' : 'payoutData.cancelChange';
  const { t } = useTranslation('planner');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const refresh = usePayoutDataRefresh();
  const requestReauth = useRequestReauth();
  const cancel = useOneRequest(usePayoutDataControllerCancelPixKeyV1());

  function confirm() {
    cancel.mutate(
      { id: pixKeyId },
      {
        onSuccess: () => {
          refresh();
          onOpenChange(false);
          if (!firstKey) showToast({ tone: 'success', message: t('payoutData.cancelChange.done') });
        },
        onError: (error) => {
          if (isReauthRequired({ error })) {
            requestReauth({
              message: t(firstKey ? 'payoutData.reauth.first' : 'payoutData.reauth.change'),
            });
            return;
          }
          // A troca já valeu ou foi cancelada em outra aba: a tela relê a chave, sem aviso.
          refresh();
          onOpenChange(false);
          if (apiErrorCode({ error }) === 'PIX_KEY_NOT_FOUND') return;
          showToast({
            tone: 'danger',
            message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
          });
        },
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      stackActions
      title={t(`${texts}.title`)}
      description={t(`${texts}.text`)}
      actions={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t(`${texts}.back`)}
          </Button>
          <Button
            variant="destructive"
            onClick={confirm}
            disabled={cancel.isPending}
            aria-busy={cancel.isPending || undefined}
          >
            {t(`${texts}.action`)}
          </Button>
        </>
      }
    />
  );
}
