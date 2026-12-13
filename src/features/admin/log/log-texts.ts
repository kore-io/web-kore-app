import type { TFunction } from 'i18next';
import type {
  AdminLogActorResponse,
  AdminLogRowResponseActorKind,
} from '../../../shared/api/generated/model';
import { STATUS_OPTIONS } from '../weddings/weddings-params';
import { fullDay, hourOf, NO_DATA } from '../wedding/wedding-texts';
import { logActor } from './log-actor';

/** O que o Log mostra de um registro, na lista geral e na aba do detalhe. */
export interface LogEntry {
  id: string;
  createdAt: string;
  action: string;
  actorKind: AdminLogRowResponseActorKind;
  actor: AdminLogActorResponse | null;
  data: unknown;
  ipHashShort: string | null;
  /** Só na lista geral. */
  weddingId?: string | null;
  coupleNames?: string | null;
}

const text = (data: unknown, key: string): string | null => {
  const value = (data as Record<string, unknown> | null)?.[key];
  return typeof value === 'string' && value !== '' ? value : null;
};

/** Os motivos do pedido de chave Pix cancelado, que o registro grava em código (RN18). */
const CANCEL_REASONS = [
  'user',
  'link',
  'blocked',
  'deletion_scheduled',
  'requester_removed',
  'access_email_changed',
] as const;

/** Origens do check-in (CI RN15; Pena 86; decisão 462(2)). */
const CHECK_IN_VIAS = ['qr', 'search'] as const;

/** Motivos da queda automática da equipe do evento (EE RN15; Pena 56; decisão 482). */
const EVENT_STAFF_REVOKED_REASONS = [
  'collaborator_left',
  'became_member',
  'replaced_by_new_invite',
] as const;

/** O tipo do problema de e-mail, em `data.issue` (decisão 509(7)). */
const EMAIL_ISSUES = ['bounce', 'complaint'] as const;

/**
 * O motivo/detalhe do registro: o texto livre ou o rótulo fechado para códigos da API
 * (`pix_key.canceled`, `guest.checked_in`, `event_staff.removed`, `event_staff.revoked` e
 * `user.email_issue_marked`);
 * um código sem rótulo não aparece.
 */
export function reasonOf({
  entry,
  t,
}: {
  entry: Pick<LogEntry, 'action' | 'data'>;
  t: TFunction<'admin'>;
}) {
  const reason = text(entry.data, 'reason');
  if (entry.action === 'pix_key.canceled') {
    const code = CANCEL_REASONS.find((item) => item === reason);
    return code ? t(`log.pixKeyCanceled.${code}`) : null;
  }
  if (entry.action === 'guest.checked_in' || entry.action === 'guest.check_in_undone') {
    const via = text(entry.data, 'via');
    const code = CHECK_IN_VIAS.find((item) => item === via);
    return code ? t(`log.checkInVia.${code}`) : null;
  }
  if (entry.action === 'event_staff.removed') {
    const pending = (entry.data as Record<string, unknown> | null)?.pending === true;
    return pending ? t('log.eventStaffRemoved.pending') : reason;
  }
  if (entry.action === 'event_staff.revoked') {
    const code = EVENT_STAFF_REVOKED_REASONS.find((item) => item === reason);
    return code ? t(`log.eventStaffRevoked.${code}`) : null;
  }
  if (entry.action === 'user.email_issue_marked') {
    const issue = text(entry.data, 'issue');
    const code = EMAIL_ISSUES.find((item) => item === issue);
    return code ? t(`log.emailIssue.${code}`) : null;
  }
  return reason;
}

export const whenOf = ({ at, t }: { at: string; t: TFunction<'admin'> }) =>
  t('log.when', { date: fullDay(at), time: hourOf(at) });

/** Onde só cabe um texto (o cartão): o sistema é "Kore (automático)" e o convidado, "Convidado". */
export function whoInOneText({ entry, t }: { entry: LogEntry; t: TFunction<'admin'> }) {
  if (!entry.actor && entry.actorKind === 'system') return t('log.system.full');
  return logActor({ actor: entry.actor, actorKind: entry.actorKind, t }).name ?? NO_DATA;
}

/** O casal da linha; apagado pelo expurgo, a lápide (320(3)); sem casamento, nada. */
export function coupleOf({ entry, t }: { entry: LogEntry; t: TFunction<'admin'> }) {
  if (entry.coupleNames) return entry.coupleNames;
  return entry.weddingId ? t('log.purged') : null;
}

/**
 * A linha expandida (Voz, páginas 17 e 18; decisão 415(6)): só os rótulos da Voz, e a linha
 * sem dado não aparece.
 */
export function logDetails({ entry, t }: { entry: LogEntry; t: TFunction<'admin'> }) {
  const who = logActor({ actor: entry.actor, actorKind: entry.actorKind, t });
  // O convidado é um texto só ali ("Convidado"), sem a linha do papel (338(8)).
  const role = !entry.actor && entry.actorKind === 'party' ? null : who.role;
  // O status antes só vale no bloqueio do casamento: outras ações usam o nome para o pagamento.
  const before =
    entry.action === 'wedding.blocked'
      ? STATUS_OPTIONS.find((status) => status === text(entry.data, 'previousStatus'))
      : undefined;
  const rows: [string, string | null][] = [
    [t('log.details.who'), who.name ?? NO_DATA],
    [t('log.details.role'), role],
    [t('log.details.when'), whenOf({ at: entry.createdAt, t })],
    [t('log.details.wedding'), coupleOf({ entry, t })],
    [t('log.details.reason'), reasonOf({ entry, t })],
    [t('log.details.statusBefore'), before ? t(`weddings.status.${before}`) : null],
    [t('log.details.ip'), entry.ipHashShort && `#${entry.ipHashShort}`],
  ];
  return rows.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}
