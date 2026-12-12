import admin from '../../../shared/i18n/locales/pt-BR/admin.json';
import type { StaffRole } from '../layout/admin-layout';

/*
 * O filtro Ação do Log (Backoffice - acesso RN11; decisões 340(7) e 399(3)): as ações da
 * tabela fechada, agrupadas pelo prefixo. O que é só do Admin (dinheiro, chave Pix e
 * configurações) some do menu do suporte.
 */

export const ACTION_GROUPS = [
  'wedding',
  'payment',
  'payout',
  'commission',
  'guests',
  'event_day',
  'referrer',
  'access',
  'system',
  'gifts',
] as const;
export type ActionGroup = (typeof ACTION_GROUPS)[number];

type Prefix = keyof typeof admin.logActions;

/** Um prefixo novo na tabela de rótulos só compila com o grupo dele. */
const GROUP_OF: Record<Prefix, ActionGroup> = {
  wedding: 'wedding',
  payment: 'payment',
  payments: 'payment',
  payout: 'payout',
  commission: 'commission',
  gift: 'gifts',
  gift_declaration: 'gifts',
  event_day: 'event_day',
  event_staff: 'event_day',
  seating_table: 'event_day',
  guest: 'guests',
  guests: 'guests',
  party: 'guests',
  tag: 'guests',
  referrer: 'referrer',
  planner: 'referrer',
  admin: 'access',
  login: 'access',
  membership: 'access',
  support_session: 'access',
  user: 'access',
  organization: 'access',
  access_cleanup: 'system',
  access_ip_log: 'system',
  alert: 'system',
  application_log: 'system',
  integration: 'system',
  notification: 'system',
  product_event: 'system',
  settings: 'system',
  site: 'wedding',
  site_images: 'system',
  site_preview_tokens: 'system',
  wedding_stats: 'system',
  pix_key: 'gifts',
};

/** Os prefixos que a API não mostra ao suporte (decisões 69, 255 e 275). */
const ADMIN_ONLY: readonly Prefix[] = [
  'payment',
  'payments',
  'payout',
  'pix_key',
  'settings',
  'integration',
];

/** Ações com prefixo `guest.*` que pertencem ao grupo Dia do evento (F9; Backoffice RN11). */
const ACTION_GROUP_OVERRIDE: Readonly<Record<string, ActionGroup>> = {
  'guest.seated': 'event_day',
  'guest.unseated': 'event_day',
  'guest.checked_in': 'event_day',
  'guest.check_in_undone': 'event_day',
};

export interface LogActionOption {
  /** O código que vai à API. */
  code: string;
  group: ActionGroup;
}

export function logActionOptions(role: StaffRole): LogActionOption[] {
  return (Object.keys(admin.logActions) as Prefix[])
    .filter((prefix) => role === 'admin' || !ADMIN_ONLY.includes(prefix))
    .flatMap((prefix) =>
      Object.keys(admin.logActions[prefix]).map((name) => {
        const code = `${prefix}.${name}`;
        return {
          code,
          group: ACTION_GROUP_OVERRIDE[code] ?? GROUP_OF[prefix],
        };
      }),
    );
}

/** Uma ação da tabela, para o que chega pelo endereço. */
export const isLogAction = (code: string) =>
  logActionOptions('admin').some((option) => option.code === code);
