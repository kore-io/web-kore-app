import { useFrozenAction, useFrozenError } from '../../account/freeze/use-account-freeze';
import { ActionReason } from '../../account/freeze/frozen-notice';
import { Alert, Button, Dialog, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CommissionBalancesResponse,
  MyReferrerResponse,
  PayoutsResponse,
} from '../../../shared/api/generated/model';
import {
  getMyReferrerControllerReferrerV1QueryKey,
  getReferrerCommissionsControllerListV1QueryKey,
} from '../../../shared/api/generated/planner/planner';
import {
  getPayoutsControllerListV1QueryKey,
  payoutsControllerRequestV1,
} from '../../../shared/api/generated/referral/referral';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { DEFAULT_TIMEZONE, dayMonthIn, dayMonthTimeIn, oneDot } from '../../../shared/date-texts';
import { useIdempotencyKeys } from '../../../shared/idempotency';
import { formatCents, formatRulePrice } from '../../../shared/money';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';

/** O repasse aberto (um por vez): `requested`, `held` ou `processing` (RN04; 247(2)). */
const OPEN_STATUSES = new Set(['requested', 'held', 'processing']);

/** O que impede o pedido agora (RN01 e RN04), sem o texto. */
type PayoutBlockKind =
  'disabled' | 'dataMissing' | 'keyChange' | 'open' | 'tooSoon' | 'belowMinimum';

/**
 * O que impede o Pedir repasse, na ordem das recusas do servidor (POST
 * /v1/me/referrer/payouts): os repasses desligados (RN01), os dados faltando, a troca da chave
 * em carência, o repasse aberto, os 30 dias e o mínimo (RN04). Nulo: ela pode pedir. A legenda
 * "já pode pedir o repasse" segue a mesma regra (347(1); 350(10) e (11)).
 */
export function payoutBlock({
  balances,
  payouts,
  referrer,
}: {
  balances: Pick<CommissionBalancesResponse, 'availableCents' | 'inPayoutCents'>;
  payouts: PayoutsResponse;
  referrer: Pick<MyReferrerResponse, 'payoutDataComplete'>;
}): PayoutBlockKind | null {
  if (!payouts.payoutsEnabled) return 'disabled';
  if (!referrer.payoutDataComplete) return 'dataMissing';
  if (payouts.pixKeyActiveFrom) return 'keyChange';
  if (balances.inPayoutCents > 0 || payouts.items.some((item) => OPEN_STATUSES.has(item.status))) {
    return 'open';
  }
  if (payouts.nextRequestAt) return 'tooSoon';
  if (balances.availableCents < payouts.minimumCents) return 'belowMinimum';
  return null;
}

/** O motivo do Pedir repasse desabilitado, abaixo do botão; nulo: ela pode pedir. */
export function payoutBlockReason({
  t,
  balances,
  payouts,
  referrer,
  now,
}: {
  t: TFunction<'planner'>;
  balances: Pick<CommissionBalancesResponse, 'availableCents' | 'inPayoutCents'>;
  payouts: PayoutsResponse;
  referrer: Pick<MyReferrerResponse, 'payoutDataComplete'>;
  now: Date;
}): string | null {
  switch (payoutBlock({ balances, payouts, referrer })) {
    case null:
      return null;
    case 'disabled':
      return t('commissions.request.disabled');
    case 'dataMissing':
      return t('commissions.request.dataMissing');
    case 'keyChange':
      return t('commissions.request.keyChange', {
        date: dayMonthTimeIn({
          at: payouts.pixKeyActiveFrom ?? '',
          timezone: DEFAULT_TIMEZONE,
          now,
        }),
      });
    case 'open':
      return t('commissions.request.open');
    case 'tooSoon':
      // "26 de out." já termina em ponto: um só no fim da frase.
      return oneDot(
        t('commissions.request.tooSoon', {
          date: dayMonthIn({ at: payouts.nextRequestAt ?? '', timezone: DEFAULT_TIMEZONE, now }),
        }),
      );
    case 'belowMinimum':
      return belowMinimum({ t, availableCents: balances.availableCents, payouts });
  }
}

/** "Você pode pedir o repasse a partir de R$ 50. Faltam R$ 12,40." */
function belowMinimum({
  t,
  availableCents,
  payouts,
}: {
  t: TFunction<'planner'>;
  availableCents: number;
  payouts: Pick<PayoutsResponse, 'minimumCents'>;
}): string {
  return t('commissions.request.belowMinimum', {
    minimum: formatRulePrice({ cents: payouts.minimumCents }),
    missing: formatCents({ cents: payouts.minimumCents - Math.max(availableCents, 0) }),
  });
}

/** O número de um campo do corpo de erro da API (ex.: o `amountCents` do valor mudado). */
function bodyNumber({ error, field }: { error: unknown; field: string }): number | null {
  if (!(error instanceof ApiError)) return null;
  const body: unknown = error.body;
  if (typeof body !== 'object' || body === null || !(field in body)) return null;
  const value = (body as Record<string, unknown>)[field];
  return typeof value === 'number' ? value : null;
}

/** Um texto de um campo do corpo de erro da API (ex.: o `payoutId` do repasse aberto). */
function bodyText({ error, field }: { error: unknown; field: string }): string | null {
  if (!(error instanceof ApiError)) return null;
  const body: unknown = error.body;
  if (typeof body !== 'object' || body === null || !(field in body)) return null;
  const value = (body as Record<string, unknown>)[field];
  return typeof value === 'string' ? value : null;
}

/**
 * O cartão do Pedir repasse, ao lado dos saldos (Penpot 07): o botão e, quando ela não pode
 * pedir, o motivo abaixo dele (RN01 e RN04). O botão abre o Dialog "Pedir o repasse de R$
 * 158,04?" / "O valor vai para a chave Pix jul***@…" / Cancelar · Pedir repasse (textos da Pena)
 * e o POST leva a `Idempotency-Key` da intenção e o `expectedAmountCents` (247(1)):
 * - o Toast "Repasse de R$ 158,04 solicitado.";
 * - `409 PAYOUT_AMOUNT_CHANGED`: o título com o valor novo e o Alert "O valor mudou. Confira o
 *   novo valor antes de pedir o repasse." (decisão 318, item 13). O saldo abaixo do mínimo
 *   não chega aqui: o servidor confere o mínimo antes e responde `PAYOUT_BELOW_MINIMUM`, que
 *   vai ao Toast com o texto do mínimo;
 * - `409 PAYOUT_OPEN`: o Toast de Erro e a tela leva à linha do repasse aberto (247(2));
 * - as outras recusas: o motivo no Toast de Erro, e a tela relê os saldos e os repasses.
 */
export function PayoutRequest({
  balances,
  payouts,
  referrer,
  onShowPayout,
}: {
  balances: CommissionBalancesResponse;
  payouts: PayoutsResponse | undefined;
  referrer: MyReferrerResponse | undefined;
  /** Leva à linha de um repasse na lista Repasses (o aberto, no `PAYOUT_OPEN`). */
  onShowPayout: (payoutId: string) => void;
}) {
  const { t } = useTranslation('planner');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const keys = useIdempotencyKeys();
  const [open, setOpen] = useState(false);
  const [amountCents, setAmountCents] = useState(balances.availableCents);
  const [changed, setChanged] = useState(false);
  const [sending, setSending] = useState(false);
  // Um toque, um envio (430).
  const lock = useRequestLock();
  const freeze = useFrozenAction();
  const handleFrozen = useFrozenError();

  if (!payouts || !referrer) return null;
  const settings = payouts;
  const reason = payoutBlockReason({ t, balances, payouts, referrer, now: new Date() });
  const amount = formatCents({ cents: amountCents });

  function refresh() {
    for (const queryKey of [
      getReferrerCommissionsControllerListV1QueryKey(),
      getPayoutsControllerListV1QueryKey(),
      getMyReferrerControllerReferrerV1QueryKey(),
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  }

  function openDialog() {
    setAmountCents(balances.availableCents);
    setChanged(false);
    setOpen(true);
  }

  function failWith({ message }: { message: string }) {
    setOpen(false);
    refresh();
    showToast({ tone: 'danger', message });
  }

  async function confirm() {
    const body = { expectedAmountCents: amountCents };
    setSending(true);
    try {
      const payout = await payoutsControllerRequestV1(body, {
        headers: keys.headersFor({ target: 'payout', body }),
      });
      keys.reset();
      setOpen(false);
      refresh();
      showToast({
        tone: 'success',
        message: t('commissions.request.done', {
          amount: formatCents({ cents: payout.amountCents }),
        }),
      });
    } catch (error) {
      const code = apiErrorCode({ error });
      // A falha de rede reaproveita a chave no próximo toque; a resposta definitiva, não.
      if (error instanceof ApiError) keys.reset();
      if (handleFrozen(error)) {
        setOpen(false);
        return;
      }
      if (code === 'PAYOUT_AMOUNT_CHANGED') {
        const current = bodyNumber({ error, field: 'amountCents' });
        if (current !== null) {
          setAmountCents(current);
          setChanged(true);
          refresh();
          return;
        }
      }
      if (code === 'PAYOUT_OPEN') {
        const payoutId = bodyText({ error, field: 'payoutId' });
        failWith({ message: t('commissions.request.open') });
        if (payoutId) onShowPayout(payoutId);
        return;
      }
      const reasons: Record<string, string | undefined> = {
        PAYOUTS_DISABLED: t('commissions.request.disabled'),
        PAYOUT_DATA_MISSING: t('commissions.request.dataMissing'),
      };
      const known = code ? reasons[code] : undefined;
      if (known) {
        failWith({ message: known });
        return;
      }
      if (
        code === 'PIX_KEY_CHANGE_PENDING' ||
        code === 'PAYOUT_TOO_SOON' ||
        code === 'PAYOUT_BELOW_MINIMUM'
      ) {
        // O motivo com a data ou o valor do servidor aparece no cartão, relido.
        const date =
          bodyText({ error, field: 'activeFrom' }) ?? bodyText({ error, field: 'nextRequestAt' });
        const now = new Date();
        failWith({
          message:
            code === 'PIX_KEY_CHANGE_PENDING' && date
              ? t('commissions.request.keyChange', {
                  date: dayMonthTimeIn({ at: date, timezone: DEFAULT_TIMEZONE, now }),
                })
              : code === 'PAYOUT_TOO_SOON' && date
                ? oneDot(
                    t('commissions.request.tooSoon', {
                      date: dayMonthIn({ at: date, timezone: DEFAULT_TIMEZONE, now }),
                    }),
                  )
                : belowMinimum({
                    t,
                    availableCents: bodyNumber({ error, field: 'balanceCents' }) ?? 0,
                    payouts: settings,
                  }),
        });
        return;
      }
      failWith({
        message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="kore-commissions__request">
      <Button
        size="lg"
        disabled={reason !== null}
        onClick={openDialog}
        {...freeze.props({ id: 'kore-payout-frozen' })}
      >
        {t('commissions.request.action')}
      </Button>
      {/* Na exclusão da conta, o motivo dela passa à frente dos outros. */}
      {reason && !freeze.frozen && <p className="kore-commissions__request-reason">{reason}</p>}
      <ActionReason action={freeze} id="kore-payout-frozen" />
      <Dialog
        open={open}
        onOpenChange={(next) => !sending && setOpen(next)}
        stackActions
        title={t('commissions.request.dialog.title', { amount })}
        description={t('commissions.request.dialog.text', { key: referrer.pixKeyMasked ?? '' })}
        actions={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={sending}>
              {t('commissions.request.dialog.cancel')}
            </Button>
            <Button
              onClick={() => void lock.hold(confirm)}
              disabled={sending}
              aria-busy={sending || undefined}
            >
              {t('commissions.request.dialog.confirm')}
            </Button>
          </>
        }
      >
        {changed && <Alert tone="info">{t('commissions.request.dialog.changed')}</Alert>}
      </Dialog>
    </div>
  );
}
