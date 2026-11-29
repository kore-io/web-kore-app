const SHORT = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const SHORT_YEAR = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** A data por extenso curto, sem o ano corrente: "15 de out." (R2 e R3 das F4 e F5). */
export function shortDayMonth({ day, now }: { day: string; now: Date }): string {
  const date = new Date(`${day}T12:00:00Z`);
  return (date.getUTCFullYear() === now.getFullYear() ? SHORT : SHORT_YEAR).format(date);
}

/** A abreviação do mês já termina em ponto ("15 de out."): um ponto só na frase. */
export function oneDot(text: string): string {
  return text.replace(/\.\./g, '.');
}

/** "14 de nov. de 2027", sempre com o ano (a ajuda dos limites da data de saída do ar). */
export function shortDate(day: string): string {
  return SHORT_YEAR.format(new Date(`${day}T12:00:00Z`));
}

/** "14/11/2026" a partir do aaaa-mm-dd (as listas), sem passar por fuso. */
export function numericDate(day: string): string {
  const [year, month, date] = day.slice(0, 10).split('-');
  return `${date}/${month}/${year}`;
}

/** O fuso de quando o casamento não tem um (o padrão das telas e do .xlsx). */
export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

/**
 * A data curta e a hora de um instante no fuso do casamento, como no .xlsx (decisão 246):
 * "12/09" e "20h14"; na hora cheia, "20h" (Voz). O `day` serve para saber se é hoje no fuso.
 */
export function dayAndTimeIn({ at, timezone }: { at: string; timezone: string | null }) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone ?? DEFAULT_TIMEZONE,
    year: 'numeric',
    day: '2-digit',
    month: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(at));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';
  const hour = Number(part('hour'));
  const minute = part('minute');
  return {
    date: `${part('day')}/${part('month')}`,
    time: minute === '00' ? `${hour}h` : `${hour}h${minute}`,
    /** O dia no fuso, para comparar ("é hoje?"): "2026-09-12". */
    day: `${part('year')}-${part('month')}-${part('day')}`,
  };
}

/** O ano de um instante no fuso. */
function yearIn({ at, timezone }: { at: Date; timezone: string }): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric' }).format(at),
  );
}

/**
 * Um instante por extenso curto no fuso do casamento, em frase (convenção 8 dos textos da
 * F3): "28 de set."; com o ano só fora do ano corrente no fuso, "30 de abr. de 2027". O fuso
 * vem de quem chama (nulo: o padrão).
 */
export function dayMonthIn({
  at,
  timezone,
  now,
}: {
  at: string;
  timezone: string | null;
  now: Date;
}): string {
  const zone = timezone ?? DEFAULT_TIMEZONE;
  const date = new Date(at);
  const sameYear = yearIn({ at: date, timezone: zone }) === yearIn({ at: now, timezone: zone });
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: zone,
    day: 'numeric',
    month: 'short',
    ...(!sameYear && { year: 'numeric' }),
  }).format(date);
}

/**
 * O instante com a hora no fuso do casamento, em frase: "28 de set. às 14h", "11 de ago. às
 * 15h20" (a hora como no `dayAndTimeIn`).
 */
export function dayMonthTimeIn({
  at,
  timezone,
  now,
}: {
  at: string;
  timezone: string | null;
  now: Date;
}): string {
  return `${dayMonthIn({ at, timezone, now })} às ${dayAndTimeIn({ at, timezone }).time}`;
}
