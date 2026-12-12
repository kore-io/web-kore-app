import { Alert, Button } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import type { MeUserResponse } from '../../../shared/api/generated/model';
import { dayMonthTimeIn } from '../../../shared/date-texts';
import { ActionReason } from '../freeze/frozen-notice';
import { useFrozenAction } from '../freeze/use-account-freeze';
import { useRequestDataExport } from './use-request-data-export';

/**
 * Exportar os dados (Conta RN20 e RN21; Pena W6), na Minha conta e em Configurações › Acesso: o
 * link vai ao e-mail da conta, e nada é baixado aqui. Enquanto vale o Cancelar de uma troca de
 * e-mail, o botão fica `aria-disabled` com a data (484(3)); nos 7 dias da exclusão, com o motivo e
 * o Cancelar (RN09).
 */
export function ExportSection({ user }: { user: MeUserResponse }) {
  const { t } = useTranslation('account');
  const { t: tAccess } = useTranslation('access');
  const request = useRequestDataExport();
  const freeze = useFrozenAction();
  const now = new Date();
  const until =
    request.failure?.kind === 'recentAccessChange'
      ? request.failure.availableAt
      : (user.emailChange?.cancelableUntil ?? null);
  const lockedUntil = until !== null && Date.parse(until) > now.getTime() ? until : null;

  return (
    <section className="kore-account__section" aria-labelledby="kore-account-export">
      <h2 id="kore-account-export" className="kore-account__title">
        {t('export.title')}
      </h2>
      {request.sentTo === null ? (
        <>
          <p className="kore-account__text">{t('export.description')}</p>
          {lockedUntil !== null && (
            <p className="kore-account__hint" id="kore-account-export-locked">
              {t('export.recentEmailChange', {
                dateTime: dayMonthTimeIn({ at: lockedUntil, timezone: null, now }),
              })}
            </p>
          )}
          {request.failure?.kind === 'tooMany' && (
            <Alert tone="danger" role="alert">
              {t('export.tooMany')}
            </Alert>
          )}
          {request.failure?.kind === 'generic' && (
            <Alert tone="danger" role="alert">
              <strong>{tAccess('alerts.generic.title')}</strong>{' '}
              {tAccess('alerts.generic.description')}
            </Alert>
          )}
          <Button
            variant="secondary"
            size="lg"
            className="kore-account__submit"
            disabled={request.pending}
            aria-disabled={lockedUntil !== null || undefined}
            {...(lockedUntil !== null && { 'aria-describedby': 'kore-account-export-locked' })}
            onClick={() => {
              if (lockedUntil === null) request.submit();
            }}
            {...freeze.props({
              id: 'kore-account-export-frozen',
              ...(lockedUntil !== null && { describedBy: 'kore-account-export-locked' }),
            })}
          >
            {t('export.button')}
          </Button>
          <ActionReason action={freeze} id="kore-account-export-frozen" />
        </>
      ) : (
        <Alert tone="success" role="status" title={t('export.sent.title')}>
          {t('export.sent.description', { email: request.sentTo })}
        </Alert>
      )}
    </section>
  );
}
