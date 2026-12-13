import type { TFunction } from 'i18next';
import type { NotificationResponse } from '../../../shared/api/generated/model';
import {
  groupDisplayName,
  isRemovedGroupName,
  responseGroups,
} from '../../notifications/notification-shape';
import { formatCents } from '../../../shared/money';
import { coupleName } from '../my-weddings/my-weddings-filters';

/**
 * Os tipos do filtro da central (Notificações da cerimonialista RN01 e RN05; decisão 317(a)):
 * com a F3, a Comissão, que a API junta com a Indicação alterada (`type=commission`).
 */
export const PLANNER_TYPES = [
  'rsvp',
  'wedding_published',
  'membership_removed',
  'commission',
] as const;
export type PlannerFilterType = (typeof PLANNER_TYPES)[number];

/** O saldo no mínimo do repasse (524(5)): vem no tipo Comissão, sem casal. */
const PAYOUT_MINIMUM = 'payout_minimum';

/** Os tipos que a central desenha: os do filtro e a Indicação alterada (317; 318, item 6). */
export type PlannerType = PlannerFilterType | 'referrer_reassigned';
const PLANNER_ITEM_TYPES: readonly PlannerType[] = [...PLANNER_TYPES, 'referrer_reassigned'];

/**
 * A data do item (RN05; decisão 302(1)), sempre numérica, no fuso do aparelho: "26/09 às
 * 9h12", "21/06 às 9h" na hora cheia e o ano só quando não é o corrente, "26/09/2025 às
 * 9h12". Sem "hoje" nem "ontem" (padrão das listas densas da Voz).
 */
export function plannerNotificationDate({
  t,
  at,
  now,
}: {
  t: TFunction<'dashboard'>;
  at: string;
  now: Date;
}): string {
  const date = new Date(at);
  const two = (value: number) => String(value).padStart(2, '0');
  const time =
    date.getMinutes() === 0
      ? `${date.getHours()}h`
      : `${date.getHours()}h${two(date.getMinutes())}`;
  const day = `${two(date.getDate())}/${two(date.getMonth() + 1)}`;
  const year = date.getFullYear() === now.getFullYear() ? '' : `/${date.getFullYear()}`;
  return t('activity.on', { date: `${day}${year}`, time });
}

export function isPlannerType(type: string): type is PlannerType {
  return (PLANNER_ITEM_TYPES as readonly string[]).includes(type);
}

/** Um campo do primeiro item do payload (os de comissão e de indicação trazem um por aviso). */
function entries(item: NotificationResponse): Record<string, unknown>[] {
  return item.payload.filter(
    (entry): entry is typeof entry & Record<string, unknown> =>
      typeof entry === 'object' && entry !== null,
  );
}

/**
 * O item que a central desenha: os tipos dela; o `rsvp` só com grupos de resposta, a comissão
 * com o valor e a indicação alterada com a direção.
 */
export function isPlannerItem(item: NotificationResponse): boolean {
  if (!isPlannerType(item.type)) return false;
  if (item.type === 'rsvp') return responseGroups(item.payload) !== null;
  if (item.type === 'commission') {
    return entries(item).some(
      (entry) =>
        typeof entry.amountCents === 'number' &&
        (entry.kind === undefined || entry.kind === PAYOUT_MINIMUM),
    );
  }
  if (item.type === 'referrer_reassigned') {
    return entries(item).some(
      (entry) => entry.direction === 'lost' || entry.direction === 'gained',
    );
  }
  return true;
}

/**
 * O título do item (RN05; decisão 300(1); Penpot 13), sem ponto final: "Família Moreira
 * respondeu em Ana e Marcos", "2 grupos responderam em Ana e Marcos", "Um grupo removido
 * respondeu em Ana e Marcos", "Site de Ana e Marcos foi publicado" e "Sua colaboração em
 * Priscila e Davi foi encerrada". Os nomes do casal vêm de `partnerNames`.
 */
export function plannerNotificationTitle({
  t,
  item,
}: {
  t: TFunction<'planner'>;
  item: NotificationResponse;
}): string {
  const couple = coupleName({ partnerNames: item.partnerNames });
  if (item.type === 'wedding_published') return t('notifications.items.published', { couple });
  if (item.type === 'membership_removed') return t('notifications.items.removed', { couple });
  if (item.type === 'commission') {
    // "R$ 67,42 de comissão de Ana e Marcos disponível para repasse" (Comissões RN09); com
    // mais de uma comissão do casal no mesmo aviso, a soma.
    const cents = entries(item).reduce(
      (total, entry) => total + (typeof entry.amountCents === 'number' ? entry.amountCents : 0),
      0,
    );
    const amount = formatCents({ cents });
    const [first, ...others] = entries(item);
    if (first?.kind === PAYOUT_MINIMUM) return t('notifications.items.payoutMinimum', { amount });
    // A primeira parte de um pagamento dividido: o valor é o dela (524(5)).
    if (first && others.length === 0 && typeof first.total === 'number' && first.total > 1) {
      return t('notifications.items.commissionPart', { amount, couple, total: first.total });
    }
    return t('notifications.items.commission', { amount, couple });
  }
  if (item.type === 'referrer_reassigned') {
    const gained = entries(item).some((entry) => entry.direction === 'gained');
    return t(`notifications.items.${gained ? 'reassignedGained' : 'reassignedLost'}`, { couple });
  }
  const [first] = responseGroups(item.payload) ?? [];
  if (item.count <= 1 && first) {
    return isRemovedGroupName(first.name)
      ? t('notifications.items.rsvpRemovedGroup', { couple })
      : t('notifications.items.rsvpOne', { name: groupDisplayName(first.name), couple });
  }
  return t('notifications.items.rsvpMany', { count: item.count, couple });
}
