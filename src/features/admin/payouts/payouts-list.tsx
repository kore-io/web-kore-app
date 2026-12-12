import { shownName } from '../../../shared/deleted-account';
import { Badge, Button } from '@kore-io/design';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { paths } from '../../../app/paths';
import type {
  AdminPayoutResponse,
  AdminPayoutsControllerListV1Status,
} from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { formatCents } from '../../../shared/money';
import { fullDay, NO_DATA } from '../wedding/wedding-texts';
import type { PayoutAction } from './payout-dialogs';
import { PayoutOutcome } from './payout-outcome';
import { PayoutStatusBadge } from './payout-status';
import { holdLines, releaseBlockText } from './payout-texts';

type OnAct = (action: PayoutAction, payout: AdminPayoutResponse, trigger: HTMLElement) => void;

/**
 * A fila de Repasses (Backoffice - cobrança RN09; decisão 424): Indicador · Perfil · Valor ·
 * Chave Pix · Pedido em; nos Retidos, o Motivo; no Histórico, quando e como terminou.
 * Cartões até 1279.
 */
export function PayoutsList({
  tab,
  payouts,
  onAct,
}: {
  tab: AdminPayoutsControllerListV1Status;
  payouts: AdminPayoutResponse[];
  onAct: OnAct;
}) {
  const { t } = useTranslation('admin');
  // A hora de quando a aba abriu: o "28/09" só leva o ano fora do corrente.
  const [now] = useState(() => new Date());
  const header = {
    referrer: t('payoutQueue.columns.referrer'),
    profile: t('payoutQueue.columns.profile'),
    amount: t('payoutQueue.columns.amount'),
    pixKey: t('payoutQueue.columns.pixKey'),
    requestedAt: t('payoutQueue.columns.requestedAt'),
    reason: t('payoutQueue.columns.reason'),
    closedAt: t('payoutQueue.columns.closedAt'),
    outcome: t('payoutQueue.columns.outcome'),
    actions: t('weddings.columns.actions'),
  };
  const columns = [
    { id: 'referrer', header: header.referrer },
    { id: 'profile', header: header.profile, size: { minRem: 6.5, maxPx: 120 } },
    { id: 'amount', header: header.amount, size: { minRem: 6, maxPx: 112 } },
    { id: 'pixKey', header: header.pixKey },
    { id: 'requestedAt', header: header.requestedAt, size: { minRem: 5.5, maxPx: 104 } },
    ...(tab === 'held' ? [{ id: 'reason', header: header.reason }] : []),
    ...(tab === 'history'
      ? [
          { id: 'closedAt', header: header.closedAt, size: { minRem: 7, maxPx: 144 } },
          { id: 'outcome', header: header.outcome },
        ]
      : [{ id: 'actions', header: header.actions, size: { minRem: 10, maxPx: 216 } }]),
  ];
  return (
    <DataTable
      label={t('payoutQueue.areaTabs.payouts')}
      columns={columns}
      wide
      className="kore-admin-payouts__table"
    >
      {payouts.map((payout) => (
        <DataTableRow key={payout.id}>
          <DataTableCell primary>
            <Link
              className="kore-admin-payouts__link"
              to={paths.adminPlanner.replace(':id', payout.referrer.id)}
            >
              {shownName(payout.referrer)}
            </Link>
            {payout.closing && (
              <span className="kore-admin-payouts__closing">
                <Badge tone="info">{t('payoutQueue.closing.badge')}</Badge>
                <span className="kore-admin-payouts__meta">
                  {t('payoutQueue.closing.badgeHelp')}
                </span>
              </span>
            )}
          </DataTableCell>
          <DataTableCell label={header.profile}>
            {t(`payoutQueue.profile.${payout.referrer.kind}`)}
          </DataTableCell>
          <DataTableCell label={header.amount}>
            {formatCents({ cents: payout.amountCents })}
          </DataTableCell>
          <DataTableCell label={header.pixKey} className="kore-admin-payouts__wrap">
            {payout.pixKeyMasked}
          </DataTableCell>
          <DataTableCell label={header.requestedAt}>{fullDay(payout.requestedAt)}</DataTableCell>
          {tab === 'held' && (
            <DataTableCell label={header.reason} className="kore-admin-payouts__wrap">
              <Reasons lines={holdLines({ t, payout, now })} />
            </DataTableCell>
          )}
          {tab === 'history' ? (
            <>
              <DataTableCell label={header.closedAt}>
                <Closed payout={payout} />
              </DataTableCell>
              <DataTableCell label={header.outcome} className="kore-admin-payouts__wrap">
                <PayoutOutcome payout={payout} />
              </DataTableCell>
            </>
          ) : (
            <DataTableCell label={header.actions}>
              <Actions payout={payout} onAct={onAct} />
            </DataTableCell>
          )}
        </DataTableRow>
      ))}
    </DataTable>
  );
}

function Reasons({ lines }: { lines: string[] }) {
  if (lines.length === 0) return NO_DATA;
  return (
    <span className="kore-admin-payouts__stack">
      {lines.map((line, index) => (
        // Duas comissões iguais do mesmo casal dão a mesma frase.
        <span key={`${index}-${line}`}>{line}</span>
      ))}
    </span>
  );
}

function Closed({ payout }: { payout: AdminPayoutResponse }) {
  const at = payout.paidAt ?? payout.rejectedAt;
  return (
    <span className="kore-admin-payouts__stack">
      <span>{at ? fullDay(at) : NO_DATA}</span>
      <PayoutStatusBadge status={payout.status} />
    </span>
  );
}

/** Pagar e Recusar no solicitado; Liberar e Recusar no retido; no em processamento, o selo. */
function Actions({ payout, onAct }: { payout: AdminPayoutResponse; onAct: OnAct }) {
  const { t } = useTranslation('admin');
  const reasonId = useId();
  // Os botões se repetem em cada linha: o leitor de tela ouve de qual repasse são.
  const about = `${shownName(payout.referrer)}, ${formatCents({ cents: payout.amountCents })}`;
  const button = (action: PayoutAction, disabled = false) => (
    <Button
      variant={action === 'reject' ? 'ghost' : 'secondary'}
      disabled={disabled}
      aria-description={about}
      {...(disabled && { 'aria-describedby': reasonId })}
      onClick={(event) => onAct(action, payout, event.currentTarget)}
    >
      {t(`payoutQueue.${action}.button`)}
    </Button>
  );
  if (payout.status === 'processing') {
    return (
      <span className="kore-admin-payouts__stack">
        <PayoutStatusBadge status="processing" />
        {payout.canRetry && button('retry')}
      </span>
    );
  }
  const blocked = payout.status === 'held' ? releaseBlockText({ t, payout }) : null;
  return (
    <span className="kore-admin-payouts__stack">
      <span className="kore-admin-payouts__actions">
        {payout.status === 'held' ? button('release', blocked !== null) : button('pay')}
        {button('reject')}
      </span>
      {blocked && (
        <span id={reasonId} className="kore-admin-payouts__meta">
          {blocked}
        </span>
      )}
    </span>
  );
}
