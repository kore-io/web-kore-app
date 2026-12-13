import { deletedAccountText } from '../../../shared/deleted-account';
import type { TFunction } from 'i18next';
import type { AdminAlertResponse } from '../../../shared/api/generated/model';
import { formatCents } from '../../../shared/money';
import { fullDay } from '../wedding/wedding-texts';
import { dayIn } from '../../billing/payments/payments-texts';
import { BRASILIA, hourOf, shortDay } from '../wedding/wedding-texts';

/*
 * O que os Alertas dizem (Backoffice - acesso RN12; Voz, página 19; decisões 255, 318 e 415):
 * tipo · detalhe. O detalhe não repete o casal, que está na coluna ao lado. O `data` varia com
 * o tipo; o que falta nele deixa o detalhe de fora.
 */

type Data = Record<string, unknown>;
const text = (data: Data, key: string) =>
  typeof data[key] === 'string' && data[key] !== '' ? (data[key] as string) : null;
const count = (data: Data, key: string) =>
  typeof data[key] === 'number' ? (data[key] as number) : null;

/** O código curto do pagamento: "P-0402". */
const payment = (data: Data) => {
  const code = count(data, 'shortCode');
  return code === null ? null : `P-${String(code).padStart(4, '0')}`;
};

/** O prazo da defesa e a previsão da parcela vêm como dia (AAAA-MM-DD) ou instante. */
const deadlineDay = ({ value, now }: { value: string; now: Date }) =>
  shortDay({ at: value.length === 10 ? `${value}T12:00:00Z` : value, now });

const WEBHOOK_REASONS = [
  'state_mismatch',
  'refund_not_concluded',
  'charge_not_found',
  'charge_without_payment',
  'charge_refused',
  'incomplete_event',
  'webhook_interrupted',
  'reconciliation_incomplete',
] as const;

/** Os que não têm pagamento ligado ao alerta: saem sem o código. */
const WITHOUT_PAYMENT: ReadonlySet<string> = new Set([
  'charge_without_payment',
  'incomplete_event',
  'webhook_interrupted',
  'reconciliation_incomplete',
]);

/** Por que o repasse parou; a recusa do banco segue só com o valor e o nome (Pena, item 5). */
const PAYOUT_REASONS = [
  'gateway_unavailable',
  'pix_key_unavailable',
  'transfer_not_found',
] as const;

const CLOSING_REASONS = ['open_payout', 'recent_pix_key', 'rejected_payout'] as const;

/** O indicador do `data`: com a conta excluída, o texto dela (o nome vem nulo). */
const referrerOf = (data: Data) =>
  data.referrerNameAccountDeleted === true ? deletedAccountText() : text(data, 'referrerName');

/** O nome do tipo; um que o app ainda não conhece é "Alerta do sistema", nunca a chave (426(4)). */
export function alertType({
  alert,
  t,
}: {
  alert: Pick<AdminAlertResponse, 'type' | 'data'>;
  t: TFunction<'admin'>;
}): string {
  const { type } = alert;
  // O cancelamento da primeira chave tem o nome próprio (Chave Pix do casal RN13; 383).
  if (type === 'pix_key_change_canceled' && alert.data?.kind === 'first') {
    return t('alerts.types.pix_key_change_canceled_first');
  }
  // O Cancelar que desfez também a troca do Admin tem o nome próprio (Conta RN03; 484(11)).
  if (type === 'email_change_canceled' && alert.data?.adminChangeReverted === true) {
    return t('alerts.types.email_change_canceled_reverted');
  }
  // Os tipos novos da Conta ainda sem texto caem no genérico, até a W1/W4 trazerem os textos.
  return t([`alerts.types.${type}` as 'alerts.types.orphan_payment', 'alerts.unknownType']);
}

export function alertDetail({
  alert,
  t,
  now,
}: {
  alert: Pick<AdminAlertResponse, 'type' | 'data'>;
  t: TFunction<'admin'>;
  now: Date;
}): string | null {
  const data: Data = alert.data ?? {};
  const code = payment(data);
  switch (alert.type) {
    case 'orphan_payment':
      return code && t('alerts.detail.orphan_payment', { code });
    case 'gateway_amount_mismatch': {
      const charged = count(data, 'chargedCents');
      const amount = count(data, 'amountCents');
      if (!code || charged === null || amount === null) return code;
      return t('alerts.detail.gateway_amount_mismatch', {
        code,
        charged: formatCents({ cents: charged }),
        amount: formatCents({ cents: amount }),
      });
    }
    case 'refund_failed': {
      const attempts = count(data, 'attempts');
      if (!code || attempts === null) return code;
      return t('alerts.detail.refund_failed', { code, count: attempts });
    }
    case 'payment_disputed': {
      const deadline = text(data, 'disputeDeadline');
      if (!code || !deadline) return code;
      return t('alerts.detail.payment_disputed', {
        code,
        day: deadlineDay({ value: deadline, now }),
      });
    }
    // Com a comissão em partes, uma parcela contestada derruba a comissão inteira (524(3)).
    case 'dispute_lost':
      return (
        code &&
        t(
          (count(data, 'commissionParts') ?? 0) > 1
            ? 'alerts.detail.dispute_lost_parts'
            : 'alerts.detail.dispute_lost',
          { code },
        )
      );
    case 'installment_late': {
      const number = count(data, 'installment');
      const total = count(data, 'installments');
      const expected = text(data, 'expectedOn');
      if (!code || number === null || total === null || !expected) return code;
      return t('alerts.detail.installment_late', {
        code,
        number,
        total,
        date: deadlineDay({ value: expected, now }),
      });
    }
    case 'repeated_refund':
      return t('alerts.detail.repeated_refund');
    case 'wedding_contact_missing':
      return t('alerts.detail.wedding_contact_missing');
    case 'referrer_possible_return':
      return t('alerts.detail.referrer_possible_return');
    case 'closing_adjustment_written_off': {
      const amount = count(data, 'amountCents');
      if (amount === null) return null;
      return t('alerts.detail.closing_adjustment_written_off', {
        value: formatCents({ cents: amount }),
      });
    }
    case 'closing_payout_check': {
      const balance = count(data, 'balanceCents');
      const reason = CLOSING_REASONS.find((item) => item === data.reason);
      if (balance === null || !reason) return null;
      return t('alerts.detail.closing_payout_check', {
        reason: t(`closingReasons.${reason}`),
        value: formatCents({ cents: balance }),
      });
    }
    case 'closing_payout_stalled': {
      const balance = count(data, 'balanceCents');
      const since = text(data, 'since');
      if (balance === null || !since) return null;
      return t('alerts.detail.closing_payout_stalled', {
        value: formatCents({ cents: balance }),
        date: fullDay(since),
      });
    }
    case 'payout_failed': {
      const amount = count(data, 'amountCents');
      const name = referrerOf(data);
      if (amount === null || !name) return null;
      const values = { value: formatCents({ cents: amount }), name };
      const reason = PAYOUT_REASONS.find((item) => item === text(data, 'reason'));
      return reason
        ? t(`alerts.detail.payout_failed_${reason}`, values)
        : t('alerts.detail.payout_failed', values);
    }
    case 'manual_adjustment': {
      const amount = count(data, 'amountCents');
      const name = referrerOf(data);
      if (amount === null || !name) return null;
      const values = { value: formatCents({ cents: Math.abs(amount) }), name };
      const admin = text(data, 'adminName');
      return admin
        ? t('alerts.detail.manual_adjustmentBy', { ...values, admin })
        : t('alerts.detail.manual_adjustment', values);
    }
    case 'webhook_failure': {
      // Um motivo desconhecido deixa só o tipo (415(9)).
      const reason = WEBHOOK_REASONS.find((item) => item === text(data, 'reason'));
      if (!reason || (!code && !WITHOUT_PAYMENT.has(reason))) return null;
      return t(`alerts.detail.webhook.${reason}`, { code });
    }
    case 'login_abuse': {
      const failures = count(data, 'failures');
      return failures === null ? null : t('alerts.detail.login_abuse', { count: failures });
    }
    case 'purge_failed':
      return text(data, 'error');
    case 'access_email_changed': {
      const role = text(data, 'byRole') === 'admin' ? 'admin' : 'support';
      const name = text(data, 'byName');
      const label = t(`shell.roles.${role}`);
      // Os alertas antigos não dizem quem trocou: só o papel (415(8)).
      const by = name ? t('alerts.detail.by', { name, role: label }) : label;
      return data.repeatWithin7Days === true ? t('alerts.detail.repeated', { by }) : by;
    }
    case 'access_email_locked': {
      const failures = count(data, 'failures');
      return failures === null ? null : t('alerts.detail.access_email_locked', { count: failures });
    }
    case 'access_email_unlocked': {
      const name = text(data, 'byName');
      const label = t('shell.roles.admin');
      return name ? t('alerts.detail.by', { name, role: label }) : label;
    }
    // "3 trocas em 24 h" (441(1) e 443(2)); quem trocou vai na coluna do assunto.
    case 'pix_key_churn': {
      const changes = count(data, 'changes');
      return changes === null ? null : t('alerts.detail.pix_key_churn', { count: changes });
    }
    case 'pix_key_change_canceled': {
      const via = (['link', 'app'] as const).find((item) => item === text(data, 'via'));
      return via ? t(`alerts.detail.pix_key_change_canceled.${via}`) : null;
    }
    case 'pix_key_shared': {
      const source = text(data, 'source');
      if (source === 'referrer') return t('alerts.detail.pix_key_shared.referrer');
      if (source !== 'wedding') return null;
      // O outro casal vem na leitura; nulo, o casamento dele foi apagado (437(4)).
      const couple = text(data, 'otherCoupleNames');
      if (couple) return t('alerts.detail.pix_key_shared.couple', { couple });
      return data.otherCoupleNames === null ? t('alerts.detail.pix_key_shared.purged') : null;
    }
    // O limite é fixo (414(1)).
    case 'pix_code_flood':
      return t('alerts.detail.pix_code_flood');
    case 'pix_key_notice_stuck': {
      const pending = count(data, 'pending');
      const since = text(data, 'since');
      if (pending === null || !since) return null;
      return t('alerts.detail.pix_key_notice_stuck', {
        count: pending,
        when: alertWhen({ at: since, t, now }),
      });
    }
    // O sufixo da troca do Admin vem antes dos outros (Pena E2).
    case 'email_change_canceled': {
      const parts = [
        t('alerts.detail.email_change_canceled.base'),
        data.adminChangeReverted === true && t('alerts.detail.email_change_canceled.adminReverted'),
        (count(data, 'pixKeysCanceled') ?? 0) > 0 &&
          t('alerts.detail.email_change_canceled.pixKey'),
        data.deletionCanceled === true && t('alerts.detail.email_change_canceled.deletion'),
        text(data, 'payoutHeldId') && t('alerts.detail.email_change_canceled.payoutHeld'),
      ];
      return parts.filter(Boolean).join('');
    }
    case 'email_change_cancel_blocked': {
      const changedAt = text(data, 'changedAt');
      return (
        changedAt &&
        t('alerts.detail.email_change_cancel_blocked', {
          when: alertWhen({ at: changedAt, t, now }),
        })
      );
    }
    // Os pedidos do titular (Conta RN19; Pena W4, Alertas).
    case 'data_subject_deadline': {
      const respondBy = text(data, 'respondBy');
      return (
        respondBy &&
        t('alerts.detail.data_subject_deadline', {
          date: deadlineDay({ value: respondBy, now }),
        })
      );
    }
    case 'data_subject_request_by_admin': {
      const name = text(data, 'byName');
      return name && t('alerts.detail.data_subject_request_by_admin', { name });
    }
    case 'data_subject_email_failed':
      return t('alerts.detail.data_subject_email_failed');
    case 'organization_without_owner': {
      const members = count(data, 'memberCount');
      return members === null
        ? null
        : t('alerts.detail.organization_without_owner', { count: members });
    }
    // As fotos são do Mural, fora da F3.
    case 'photo_flood':
      return null;
    // Um tipo que o app ainda não conhece (426(4)).
    default:
      return null;
  }
}

/**
 * O indicador do alerta (decisões 441(1) e 443(2)): o `referrerId` do `data`, que a API
 * resolve nos alertas de indicador (`pix_key_churn`, `payout_failed`, `manual_adjustment`); o
 * nome vai na coluna do assunto, com o link ao detalhe dele. Nulo no alerta de casamento.
 */
export function alertReferrerId({
  alert,
}: {
  alert: Pick<AdminAlertResponse, 'weddingId' | 'data'>;
}): string | null {
  if (alert.weddingId) return null;
  return text(alert.data ?? {}, 'referrerId');
}

/**
 * O pagamento do Ver pagamento, nos alertas de dinheiro cujas ações ficam no detalhe dele (RN11;
 * decisão 420(8)). A parcela atrasada é um alerta por parcela: o pagamento vem no `data` (527).
 */
export function alertPaymentId({
  type,
  entityType,
  entityId,
  data,
}: Pick<AdminAlertResponse, 'type' | 'entityType' | 'entityId' | 'data'>): string | null {
  if (type === 'installment_late') return text(data ?? {}, 'paymentId');
  return (type === 'gateway_amount_mismatch' || type === 'refund_failed') &&
    entityType === 'payment'
    ? entityId
    : null;
}

/** "Casamento ou usuário": o casal, a lápide, a pessoa, o e-mail mascarado ou o IP (415(10)). */
export function alertSubject({
  alert,
  t,
}: {
  alert: Pick<AdminAlertResponse, 'type' | 'weddingId' | 'coupleNames' | 'user' | 'data'>;
  t: TFunction<'admin'>;
}): string | null {
  if (alert.coupleNames) return alert.coupleNames;
  if (alert.weddingId) return t('log.purged');
  const data: Data = alert.data ?? {};
  // O prazo de um pedido já concluído: a pessoa veio sem nome nem e-mail.
  if (alert.type === 'data_subject_deadline' && alert.user?.accountDeleted) {
    return deletedAccountText();
  }
  const organization = text(data, 'organizationName');
  if (organization) return organization;
  if (alert.user?.accountDeleted) return deletedAccountText();
  const person =
    alert.user?.name ?? alert.user?.email ?? referrerOf(data) ?? text(data, 'emailMasked');
  if (person) return person;
  const ip = text(data, 'ipHashShort');
  return ip && t('alerts.ip', { hash: ip });
}

/** "22/09 às 14h03", em Brasília; com o ano só fora do corrente. */
export const alertWhen = ({ at, t, now }: { at: string; t: TFunction<'admin'>; now: Date }) =>
  t('log.when', { date: shortDay({ at, now }), time: hourOf(at) });

/**
 * Os que não levam Bloquear: os de dinheiro (decisões 255 e 338(9)) e o e-mail da chave Pix
 * atrasado, que é falha de envio do Kore. Os de suspeita sobre a chave do casal levam, o das
 * várias trocas também (437(6)).
 */
const NO_BLOCK: ReadonlySet<AdminAlertResponse['type']> = new Set([
  'orphan_payment',
  'gateway_amount_mismatch',
  'refund_failed',
  'payment_disputed',
  'dispute_lost',
  'installment_late',
  'repeated_refund',
  'payout_failed',
  'manual_adjustment',
  'webhook_failure',
  'pix_key_notice_stuck',
]);

/** Bloquear: só no alerta de um casamento que existe e não está bloqueado. */
export const canBlock = (alert: AdminAlertResponse) =>
  Boolean(alert.weddingId && alert.coupleNames) &&
  !alert.weddingBlocked &&
  !NO_BLOCK.has(alert.type);

/** Sem casamento, o Abrir no log filtra pela ação que gerou o alerta (415(11)). */
const ACTION_OF: Partial<Record<AdminAlertResponse['type'], string>> = {
  login_abuse: 'login.code_failed',
  manual_adjustment: 'commission.adjusted',
  payout_failed: 'payout.failed',
};

const DAY_MS = 86_400_000;

/** O Log é guardado por 5 anos: quem volta pode ter saído em qualquer ponto deles (502(1)). */
const LOG_YEARS = 5;

/**
 * O endereço do Log para um alerta: o "De" vai 30 dias antes dele (415(11)). O do possível
 * retorno de indicador é o da conta anterior, desde o começo da guarda (499(4) e 502(1)).
 */
export function alertLogSearch(alert: AdminAlertResponse): string {
  const search = new URLSearchParams();
  const previousUser =
    alert.type === 'referrer_possible_return' ? text(alert.data ?? {}, 'previousUserId') : null;
  if (previousUser) {
    const start = new Date(alert.createdAt);
    start.setUTCFullYear(start.getUTCFullYear() - LOG_YEARS);
    search.set('userId', previousUser);
    search.set('from', dayIn({ at: start.toISOString(), timezone: BRASILIA }));
    return search.toString();
  }
  const action = ACTION_OF[alert.type];
  if (alert.weddingId) search.set('weddingId', alert.weddingId);
  else if (action) search.set('action', action);
  const from = new Date(new Date(alert.createdAt).getTime() - 30 * DAY_MS).toISOString();
  search.set('from', dayIn({ at: from, timezone: BRASILIA }));
  return search.toString();
}
