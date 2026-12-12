import { EmptyState, PageHeader, Select, Spinner, Tab, Tabs } from '@kore-io/design';
import { keepPreviousData } from '@tanstack/react-query';
import { Banknote } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useAdminPayoutsControllerListV1 } from '../../../shared/api/generated/admin/admin';
import type {
  AdminPayoutResponse,
  AdminPayoutsControllerListV1Status,
} from '../../../shared/api/generated/model';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { Pagination } from '../../../shared/components/pagination';
import { useAdminTitle } from '../layout/use-admin-title';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import { AreaTabs } from '../referrers/area-tabs';
import { useLastPage, useTabPage } from '../wedding/use-tab-page';
import { ClosingChecks } from './closing-checks';
import { PayoutDialog, type PayoutAction } from './payout-dialogs';
import { PayoutsList } from './payouts-list';

const TABS = ['requested', 'held', 'history'] as const;

const to = (tab: AdminPayoutsControllerListV1Status) => ({
  search: tab === 'requested' ? '' : `?tab=${tab}`,
});

/**
 * A fila de Repasses (`/admin/cerimonialistas/repasses`; Backoffice - cobrança RN09; decisão
 * 424): Solicitados · Retidos · Histórico (no celular, um Select), 50 por página. Só do Admin.
 */
export function AdminPayoutsPage() {
  const { t } = useTranslation('admin');
  useAdminTitle(t('adminOnly.payoutsTitle'));
  const [search] = useSearchParams();
  const tab = TABS.find((item) => item === search.get('tab')) ?? 'requested';
  const [page, setPage] = useTabPage();
  const navigate = useNavigate();
  const list = useAdminPayoutsControllerListV1(
    { status: tab, ...(page > 1 && { page }) },
    {
      query: {
        // Ao trocar de página, a lista de antes fica; de aba, não: as colunas mudam.
        placeholderData: (previous, query) =>
          (query?.queryKey[1] as { status?: string } | undefined)?.status === tab
            ? keepPreviousData(previous)
            : undefined,
      },
    },
  );
  useRefetchFailureToast(list);
  const data = list.data;
  // A conferência não é de uma aba: a última lista fica enquanto a outra carrega.
  const [checks, setChecks] = useState(data?.closingChecks);
  if (data && data.closingChecks !== checks) setChecks(data.closingChecks);
  useLastPage({
    data: data ?? { total: 0, pageSize: 1 },
    page,
    setPage,
    busy: !data || list.isPlaceholderData,
  });
  const results = useRef<HTMLDivElement>(null);
  const returnRef = useRef<HTMLElement | null>(null);
  const [asking, setAsking] = useState<{
    action: PayoutAction;
    payout: AdminPayoutResponse;
  } | null>(null);

  return (
    <div className="kore-admin-payouts">
      <PageHeader title={t('nav.planners')} />
      {/* Quantos há na aba, só para o leitor de tela (424(17)). */}
      <p role="status" className="kore-admin-payouts__sr-only">
        {data && data.total > 0 ? t('payoutQueue.count', { count: data.total }) : ''}
      </p>
      <AreaTabs current="payouts" />
      {checks && <ClosingChecks checks={checks} />}
      <Tabs aria-label={t('payoutQueue.tabs.label')} className="kore-admin-payouts__tabs">
        {TABS.map((item) => (
          <Tab key={item} asChild current={item === tab}>
            <Link to={to(item)} replace>
              {t(`payoutQueue.tabs.${item}`)}
            </Link>
          </Tab>
        ))}
      </Tabs>
      <Select
        className="kore-admin-payouts__tab-select"
        aria-label={t('payoutQueue.tabs.label')}
        value={tab}
        onChange={(event) =>
          void navigate(to(TABS.find((item) => item === event.target.value) ?? 'requested'), {
            replace: true,
          })
        }
      >
        {TABS.map((item) => (
          <option key={item} value={item}>
            {t(`payoutQueue.tabs.${item}`)}
          </option>
        ))}
      </Select>
      {/* Depois de uma ação, a linha pode sumir: o foco fica na lista. */}
      <div ref={results} tabIndex={-1} className="kore-admin-payouts__results">
        {!data ? (
          list.isError ? (
            <LoadErrorNotice onRetry={() => void list.refetch()} />
          ) : (
            <div className="kore-admin-payouts__loading">
              <Spinner label={t('payoutQueue.loading')} />
            </div>
          )
        ) : data.total === 0 ? (
          <EmptyState icon={<Banknote />} title={t(`payoutQueue.empty.${tab}`)} />
        ) : (
          <>
            <PayoutsList
              tab={tab}
              payouts={data.items}
              onAct={(action, payout, trigger) => {
                returnRef.current = trigger;
                setAsking({ action, payout });
              }}
            />
            {data.total > data.pageSize && (
              <Pagination
                page={data.page}
                pageSize={data.pageSize}
                total={data.total}
                onPageChange={setPage}
                labels={{
                  navigation: t('payoutQueue.pagination'),
                  summary: (range) => t('weddings.pagination.summary', range),
                  previous: t('weddings.pagination.previous'),
                  next: t('weddings.pagination.next'),
                }}
              />
            )}
          </>
        )}
      </div>
      {asking && (
        <PayoutDialog
          action={asking.action}
          payout={asking.payout}
          returnFocusRef={returnRef}
          onDone={() => {
            returnRef.current = results.current;
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </div>
  );
}
