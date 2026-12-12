import { useFrozenAction, useFrozenError } from '../../account/freeze/use-account-freeze';
import { ActionReason } from '../../account/freeze/frozen-notice';
import { Alert, Button, Input, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import type { MyReferrerResponse } from '../../../shared/api/generated/model';
import { getMyReferrerControllerReferrerV1QueryKey } from '../../../shared/api/generated/planner/planner';
import {
  usePayoutDataControllerRequestPixKeyV1,
  usePayoutDataControllerSetTaxIdV1,
} from '../../../shared/api/generated/referral/referral';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { DEFAULT_TIMEZONE, dayMonthTimeIn } from '../../../shared/date-texts';
import { useRequestReauth } from '../../access/hooks/use-request-reauth';
import { pixKeyBody } from './pix-key';
import { invalidPixKeyMessage, pixKeyFailure } from './pix-key-errors';
import { EMPTY_PIX_KEY, PixKeyFields } from './pix-key-fields';
import { formatTaxId, taxIdBody } from './tax-id';
import { usePayoutDataRefresh } from './use-payout-data-refresh';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

/** O Toast do DS sai sozinho depois de 5 s. */
const TOAST_MS = 5000;

/**
 * O cadastro dos Dados para receber (Penpot 07): o CPF ou CNPJ e a primeira chave, só o que
 * falta, com Salvar dados e Voltar.
 * - O CPF ou CNPJ (Repasse RN02): a máscara que segue o que se digita; os erros 400 e
 *   `TAX_ID_IN_USE` no campo; o `TAX_ID_LOCKED` no Toast, com o documento relido no lugar do
 *   campo; o 429 no Toast, um por vez (decisões 244(3) e 318). Sem Toast de sucesso (358(3)).
 * - A chave (RN03; 359(1)): o Tipo de chave e a Chave, conferidos por tipo. O POST manda o link
 *   do e-mail, e a tela passa a "Confirmar a chave pelo e-mail" (359(3)). A sessão antiga vai
 *   ao Entrar e volta; a troca recente do e-mail de acesso mostra a trava de 48 h.
 * - Os dois juntos (359(2)): o CPF primeiro; se a chave falhar, o CPF fica gravado e o erro
 *   fica no campo da chave.
 */
export function PayoutDataForm({ askTaxId, askPixKey }: { askTaxId: boolean; askPixKey: boolean }) {
  const { t } = useTranslation('planner');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const refresh = usePayoutDataRefresh();
  const requestReauth = useRequestReauth();
  const freeze = useFrozenAction();
  const handleFrozen = useFrozenError();
  const setTaxId = useOneRequest(usePayoutDataControllerSetTaxIdV1());
  const requestPixKey = useOneRequest(usePayoutDataControllerRequestPixKeyV1());
  const [taxId, setTaxIdValue] = useState('');
  const [taxIdError, setTaxIdError] = useState<string | null>(null);
  const [pixKey, setPixKey] = useState(EMPTY_PIX_KEY);
  const [pixKeyError, setPixKeyError] = useState<string | null>(null);
  const [blockedUntil, setBlockedUntil] = useState<string | null>(null);
  const lastTooMany = useRef(0);
  const busy = setTaxId.isPending || requestPixKey.isPending;

  function showGenericError() {
    showToast({
      tone: 'danger',
      message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
    });
  }

  function sendPixKey({ body }: { body: NonNullable<ReturnType<typeof pixKeyBody>> }) {
    requestPixKey.mutate(
      { data: body },
      {
        onSuccess: () => refresh(),
        onError: (error) => {
          if (handleFrozen(error)) return;
          const failure = pixKeyFailure({ error, t, keyType: body.keyType });
          if (failure.kind === 'field') setPixKeyError(failure.message);
          else if (failure.kind === 'reauth')
            requestReauth({ message: t('payoutData.reauth.first') });
          else if (failure.kind === 'recentAccessChange') setBlockedUntil(failure.availableAt);
          else if (failure.kind === 'changePending') refresh();
          else showGenericError();
        },
      },
    );
  }

  function handleTaxIdError(error: unknown) {
    const code = apiErrorCode({ error });
    if (code === 'TAX_ID_IN_USE') {
      setTaxIdError(t('payoutData.taxId.inUse'));
    } else if (code === 'TAX_ID_LOCKED') {
      // O documento relido troca o campo pelo cartão: o texto fica só no Toast (Crivo, E17).
      showToast({ tone: 'danger', message: t('payoutData.taxId.locked') });
      refresh();
    } else if (error instanceof ApiError && error.status === 400) {
      setTaxIdError(t('payoutData.taxId.invalid'));
    } else if (error instanceof ApiError && error.status === 429) {
      // O 429 desta rota não traz o tempo de espera (contrato do PUT tax-id). Um Toast por
      // vez: outro clique enquanto ele ainda está na tela não empilha outro (Crivo, E17).
      const now = Date.now();
      if (now - lastTooMany.current > TOAST_MS) {
        lastTooMany.current = now;
        showToast({ tone: 'danger', message: t('payoutData.taxId.tooMany') });
      }
    } else {
      showGenericError();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const taxIdData = askTaxId ? taxIdBody({ value: taxId }) : null;
    const pixKeyData = askPixKey
      ? pixKeyBody({ keyType: pixKey.keyType, value: pixKey.key })
      : null;
    const nextTaxIdError = askTaxId && !taxIdData ? t('payoutData.taxId.invalid') : null;
    const nextPixKeyError =
      askPixKey && !pixKeyData ? invalidPixKeyMessage({ t, keyType: pixKey.keyType }) : null;
    setTaxIdError(nextTaxIdError);
    setPixKeyError(nextPixKeyError);
    setBlockedUntil(null);
    if (nextTaxIdError || nextPixKeyError) return;

    if (!taxIdData) {
      if (pixKeyData) sendPixKey({ body: pixKeyData });
      return;
    }
    setTaxId.mutate(
      { data: taxIdData },
      {
        onSuccess: (saved) => {
          queryClient.setQueryData<MyReferrerResponse>(
            getMyReferrerControllerReferrerV1QueryKey(),
            (current) => current && { ...current, taxIdMasked: saved.taxIdMasked },
          );
          if (pixKeyData) sendPixKey({ body: pixKeyData });
          else refresh();
        },
        onError: handleTaxIdError,
      },
    );
  }

  return (
    <form
      className="kore-payout-data__card kore-payout-data__form"
      noValidate
      onSubmit={handleSubmit}
    >
      {blockedUntil && (
        <Alert tone="warning" title={t('payoutData.recentAccessChange.first.title')}>
          {t('payoutData.recentAccessChange.first.text', {
            date: dayMonthTimeIn({ at: blockedUntil, timezone: DEFAULT_TIMEZONE, now: new Date() }),
          })}
        </Alert>
      )}
      {askTaxId && (
        <FormField
          label={t('payoutData.taxId.label')}
          hint={taxIdError ?? t('payoutData.taxId.help')}
          hintTone={taxIdError ? 'danger' : 'neutral'}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              autoComplete="off"
              spellCheck={false}
              placeholder={t('payoutData.taxId.placeholder')}
              value={taxId}
              onChange={(event) => {
                setTaxIdValue(formatTaxId({ value: event.target.value }));
                if (taxIdError) setTaxIdError(null);
              }}
            />
          )}
        </FormField>
      )}
      {askPixKey && (
        <PixKeyFields
          keyLabel={t('payoutData.pixKey.label')}
          values={pixKey}
          onChange={(values) => {
            setPixKey(values);
            if (pixKeyError) setPixKeyError(null);
          }}
          error={pixKeyError}
        />
      )}
      <div className="kore-payout-data__actions">
        <Button
          type="submit"
          size="lg"
          disabled={busy}
          aria-busy={busy || undefined}
          // Só o CPF ou CNPJ continua liberado: a trava é a da chave.
          {...(askPixKey && freeze.props({ id: 'kore-payout-data-frozen' }))}
        >
          {t('payoutData.save')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          // Quem chegou pelo endereço (sem página antes no app) volta a Comissões.
          onClick={() =>
            location.key === 'default' ? void navigate(paths.plannerCommissions) : void navigate(-1)
          }
        >
          {t('payoutData.back')}
        </Button>
      </div>
      {askPixKey && <ActionReason action={freeze} id="kore-payout-data-frozen" />}
    </form>
  );
}
