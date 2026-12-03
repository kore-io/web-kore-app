import { PageHeader, Spinner } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { useAdminSettingsControllerReadV1 } from '../../../shared/api/generated/admin/admin';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useAdminTitle } from '../layout/use-admin-title';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import { CurrentValues } from './current-values';
import { IntegrationsSection } from './integrations-section';
import { ReferralSection } from './referral-section';

/**
 * As Configurações do Backoffice (`/admin/configuracoes`; Backoffice - cobrança RN10; Voz,
 * Backoffice, páginas 21 e 22), só do Admin: os Valores vigentes, a Indicação e as Integrações.
 */
export function AdminSettingsPage() {
  const { t } = useTranslation('admin');
  useAdminTitle(t('nav.settings'));
  const settings = useAdminSettingsControllerReadV1();
  const data = settings.data;
  useRefetchFailureToast(settings);

  return (
    <div className="kore-admin-page">
      <PageHeader title={t('nav.settings')} />
      {data ? (
        <div className="kore-admin-settings">
          <CurrentValues values={data.current} />
          <div className="kore-admin-settings__column">
            <ReferralSection referral={data.referral} />
            <IntegrationsSection integrations={data.integrations} />
          </div>
        </div>
      ) : settings.isError ? (
        <LoadErrorNotice onRetry={() => void settings.refetch()} />
      ) : (
        <div className="kore-admin-settings__loading">
          <Spinner label={t('settings.loading')} />
        </div>
      )}
    </div>
  );
}
