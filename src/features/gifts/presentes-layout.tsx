import { Divider, PageHeader, Tab, Tabs } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useMatch } from 'react-router';
import { useAreaPaths } from '../../app/area';

/**
 * Moldura de Presentes (Navegação da Área do Casal; molde de GuestsLayout):
 * título "Presentes" e as abas da área (Lista de presentes, Informados e Chave Pix).
 */
export function PresentesLayout() {
  const area = useAreaPaths();
  const { t } = useTranslation('gifts');
  const onPixKey = useMatch({ path: area.giftsPixKey, end: false }) !== null;
  const onDeclared = useMatch({ path: area.giftsDeclared, end: false }) !== null;

  return (
    <div className="kore-gifts">
      <PageHeader title={t('title')} />
      <div className="kore-gifts__tabs">
        <Tabs aria-label={t('tabs.label')}>
          <Tab asChild current={!onPixKey && !onDeclared}>
            <Link to={area.gifts}>{t('tabs.list')}</Link>
          </Tab>
          <Tab asChild current={onDeclared}>
            <Link to={area.giftsDeclared}>{t('tabs.declared')}</Link>
          </Tab>
          <Tab asChild current={onPixKey}>
            <Link to={area.giftsPixKey}>{t('tabs.pixKey')}</Link>
          </Tab>
        </Tabs>
        <Divider />
      </div>
      <Outlet />
    </div>
  );
}
