import { Alert, Button } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import { dayMonthIn, oneDot } from '../../../shared/date-texts';
import { ACCESS_TIMEZONE } from './deletion-texts';
import { SoleOwnerDialog } from './sole-owner-dialog';
import { useCancelAccountDeletion } from './use-cancel-account-deletion';

/**
 * A faixa global da exclusão da conta (Conta RN08; Pena W2a), abaixo do cabeçalho de todas as
 * molduras, da Minha conta e dos Meus dados: região com nome, o Cancelar a exclusão (44 px, o
 * primeiro controle dela) e o aviso de que cancelar pede o login de novo. Não aparece sem
 * `user.deletion`; o /me relido faz o primeiro dono ver o pedido do segundo.
 */
export function AccountDeletionBanner() {
  // Relê o /me ao voltar à aba: o primeiro dono vê o pedido do segundo sem recarregar (S6).
  const me = useMeControllerMeV1({ query: { refetchOnWindowFocus: true } });
  const deletion = me.data?.user.deletion;
  // Sem exclusão agendada, só o /me é lido: o resto (Toast, roteador) entra com a faixa.
  return deletion ? <ScheduledBanner accessEndsAt={deletion.accessEndsAt} /> : null;
}

function ScheduledBanner({ accessEndsAt }: { accessEndsAt: string }) {
  const { t } = useTranslation('account');
  const cancel = useCancelAccountDeletion();
  const date = dayMonthIn({ at: accessEndsAt, timezone: ACCESS_TIMEZONE, now: new Date() });
  return (
    <div className="kore-account-banner" role="region" aria-label={t('deletionBanner.label')}>
      <Alert tone="warning" title={oneDot(t('deletionBanner.text', { date }))}>
        <Button
          variant="secondary"
          className="kore-account-banner__action"
          disabled={cancel.pending}
          onClick={cancel.start}
        >
          {t('deletionBanner.cancel')}
        </Button>
        <p className="kore-account-banner__hint">{t('deletionBanner.reauthHint')}</p>
      </Alert>
      <SoleOwnerDialog cancel={cancel} />
    </div>
  );
}
