import { Badge, Button, EmptyState, type BadgeTone } from '@kore-io/design';
import type { TFunction } from 'i18next';
import { Receipt } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { paths } from '../../../app/paths';
import type {
  AdminReferrerBalancesResponse,
  AdminReferrerStatementEntryResponse,
} from '../../../shared/api/generated/model';
import { hasLatePart, partsBadge, splitParts } from '../../../shared/commission-parts';
import { CommissionParts } from '../../../shared/components/commission-parts';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { ValueList, ValueRow } from '../../../shared/components/value-list';
import { formatCents } from '../../../shared/money';
import { kindInList } from '../billing/payment-texts';
import { fullDay, NO_DATA, shortDay } from '../wedding/wedding-texts';
import { CommissionDialog } from './commission-dialog';
import { TabContent } from './tab-content';

type Status = NonNullable<AdminReferrerStatementEntryResponse['status']>;

const TONES: Record<Status, BadgeTone> = {
  pending: 'warning',
  available: 'success',
  paid: 'success',
  reversed: 'neutral',
  blocked: 'danger',
  held: 'warning',
};

/**
 * A aba Comissões (Backoffice - cobrança RN08; Voz, página 11; decisões 351(6) e 423(9),
 * (10), (12) e (16)): os saldos e o extrato, comissões e ajustes num fio só. Bloquear e
 * Desbloquear, só do Admin.
 */
export function CommissionsTab({ referrerId, admin }: { referrerId: string; admin: boolean }) {
  const { t } = useTranslation('admin');
  // A hora de quando a aba abriu: o "09/09" só leva o ano fora do corrente.
  const [now] = useState(() => new Date());
  const area = useRef<HTMLDivElement>(null);
  const returnRef = useRef<HTMLElement | null>(null);
  const [asking, setAsking] = useState<AdminReferrerStatementEntryResponse | null>(null);
  return (
    <div ref={area} tabIndex={-1} className="kore-admin-referrer__commissions">
      <TabContent
        pick={(detail) => detail.statement}
        loading={t('referrer.commissions.loading')}
        pagination={t('referrer.commissions.pagination')}
      >
        {(statement, detail) => (
          <>
            <Balances balances={detail.referrer.balances} />
            {statement.total === 0 ? (
              <EmptyState icon={<Receipt />} title={t('referrer.commissions.empty')} titleAs="h2" />
            ) : (
              <Statement
                entries={statement.items}
                admin={admin}
                now={now}
                onAct={(entry, trigger) => {
                  returnRef.current = trigger;
                  setAsking(entry);
                }}
              />
            )}
          </>
        )}
      </TabContent>
      {asking && (
        <CommissionDialog
          referrerId={referrerId}
          commission={asking}
          returnFocusRef={returnRef}
          onDone={() => {
            returnRef.current = area.current;
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </div>
  );
}

function Balances({ balances }: { balances: AdminReferrerBalancesResponse }) {
  const { t } = useTranslation('admin');
  return (
    <ValueList className="kore-admin-referrer__balances">
      <ValueRow
        label={t('referrer.commissions.pending')}
        value={formatCents({ cents: balances.pendingCents })}
      />
      <ValueRow
        label={t('referrer.commissions.available')}
        value={formatCents({ cents: balances.availableCents })}
      />
      <ValueRow
        label={t('referrer.commissions.received')}
        value={formatCents({ cents: balances.receivedCents })}
      />
    </ValueList>
  );
}

interface RowProps {
  admin: boolean;
  now: Date;
  onAct: (entry: AdminReferrerStatementEntryResponse, trigger: HTMLElement) => void;
}

function Statement({
  entries,
  ...row
}: RowProps & { entries: AdminReferrerStatementEntryResponse[] }) {
  const { t } = useTranslation('admin');
  const header = {
    wedding: t('referrer.commissions.columns.wedding'),
    source: t('referrer.commissions.columns.source'),
    paid: t('referrer.commissions.columns.paid'),
    commission: t('referrer.commissions.columns.commission'),
    status: t('referrer.commissions.columns.status'),
    date: t('referrer.commissions.columns.date'),
  };
  const columns = [
    { id: 'wedding', header: header.wedding },
    { id: 'source', header: header.source },
    { id: 'paid', header: header.paid, size: { minRem: 7, maxPx: 120 } },
    { id: 'commission', header: header.commission, size: { minRem: 7.5, maxPx: 136 } },
    { id: 'status', header: header.status, size: { minRem: 11, maxPx: 220 } },
    { id: 'date', header: header.date, size: { minRem: 6, maxPx: 104 } },
  ];
  return (
    <DataTable label={t('referrer.tabs.commissions')} columns={columns} wide>
      {entries.map((entry) => (
        <DataTableRow key={`${entry.kind}-${entry.id}`}>
          <DataTableCell primary>
            <Subject entry={entry} />
          </DataTableCell>
          <DataTableCell label={header.source}>
            <Source entry={entry} admin={row.admin} />
          </DataTableCell>
          <DataTableCell label={header.paid}>
            {entry.baseAmountCents === null
              ? NO_DATA
              : formatCents({ cents: entry.baseAmountCents })}
          </DataTableCell>
          <DataTableCell label={header.commission}>
            {entry.ratePercent === null
              ? formatCents({ cents: entry.amountCents })
              : t('billing.detail.commission', {
                  value: formatCents({ cents: entry.amountCents }),
                  rate: entry.ratePercent,
                })}
          </DataTableCell>
          <DataTableCell label={header.status}>
            <State entry={entry} {...row} />
          </DataTableCell>
          <DataTableCell label={header.date}>{fullDay(entry.createdAt)}</DataTableCell>
        </DataTableRow>
      ))}
    </DataTable>
  );
}

/** O casal ou, no ajuste, o que ele é, com a nota e quem fez (423(10)). */
function Subject({ entry }: { entry: AdminReferrerStatementEntryResponse }) {
  const { t } = useTranslation('admin');
  const couple =
    entry.weddingId && entry.coupleNames ? (
      <Link
        className="kore-admin-referrer__link"
        to={paths.adminWedding.replace(':id', entry.weddingId)}
      >
        {entry.coupleNames}
      </Link>
    ) : null;
  if (entry.kind === 'commission') return couple ?? t('billing.erased');
  const name = entry.createdBy?.name;
  return (
    <span className="kore-admin-referrer__stack">
      <span>
        {t(
          entry.adjustmentReason === 'manual'
            ? 'referrer.commissions.manual'
            : 'referrer.commissions.reversal',
        )}
      </span>
      {couple}
      {entry.note && <span className="kore-admin-referrer__meta">{entry.note}</span>}
      {name && (
        <span className="kore-admin-referrer__meta">{t('referrer.commissions.by', { name })}</span>
      )}
    </span>
  );
}

/** "Publicação" ou "Extensão (3 meses)" e o código: o Admin abre o pagamento; o suporte só lê (423(2)). */
function Source({ entry, admin }: { entry: AdminReferrerStatementEntryResponse; admin: boolean }) {
  const { t } = useTranslation('admin');
  if (!entry.paymentKind) return NO_DATA;
  return (
    <span className="kore-admin-referrer__stack">
      <span>
        {kindInList({
          t,
          payment: { kind: entry.paymentKind, monthsCovered: entry.monthsCovered ?? 0 },
        })}
      </span>
      {entry.paymentId && entry.paymentCode ? (
        admin ? (
          <Link
            className="kore-admin-referrer__link"
            to={paths.adminPayment.replace(':id', entry.paymentId)}
          >
            {entry.paymentCode}
          </Link>
        ) : (
          <span>{entry.paymentCode}</span>
        )
      ) : null}
    </span>
  );
}

/** A legenda do selo: o motivo do bloqueio ou a data. Em partes, as datas são as das linhas. */
function stateCaption({
  entry,
  now,
  t,
}: {
  entry: AdminReferrerStatementEntryResponse;
  now: Date;
  t: TFunction<['admin', 'common']>;
}): string | null {
  const { status } = entry;
  if (status === 'blocked' && entry.blockReason) {
    return t(`referrer.commissions.blockReason.${entry.blockReason}`);
  }
  if (splitParts(entry.parts)) return null;
  // Atrasada, a data já passou (524(6)).
  if (status === 'pending' && hasLatePart(entry.parts)) {
    return t('common:commissionParts.lateSingle');
  }
  if (status === 'pending' && entry.availableAt) {
    return t('referrer.commissions.availableOn', {
      date: shortDay({ at: entry.availableAt, now }),
    });
  }
  if (status === 'paid' && entry.paidAt) {
    return t('referrer.commissions.paidOn', { date: shortDay({ at: entry.paidAt, now }) });
  }
  return null;
}

/** O selo com a legenda e o botão; no ajuste, o que acontece no próximo repasse. */
function State({
  entry,
  admin,
  now,
  onAct,
}: RowProps & { entry: AdminReferrerStatementEntryResponse }) {
  const { t } = useTranslation(['admin', 'common']);
  if (entry.kind === 'adjustment') {
    if (entry.payoutId) return NO_DATA;
    return t(entry.amountCents > 0 ? 'referrer.commissions.adds' : 'referrer.commissions.deducts');
  }
  const { status } = entry;
  if (!status) return NO_DATA;
  const parts = splitParts(entry.parts);
  const badge = parts && partsBadge({ status, parts });
  const caption = stateCaption({ entry, now, t });
  const action =
    status === 'blocked'
      ? 'unblockCommission'
      : status === 'pending' || status === 'available'
        ? 'blockCommission'
        : null;
  return (
    <span className="kore-admin-referrer__stack">
      <Badge tone={TONES[status]}>
        {badge
          ? t(`common:commissionParts.badge.${badge}`)
          : t(`billing.commissionStatus.${status}`)}
      </Badge>
      {caption && <span className="kore-admin-referrer__meta">{caption}</span>}
      {parts && (
        <CommissionParts
          status={status}
          parts={parts}
          day={(at) => shortDay({ at, now })}
          late={t('referrer.commissions.latePart')}
        />
      )}
      {admin && action && (
        <Button
          variant="secondary"
          // Os botões se repetem em cada linha: o leitor de tela ouve de qual comissão são.
          aria-description={`${entry.coupleNames ?? t('billing.erased')}, ${formatCents({ cents: entry.amountCents })}`}
          onClick={(event) => onAct(entry, event.currentTarget)}
        >
          {t(`referrer.${action}.button`)}
        </Button>
      )}
    </span>
  );
}
