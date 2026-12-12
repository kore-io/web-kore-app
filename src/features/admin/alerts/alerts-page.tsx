import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Select,
  Spinner,
  Tab,
  Tabs,
  useToast,
} from '@kore-io/design';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { paths } from '../../../app/paths';
import {
  getAdminInsightsControllerAlertsV1QueryKey,
  useAdminInsightsControllerAlertsV1,
  useAdminInsightsControllerResolveV1,
} from '../../../shared/api/generated/admin/admin';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import type { AdminAlertResponse } from '../../../shared/api/generated/model';
import { ApiError } from '../../../shared/api/http-client';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { Pagination } from '../../../shared/components/pagination';
import { useAdminTitle } from '../layout/use-admin-title';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import { useLastPage, useTabPage } from '../wedding/use-tab-page';
import { WeddingBlockDialog } from '../weddings/wedding-block-dialog';
import { AssignOwnerDialog } from '../data-requests/assign-owner-dialog';
import {
  alertDetail,
  alertLogSearch,
  alertReferrerId,
  alertSubject,
  alertType,
  alertWhen,
  canBlock,
} from './alert-texts';

const STATUSES = ['open', 'resolved'] as const;
type Status = (typeof STATUSES)[number];

/**
 * Os Alertas (`/admin/alertas`; Backoffice - acesso RN12; Voz, página 19; decisão 415): os
 * Abertos e os Resolvidos, 50 por página, com Abrir no log, Bloquear e Resolver. Admin e
 * suporte; os de dinheiro a API não manda ao suporte.
 */
export function AdminAlertsPage() {
  const { t } = useTranslation('admin');
  useAdminTitle(t('nav.alerts'));
  const [search] = useSearchParams();
  const status: Status = search.get('status') === 'resolved' ? 'resolved' : 'open';
  const [page, setPage] = useTabPage();
  const navigate = useNavigate();
  const alerts = useAdminInsightsControllerAlertsV1(
    { status, page },
    {
      query: {
        // Ao trocar de página, a lista de antes fica; de aba, não: as colunas mudam.
        placeholderData: (previous, query) =>
          (query?.queryKey[1] as { status?: Status } | undefined)?.status === status
            ? keepPreviousData(previous)
            : undefined,
      },
    },
  );
  // O contador é o mesmo da Topbar.
  const open = useAdminInsightsControllerAlertsV1({ status: 'open' });
  useRefetchFailureToast(alerts);
  const data = alerts.data;
  const openCount = data?.openCount ?? open.data?.openCount;
  useLastPage({
    data: data ?? { total: 0, pageSize: 1 },
    page,
    setPage,
    busy: !data || alerts.isPlaceholderData,
  });
  const results = useRef<HTMLDivElement>(null);
  const [blocking, setBlocking] = useState<{
    alert: AdminAlertResponse;
    trigger: { current: HTMLElement | null };
  } | null>(null);

  // O foco volta ao botão da linha ou, com o alerta fechado, à lista.
  const ownerFocus = useRef<HTMLElement | null>(null);
  const [assigning, setAssigning] = useState<string | null>(null);

  const label = (tab: Status) =>
    tab === 'open' && openCount !== undefined
      ? t('alerts.tabs.openCount', { count: openCount })
      : t(`alerts.tabs.${tab}`);
  const to = (tab: Status) => ({ search: tab === 'open' ? '' : '?status=resolved' });

  return (
    <div className="kore-admin-alerts">
      <PageHeader
        title={t('nav.alerts')}
        {...(openCount !== undefined && { description: t('alerts.count', { count: openCount }) })}
      />
      <Tabs aria-label={t('alerts.tabs.label')} className="kore-admin-alerts__tabs">
        {STATUSES.map((tab) => (
          <Tab key={tab} asChild current={tab === status}>
            <Link to={to(tab)} replace>
              {label(tab)}
            </Link>
          </Tab>
        ))}
      </Tabs>
      {/* No celular, um Select no lugar das abas (Voz: "Abertos (3)"). */}
      <Select
        className="kore-admin-alerts__tab-select"
        aria-label={t('alerts.tabs.label')}
        value={status}
        onChange={(event) =>
          void navigate(to(event.target.value === 'resolved' ? 'resolved' : 'open'), {
            replace: true,
          })
        }
      >
        {STATUSES.map((tab) => (
          <option key={tab} value={tab}>
            {tab === 'open' && openCount !== undefined
              ? t('alerts.tabs.openOption', { count: openCount })
              : t(`alerts.tabs.${tab}`)}
          </option>
        ))}
      </Select>
      {/* Depois de resolver, a linha some: o foco fica na lista. */}
      <div ref={results} tabIndex={-1} className="kore-admin-alerts__results">
        {!data ? (
          alerts.isError ? (
            <LoadErrorNotice onRetry={() => void alerts.refetch()} />
          ) : (
            <div className="kore-admin-alerts__loading">
              <Spinner label={t('alerts.loading')} />
            </div>
          )
        ) : data.total === 0 ? (
          <EmptyState icon={<CircleCheck />} title={t(`alerts.empty.${status}`)} />
        ) : (
          <>
            <AlertsTable
              status={status}
              alerts={data.items}
              busy={alerts.isPlaceholderData}
              onResolved={() => results.current?.focus()}
              onBlock={(alert, trigger) => setBlocking({ alert, trigger: { current: trigger } })}
              onAssign={(alert, trigger) => {
                ownerFocus.current = trigger;
                setAssigning(alert.entityId);
              }}
            />
            {data.total > data.pageSize && (
              <Pagination
                page={data.page}
                pageSize={data.pageSize}
                total={data.total}
                onPageChange={setPage}
                labels={{
                  navigation: t('alerts.pagination'),
                  summary: (range) => t('weddings.pagination.summary', range),
                  previous: t('weddings.pagination.previous'),
                  next: t('weddings.pagination.next'),
                }}
              />
            )}
          </>
        )}
      </div>
      {assigning && (
        <AssignOwnerDialog
          organizationId={assigning}
          returnFocusRef={ownerFocus}
          onDone={() => {
            ownerFocus.current = results.current;
          }}
          onClose={() => setAssigning(null)}
        />
      )}
      {blocking?.alert.weddingId && (
        <WeddingBlockDialog
          wedding={{
            id: blocking.alert.weddingId,
            coupleNames: blocking.alert.coupleNames ?? '',
            blocked: false,
          }}
          returnFocusRef={blocking.trigger}
          onClose={() => setBlocking(null)}
        />
      )}
    </div>
  );
}

function AlertsTable({
  status,
  alerts,
  busy,
  onResolved,
  onBlock,
  onAssign,
}: {
  status: Status;
  alerts: AdminAlertResponse[];
  busy: boolean;
  onResolved: () => void;
  onBlock: (alert: AdminAlertResponse, trigger: HTMLElement) => void;
  onAssign: (alert: AdminAlertResponse, trigger: HTMLElement) => void;
}) {
  const { t } = useTranslation('admin');
  const last = status === 'open' ? 'actions' : 'resolution';
  const header = {
    type: t('alerts.columns.type'),
    subject: t('alerts.columns.subject'),
    detail: t('alerts.columns.detail'),
    date: t('alerts.columns.date'),
    status: t('alerts.columns.status'),
    last: t(`alerts.columns.${last}`),
  };
  const columns = [
    { id: 'type', header: header.type },
    { id: 'subject', header: header.subject },
    { id: 'detail', header: header.detail },
    { id: 'date', header: header.date, size: { minRem: 6.5, maxPx: 120 } },
    { id: 'status', header: header.status, size: { minRem: 5.5, maxPx: 104 } },
    { id: last, header: header.last, size: { minRem: 16.5, maxPx: 280 } },
  ];
  const now = new Date();
  return (
    <div aria-busy={busy}>
      <DataTable
        label={t('nav.alerts')}
        columns={columns}
        wide
        className="kore-admin-alerts__table"
      >
        {alerts.map((alert) => (
          <DataTableRow key={alert.id}>
            <DataTableCell primary>{alertType({ alert, t })}</DataTableCell>
            <DataTableCell label={header.subject}>
              <AlertSubject alert={alert} />
            </DataTableCell>
            <DataTableCell label={header.detail}>{alertDetail({ alert, t, now })}</DataTableCell>
            <DataTableCell label={header.date}>
              {alertWhen({ at: alert.createdAt, t, now })}
            </DataTableCell>
            <DataTableCell label={header.status}>
              <Badge tone={alert.status === 'open' ? 'warning' : 'success'}>
                {t(`alerts.status.${alert.status}`)}
              </Badge>
            </DataTableCell>
            <DataTableCell label={header.last} className="kore-admin-alerts__last">
              {status === 'open' ? (
                <Actions
                  alert={alert}
                  onResolved={onResolved}
                  onBlock={onBlock}
                  onAssign={onAssign}
                />
              ) : (
                <Resolution alert={alert} now={now} />
              )}
            </DataTableCell>
          </DataTableRow>
        ))}
      </DataTable>
    </div>
  );
}

function Resolution({ alert, now }: { alert: AdminAlertResponse; now: Date }) {
  const { t } = useTranslation('admin');
  if (!alert.resolvedAt) return null;
  const when = alertWhen({ at: alert.resolvedAt, t, now });
  return alert.resolvedByName
    ? t('alerts.resolvedBy', { when, name: alert.resolvedByName })
    : t('alerts.resolved', { when });
}

/** Os alertas de dinheiro cujas ações ficam no detalhe do pagamento (RN11; decisão 420(8)). */
const paymentOf = ({ type, entityType }: AdminAlertResponse) =>
  (type === 'gateway_amount_mismatch' || type === 'refund_failed') && entityType === 'payment';

/** O assunto; com o indicador, o nome é o link ao detalhe dele (441(1); 443(2)). */
function AlertSubject({ alert }: { alert: AdminAlertResponse }) {
  const { t } = useTranslation('admin');
  const subject = alertSubject({ alert, t });
  const referrerId = alertReferrerId({ alert });
  if (!subject || !referrerId) return <>{subject}</>;
  return (
    <Link
      className="kore-admin-alerts__subject-link"
      to={paths.adminPlanner.replace(':id', referrerId)}
    >
      {subject}
    </Link>
  );
}

/** Abrir no log, Bloquear (só nos de casamento; o suporte também) e Resolver, sem motivo. */
function Actions({
  alert,
  onResolved,
  onBlock,
  onAssign,
}: {
  alert: AdminAlertResponse;
  onResolved: () => void;
  onBlock: (alert: AdminAlertResponse, trigger: HTMLElement) => void;
  onAssign: (alert: AdminAlertResponse, trigger: HTMLElement) => void;
}) {
  const { t } = useTranslation('admin');
  // A indicação do responsável pela assessoria é só do Admin.
  const admin = useMeControllerMeV1().data?.user.platformRole === 'admin';
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const reread = () =>
    queryClient.invalidateQueries({ queryKey: getAdminInsightsControllerAlertsV1QueryKey() });
  // Um POST só (426(1) e 430).
  const lock = useRequestLock();
  const resolve = useAdminInsightsControllerResolveV1({
    mutation: {
      onSuccess: async () => {
        showToast({ tone: 'success', message: t('alerts.done') });
        onResolved();
        await reread();
      },
      onError: async (error: unknown) => {
        lock.release();
        const status = error instanceof ApiError ? error.status : undefined;
        // Alguém resolveu antes: o aviso próprio, e a linha sai da lista (426(1)).
        if (status === 409) {
          showToast({ tone: 'danger', message: t('alerts.alreadyResolved') });
          onResolved();
        } else {
          showError();
        }
        // No 404, o papel deixou de vê-lo: a lista também relê (316(17)).
        if (status === 409 || status === 404) await reread();
      },
    },
  });
  const type = alertType({ alert, t });
  const subject = alertSubject({ alert, t });
  // Os botões se repetem em cada linha: o leitor de tela ouve de qual alerta são.
  const about = subject ? t('alerts.about', { type, subject }) : type;
  return (
    <span className="kore-admin-alerts__actions">
      <Button asChild variant="ghost">
        <Link
          to={{ pathname: paths.adminLog, search: alertLogSearch(alert) }}
          state={
            alert.weddingId && alert.coupleNames
              ? { wedding: { id: alert.weddingId, name: alert.coupleNames } }
              : null
          }
          aria-description={about}
        >
          {t('alerts.openLog')}
        </Link>
      </Button>
      {paymentOf(alert) && (
        <Button asChild variant="ghost">
          <Link to={paths.adminPayment.replace(':id', alert.entityId)} aria-description={about}>
            {t('alerts.openPayment')}
          </Link>
        </Button>
      )}
      {alert.type === 'payout_failed' && (
        <Button asChild variant="ghost">
          <Link to={paths.adminPayouts} aria-description={about}>
            {t('alerts.openPayout')}
          </Link>
        </Button>
      )}
      {admin && alert.type === 'organization_without_owner' && (
        <Button
          variant="ghost"
          aria-description={about}
          onClick={(event) => onAssign(alert, event.currentTarget)}
        >
          {t('alerts.assignOwner')}
        </Button>
      )}
      {canBlock(alert) && (
        <Button
          variant="ghost"
          className="kore-admin-alerts__block"
          aria-description={about}
          onClick={(event) => onBlock(alert, event.currentTarget)}
        >
          {t('weddings.menu.block')}
        </Button>
      )}
      <Button
        variant="ghost"
        aria-description={about}
        disabled={resolve.isPending || resolve.isSuccess}
        aria-busy={resolve.isPending || undefined}
        onClick={() => lock.run(() => resolve.mutate({ id: alert.id }))}
      >
        {t('alerts.resolve')}
      </Button>
    </span>
  );
}
