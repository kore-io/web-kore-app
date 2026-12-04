import { Select, Tab, Tabs } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';

/** As abas, pelo `?tab=` da API; a Repasses é só do Admin (424). */
const REFERRER_TABS = ['weddings', 'commissions', 'payouts'] as const;
type ReferrerTab = (typeof REFERRER_TABS)[number];

const tabsOf = (admin: boolean) => REFERRER_TABS.filter((tab) => admin || tab !== 'payouts');

export const readTab = ({ value, admin }: { value: string | null; admin: boolean }): ReferrerTab =>
  tabsOf(admin).find((tab) => tab === value) ?? 'weddings';

/**
 * As abas do detalhe; no celular, um Select. Trocar de aba não cria um passo no histórico e
 * leva junto os filtros da lista.
 */
export function ReferrerTabs({ current, admin }: { current: ReferrerTab; admin: boolean }) {
  const tabs = tabsOf(admin);
  const { t } = useTranslation('admin');
  const navigate = useNavigate();
  const state = useLocation().state as unknown;
  const to = (tab: ReferrerTab) => ({ search: tab === 'weddings' ? '' : `?tab=${tab}` });
  return (
    <>
      <Tabs aria-label={t('wedding.tabs.label')} className="kore-admin-referrer__tabs">
        {tabs.map((tab) => (
          <Tab key={tab} asChild current={tab === current}>
            <Link to={to(tab)} state={state} replace>
              {t(`referrer.tabs.${tab}`)}
            </Link>
          </Tab>
        ))}
      </Tabs>
      <Select
        className="kore-admin-referrer__tab-select"
        aria-label={t('wedding.tabs.label')}
        value={current}
        onChange={(event) =>
          void navigate(to(readTab({ value: event.target.value, admin })), { state, replace: true })
        }
      >
        {tabs.map((tab) => (
          <option key={tab} value={tab}>
            {t(`referrer.tabs.${tab}`)}
          </option>
        ))}
      </Select>
    </>
  );
}
