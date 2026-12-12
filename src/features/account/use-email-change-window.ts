import { useMeControllerMeV1 } from '../../shared/api/generated/me/me';

/**
 * Até quando vale o Cancelar da troca do e-mail desta pessoa (Conta RN04): enquanto vale, a
 * chave Pix pedida só passa a valer depois dele, e os textos de 48 horas não se aplicam.
 * Nulo fora da janela.
 */
export function useEmailChangeWindow(): string | null {
  const me = useMeControllerMeV1();
  const until = me.data?.user.emailChange?.cancelableUntil ?? null;
  return until !== null && Date.parse(until) > Date.now() ? until : null;
}
