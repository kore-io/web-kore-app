import { Tab, Tabs } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { paths } from '../../../app/paths';
import { useAdminPayoutsControllerListV1 } from '../../../shared/api/generated/admin/admin';

/**
 * As abas Cerimonialistas | Repasses, só do Admin (decisões 423(4) e 424): o número é o total
 * de Solicitados, que inclui os em processamento.
 */
export function AreaTabs({ current }: { current: 'referrers' | 'payouts' }) {
  const { t } = useTranslation('admin');
  const requested = useAdminPayoutsControllerListV1({ status: 'requested' });
  const count = requested.data?.total;
  return (
    <Tabs aria-label={t('payoutQueue.areaTabs.label')}>
      <Tab asChild current={current === 'referrers'}>
        <Link to={paths.adminPlanners}>{t('payoutQueue.areaTabs.referrers')}</Link>
      </Tab>
      <Tab asChild current={current === 'payouts'}>
        <Link to={paths.adminPayouts}>
          {count === undefined
            ? t('payoutQueue.areaTabs.payouts')
            : t('payoutQueue.areaTabs.payoutsCount', { count })}
        </Link>
      </Tab>
    </Tabs>
  );
}
