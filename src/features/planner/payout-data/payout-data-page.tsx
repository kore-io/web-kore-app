import { Alert, Button, Input, PageHeader, Spinner, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import type { MyReferrerResponse } from '../../../shared/api/generated/model';
import {
  getMyReferrerControllerReferrerV1QueryKey,
  getReferrerCommissionsControllerListV1QueryKey,
  useMyReferrerControllerReferrerV1,
} from '../../../shared/api/generated/planner/planner';
import { usePayoutDataControllerSetTaxIdV1 } from '../../../shared/api/generated/referral/referral';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { formatTaxId, maskedTaxIdType, taxIdBody } from './tax-id';

/**
 * Dados para receber (`/cerimonialista/dados-para-receber`, no menu do usuário; Repasse RN02 e
 * RN09; Penpot 07, "Dados para receber", e 15):
 * - o Alert "Cadastre seu CPF ou CNPJ e sua chave Pix para receber." enquanto falta algum dado,
 *   sem o Cadastrar, porque o formulário está logo abaixo (358(2));
 * - o CPF ou CNPJ, cadastrado uma vez só (PUT /v1/me/referrer/tax-id) e depois mascarado e só
 *   de leitura, com a ajuda do suporte.
 * A chave Pix (cadastrar, trocar, a carência e o Histórico de trocas) entra no E18.
 */
export function PayoutDataPage() {
  const { t } = useTranslation('planner');
  const referrer = useMyReferrerControllerReferrerV1();

  return (
    <div className="kore-payout-data">
      <PageHeader title={t('payoutData.title')} />
      {referrer.isError ? (
        <LoadErrorNotice onRetry={() => void referrer.refetch()} />
      ) : !referrer.data ? (
        <div className="kore-payout-data__loading">
          <Spinner label={t('payoutData.loading')} />
        </div>
      ) : (
        <>
          {!referrer.data.payoutDataComplete && (
            <Alert tone="warning" className="kore-payout-data__notice">
              {t('payoutData.missing')}
            </Alert>
          )}
          {referrer.data.taxIdMasked ? (
            <TaxIdCard masked={referrer.data.taxIdMasked} />
          ) : (
            <TaxIdForm />
          )}
        </>
      )}
    </div>
  );
}

/** O documento cadastrado: o tipo, a máscara e a ajuda do suporte (Penpot 15). */
function TaxIdCard({ masked }: { masked: string }) {
  const { t } = useTranslation('planner');
  return (
    <section className="kore-payout-data__card" aria-labelledby="kore-payout-data-tax-id">
      <h2 id="kore-payout-data-tax-id" className="kore-payout-data__label">
        {t(`payoutData.taxId.${maskedTaxIdType({ masked })}`)}
      </h2>
      <p className="kore-payout-data__value">{masked}</p>
      <p className="kore-payout-data__hint">{t('payoutData.taxId.support')}</p>
    </section>
  );
}

/**
 * O cadastro do CPF ou CNPJ (Penpot 07): o campo com a máscara, Salvar dados e Voltar. O
 * número inválido não sai do app; os erros da API ficam no campo, e o `TAX_ID_LOCKED` também
 * vira Toast (decisão 318, item 15). Sem Toast de sucesso: o campo vira o cartão mascarado
 * (358(3)).
 */
function TaxIdForm() {
  const { t } = useTranslation('planner');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const setTaxId = usePayoutDataControllerSetTaxIdV1();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = taxIdBody({ value });
    if (!body) {
      setError(t('payoutData.taxId.invalid'));
      return;
    }
    setError(null);
    setTaxId.mutate(
      { data: body },
      {
        onSuccess: (saved) => {
          queryClient.setQueryData<MyReferrerResponse>(
            getMyReferrerControllerReferrerV1QueryKey(),
            (current) => current && { ...current, taxIdMasked: saved.taxIdMasked },
          );
          void queryClient.invalidateQueries({
            queryKey: getMyReferrerControllerReferrerV1QueryKey(),
          });
          // O cadastro roda de novo a autoindicação nas comissões dela (Comissões RN03).
          void queryClient.invalidateQueries({
            queryKey: getReferrerCommissionsControllerListV1QueryKey(),
          });
        },
        onError: (failure) => {
          const code = apiErrorCode({ error: failure });
          if (code === 'TAX_ID_IN_USE') {
            setError(t('payoutData.taxId.inUse'));
            return;
          }
          if (code === 'TAX_ID_LOCKED') {
            setError(t('payoutData.taxId.locked'));
            showToast({ tone: 'danger', message: t('payoutData.taxId.locked') });
            void queryClient.invalidateQueries({
              queryKey: getMyReferrerControllerReferrerV1QueryKey(),
            });
            return;
          }
          if (failure instanceof ApiError && failure.status === 400) {
            setError(t('payoutData.taxId.invalid'));
            return;
          }
          if (failure instanceof ApiError && failure.status === 429) {
            // O 429 desta rota não traz o tempo de espera (contrato do PUT tax-id).
            showToast({ tone: 'danger', message: t('payoutData.taxId.tooMany') });
            return;
          }
          showToast({
            tone: 'danger',
            message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
          });
        },
      },
    );
  }

  return (
    <form
      className="kore-payout-data__card kore-payout-data__form"
      noValidate
      onSubmit={handleSubmit}
    >
      <FormField
        label={t('payoutData.taxId.label')}
        hint={error ?? t('payoutData.taxId.help')}
        hintTone={error ? 'danger' : 'neutral'}
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            autoComplete="off"
            spellCheck={false}
            placeholder={t('payoutData.taxId.placeholder')}
            value={value}
            onChange={(event) => {
              setValue(formatTaxId({ value: event.target.value }));
              if (error) setError(null);
            }}
          />
        )}
      </FormField>
      <div className="kore-payout-data__actions">
        <Button
          type="submit"
          size="lg"
          disabled={setTaxId.isPending}
          aria-busy={setTaxId.isPending || undefined}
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
    </form>
  );
}
