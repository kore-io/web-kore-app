import { Select, Tab, Tabs } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';

/** As abas, pelo `?tab=` da API (decisão 316(2)); a Cobrança é só do Admin (420(19)). */
export const WEDDING_TABS = ['general', 'numbers', 'guests', 'billing', 'log'] as const;
export type WeddingTab = (typeof WEDDING_TABS)[number];

export const readTab = (value: string | null): WeddingTab =>
  WEDDING_TABS.find((tab) => tab === value) ?? 'general';

/**
 * As abas do detalhe; no celular, um Select (Navegação do Backoffice; decisão 395(11)). Trocar
 * de aba não cria um passo no histórico e leva junto os filtros da lista.
 */
export function WeddingTabs({ current, admin }: { current: WeddingTab; admin: boolean }) {
  const { t } = useTranslation('admin');
  const tabs = WEDDING_TABS.filter((tab) => admin || tab !== 'billing');
  const navigate = useNavigate();
  const state = useLocation().state as unknown;
  const to = (tab: WeddingTab) => ({ search: tab === 'general' ? '' : `?tab=${tab}` });
  return (
    <>
      <Tabs aria-label={t('wedding.tabs.label')} className="kore-admin-wedding__tabs">
        {tabs.map((tab) => (
          <Tab key={tab} asChild current={tab === current}>
            <Link to={to(tab)} state={state} replace>
              {t(`wedding.tabs.${tab}`)}
            </Link>
          </Tab>
        ))}
      </Tabs>
      <Select
        className="kore-admin-wedding__tab-select"
        aria-label={t('wedding.tabs.label')}
        value={current}
        onChange={(event) =>
          void navigate(to(readTab(event.target.value)), { state, replace: true })
        }
      >
        {tabs.map((tab) => (
          <option key={tab} value={tab}>
            {t(`wedding.tabs.${tab}`)}
          </option>
        ))}
      </Select>
    </>
  );
}
