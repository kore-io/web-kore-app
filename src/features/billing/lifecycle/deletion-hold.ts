import type { TFunction } from 'i18next';
import type { DeletionHoldResponse } from '../../../shared/api/generated/model';
import { dayMonthIn, numericDate, oneDot } from '../../../shared/date-texts';

/** A data da trava é a do dia em Brasília, nunca a do fuso do aparelho (Conta RN11; S5). */
const HOLD_TIMEZONE = 'America/Sao_Paulo';

/**
 * A frase da trava que segura a exclusão da conta (Conta RN11; Pena E4): ela substitui o
 * "será apagado em {data}", que já passou. Com `until`, "em {data}"; sem, a condição da trava.
 */
export function deletionHoldText({
  hold,
  now,
  t,
}: {
  hold: DeletionHoldResponse;
  now: Date;
  t: TFunction<'billing'>;
}): string {
  if (hold.until === null) return t(`lifecycle.deletion.hold.${hold.kind}.open`);
  return oneDot(
    t(`lifecycle.deletion.hold.${hold.kind}.dated`, {
      date: dayMonthIn({ at: hold.until, timezone: HOLD_TIMEZONE, now }),
    }),
  );
}

/**
 * A linha curta da lista (Pena E4), sem ponto: "Exclusão aguardando o reembolso · prevista para
 * 18/12", com a data numérica na lista densa. Com `now`, a data é a de frase, "18 de dez."
 * (Admin › Casamento).
 */
export function deletionHoldShortText({
  hold,
  t,
  now,
}: {
  hold: DeletionHoldResponse;
  t: TFunction<'billing'>;
  now?: Date;
}): string {
  const base = t(`lifecycle.deletion.holdShort.${hold.kind}`);
  if (hold.until === null) return base;
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: HOLD_TIMEZONE }).format(
    new Date(hold.until),
  );
  const date = now
    ? dayMonthIn({ at: hold.until, timezone: HOLD_TIMEZONE, now })
    : numericDate(day).slice(0, 5);
  return `${base}${t('lifecycle.deletion.holdShortUntil', { date })}`;
}
