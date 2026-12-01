import { dayAndTimeIn } from '../../../shared/date-texts';
import { dayIn, numericDay } from '../../billing/payments/payments-texts';

/** O Backoffice mostra os instantes no horário de Brasília, como os números do mês. */
export const BRASILIA = 'America/Sao_Paulo';

/** "—" onde não há dado. */
export const NO_DATA = '—';

/** O dia de um instante em Brasília, "dd/mm/aaaa". */
export function fullDay(at: string): string {
  const [year, month, day] = dayIn({ at, timezone: BRASILIA }).split('-');
  return `${day}/${month}/${year}`;
}

/** "25/09"; com o ano só fora do ano corrente (decisão 395(10)). */
export function shortDay({ at, now }: { at: string; now: Date }): string {
  return numericDay({ day: dayIn({ at, timezone: BRASILIA }), timezone: BRASILIA, now });
}

/** A hora de um instante em Brasília: "14h03", "14h". */
export function hourOf(at: string): string {
  return dayAndTimeIn({ at, timezone: BRASILIA }).time;
}
