/*
 * Os meses e os percentuais da Visão geral (Backoffice - acesso RN04; decisões 316(10) e
 * 318(30)). A API manda o mês como "2026-09", já no fuso de Brasília.
 */

const LONG = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' });
const SHORT = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });
const PERCENT = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
const COUNT = new Intl.NumberFormat('pt-BR');

const NO_DATA = '—';

const middleOf = (month: string) => new Date(`${month}-15T12:00:00Z`);

/** "setembro de 2026", sempre com o ano (o nome acessível dos gráficos). */
export function monthWithYear(month: string): string {
  return `${LONG.format(middleOf(month))} de ${month.slice(0, 4)}`;
}

/** "setembro"; com o ano só fora do ano do mês corrente ("outubro de 2025"). */
export function monthName({ month, current }: { month: string; current: string }): string {
  return month.slice(0, 4) === current.slice(0, 4)
    ? LONG.format(middleOf(month))
    : monthWithYear(month);
}

/** O subtítulo da página: "Setembro de 2026". */
export function monthHeading(month: string): string {
  const text = monthWithYear(month);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** O mês do eixo: "set.". */
export function monthAxis(month: string): string {
  return SHORT.format(middleOf(month));
}

/**
 * A ativação de um mês (decisão 374(1)): dos casamentos criados nele, quantos já publicaram,
 * com uma casa como a API; nula sem casamento criado no mês.
 */
export function activationPercent({
  created,
  activated,
}: {
  created: number;
  activated: number;
}): number | null {
  return created > 0 ? Math.round((activated / created) * 1000) / 10 : null;
}

/**
 * O mês corrente e o anterior seguem "em andamento" na Ativação (decisão 374(1)): quem foi
 * criado neles ainda pode publicar.
 */
export function isInProgress({ month, current }: { month: string; current: string }): boolean {
  const previous = middleOf(current);
  previous.setUTCMonth(previous.getUTCMonth() - 1);
  return month === current || month === previous.toISOString().slice(0, 7);
}

/** O percentual inteiro, com o x,5 para cima ("63%"); sem dado, "—". */
export function formatPercent(percent: number | null): string {
  return percent === null ? NO_DATA : PERCENT.format(Math.round(percent) / 100);
}

/** O número com o ponto no milhar ("1.234"). */
export function formatCount(count: number): string {
  return COUNT.format(count);
}
