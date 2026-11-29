import {
  AdminWeddingsControllerListV1Rsvp,
  AdminWeddingsControllerListV1Status,
  type AdminWeddingsControllerListV1Params,
} from '../../../shared/api/generated/model';

/*
 * Os filtros e a página de Casamentos ficam no endereço
 * (`?status=&rsvp=&eventDate=&referrerId=&page=`): voltar à lista mantém o que se via. O que
 * não é válido é ignorado, e não vai à API.
 */

export const STATUS_OPTIONS = Object.values(AdminWeddingsControllerListV1Status);
export const RSVP_OPTIONS = Object.values(AdminWeddingsControllerListV1Rsvp);

/** O maior número de página que a API aceita. */
const LAST_PAGE = 10_000;

/**
 * Um dia inteiro e que existe: o ano ainda sendo digitado ("0002-…") não vale, nem o
 * "2027-02-30" de um endereço mexido à mão, que a API recusaria.
 */
export function isDay(value: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}

const isUuid = (value: string) =>
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value);

const oneOf = <T extends string>(options: readonly T[], value: string | null) =>
  options.find((option) => option === value);

export interface WeddingsView {
  status?: AdminWeddingsControllerListV1Status | undefined;
  rsvp?: AdminWeddingsControllerListV1Rsvp | undefined;
  /** A data do evento, o dia exato (decisão 388(2)). */
  eventDate?: string | undefined;
  /** O indicador do casamento (decisão 388(1)). */
  referrerId?: string | undefined;
  page: number;
}

export function readView(search: URLSearchParams): WeddingsView {
  const eventDate = search.get('eventDate') ?? '';
  const referrerId = search.get('referrerId') ?? '';
  const page = Number(search.get('page') ?? '1');
  return {
    status: oneOf(STATUS_OPTIONS, search.get('status')),
    rsvp: oneOf(RSVP_OPTIONS, search.get('rsvp')),
    eventDate: isDay(eventDate) ? eventDate : undefined,
    referrerId: isUuid(referrerId) ? referrerId : undefined,
    page: Number.isInteger(page) && page >= 1 && page <= LAST_PAGE ? page : 1,
  };
}

/** O endereço de uma vista: só o que está ligado, e a 1ª página sem o número. */
export function writeView({
  status,
  rsvp,
  eventDate,
  referrerId,
  page,
}: WeddingsView): URLSearchParams {
  const search = new URLSearchParams();
  if (status) search.set('status', status);
  if (rsvp) search.set('rsvp', rsvp);
  if (eventDate) search.set('eventDate', eventDate);
  if (referrerId) search.set('referrerId', referrerId);
  if (page > 1) search.set('page', String(page));
  return search;
}

export const isFiltering = ({ status, rsvp, eventDate, referrerId }: WeddingsView) =>
  Boolean(status ?? rsvp ?? eventDate ?? referrerId);

export function listParams({
  status,
  rsvp,
  eventDate,
  referrerId,
  page,
}: WeddingsView): AdminWeddingsControllerListV1Params {
  return {
    page,
    ...(status && { status }),
    ...(rsvp && { rsvp }),
    ...(referrerId && { referrerId }),
    // O dia exato: o mesmo no começo e no fim do período da API.
    ...(eventDate && { eventFrom: eventDate, eventTo: eventDate }),
  };
}
