import {
  Alert,
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Spinner,
  StatCard,
  Tab,
  Tabs,
  type BadgeTone,
} from '@kore-io/design';
import type { TFunction } from 'i18next';
import { ChevronDown, CreditCard } from 'lucide-react';
import { keepPreviousData } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import type {
  AdjustmentLineResponse,
  CommissionBalancesResponse,
  CommissionLineResponse,
  MyReferrerResponse,
  PayoutsResponse,
  ReferrerCommissionsControllerListV1View,
  WeddingCommissionsResponse,
} from '../../../shared/api/generated/model';
import {
  useMyReferrerControllerReferrerV1,
  useReferrerCommissionsControllerListV1,
} from '../../../shared/api/generated/planner/planner';
import { usePayoutsControllerListV1 } from '../../../shared/api/generated/referral/referral';
import { hasLatePart, partsBadge, splitParts } from '../../../shared/commission-parts';
import { CommissionParts } from '../../../shared/components/commission-parts';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { Pagination } from '../../../shared/components/pagination';
import { DEFAULT_TIMEZONE } from '../../../shared/date-texts';
import { formatCents } from '../../../shared/money';
import { payoutBlock, PayoutRequest } from './payout-request';
import { PayoutsList, showPayoutRow } from './payouts-list';
import { dayIn, numericDay } from '../../billing/payments/payments-texts';

/** As comissões e o prazo de liberação seguem o fuso de São Paulo (Comissões RN02). */
const TIMEZONE = DEFAULT_TIMEZONE;

type Status = CommissionLineResponse['status'];

/**
 * Os selos (Comissões RN07; textos-f3 B6): Aguardando liberação e Retida em amarelo,
 * Disponível e Paga em verde, Estornada neutra e Bloqueada em vermelho (316, "Fora das 17").
 */
const STATUS_TONES: Record<Status, BadgeTone> = {
  pending: 'warning',
  available: 'success',
  paid: 'success',
  reversed: 'neutral',
  blocked: 'danger',
  held: 'warning',
};

/** O dia curto de um instante, no fuso das comissões: "09/09", com o ano fora do corrente. */
function shortDay({ at, now }: { at: string; now: Date }): string {
  return numericDay({ day: dayIn({ at, timezone: TIMEZONE }), timezone: TIMEZONE, now });
}

/** "28/09", sem o ano, como no "Paga em" (Voz, Comissões). */
function dayMonth({ at }: { at: string }): string {
  const [, month, date] = dayIn({ at, timezone: TIMEZONE }).split('-');
  return `${date}/${month}`;
}

/** O nome do casamento, ou a lápide do expurgado (Retenção RN03; revisão técnica B5-8). */
function WeddingName({
  item,
}: {
  item: Pick<CommissionLineResponse, 'weddingId' | 'coupleNames' | 'weddingPurged' | 'clickable'>;
}) {
  const { t } = useTranslation('planner');
  if (item.weddingPurged || !item.coupleNames) return <>{t('commissions.purged')}</>;
  // O casamento que ela ainda vê abre o detalhe em Meus casamentos (Comissões RN07).
  if (item.clickable && item.weddingId) {
    return (
      <Link
        className="kore-commissions__wedding"
        to={`${paths.plannerArea}?casamento=${encodeURIComponent(item.weddingId)}`}
      >
        {item.coupleNames}
      </Link>
    );
  }
  return <>{item.coupleNames}</>;
}

/**
 * Comissões (`/cerimonialista/comissoes`, a rota dos e-mails; Comissões do indicador RN02 e
 * RN07; App do Cerimonialista, Penpot 07; textos-f3 B6; decisões 266(2), 284(3), 315 e 346):
 * - os saldos Disponível · Aguardando liberação · Já recebido, com "R$ 0,00 (R$ 158,04 em
 *   repasse)" enquanto há pedido e as legendas que os dados já dão (346(2));
 * - o Extrato, nas abas Por pagamento e Por casamento (346(1): as colunas que a API tem);
 * - os selos, as legendas da Retida e da Bloqueada, o ajuste em vermelho, a lápide e o vazio;
 * - sem subtítulo e sem nenhum percentual (315; 346(4)).
 * - sem os dados para receber, o Alert "Cadastre seu CPF ou CNPJ e sua chave Pix para
 *   receber." com o Cadastrar, que leva a Dados para receber (Repasse RN02; E17; 358(1)).
 * - o Pedir repasse, num cartão depois dos saldos, com o motivo quando ela não pode pedir, e o
 *   Dialog (Repasse RN01 e RN04; E19);
 * - a lista Repasses, com a situação, os retidos pelo motivo, o recusado e Ver comprovante
 *   (RN06, RN07 e RN09).
 */
export function CommissionsPage() {
  const { t } = useTranslation('planner');
  const [view, setView] = useState<ReferrerCommissionsControllerListV1View>('payment');
  const [page, setPage] = useState(1);
  // Ao trocar de aba ou de página, a tela segue com os dados de antes até os novos chegarem:
  // as abas não somem e o foco fica no botão (sugestão do Crivo).
  const list = useReferrerCommissionsControllerListV1(
    { view, page },
    { query: { placeholderData: keepPreviousData } },
  );
  // O que o Pedir repasse exige (Repasse RN04): o mínimo, os repasses ligados e o intervalo.
  const payouts = usePayoutsControllerListV1();
  // Os dados para receber (Repasse RN02): o Alert e a legenda do pedido (350(11)).
  const referrer = useMyReferrerControllerReferrerV1();
  const navigate = useNavigate();
  const data = list.data;
  // O repasse aberto do PAYOUT_OPEN (247(2)): com a lista relida e na tela, a tela leva à linha.
  const shownPayout = useRef<string | null>(null);
  useEffect(() => {
    const payoutId = shownPayout.current;
    if (!payoutId || !payouts.data?.items.some((item) => item.id === payoutId)) return;
    shownPayout.current = null;
    showPayoutRow(payoutId);
  }, [payouts.data]);

  const canRequest =
    data !== undefined &&
    canRequestPayout({ balances: data.balances, payouts: payouts.data, referrer: referrer.data });

  return (
    <div className="kore-commissions">
      <PageHeader title={t('commissions.title')} />
      {list.isError ? (
        <LoadErrorNotice onRetry={() => void list.refetch()} />
      ) : !data ? (
        <div className="kore-commissions__loading">
          <Spinner label={t('commissions.loading')} />
        </div>
      ) : (
        <>
          {/* Só com alguma comissão: o pedido é no primeiro recebimento (Repasse RN02). */}
          {referrer.data && !referrer.data.payoutDataComplete && data.total > 0 && (
            <div className="kore-commissions__notice">
              <Alert tone="warning" className="kore-commissions__notice-alert">
                {t('payoutData.missing')}
              </Alert>
              <Button
                variant="secondary"
                className="kore-commissions__notice-action"
                onClick={() => void navigate(paths.plannerPayoutData)}
              >
                {t('payoutData.register')}
              </Button>
            </div>
          )}
          <Balances
            balances={data.balances}
            canRequest={canRequest}
            action={
              <PayoutRequest
                balances={data.balances}
                payouts={payouts.data}
                referrer={referrer.data}
                // O repasse aberto do PAYOUT_OPEN (247(2)): a lista relida, a tela leva à linha.
                onShowPayout={(payoutId) => {
                  shownPayout.current = payoutId;
                  void payouts.refetch();
                }}
              />
            }
          />
          <section
            className="kore-commissions__statement"
            aria-labelledby="kore-commissions-statement"
          >
            <h2 id="kore-commissions-statement" className="kore-commissions__title">
              {t('commissions.statement')}
            </h2>
            <Tabs aria-label={t('commissions.tabs.label')}>
              {(['payment', 'wedding'] as const).map((tab) => (
                <Tab key={tab} asChild current={view === tab}>
                  <button
                    type="button"
                    onClick={() => {
                      setView(tab);
                      setPage(1);
                    }}
                  >
                    {t(`commissions.tabs.${tab}`)}
                  </button>
                </Tab>
              ))}
            </Tabs>
            {data.total === 0 ? (
              <EmptyState
                icon={<CreditCard />}
                title={t('commissions.empty.title')}
                description={t('commissions.empty.description')}
              />
            ) : data.view === 'payment' ? (
              // A tabela segue a resposta, e não a aba: na troca, os dados de antes ficam na
              // tela até os novos chegarem (keepPreviousData).
              <>
                <PartsHelp
                  items={data.items as (CommissionLineResponse | AdjustmentLineResponse)[]}
                />
                <ByPayment
                  items={data.items as (CommissionLineResponse | AdjustmentLineResponse)[]}
                />
              </>
            ) : (
              <ByWedding
                items={data.items as WeddingCommissionsResponse[]}
                canRequest={canRequest}
              />
            )}
            {data.total > data.pageSize && (
              <Pagination
                page={data.page}
                pageSize={data.pageSize}
                total={data.total}
                onPageChange={setPage}
                labels={{
                  navigation: t('commissions.pagination.navigation'),
                  summary: (range) => t('commissions.pagination.summary', range),
                  previous: t('commissions.pagination.previous'),
                  next: t('commissions.pagination.next'),
                }}
              />
            )}
          </section>
          {payouts.data && <PayoutsList items={payouts.data.items} canRequest={canRequest} />}
        </>
      )}
    </div>
  );
}

/**
 * "já pode pedir o repasse" só quando o pedido é possível (Repasse RN04; bloqueante do Crivo
 * no E16): os repasses ligados, o saldo a partir do mínimo, sem repasse em aberto, fora do
 * intervalo entre pedidos, com os dados para receber e sem a troca da chave Pix em carência
 * (350(11)). Sem a leitura dos repasses ou dos dados, a legenda não aparece.
 */
export function canRequestPayout({
  balances,
  payouts,
  referrer,
}: {
  balances: CommissionBalancesResponse;
  payouts: PayoutsResponse | undefined;
  referrer: Pick<MyReferrerResponse, 'payoutDataComplete'> | undefined;
}): boolean {
  if (!payouts || !referrer) return false;
  // A mesma regra do Pedir repasse (E19): a legenda só aparece com o botão habilitado.
  return payoutBlock({ balances, payouts, referrer }) === null;
}

/** O ajuste com o sinal: "−R$ 50,02" e "+R$ 50,02" (351(2)). */
function signedCents({ cents }: { cents: number }): string {
  const text = formatCents({ cents });
  return cents > 0 ? `+${text}` : text;
}

/** Os saldos (Comissões RN02 e RN07; 266(2); 346(2)). */
function Balances({
  balances,
  canRequest,
  action,
}: {
  balances: CommissionBalancesResponse;
  canRequest: boolean;
  /** O cartão do Pedir repasse, depois dos saldos (Penpot 07; E19). */
  action: ReactNode;
}) {
  const { t } = useTranslation('planner');
  const now = new Date();
  const available = formatCents({ cents: balances.availableCents });
  const inPayout =
    balances.inPayoutCents > 0 ? formatCents({ cents: balances.inPayoutCents }) : null;
  // O ajuste sem repasse já está no saldo (346(2)) e vem antes da legenda do pedido, as duas
  // juntas por " · " (350(9); 351(2)); o ajuste positivo leva o "+".
  const legend =
    balances.adjustmentsCents !== 0
      ? t(
          canRequest
            ? 'commissions.balances.withAdjustmentCanRequest'
            : 'commissions.balances.withAdjustment',
          { amount: signedCents({ cents: balances.adjustmentsCents }) },
        )
      : canRequest
        ? t('commissions.balances.canRequest')
        : null;
  return (
    <div className="kore-commissions__balances">
      <StatCard
        label={t('commissions.balances.available')}
        value={
          inPayout ? (
            <>
              {available}
              {/* Até 1279, o "(R$ 86,82 em repasse)" segue o valor; de 1280 em diante, com o
                  quarto cartão, ele desce para a linha da legenda (362(5)). */}
              <span className="kore-commissions__in-payout--value">
                {' '}
                {t('commissions.balances.inPayoutPart', { inPayout })}
              </span>
            </>
          ) : (
            available
          )
        }
        detail={
          legend || inPayout ? (
            <>
              {inPayout && (
                <span className="kore-commissions__in-payout--detail">
                  {t('commissions.balances.inPayoutPart', { inPayout })}
                </span>
              )}
              {legend}
            </>
          ) : undefined
        }
      />
      <StatCard
        label={t('commissions.balances.pending')}
        value={formatCents({ cents: balances.pendingCents })}
        detail={
          // A próxima liberação (346(2); 349(1)): a data mais próxima das comissões que ainda
          // aguardam, que a API manda pronta no fuso de São Paulo (nextReleaseAt).
          balances.pendingCents === 0
            ? t('commissions.balances.nothingPending')
            : balances.nextReleaseAt
              ? t(
                  balances.late ? 'commissions.balances.nextAndLate' : 'commissions.balances.next',
                  {
                    date: numericDay({ day: balances.nextReleaseAt, timezone: TIMEZONE, now }),
                  },
                )
              : // Só há parcela atrasada: sem data, e nunca "nada a liberar" (524(6)).
                balances.late
                ? t('commissions.balances.late')
                : undefined
        }
      />
      <StatCard
        label={t('commissions.balances.received')}
        value={formatCents({ cents: balances.receivedCents })}
        detail={
          balances.paidPayouts > 0
            ? t('commissions.balances.payouts', { count: balances.paidPayouts })
            : undefined
        }
      />
      {action}
    </div>
  );
}

/** O selo e a legenda de uma comissão (Comissões RN02, RN06 e RN07; 284(3)). */
function statusCaption({
  item,
  now,
  t,
}: {
  item: CommissionLineResponse;
  now: Date;
  t: TFunction<['planner', 'common']>;
}): { label: string; caption: string | null } {
  switch (item.status) {
    case 'pending':
      return {
        label: t('commissions.status.pending'),
        // Atrasada, a data já passou: a linha diz que atrasou, sem data (524(6)).
        caption: hasLatePart(item.parts)
          ? t('common:commissionParts.lateSingle')
          : t('commissions.caption.pending', { date: shortDay({ at: item.availableAt, now }) }),
      };
    case 'paid':
      return {
        label: t('commissions.status.paid', {
          date: item.paidAt ? dayMonth({ at: item.paidAt }) : '',
        }),
        caption: null,
      };
    case 'blocked':
      return { label: t('commissions.status.blocked'), caption: t('commissions.caption.blocked') };
    case 'held':
      // A legenda pelo motivo (444(4)): a contestação e o reembolso pedido não dizem o mesmo;
      // sem motivo (o pagamento já reembolsado), só o selo.
      return {
        label: t('commissions.status.held'),
        caption:
          item.holdReason === 'dispute'
            ? t('commissions.caption.held')
            : item.holdReason === 'refund'
              ? t('commissions.caption.heldRefund')
              : null,
      };
    default:
      return { label: t(`commissions.status.${item.status}`), caption: null };
  }
}

/**
 * Por que a comissão vem em partes, acima da lista e fechado: só com alguma comissão dividida
 * na página (decisões 524 e 526).
 */
function PartsHelp({ items }: { items: (CommissionLineResponse | AdjustmentLineResponse)[] }) {
  const { t } = useTranslation('planner');
  const split = items.flatMap((item) =>
    item.kind === 'commission' ? (splitParts(item.parts) ?? []) : [],
  );
  if (split.length === 0) return null;
  return (
    <details className="kore-commissions__help">
      <summary className="kore-commissions__help-title">
        {t('commissions.partsHelp.title')}
        <ChevronDown aria-hidden="true" className="kore-commissions__help-icon" />
      </summary>
      <div className="kore-commissions__help-body">
        <p>{t('commissions.partsHelp.text')}</p>
        <p>{t('commissions.partsHelp.dates')}</p>
        {split.some(hasLatePart) && <p>{t('commissions.partsHelp.late')}</p>}
        <h3 className="kore-commissions__help-question">
          {t('commissions.partsHelp.advance.title')}
        </h3>
        <p>{t('commissions.partsHelp.advance.text')}</p>
      </div>
    </details>
  );
}

/** Por pagamento (Comissões RN07): uma linha por comissão e por ajuste. */
function ByPayment({ items }: { items: (CommissionLineResponse | AdjustmentLineResponse)[] }) {
  const { t } = useTranslation('planner');
  const now = new Date();
  const header = {
    wedding: t('commissions.columns.wedding'),
    payment: t('commissions.columns.payment'),
    base: t('commissions.columns.base'),
    commission: t('commissions.columns.commission'),
    status: t('commissions.columns.status'),
    date: t('commissions.columns.date'),
  };
  return (
    <DataTable
      label={t('commissions.tabs.payment')}
      columns={[
        { id: 'wedding', header: header.wedding },
        { id: 'payment', header: header.payment, size: 'sm' },
        { id: 'base', header: header.base, size: 'sm', align: 'end' },
        { id: 'commission', header: header.commission, size: 'sm', align: 'end' },
        { id: 'status', header: header.status, size: 'lg' },
        { id: 'date', header: header.date, size: 'xs' },
      ]}
    >
      {items.map((item) =>
        item.kind === 'adjustment' ? (
          // O ajuste: linha negativa, em vermelho, sem selo (Comissões RN07).
          <DataTableRow key={item.adjustmentId} className="kore-commissions__adjustment">
            {/* O casal do ajuste (347(2)); o manual não tem casamento, e fica "—". */}
            <DataTableCell primary>
              {item.weddingPurged ? t('commissions.purged') : (item.coupleNames ?? '—')}
            </DataTableCell>
            <DataTableCell label={header.payment}>
              {t(`commissions.adjustment.${item.reason}`)}
            </DataTableCell>
            <DataTableCell label={header.base} align="end">
              —
            </DataTableCell>
            <DataTableCell label={header.commission} align="end">
              {/* O ajuste positivo leva o "+", como na legenda do Disponível (357(1)). */}
              <span className={item.amountCents < 0 ? 'kore-commissions__negative' : undefined}>
                {signedCents({ cents: item.amountCents })}
              </span>
            </DataTableCell>
            <DataTableCell label={header.status}>
              {/* Sem repasse, o ajuste desconta ou soma no próximo (RN07; 351(6)). */}
              {item.payoutStatus === null && item.amountCents !== 0 && (
                <span className="kore-commissions__caption">
                  {t(
                    item.amountCents < 0
                      ? 'commissions.adjustment.next'
                      : 'commissions.adjustment.nextAdd',
                  )}
                </span>
              )}
            </DataTableCell>
            <DataTableCell label={header.date}>
              {shortDay({ at: item.createdAt, now })}
            </DataTableCell>
          </DataTableRow>
        ) : (
          <CommissionRow key={item.commissionId} item={item} now={now} header={header} />
        ),
      )}
    </DataTable>
  );
}

function CommissionRow({
  item,
  now,
  header,
}: {
  item: CommissionLineResponse;
  now: Date;
  header: Record<'payment' | 'base' | 'commission' | 'status' | 'date', string>;
}) {
  const { t } = useTranslation(['planner', 'common']);
  const parts = splitParts(item.parts);
  const badge = parts && partsBadge({ status: item.status, parts });
  const { label, caption } = statusCaption({ item, now, t });
  // Em partes, as datas e os valores são os das linhas; a legenda fica só no que está parado.
  const shownCaption = parts && item.status === 'pending' ? null : caption;
  return (
    <DataTableRow>
      <DataTableCell primary>
        <WeddingName item={item} />
      </DataTableCell>
      <DataTableCell label={header.payment}>
        {t(`commissions.paymentKind.${item.paymentKind}`)}
      </DataTableCell>
      <DataTableCell label={header.base} align="end">
        {formatCents({ cents: item.baseAmountCents })}
      </DataTableCell>
      <DataTableCell label={header.commission} align="end">
        {item.ratePercent > 0
          ? t('commissions.withRate', {
              value: formatCents({ cents: item.amountCents }),
              rate: item.ratePercent,
            })
          : formatCents({ cents: item.amountCents })}
      </DataTableCell>
      <DataTableCell label={header.status}>
        <span
          className={
            parts || hasLatePart(item.parts)
              ? 'kore-commissions__status kore-commissions__status--end'
              : 'kore-commissions__status'
          }
        >
          <Badge tone={STATUS_TONES[item.status]}>
            {badge ? t(`common:commissionParts.badge.${badge}`) : label}
          </Badge>
          {shownCaption && <span className="kore-commissions__caption">{shownCaption}</span>}
          {parts && (
            <CommissionParts
              status={item.status}
              parts={parts}
              day={(at) => shortDay({ at, now })}
            />
          )}
        </span>
      </DataTableCell>
      <DataTableCell label={header.date}>{shortDay({ at: item.createdAt, now })}</DataTableCell>
    </DataTableRow>
  );
}

/**
 * A legenda do casal: se já pode pedir, a próxima liberação e o atraso. Das datas, só a mais
 * próxima: um pagamento em partes pode ter 12 (524).
 */
function weddingLegend({
  item,
  canRequest,
  now,
  t,
}: {
  item: WeddingCommissionsResponse;
  canRequest: boolean;
  now: Date;
  t: TFunction<'planner'>;
}): string | null {
  // Instantes em UTC no mesmo formato: a ordem do texto é a do tempo.
  const [next] = [...item.releaseDates].sort();
  const date = next && shortDay({ at: next, now });
  if (item.availableCents > 0 && canRequest) {
    if (date) return t('commissions.wedding.canRequestAndNext', { date });
    return t(
      item.late ? 'commissions.wedding.canRequestAndLate' : 'commissions.wedding.canRequest',
    );
  }
  if (date) {
    return t(item.late ? 'commissions.balances.nextAndLate' : 'commissions.balances.next', {
      date,
    });
  }
  if (item.late) return t('commissions.balances.late');
  return item.availableCents > 0 ? null : t('commissions.wedding.nothing');
}

/**
 * Por casamento (Comissões RN07; 346(1)): a soma por casal, com a legenda do que já dá para
 * pedir e da próxima liberação, ou "nada a liberar agora"; e Origem, Pagamentos, Já recebido
 * e o Total em destaque (346(1); Penpot 07).
 */
function ByWedding({
  items,
  canRequest,
}: {
  items: WeddingCommissionsResponse[];
  /** O pedido é possível pelo saldo total (347(3)): senão, a linha disponível fica só no valor. */
  canRequest: boolean;
}) {
  const { t } = useTranslation('planner');
  const now = new Date();
  const header = {
    wedding: t('commissions.columns.wedding'),
    origin: t('commissions.columns.origin'),
    payments: t('commissions.columns.payments'),
    pending: t('commissions.columns.pending'),
    available: t('commissions.columns.available'),
    received: t('commissions.columns.received'),
    total: t('commissions.columns.total'),
  };
  const money = (cents: number) => (cents > 0 ? formatCents({ cents }) : '—');
  return (
    // As 7 colunas não cabem no computador estreito com a Sidebar: cartões até 1280 px.
    <DataTable
      wide
      label={t('commissions.tabs.wedding')}
      columns={[
        { id: 'wedding', header: header.wedding },
        { id: 'origin', header: header.origin, size: 'sm' },
        { id: 'payments', header: header.payments, size: 'sm', align: 'end' },
        { id: 'pending', header: header.pending, size: 'sm', align: 'end' },
        { id: 'available', header: header.available, size: 'sm', align: 'end' },
        { id: 'received', header: header.received, size: 'sm', align: 'end' },
        { id: 'total', header: header.total, size: 'sm', align: 'end' },
      ]}
    >
      {items.map((item, index) => {
        const legend = weddingLegend({ item, canRequest, now, t });
        return (
          <DataTableRow key={item.weddingId ?? `apagado-${index}`}>
            <DataTableCell primary>
              <span className="kore-commissions__status">
                <WeddingName item={item} />
                {legend && <span className="kore-commissions__caption">{legend}</span>}
              </span>
            </DataTableCell>
            <DataTableCell label={header.origin}>
              {item.referralSource ? t(`commissions.origin.${item.referralSource}`) : '—'}
            </DataTableCell>
            {/* No cartão, "1 pagamento" (Voz; decisão 350(13)); na tabela, o número. */}
            <DataTableCell
              label={header.payments}
              align="end"
              cardText={t('commissions.wedding.payments', { count: item.paymentsCount })}
            >
              {item.paymentsCount}
            </DataTableCell>
            <DataTableCell label={header.pending} align="end">
              {money(item.pendingCents)}
            </DataTableCell>
            <DataTableCell label={header.available} align="end">
              {/* O negativo (o ajuste do casal a descontar) em vermelho, sem legenda; o "—" só
                  no zero (353(1)). */}
              {item.availableCents < 0 ? (
                <span className="kore-commissions__negative">
                  {formatCents({ cents: item.availableCents })}
                </span>
              ) : (
                money(item.availableCents)
              )}
            </DataTableCell>
            <DataTableCell label={header.received} align="end">
              {money(item.receivedCents)}
            </DataTableCell>
            <DataTableCell label={header.total} align="end">
              <strong className="kore-commissions__total">
                {formatCents({ cents: item.totalCents })}
              </strong>
            </DataTableCell>
          </DataTableRow>
        );
      })}
    </DataTable>
  );
}
