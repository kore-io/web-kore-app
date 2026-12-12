import { Button } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import type { MeUserResponse } from '../../../shared/api/generated/model';
import { dayMonthTimeIn } from '../../../shared/date-texts';

/**
 * A entrada da exclusão (Conta RN08; Pena W2a), separada das outras seções da Minha conta e de
 * Configurações › Acesso. Fica `aria-disabled` com o motivo e a data enquanto vale o Cancelar de
 * uma troca de e-mail (484(3)). Não aparece para Admin e suporte (a conta não se exclui por aqui)
 * nem com a exclusão já agendada (a faixa global tem o Cancelar).
 */
export function DeletionSection({ user }: { user: MeUserResponse }) {
  const { t } = useTranslation('account');
  const navigate = useNavigate();
  if (user.platformRole !== 'none' || user.deletion) return null;
  const now = new Date();
  const until = user.emailChange?.cancelableUntil ?? null;
  const locked = until !== null && Date.parse(until) > now.getTime();
  return (
    <section
      className="kore-account__section kore-account__section--apart"
      aria-labelledby="kore-account-deletion"
    >
      <h2 id="kore-account-deletion" className="kore-account__title">
        {t('deletion.section.title')}
      </h2>
      <p className="kore-account__text">{t('deletion.section.description')}</p>
      {locked && until !== null && (
        <p className="kore-account__hint" id="kore-account-deletion-locked">
          {t('deletion.recentEmailChange', {
            dateTime: dayMonthTimeIn({ at: until, timezone: null, now }),
          })}
        </p>
      )}
      <Button
        variant="secondary"
        size="lg"
        className="kore-account__submit"
        aria-disabled={locked || undefined}
        {...(locked && { 'aria-describedby': 'kore-account-deletion-locked' })}
        onClick={() => {
          if (!locked) void navigate(paths.accountDeletion);
        }}
      >
        {t('deletion.section.button')}
      </Button>
    </section>
  );
}
