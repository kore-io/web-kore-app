import { PageHeader, Tab, Tabs } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useAreaPaths } from '../../../app/area';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import { PlannerAccessSettingsPage } from '../../planner/pages/planner-access-settings-page';

/**
 * Configurações › Acesso na área do casal (`/app/configuracoes/acesso`; G1 RN10;
 * decisão 396(3)): o cabeçalho e as abas das Configurações do casal sobre o mesmo corpo da
 * tela da cerimonialista, com Formas de entrar e Sair de todos os aparelhos (Login RN09).
 */
export function CoupleAccessSettingsPage() {
  const area = useAreaPaths();
  const { t } = useTranslation('planner');
  const { t: tNotifications } = useTranslation('notifications');
  const { t: tBilling } = useTranslation('billing');
  const me = useMeControllerMeV1();
  const description = me.data
    ? [me.data.user.name, me.data.user.email].filter(Boolean).join(' · ')
    : undefined;

  return (
    <div className="kore-settings">
      <PageHeader title={tNotifications('settings.title')} description={description} />
      <Tabs aria-label={tNotifications('settings.tabs')}>
        <Tab asChild>
          <Link to={area.settingsNotifications}>{tNotifications('settings.tab')}</Link>
        </Tab>
        <Tab asChild>
          <Link to={area.settingsWedding}>{tBilling('weddingSettings.tab')}</Link>
        </Tab>
        <Tab asChild current>
          <Link to={area.settingsAccess}>{t('settings.access')}</Link>
        </Tab>
      </Tabs>
      <PlannerAccessSettingsPage />
    </div>
  );
}
