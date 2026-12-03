import { Select, Tab, Tabs } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';

/** As abas, pelo `?tab=` da API; a Repasses entra com a fila (423(4)). */
const REFERRER_TABS = ['weddings', 'commissions'] as const;
type ReferrerTab = (typeof REFERRER_TABS)[number];

export const readTab = (value: string | null): ReferrerTab =>
  REFERRER_TABS.find((tab) => tab === value) ?? 'weddings';

/**
 * As abas do detalhe; no celular, um Select. Trocar de aba não cria um passo no histórico e
 * leva junto os filtros da lista.
 */
export function ReferrerTabs({ current }: { current: ReferrerTab }) {
  const { t } = useTranslation('admin');
  const navigate = useNavigate();
  const state = useLocation().state as unknown;
  const to = (tab: ReferrerTab) => ({ search: tab === 'weddings' ? '' : `?tab=${tab}` });
  return (
    <>
      <Tabs aria-label={t('wedding.tabs.label')} className="kore-admin-referrer__tabs">
        {REFERRER_TABS.map((tab) => (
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
          void navigate(to(readTab(event.target.value)), { state, replace: true })
        }
      >
        {REFERRER_TABS.map((tab) => (
          <option key={tab} value={tab}>
            {t(`referrer.tabs.${tab}`)}
          </option>
        ))}
      </Select>
    </>
  );
}
