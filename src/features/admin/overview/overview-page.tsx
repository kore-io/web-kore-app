import { PageHeader, Spinner, StatCard, useToast } from '@kore-io/design';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdminInsightsControllerOverviewV1 } from '../../../shared/api/generated/admin/admin';
import type { AdminOverviewResponse } from '../../../shared/api/generated/model';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { formatCents } from '../../../shared/money';
import { formatRsvpPercent } from '../../../shared/rsvp-percent';
import { useAdminTitle } from '../layout/use-admin-title';
import { ActivationChart, RevenueChart, WeddingsChart } from './overview-charts';
import { formatCount, formatPercent, monthHeading } from './overview-texts';

/**
 * A Visão geral do Backoffice (`/admin`; Backoffice - acesso RN04; Voz, Backoffice, página
 * 03; decisões 69, 79, 230 D17, 316(10) e 318(30)): os números do mês e os gráficos dos
 * últimos 12 meses. O que é dinheiro a API não manda ao suporte, e a tela só mostra o que
 * vem. Sem vendedores (fora do lançamento).
 */
export function AdminOverviewPage() {
  const { t } = useTranslation('admin');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  useAdminTitle(t('nav.overview'));
  const overview = useAdminInsightsControllerOverviewV1();
  const data = overview.data;

  // A releitura que falha mantém os números na tela e avisa (318(30)); cada falha, uma vez.
  const failedAt = overview.isError && data ? overview.errorUpdatedAt : null;
  const warned = useRef<number | null>(null);
  useEffect(() => {
    if (failedAt === null || warned.current === failedAt) return;
    warned.current = failedAt;
    showToast({
      tone: 'danger',
      message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
    });
  }, [failedAt, showToast, tAccess]);

  return (
    <div className="kore-admin-overview">
      <PageHeader
        title={t('nav.overview')}
        description={data ? monthHeading(data.month) : undefined}
      />
      {data ? (
        <>
          <Numbers data={data} />
          <Charts data={data} />
        </>
      ) : overview.isError ? (
        <LoadErrorNotice onRetry={() => void overview.refetch()} />
      ) : (
        <div className="kore-admin-overview__loading">
          <Spinner label={t('overview.charts.loading')} />
        </div>
      )}
    </div>
  );
}

/** O maior valor que cabe no número grande do cartão mais estreito ("R$ 99.999,99"). */
const MAX_BIG_VALUE_LENGTH = 12;

function Numbers({ data }: { data: AdminOverviewResponse }) {
  const { t } = useTranslation('admin');
  const { revenue, payoutsRequested } = data;
  const revenueTotal = revenue
    ? formatCents({ cents: revenue.publicationsCents + revenue.extensionsCents })
    : '';
  return (
    <div className="kore-admin-overview__cards">
      <StatCard
        label={t('overview.cards.created.label')}
        value={formatCount(data.weddingsCreated)}
        detail={t('overview.cards.created.detail', { count: data.weddingsPublished })}
      />
      <StatCard
        label={t('overview.cards.activation.label')}
        value={formatPercent(data.activationPercent)}
        detail={
          // O mês corrente é sempre uma coorte ainda aberta (decisão 387).
          <span className="kore-admin-overview__lines">
            <span>{t('overview.cards.activation.detail')}</span>
            <span>{t('overview.charts.activation.inProgress')}</span>
          </span>
        }
      />
      {revenue && (
        <StatCard
          {...(revenueTotal.length > MAX_BIG_VALUE_LENGTH && {
            className: 'kore-admin-overview__long-value',
          })}
          label={t('overview.cards.revenue.label')}
          value={revenueTotal}
          detail={
            <span className="kore-admin-overview__lines">
              <span>
                {t('overview.cards.revenue.publications', {
                  value: formatCents({ cents: revenue.publicationsCents }),
                })}
              </span>
              <span>
                {t('overview.cards.revenue.extensions', {
                  value: formatCents({ cents: revenue.extensionsCents }),
                })}
              </span>
              <span>{t('overview.cards.revenue.note')}</span>
            </span>
          }
        />
      )}
      <StatCard
        label={t('overview.cards.planners.label')}
        value={formatCount(data.plannersActive)}
        detail={t('overview.cards.planners.detail', { count: data.plannersNew })}
      />
      {payoutsRequested && (
        <StatCard
          label={t('overview.cards.payouts.label')}
          value={formatCount(payoutsRequested.count)}
          detail={t('overview.cards.payouts.detail', {
            value: formatCents({ cents: payoutsRequested.amountCents }),
          })}
        />
      )}
      <StatCard
        label={t('overview.cards.rsvp.label')}
        value={
          data.rsvpAveragePercent === null
            ? formatPercent(null)
            : formatRsvpPercent({ percent: data.rsvpAveragePercent })
        }
        detail={t('overview.cards.rsvp.detail')}
      />
      <StatCard label={t('overview.cards.alerts.label')} value={formatCount(data.openAlerts)} />
    </div>
  );
}

function Charts({ data }: { data: AdminOverviewResponse }) {
  const { t } = useTranslation('admin');
  const { month: current, revenue } = data;
  const { created, published, activated, revenueCents } = data.charts;
  return (
    <section className="kore-admin-overview__charts" aria-labelledby="kore-admin-charts">
      <h2 id="kore-admin-charts" className="kore-admin-overview__title">
        {t('overview.charts.title')}
      </h2>
      <div className="kore-admin-overview__grid">
        <WeddingsChart
          current={current}
          created={created}
          published={published}
          createdNow={data.weddingsCreated}
          publishedNow={data.weddingsPublished}
        />
        <ActivationChart
          current={current}
          created={created}
          activated={activated}
          percentNow={data.activationPercent}
        />
        {revenueCents && revenue && (
          <RevenueChart
            current={current}
            revenue={revenueCents}
            centsNow={revenue.publicationsCents + revenue.extensionsCents}
          />
        )}
      </div>
    </section>
  );
}
