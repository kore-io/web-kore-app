import { Button } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import type { AccountOrigin } from '../../account/account-origin';

/**
 * As ações das telas da equipe fora da moldura (lista, antes da janela, suspenso, encerrado):
 * quem é só equipe chega a Minha conta por aqui também (Conta RN01; 501(9)). Sem `accountOrigin`
 * (a sessão já acabou), fica só o Sair.
 */
export function EventStaffSessionActions({
  accountOrigin,
  onSignOut,
  onSwitchProfile,
}: {
  accountOrigin?: AccountOrigin;
  onSignOut: () => void;
  onSwitchProfile?: () => void;
}) {
  const { t } = useTranslation('access');
  const { t: tLayout } = useTranslation('layout');
  const navigate = useNavigate();
  const variant = onSwitchProfile ? 'ghost' : 'secondary';
  return (
    <div className="kore-event-staff-session__actions">
      {onSwitchProfile && (
        <Button
          type="button"
          size="lg"
          variant="secondary"
          className="kore-sign-in__submit"
          onClick={onSwitchProfile}
        >
          {t('eventStaffSession.switchProfile')}
        </Button>
      )}
      {accountOrigin && (
        <Button
          type="button"
          size="lg"
          variant={variant}
          className="kore-sign-in__submit"
          onClick={() => void navigate(paths.account, { state: accountOrigin })}
        >
          {tLayout('myAccount')}
        </Button>
      )}
      <Button
        type="button"
        size="lg"
        variant={variant}
        className="kore-sign-in__submit"
        onClick={onSignOut}
      >
        {t('eventStaffSession.signOut')}
      </Button>
    </div>
  );
}
