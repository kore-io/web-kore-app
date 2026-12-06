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
  access_cleanup: 'system',
  access_ip_log: 'system',
  alert: 'system',
  application_log: 'system',
  integration: 'system',
  notification: 'system',
  product_event: 'system',
  settings: 'system',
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

export interface LogActionOption {
  /** O código que vai à API. */
  code: string;
  group: ActionGroup;
}

export function logActionOptions(role: StaffRole): LogActionOption[] {
  return (Object.keys(admin.logActions) as Prefix[])
    .filter((prefix) => role === 'admin' || !ADMIN_ONLY.includes(prefix))
    .flatMap((prefix) =>
      Object.keys(admin.logActions[prefix]).map((name) => ({
        code: `${prefix}.${name}`,
        group: GROUP_OF[prefix],
      })),
    );
}

/** Uma ação da tabela, para o que chega pelo endereço. */
export const isLogAction = (code: string) =>
  logActionOptions('admin').some((option) => option.code === code);
