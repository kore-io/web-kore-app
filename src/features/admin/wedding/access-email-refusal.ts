import { ApiError, apiErrorCode } from '../../../shared/api/http-client';

/** A recusa que fica no Dialog; só a conferência errada deixa tentar de novo. */
export type AccessEmailRefusal = 'checksFailed' | 'locked' | 'limit' | 'adminOnly';

/** A recusa com texto próprio, do casal ou do indicador; nula no que cai no aviso genérico. */
export function accessEmailRefusal({ error }: { error: unknown }): AccessEmailRefusal | null {
  const code = apiErrorCode({ error });
  if (code === 'CHECKS_FAILED') return 'checksFailed';
  if (code === 'ACCESS_EMAIL_LOCKED') return 'locked';
  // O 429 do limite diário traz o retryAt; o do limite de requisições, não.
  if (code === 'RATE_LIMITED') {
    return (error as ApiError<{ retryAt?: string }>).body.retryAt ? 'limit' : null;
  }
  // A 2ª troca em 7 dias pedida pelo suporte (402(2)), ou o Cancelar da troca própria ainda
  // valendo (484(11)); o ACTION_NOT_ALLOWED é o genérico.
  if (code === 'ACCESS_EMAIL_CHANGE_TOO_SOON') return 'adminOnly';
  return null;
}
