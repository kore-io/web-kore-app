import { dayAndTimeIn } from '../../../shared/date-texts';
import { BRASILIA } from '../wedding/wedding-texts';

/** O dia, a hora cheia ("08h00", como na Voz das Integrações) e se foi hoje, em Brasília. */
export function testMoment({ at, now }: { at: string; now: Date }) {
  const { date, day } = dayAndTimeIn({ at, timezone: BRASILIA });
  const time = new Intl.DateTimeFormat('pt-BR', {
    timeZone: BRASILIA,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date(at))
    .replace(':', 'h');
  const today = dayAndTimeIn({ at: now.toISOString(), timezone: BRASILIA }).day;
  return { date, time, today: day === today };
}
