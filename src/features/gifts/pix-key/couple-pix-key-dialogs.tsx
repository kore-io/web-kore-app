import { useFrozenError } from '../../account/freeze/use-account-freeze';
import { Alert, Button, Dialog, Input, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useEmailChangeWindow } from '../../account/use-email-change-window';
import {
  getPixKeyControllerReadV1QueryKey,
  usePixKeyControllerCancelV1,
  usePixKeyControllerPreviewV1,
  usePixKeyControllerRequestHolderV1,
} from '../../../shared/api/generated/gifts/gifts';
import type {
  PixQrPreviewResponse,
  WeddingPixKeyPendingKind,
} from '../../../shared/api/generated/model';
import { apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { dayMonthTimeIn } from '../../../shared/date-texts';
import { useRequestReauth } from '../../access/hooks/use-request-reauth';
import { useSignOutEverywhere } from '../../access/hooks/use-sign-out';
import { isReauthRequired } from '../../access/reauth';
import { useErrorMessage } from '../../billing/lifecycle/blocked';
import { CouplePixKeyFields } from './pix-key-form-fields';
import {
  CITY_MAX_LENGTH,
  HOLDER_MAX_LENGTH,
  mapCouplePixKeyError,
  validateCouplePixKey,
  validateHolderAndCity,
  type CouplePixKeyFieldErrors,
  type CouplePixKeyFormValues,
  type NormalizedCouplePixKey,
} from './pix-key-validation';
import { QrReaderPanel } from './qr-reader-panel';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

/**
 * Dialog "Trocar chave Pix" (G1 RN04, RN05, RN07 e Telas):
 * Tipo de chave, Chave, Nome do titular, Cidade, leitor de QR e botão "Testar o QR".
 * Ao gerar a prévia sem gravar, fecha o Dialog e abre o estado "Teste o QR no seu banco" na tela.
 */
export function ChangeCouplePixKeyDialog({
  open,
  weddingId,
  timezone,
  values,
  qrFilled,
  onValuesChange,
  onQrFilled,
  onOpenChange,
  onPreviewReady,
}: {
  open: boolean;
  weddingId: string;
  timezone: string | null;
  values: CouplePixKeyFormValues;
  qrFilled: boolean;
  onValuesChange: (next: CouplePixKeyFormValues) => void;
  onQrFilled: (filled: boolean) => void;
  onOpenChange: (open: boolean) => void;
  onPreviewReady: (payload: {
    data: NormalizedCouplePixKey;
    preview: PixQrPreviewResponse;
  }) => void;
}) {
  const { t } = useTranslation('gifts');
  const windowUntil = useEmailChangeWindow();
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const requestReauth = useRequestReauth();
  const queryClient = useQueryClient();
  const previewMutation = useOneRequest(usePixKeyControllerPreviewV1());
  const formId = useId();
  const [errors, setErrors] = useState<CouplePixKeyFieldErrors>({});
  const [blockedUntil, setBlockedUntil] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  function close() {
    setErrors({});
    setBlockedUntil(null);
    setBannerError(null);
    onOpenChange(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { data, errors: fieldErrors } = validateCouplePixKey({ values, t });
    if (!data) {
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    setBannerError(null);
    setBlockedUntil(null);

    previewMutation.mutate(
      { weddingId, data },
      {
        onSuccess: (preview) => {
          onOpenChange(false);
          onPreviewReady({ data, preview });
        },
        onError: (failure) => {
          const outcome = mapCouplePixKeyError({
            error: failure,
            keyType: data.keyType,
            isPreview: true,
            t,
          });
          if (outcome.kind === 'reauth') {
            requestReauth({ message: t('pixKey.reauth.change') });
          } else if (outcome.kind === 'recentAccessChange') {
            setBlockedUntil(outcome.availableAt);
          } else if (outcome.kind === 'changePending') {
            void queryClient.invalidateQueries({
              queryKey: getPixKeyControllerReadV1QueryKey(weddingId),
            });
            showToast({ tone: 'danger', message: t('pixKey.errors.changePending') });
            close();
          } else if (outcome.kind === 'rateLimited') {
            setBannerError(outcome.message);
          } else if (outcome.kind === 'field') {
            setErrors({ [outcome.field]: outcome.message });
          } else {
            showToast({ tone: 'danger', message: errorMessage(failure) });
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
      title={t('pixKey.changeDialog.title')}
      description={
        // Na janela da troca do e-mail, a chave vale depois do Cancelar, não em 48 h (Conta RN04).
        windowUntil
          ? t('pixKey.emailChange.text.couple', {
              dateTime: dayMonthTimeIn({ at: windowUntil, timezone, now: new Date() }),
            })
          : t('pixKey.changeDialog.text')
      }
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            {t('pixKey.changeDialog.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={previewMutation.isPending}
            aria-busy={previewMutation.isPending || undefined}
          >
            {t('pixKey.changeDialog.submit')}
          </Button>
        </>
      }
    >
      <form id={formId} className="kore-pix-key__dialog-form" noValidate onSubmit={handleSubmit}>
        {blockedUntil && (
          <Alert tone="warning" title={t('pixKey.recentAccessChange.change.title')}>
            {t('pixKey.recentAccessChange.change.text', {
              date: dayMonthTimeIn({ at: blockedUntil, timezone, now: new Date() }),
            })}
          </Alert>
        )}

        {bannerError && <Alert tone="danger">{bannerError}</Alert>}

        {qrFilled && <Alert tone="info">{t('pixKey.fields.qrFilledNotice')}</Alert>}

        <QrReaderPanel
          weddingId={weddingId}
          disabled={previewMutation.isPending}
          onFilled={(qr) => {
            onValuesChange({
              keyType: qr.keyType,
              key: qr.key,
              holderName: qr.holderName,
              city: qr.city,
            });
            onQrFilled(true);
            setErrors({});
          }}
        />

        <CouplePixKeyFields
          values={values}
          errors={errors}
          qrFilled={qrFilled}
          disabled={previewMutation.isPending}
          onChange={(next) => {
            onValuesChange(next);
            if (Object.keys(errors).length > 0) setErrors({});
          }}
        />
      </form>
    </Dialog>
  );
}

/**
 * Dialog "Mudar o nome ou a cidade" (G1 RN08):
 * pede novo login, passa pela trava de 48 h e envia link de confirmação (sem Teste o QR e sem 48 h).
 */
export function ChangeHolderDialog({
  open,
  weddingId,
  timezone,
  initialHolderName,
  initialCity,
  onOpenChange,
}: {
  open: boolean;
  weddingId: string;
  timezone: string | null;
  initialHolderName: string;
  initialCity: string;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation('gifts');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const requestReauth = useRequestReauth();
  const queryClient = useQueryClient();
  const mutation = useOneRequest(usePixKeyControllerRequestHolderV1());
  const handleFrozen = useFrozenError();
  const formId = useId();
  const [holderName, setHolderName] = useState(initialHolderName);
  const [city, setCity] = useState(initialCity);
  const [errors, setErrors] = useState<Pick<CouplePixKeyFieldErrors, 'holderName' | 'city'>>({});
  const [blockedUntil, setBlockedUntil] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  function close() {
    setErrors({});
    setBlockedUntil(null);
    setBannerError(null);
    onOpenChange(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const {
      errors: fieldErrors,
      holderName: cleanHolder,
      city: cleanCity,
    } = validateHolderAndCity({
      holderName,
      city,
      t,
    });
    if (fieldErrors.holderName || fieldErrors.city) {
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    setBannerError(null);
    setBlockedUntil(null);

    mutation.mutate(
      { weddingId, data: { holderName: cleanHolder, city: cleanCity } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({
            queryKey: getPixKeyControllerReadV1QueryKey(weddingId),
          });
          close();
        },
        onError: (failure) => {
          if (handleFrozen(failure)) {
            close();
            return;
          }
          const outcome = mapCouplePixKeyError({ error: failure, t });
          if (outcome.kind === 'reauth') {
            requestReauth({ message: t('pixKey.reauth.holder') });
          } else if (outcome.kind === 'recentAccessChange') {
            setBlockedUntil(outcome.availableAt);
          } else if (outcome.kind === 'changePending') {
            void queryClient.invalidateQueries({
              queryKey: getPixKeyControllerReadV1QueryKey(weddingId),
            });
            showToast({ tone: 'danger', message: t('pixKey.errors.changePending') });
            close();
          } else if (outcome.kind === 'rateLimited') {
            setBannerError(outcome.message);
          } else if (outcome.kind === 'field') {
            if (outcome.field === 'holderName' || outcome.field === 'city') {
              setErrors({ [outcome.field]: outcome.message });
            } else {
              // Este Dialog não tem o campo da chave: o texto dela não explica nada aqui.
              setBannerError(errorMessage(failure));
            }
          } else {
            showToast({ tone: 'danger', message: errorMessage(failure) });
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
      title={t('pixKey.holderDialog.title')}
      description={t('pixKey.holderDialog.text')}
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            {t('pixKey.holderDialog.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={mutation.isPending}
            aria-busy={mutation.isPending || undefined}
          >
            {t('pixKey.holderDialog.submit')}
          </Button>
        </>
      }
    >
      <form id={formId} className="kore-pix-key__dialog-form" noValidate onSubmit={handleSubmit}>
        {blockedUntil && (
          <Alert tone="warning" title={t('pixKey.recentAccessChange.holder.title')}>
            {t('pixKey.recentAccessChange.holder.text', {
              date: dayMonthTimeIn({ at: blockedUntil, timezone, now: new Date() }),
            })}
          </Alert>
        )}

        {bannerError && <Alert tone="danger">{bannerError}</Alert>}

        <FormField
          label={t('pixKey.fields.holderName')}
          hint={errors.holderName ?? t('pixKey.fields.holderNameHelp')}
          hintTone={errors.holderName ? 'danger' : 'neutral'}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              value={holderName}
              maxLength={HOLDER_MAX_LENGTH}
              disabled={mutation.isPending}
              onChange={(event) => {
                setHolderName(event.target.value);
                if (errors.holderName) {
                  setErrors((prev) => (prev.city ? { city: prev.city } : {}));
                }
              }}
            />
          )}
        </FormField>

        <FormField
          label={t('pixKey.fields.city')}
          {...(errors.city !== undefined && { hint: errors.city, hintTone: 'danger' as const })}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              value={city}
              maxLength={CITY_MAX_LENGTH}
              disabled={mutation.isPending}
              onChange={(event) => {
                setCity(event.target.value);
                if (errors.city) {
                  setErrors((prev) => (prev.holderName ? { holderName: prev.holderName } : {}));
                }
              }}
            />
          )}
        </FormField>
      </form>
    </Dialog>
  );
}

/**
 * Dialog de cancelamento do pedido em andamento no app (G1 RN10; decisões 360 e 380):
 * variantes distintas para `first` (sem Toast), `change` ("Troca cancelada.") e `holder`
 * ("Mudança cancelada.").
 */
export function CancelCouplePixKeyDialog({
  open,
  weddingId,
  pixKeyId,
  kind,
  onOpenChange,
  onCanceled,
}: {
  open: boolean;
  weddingId: string;
  pixKeyId: string;
  kind: WeddingPixKeyPendingKind;
  onOpenChange: (open: boolean) => void;
  onCanceled: () => void;
}) {
  const { t } = useTranslation('gifts');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const requestReauth = useRequestReauth();
  const queryClient = useQueryClient();
  const cancelMutation = useOneRequest(usePixKeyControllerCancelV1());

  const reauthKey =
    kind === 'first'
      ? 'pixKey.reauth.cancelFirst'
      : kind === 'holder'
        ? 'pixKey.reauth.cancelHolder'
        : 'pixKey.reauth.cancelChange';

  function confirm() {
    cancelMutation.mutate(
      { weddingId, id: pixKeyId },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({
            queryKey: getPixKeyControllerReadV1QueryKey(weddingId),
          });
          onOpenChange(false);
          onCanceled();
          if (kind === 'change') {
            showToast({ tone: 'success', message: t('pixKey.cancelDialogs.change.done') });
          } else if (kind === 'holder') {
            showToast({ tone: 'success', message: t('pixKey.cancelDialogs.holder.done') });
          }
        },
        onError: (failure) => {
          if (isReauthRequired({ error: failure })) {
            requestReauth({ message: t(reauthKey) });
            return;
          }
          void queryClient.invalidateQueries({
            queryKey: getPixKeyControllerReadV1QueryKey(weddingId),
          });
          onOpenChange(false);
          if (apiErrorCode({ error: failure }) === 'PIX_KEY_NOT_FOUND') {
            showToast({ tone: 'danger', message: t('pixKey.errors.cancelNotFound') });
            return;
          }
          showToast({ tone: 'danger', message: errorMessage(failure) });
        },
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      stackActions
      title={t(`pixKey.cancelDialogs.${kind}.title`)}
      description={t(`pixKey.cancelDialogs.${kind}.text`)}
      actions={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t(`pixKey.cancelDialogs.${kind}.back`)}
          </Button>
          <Button
            variant="destructive"
            disabled={cancelMutation.isPending}
            aria-busy={cancelMutation.isPending || undefined}
            onClick={confirm}
          >
            {t(`pixKey.cancelDialogs.${kind}.confirm`)}
          </Button>
        </>
      }
    />
  );
}

/** Dialog de confirmação para "Sair de todos os aparelhos" (Login RN09; G1 RN10). */
export function SignOutAllDevicesDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation('gifts');
  const { signOutEverywhere, pending } = useSignOutEverywhere();

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      stackActions
      title={t('pixKey.afterCancel.dialogTitle')}
      description={t('pixKey.afterCancel.dialogText')}
      actions={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t('pixKey.afterCancel.dialogCancel')}
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={() => signOutEverywhere()}
          >
            {t('pixKey.afterCancel.dialogConfirm')}
          </Button>
        </>
      }
    />
  );
}
