import { EmptyState } from '@kore-io/design';
import { ChartColumn } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { MonthPointResponse } from '../../../shared/api/generated/model';
import { Panel } from '../../../shared/components/panel';
import { formatCents } from '../../../shared/money';
import { BarChart } from './bar-chart';
import {
  activationPercent,
  formatCount,
  formatPercent,
  isInProgress,
  monthAxis,
  monthName,
  monthWithYear,
} from './overview-texts';

/*
 * Os 3 gráficos de "Últimos 12 meses" da Visão geral (Backoffice - acesso RN04; Voz,
 * Backoffice; decisões 316(10) e 318(30)): o título, o subtítulo com o valor do mês, as
 * barras com o nome acessível, a legenda e a tabela visualmente oculta. Sem dado em nenhum
 * mês, "Ainda não há dados para mostrar.".
 */

function ChartCard({
  title,
  subtitle,
  empty,
  children,
}: {
  title: string;
  subtitle: string | null;
  empty: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation('admin');
  return (
    <Panel title={title} headingLevel={3} gap="md" className="kore-admin-chart">
      {empty ? (
        <EmptyState
          icon={<ChartColumn />}
          title={t('overview.charts.empty')}
          className="kore-admin-chart__empty"
        />
      ) : (
        <>
          {subtitle !== null && <p className="kore-admin-chart__subtitle">{subtitle}</p>}
          {children}
        </>
      )}
    </Panel>
  );
}

/** Os valores para o leitor de tela: a tabela visualmente oculta. */
function ChartTable({
  label,
  headers,
  rows,
}: {
  label: string;
  headers: string[];
  rows: { month: string; name: string; values: string[] }[];
}) {
  return (
    <div className="kore-admin-chart__table">
      <table aria-label={label}>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.month}>
              <th scope="row">{row.name}</th>
              {row.values.map((value, position) => (
                <td key={headers[position + 1]}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** O 1º e o último mês da série, para o nome acessível ("de outubro de 2025 a …"). */
function period(points: MonthPointResponse[]) {
  const first = points[0];
  const last = points.at(-1);
  return {
    from: first ? monthWithYear(first.month) : '',
    to: last ? monthWithYear(last.month) : '',
  };
}

/** Os valores de uma série, pelo mês. */
function byMonth(points: MonthPointResponse[]) {
  return new Map(points.map((point) => [point.month, point.value]));
}

/** Os criados e os publicados de cada mês, juntos pelo mês. */
function joined({
  created,
  published,
}: {
  created: MonthPointResponse[];
  published: MonthPointResponse[];
}) {
  const publishedBy = byMonth(published);
  return created.map((point) => ({
    month: point.month,
    created: point.value,
    published: publishedBy.get(point.month) ?? 0,
  }));
}

export function WeddingsChart({
  current,
  created,
  published,
  createdNow,
  publishedNow,
}: {
  /** O mês corrente ("2026-09"). */
  current: string;
  created: MonthPointResponse[];
  published: MonthPointResponse[];
  createdNow: number;
  publishedNow: number;
}) {
  const { t } = useTranslation('admin');
  const months = joined({ created, published });
  const label = t('overview.charts.weddings.label', period(created));
  const max = Math.max(0, ...months.flatMap((item) => [item.created, item.published]));

  return (
    <ChartCard
      title={t('overview.charts.weddings.title')}
      subtitle={t('overview.charts.weddings.subtitle', {
        month: monthName({ month: current, current }),
        created: t('overview.charts.weddings.createdCount', { count: createdNow }),
        published: t('overview.charts.weddings.publishedCount', { count: publishedNow }),
      })}
      empty={max === 0}
    >
      <BarChart
        label={label}
        series={['muted', 'main']}
        max={max}
        columns={months.map((item) => ({
          month: item.month,
          axis: monthAxis(item.month),
          tip: t('overview.charts.tip', {
            month: monthName({ month: item.month, current }),
            value: t('overview.charts.weddings.tipValue', {
              created: t('overview.charts.weddings.tipCreated', { count: item.created }),
              published: t('overview.charts.weddings.publishedCount', { count: item.published }),
            }),
          }),
          values: [item.created, item.published],
        }))}
      />
      <ul className="kore-admin-chart__legend">
        <li className="kore-admin-chart__key">
          <span className="kore-admin-chart__swatch kore-admin-chart__swatch--muted" aria-hidden />
          {t('overview.charts.weddings.created')}
        </li>
        <li className="kore-admin-chart__key">
          <span className="kore-admin-chart__swatch kore-admin-chart__swatch--main" aria-hidden />
          {t('overview.charts.weddings.published')}
        </li>
      </ul>
      <ChartTable
        label={label}
        headers={[
          t('overview.charts.month'),
          t('overview.charts.weddings.created'),
          t('overview.charts.weddings.published'),
        ]}
        rows={months.map((item) => ({
          month: item.month,
          name: monthName({ month: item.month, current }),
          values: [formatCount(item.created), formatCount(item.published)],
        }))}
      />
    </ChartCard>
  );
}

export function ActivationChart({
  current,
  created,
  activated,
  percentNow,
}: {
  current: string;
  created: MonthPointResponse[];
  /** Dos criados em cada mês, quantos já publicaram. */
  activated: MonthPointResponse[];
  percentNow: number | null;
}) {
  const { t } = useTranslation('admin');
  const activatedBy = byMonth(activated);
  const months = created.map((point) => {
    const percent = activationPercent({
      created: point.value,
      activated: activatedBy.get(point.month) ?? 0,
    });
    const inProgress = isInProgress({ month: point.month, current });
    const text = formatPercent(percent);
    return {
      month: point.month,
      percent,
      inProgress,
      // A marca vai junto do valor, na dica e na tabela do leitor de tela.
      text: inProgress ? t('overview.charts.activation.inProgressValue', { value: text }) : text,
      // Na tabela do leitor de tela, "61% (em andamento)"; na dica, "61% · em andamento".
      tableText: inProgress
        ? t('overview.charts.activation.inProgressCell', { value: text })
        : text,
    };
  });
  const label = t('overview.charts.activation.label', period(created));

  return (
    <ChartCard
      title={t('overview.charts.activation.title')}
      // Sem casamento criado no mês corrente, não há percentual para a frase.
      subtitle={
        percentNow === null
          ? null
          : t('overview.charts.activation.subtitle', {
              month: monthName({ month: current, current }),
              percent: formatPercent(percentNow),
            })
      }
      empty={months.every((item) => item.percent === null)}
    >
      {/* De 0 a 100%, sem eixo com números. */}
      <BarChart
        label={label}
        series={['main']}
        max={100}
        columns={months.map((item) => ({
          month: item.month,
          axis: monthAxis(item.month),
          tip: t('overview.charts.tip', {
            month: monthName({ month: item.month, current }),
            value: item.text,
          }),
          values: [item.percent],
          inProgress: item.inProgress,
        }))}
      />
      <ul className="kore-admin-chart__legend">
        <li className="kore-admin-chart__key">
          <span
            className="kore-admin-chart__swatch kore-admin-chart__swatch--progress"
            aria-hidden
          />
          {t('overview.charts.activation.inProgress')}
        </li>
      </ul>
      <p className="kore-admin-chart__note">{t('overview.charts.activation.legend')}</p>
      <ChartTable
        label={label}
        headers={[t('overview.charts.month'), t('overview.charts.activation.title')]}
        rows={months.map((item) => ({
          month: item.month,
          name: monthName({ month: item.month, current }),
          values: [item.tableText],
        }))}
      />
    </ChartCard>
  );
}

/** Só o Admin: o suporte não recebe a série da receita (decisão 69). */
export function RevenueChart({
  current,
  revenue,
  centsNow,
}: {
  current: string;
  revenue: MonthPointResponse[];
  centsNow: number;
}) {
  const { t } = useTranslation('admin');
  const label = t('overview.charts.revenue.label', period(revenue));
  const max = Math.max(0, ...revenue.map((point) => point.value));

  return (
    <ChartCard
      title={t('overview.charts.revenue.title')}
      subtitle={t('overview.charts.revenue.subtitle', {
        month: monthName({ month: current, current }),
        value: formatCents({ cents: centsNow }),
      })}
      empty={max === 0}
    >
      <BarChart
        label={label}
        series={['main']}
        max={max}
        columns={revenue.map((point) => ({
          month: point.month,
          axis: monthAxis(point.month),
          tip: t('overview.charts.tip', {
            month: monthName({ month: point.month, current }),
            value: formatCents({ cents: point.value }),
          }),
          values: [point.value],
        }))}
      />
      <p className="kore-admin-chart__note">{t('overview.charts.revenue.legend')}</p>
      <ChartTable
        label={label}
        headers={[t('overview.charts.month'), t('overview.charts.revenue.title')]}
        rows={revenue.map((point) => ({
          month: point.month,
          name: monthName({ month: point.month, current }),
          values: [formatCents({ cents: point.value })],
        }))}
      />
    </ChartCard>
  );
}
