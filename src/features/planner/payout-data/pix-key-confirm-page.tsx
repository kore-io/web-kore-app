import {
  getMeControllerMeV1QueryKey,
  useMeControllerMeV1,
} from '../../../shared/api/generated/me/me';
import type { MeResponse } from '../../../shared/api/generated/model';
import { useFrozenAction, useFrozenError } from '../../account/freeze/use-account-freeze';
import { ActionReason } from '../../account/freeze/frozen-notice';
import { Button, EmptyState, PageHeader, Spinner, useToast } from '@kore-io/design';
import { Link2Off } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { paths } from '../../../app/paths';
import {
  getPayoutDataControllerListPixKeysV1QueryKey,
  payoutDataControllerListPixKeysV1,
  usePayoutDataControllerConfirmPixKeyV1,
} from '../../../shared/api/generated/referral/referral';
import { apiErrorCode } from '../../../shared/api/http-client';
import { DEFAULT_TIMEZONE, dayMonthTimeIn } from '../../../shared/date-texts';
import { usePayoutDataRefresh } from './use-payout-data-refresh';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

/**
 * A rota neutra do link do e-mail (decisão 244(4)): `/dados-para-receber/confirmar?token=`
 * leva à confirmação na área de quem indicou. Hoje só a cerimonialista tem área no app (359(6)).
 */
export function NeutralPixKeyConfirmRedirect() {
  const [params] = useSearchParams();
  const search = params.toString();
  return <Navigate to={`${paths.plannerPayoutDataConfirm}${search ? `?${search}` : ''}`} replace />;
}

/**
 * Confirmar a chave pelo link do e-mail (Repasse RN03; 359(5)): o POST com o token, uma vez
 * só. A primeira chave vale na hora ("Chave Pix confirmada."); a troca vale 48 h depois
 * ("Troca confirmada. A nova chave vale a partir de 28 de set. às 14h. Até lá, os repasses
 * ficam em espera."). Nos dois, a tela volta a Dados para receber com o Toast. O link vencido
 * (`410`; os textos da 365, que servem também à primeira chave) mostra "Este link venceu. Informe a chave de novo em Dados para receber."; o link que não confirma nenhuma
 * chave (`404`), o título, o apoio e Ir para Dados para receber (decisão 318, item 14).
 */
export function PixKeyConfirmPage() {
  const { t } = useTranslation('planner');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const navigate = useNavigate();
  const refresh = usePayoutDataRefresh();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const confirm = useOneRequest(usePayoutDataControllerConfirmPixKeyV1());
  const [failure, setFailure] = useState<'expired' | 'notFound' | 'generic' | null>(
    token ? null : 'notFound',
  );
  const sent = useRef(false);
  const me = useMeControllerMeV1();
  const freeze = useFrozenAction();
  const handleFrozen = useFrozenError();

  useEffect(() => {
    // Com a exclusão da conta agendada, o link não é enviado; cancelada a exclusão, ele segue.
    if (freeze.frozen) {
      sent.current = false;
      return;
    }
    if (!token || sent.current || me.isPending) return;
    sent.current = true;
    confirm.mutate(
      { data: { token } },
      {
        onSuccess: async (confirmed) => {
          refresh();
          const date = (at: string) =>
            dayMonthTimeIn({ at, timezone: DEFAULT_TIMEZONE, now: new Date() });
          let message =
            confirmed.status === 'active'
              ? t('payoutData.confirmLink.first')
              : t('payoutData.confirmLink.change', { date: date(confirmed.activeFrom) });
          if (confirmed.status !== 'active') {
            // Na janela da troca do e-mail (Conta RN04), o texto é o da data do Cancelar; a
            // chave que o pedido trocou e a anterior vêm da lista, já com o pedido confirmado.
            try {
              const { items } = await queryClient.fetchQuery({
                queryKey: getPayoutDataControllerListPixKeysV1QueryKey(),
                queryFn: () => payoutDataControllerListPixKeysV1(),
              });
              if (items.find((item) => item.id === confirmed.id)?.cause === 'email_change') {
                const hasPrevious = items.some((item) => item.status === 'active');
                message = confirmed.activeFrom
                  ? t(
                      hasPrevious
                        ? 'payoutData.emailChange.text'
                        : 'payoutData.emailChange.textFirst',
                      {
                        dateTime: date(confirmed.activeFrom),
                      },
                    )
                  : t('payoutData.emailChange.noDate');
              }
            } catch {
              // Sem a lista, vale o texto da troca comum.
            }
          }
          showToast({ tone: 'success', message });
          void navigate(paths.plannerPayoutData, { replace: true });
        },
        onError: async (error) => {
          if (handleFrozen(error)) {
            // A exclusão pedida em outro aparelho. O envio segue travado até o /me relido a
            // mostrar (liberar antes reenviaria em laço); sem ela no /me, o erro genérico.
            const queryKey = getMeControllerMeV1QueryKey();
            await queryClient.refetchQueries({ queryKey }, { cancelRefetch: false });
            const current = queryClient.getQueryData<MeResponse>(queryKey);
            if (!current?.user.deletion) setFailure('generic');
            return;
          }
          const code = apiErrorCode({ error });
          setFailure(
            code === 'PIX_KEY_LINK_EXPIRED'
              ? 'expired'
              : code === 'PIX_KEY_NOT_FOUND'
                ? 'notFound'
                : 'generic',
          );
        },
      },
    );
  }, [
    token,
    confirm,
    refresh,
    showToast,
    t,
    navigate,
    queryClient,
    me.isPending,
    freeze.frozen,
    handleFrozen,
  ]);

  if (!failure && freeze.frozen) {
    return (
      <div className="kore-payout-data">
        <PageHeader title={t('payoutData.title')} />
        <ActionReason action={freeze} id="kore-pix-key-confirm-frozen" />
      </div>
    );
  }

  if (!failure) {
    return (
      <div className="kore-payout-data__loading">
        <Spinner label={t('payoutData.loading')} />
      </div>
    );
  }

  const goTo = (
    <Button onClick={() => void navigate(paths.plannerPayoutData)}>
      {t('payoutData.confirmLink.goTo')}
    </Button>
  );
  return (
    <div className="kore-payout-data">
      <PageHeader title={t('payoutData.title')} />
      <EmptyState
        className="kore-payout-data__link-state"
        icon={<Link2Off />}
        title={
          failure === 'expired'
            ? t('payoutData.confirmLink.expired')
            : failure === 'notFound'
              ? t('payoutData.confirmLink.notFound.title')
              : tAccess('alerts.generic.title')
        }
        {...(failure !== 'expired' && {
          description:
            failure === 'notFound'
              ? t('payoutData.confirmLink.notFound.text')
              : tAccess('alerts.generic.description'),
        })}
        action={goTo}
      />
    </div>
  );
}
