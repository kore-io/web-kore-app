import {
  AdminPaymentsControllerListV1Kind,
  AdminPaymentsControllerListV1Method,
  AdminPaymentsControllerListV1Status,
  type AdminPaymentsControllerListV1Params,
} from '../../../shared/api/generated/model';
import { DEFAULT_TIMEZONE } from '../../../shared/date-texts';

/*
 * O mês, os filtros e a página da Cobrança ficam no endereço
 * (`?month=&status=&kind=&method=&page=`; decisão 419(3)). O que não é válido é ignorado, e
 * não vai à API.
 */

const LAST_PAGE = 10_000;
/** Os meses anteriores ao corrente que o Período oferece (419(3)). */
const PAST_MONTHS = 24;

/** A ordem da Voz, com o Cancelado depois de Falhou (decisão 318(4); RN03). */
export const STATUS_OPTIONS = [
  AdminPaymentsControllerListV1Status.pending,
  AdminPaymentsControllerListV1Status.paid,
  AdminPaymentsControllerListV1Status.failed,
  AdminPaymentsControllerListV1Status.canceled,
  AdminPaymentsControllerListV1Status.refund_requested,
  AdminPaymentsControllerListV1Status.refunded,
  AdminPaymentsControllerListV1Status.disputed,
] as const;
export const KIND_OPTIONS = Object.values(AdminPaymentsControllerListV1Kind);
export const METHOD_OPTIONS = Object.values(AdminPaymentsControllerListV1Method);

/** O mês corrente em Brasília: "2026-09". */
export function currentMonth(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: DEFAULT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
  }).format(now);
}

/** O mês corrente e os 24 anteriores, do mais novo ao mais antigo. */
export function monthOptions(now: Date): string[] {
  const [year = 0, month = 1] = currentMonth(now).split('-').map(Number);
  return Array.from({ length: PAST_MONTHS + 1 }, (_, back) =>
    new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 7),
  );
}

const MONTH_NAME = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "setembro de 2026". */
export function monthName(month: string): string {
  return MONTH_NAME.format(new Date(`${month}-01T12:00:00Z`));
}

/** O mês inteiro em Brasília, que não tem horário de verão desde 2019. */
export function monthPeriod(month: string): { from: string; to: string } {
  const [year = 0, number = 1] = month.split('-').map(Number);
  const next = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
  return {
    from: new Date(`${month}-01T00:00:00.000-03:00`).toISOString(),
    to: new Date(new Date(`${next}-01T00:00:00.000-03:00`).getTime() - 1).toISOString(),
  };
}

export interface PaymentsView {
  month: string;
  status?: AdminPaymentsControllerListV1Status | undefined;
  kind?: AdminPaymentsControllerListV1Kind | undefined;
  method?: AdminPaymentsControllerListV1Method | undefined;
  page: number;
}

const oneOf = <T extends string>(options: readonly T[], value: string | null) =>
  options.find((option) => option === value);

export function readPaymentsView({
  search,
  now,
}: {
  search: URLSearchParams;
  now: Date;
}): PaymentsView {
  const month = oneOf(monthOptions(now), search.get('month'));
  const page = Number(search.get('page') ?? '1');
  return {
    month: month ?? currentMonth(now),
    status: oneOf(STATUS_OPTIONS, search.get('status')),
    kind: oneOf(KIND_OPTIONS, search.get('kind')),
    method: oneOf(METHOD_OPTIONS, search.get('method')),
    page: Number.isInteger(page) && page >= 1 && page <= LAST_PAGE ? page : 1,
  };
}

export function writePaymentsView({
  view: { month, status, kind, method, page },
  now,
}: {
  view: PaymentsView;
  now: Date;
}): URLSearchParams {
  const search = new URLSearchParams();
  if (month !== currentMonth(now)) search.set('month', month);
  if (status) search.set('status', status);
  if (kind) search.set('kind', kind);
  if (method) search.set('method', method);
  if (page > 1) search.set('page', String(page));
  return search;
}

export const isFilteringPayments = ({ status, kind, method }: PaymentsView) =>
  Boolean(status ?? kind ?? method);

export function paymentsQuery({
  month,
  status,
  kind,
  method,
  page,
}: PaymentsView): AdminPaymentsControllerListV1Params {
  return {
    ...monthPeriod(month),
    ...(status && { status }),
    ...(kind && { kind }),
    ...(method && { method }),
    page,
  };
}
