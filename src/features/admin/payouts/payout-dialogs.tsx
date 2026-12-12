import { shownName } from '../../../shared/deleted-account';
import { Button, Dialog, useToast } from '@kore-io/design';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import {
  adminPayoutsControllerPayPayoutV1,
  useAdminPayoutsControllerRejectPayoutV1,
  useAdminPayoutsControllerReleasePayoutV1,
  useAdminPayoutsControllerRetryPayoutV1,
} from '../../../shared/api/generated/admin/admin';
import type { AdminPayoutResponse } from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { ValueList, ValueRow } from '../../../shared/components/value-list';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { useIdempotencyKeys } from '../../../shared/idempotency';
import { formatCents } from '../../../shared/money';
import { isReauthRequired } from '../../access/reauth';
import { dateTimeOf } from '../billing/payment-texts';
import { useAdminReauth } from '../layout/use-admin-reauth';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { ReasonDialog } from '../referrer/reason-dialog';
import { belowMinimum, releaseDescription } from './payout-texts';
import { useRefreshPayouts } from './use-refresh-payouts';

export type PayoutAction = 'pay' | 'retry' | 'release' | 'reject';

interface Props {
  payout: AdminPayoutResponse;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** Antes de fechar com a fila a reler: a linha pode sumir. */
  onDone: () => void;
}

/** A releitura, o fechamento e o que cada recusa mostra, iguais nos quatro Dialogs. */
function useOutcome({ payout, onClose, onDone }: Omit<Props, 'returnFocusRef'>) {
  const { t } = useTranslation('admin');
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const refresh = useRefreshPayouts();
  const lock = useRequestLock();
  const finish = () => {
    onDone();
    refresh(payout.referrer.id);
    onClose();
  };
  return {
    lock,
    done({ tone = 'success', message }: { tone?: 'success' | 'danger'; message: string }) {
      showToast({ tone, message });
      finish();
    },
    failed({ error, known }: { error: unknown; known: Record<string, string> }) {
      lock.release();
      const code = apiErrorCode({ error });
      // Sem resposta do Asaas, o Dialog fica para tentar de novo (318, item 1).
      if (code === 'GATEWAY_UNAVAILABLE') {
        showToast({ tone: 'danger', message: t('refund.gatewayDown') });
        return;
      }
      const message = code ? known[code] : undefined;
      if (message) showToast({ tone: 'danger', message });
      else showError();
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) finish();
    },
  };
}

const nameAndValue = (payout: AdminPayoutResponse) => ({
  name: shownName(payout.referrer),
  value: formatCents({ cents: payout.amountCents }),
});

/**
 * Pagar pelo Asaas (RN09): pede a sessão recente e leva a `Idempotency-Key`, que nasce ao
 * abrir o Dialog e se repete nas tentativas dele (424).
 */
function PayDialog({ payout, returnFocusRef, ...close }: Props) {
  const { t } = useTranslation('admin');
  const { t: tPlanner } = useTranslation('planner');
  const outcome = useOutcome({ payout, ...close });
  const reauth = useAdminReauth();
  const keys = useIdempotencyKeys();
  const pay = useMutation({
    mutationFn: () =>
      adminPayoutsControllerPayPayoutV1(payout.id, {
        headers: keys.headersFor({ target: payout.id }),
      }),
    onSuccess: () => outcome.done({ message: t('payoutQueue.pay.done') }),
    onError: (error: unknown) => {
      if (isReauthRequired({ error })) {
        outcome.lock.release();
        return reauth();
      }
      outcome.failed({
        error,
        known: {
          PAYOUT_NOT_REQUESTED: t('payoutQueue.notRequested'),
          PAYOUT_HELD: t('payoutQueue.pay.held'),
          PAYOUT_AMOUNT_MISMATCH: t('payoutQueue.pay.mismatch'),
          PAYOUTS_DISABLED: t('payoutQueue.pay.disabled'),
          REFERRER_BLOCKED: t('payoutQueue.pay.referrerBlocked'),
          PIX_KEY_CHANGE_PENDING: t('payoutQueue.pay.keyChange'),
        },
      });
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pay.isPending) close.onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={t('payoutQueue.pay.title', nameAndValue(payout))}
      actions={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={pay.isPending}
            onClick={close.onClose}
          >
            {t('payoutQueue.cancel')}
          </Button>
          <Button
            type="button"
            disabled={pay.isPending}
            aria-busy={pay.isPending || undefined}
            onClick={() => outcome.lock.run(() => pay.mutate())}
          >
            {t('payoutQueue.pay.confirm')}
          </Button>
        </>
      }
    >
      <div className="kore-admin-payouts__dialog">
        <ValueList>
          <ValueRow
            label={t('payoutQueue.pay.key')}
            value={`${payout.pixKeyMasked} (${tPlanner(`payoutData.pixKey.typesInline.${payout.pixKeyType}`)})`}
          />
          <ValueRow
            label={t('payoutQueue.pay.requestedAt')}
            value={dateTimeOf({ t, at: payout.requestedAt })}
          />
        </ValueList>
        <p className="kore-admin-payouts__text">{t('payoutQueue.pay.description')}</p>
      </div>
    </Dialog>
  );
}

/** Um Dialog de confirmação sem campo: o Tentar o Pix de novo e o Liberar. */
function ConfirmDialog({
  title,
  description,
  confirm,
  pending,
  onConfirm,
  onClose,
  returnFocusRef,
}: {
  title: string;
  description: string;
  confirm: string;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation('admin');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={title}
      description={description}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            {t('payoutQueue.cancel')}
          </Button>
          <Button
            type="button"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={onConfirm}
          >
            {confirm}
          </Button>
        </>
      }
    />
  );
}

/** Tentar o Pix de novo (318, item 22; 424): o Kore consulta o Asaas antes. */
function RetryDialog({ payout, returnFocusRef, ...close }: Props) {
  const { t } = useTranslation('admin');
  const outcome = useOutcome({ payout, ...close });
  const retry = useAdminPayoutsControllerRetryPayoutV1({
    mutation: {
      onSuccess: ({ status }) => {
        if (status === 'paid') return outcome.done({ message: t('payoutQueue.retry.already') });
        if (status === 'failed') {
          return outcome.done({ tone: 'danger', message: t('payoutQueue.retry.failed') });
        }
        if (status === 'unchanged') {
          return outcome.done({ tone: 'danger', message: t('payoutQueue.retry.unchanged') });
        }
        outcome.done({ message: t('payoutQueue.retry.done') });
      },
      onError: (error: unknown) =>
        outcome.failed({
          error,
          known: {
            PAYOUT_STATUS_CONFLICT: t('payoutQueue.retry.notProcessing'),
            PAYOUT_NOT_FAILED: t('payoutQueue.retry.notFailed'),
          },
        }),
    },
  });
  return (
    <ConfirmDialog
      title={t('payoutQueue.retry.title', nameAndValue(payout))}
      description={t('payoutQueue.retry.description')}
      confirm={t('payoutQueue.retry.button')}
      pending={retry.isPending}
      onConfirm={() => outcome.lock.run(() => retry.mutate({ id: payout.id }))}
      onClose={close.onClose}
      returnFocusRef={returnFocusRef}
    />
  );
}

/** O `minimumCents` do corpo do `409 PAYOUT_BELOW_MINIMUM`. */
function minimumOf(error: unknown) {
  if (!(error instanceof ApiError)) return undefined;
  const value = (error.body as { minimumCents?: unknown } | null)?.minimumCents;
  return typeof value === 'number' ? value : undefined;
}

/** Liberar o retido (RN09; 424): recalcula sem a comissão estornada ou bloqueada. */
function ReleaseDialog({ payout, returnFocusRef, ...close }: Props) {
  const { t } = useTranslation('admin');
  const outcome = useOutcome({ payout, ...close });
  const release = useAdminPayoutsControllerReleasePayoutV1({
    mutation: {
      onSuccess: () => outcome.done({ message: t('payoutQueue.release.done') }),
      onError: (error: unknown) => {
        // O mínimo é o da recusa: a linha pode não ter trava, ou ele ter mudado.
        const minimum = minimumOf(error) ?? payout.releaseBlock?.minimumCents;
        outcome.failed({
          error,
          known: {
            PAYOUT_STATUS_CONFLICT: t('payoutQueue.release.notHeld'),
            PAYOUT_HELD: t('payoutQueue.release.held'),
            REFERRER_BLOCKED: t('payoutQueue.release.referrerBlocked'),
            PIX_KEY_CHANGE_PENDING: t('payoutQueue.release.keyChange'),
            ...(minimum !== undefined && {
              PAYOUT_BELOW_MINIMUM: belowMinimum({ t, payout, minimumCents: minimum }),
            }),
          },
        });
      },
    },
  });
  return (
    <ConfirmDialog
      title={t('payoutQueue.release.title', { name: shownName(payout.referrer) })}
      description={releaseDescription({ t, payout })}
      confirm={t('payoutQueue.release.button')}
      pending={release.isPending}
      onConfirm={() => outcome.lock.run(() => release.mutate({ id: payout.id }))}
      onClose={close.onClose}
      returnFocusRef={returnFocusRef}
    />
  );
}

/** Recusar, com o motivo (RN09): as comissões voltam a Disponível. */
function RejectDialog({ payout, returnFocusRef, ...close }: Props) {
  const { t } = useTranslation('admin');
  const outcome = useOutcome({ payout, ...close });
  const reject = useAdminPayoutsControllerRejectPayoutV1({
    mutation: {
      onSuccess: () => outcome.done({ message: t('payoutQueue.reject.done') }),
      onError: (error: unknown) =>
        outcome.failed({ error, known: { PAYOUT_NOT_REQUESTED: t('payoutQueue.notRequested') } }),
    },
  });
  return (
    <ReasonDialog
      title={t('payoutQueue.reject.title', nameAndValue(payout))}
      description={t('payoutQueue.reject.description')}
      hint={t('payoutQueue.reject.hint')}
      confirm={t('payoutQueue.reject.button')}
      destructive
      pending={reject.isPending}
      onConfirm={(reason) =>
        outcome.lock.run(() => reject.mutate({ id: payout.id, data: { reason } }))
      }
      onClose={close.onClose}
      returnFocusRef={returnFocusRef}
    />
  );
}

const DIALOGS = {
  pay: PayDialog,
  retry: RetryDialog,
  release: ReleaseDialog,
  reject: RejectDialog,
};

/** O Dialog da ação escolhida numa linha da fila. */
export function PayoutDialog({ action, ...props }: Props & { action: PayoutAction }) {
  const Chosen = DIALOGS[action];
  return <Chosen {...props} />;
}
