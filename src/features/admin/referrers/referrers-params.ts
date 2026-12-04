import {
  AdminReferrersReadControllerListV1HasPayout as HasPayout,
  AdminReferrersReadControllerListV1Kind as Kind,
  type AdminReferrersReadControllerListV1Params,
} from '../../../shared/api/generated/model';

/*
 * Os filtros e a página de Cerimonialistas ficam no endereço
 * (`?q=&status=&hasPayout=&city=&page=`; decisão 423(3)): voltar à lista mantém o que se via.
 * O que não é válido é ignorado, e não vai à API.
 */

/** A Voz filtra por Todos, Ativo e Bloqueado. */
export const STATUS_OPTIONS = ['active', 'blocked'] as const;

export const SEARCH_MIN = 2;
export const SEARCH_MAX = 100;
export const CITY_MAX = 80;
/** O maior número de página que a API aceita. */
const LAST_PAGE = 10_000;

export interface ReferrersView {
  q?: string | undefined;
  status?: (typeof STATUS_OPTIONS)[number] | undefined;
  hasPayout?: boolean | undefined;
  city?: string | undefined;
  page: number;
}

/** O texto de um filtro: sem os espaços das pontas, e só a partir do mínimo que a API aceita. */
export function filterText({ value, min, max }: { value: string; min: number; max: number }) {
  const text = value.trim().slice(0, max);
  return text.length >= min ? text : undefined;
}

export function readView(search: URLSearchParams): ReferrersView {
  const page = Number(search.get('page') ?? '1');
  return {
    q: filterText({ value: search.get('q') ?? '', min: SEARCH_MIN, max: SEARCH_MAX }),
    status: STATUS_OPTIONS.find((status) => status === search.get('status')),
    hasPayout: search.get('hasPayout') === 'true' || undefined,
    city: filterText({ value: search.get('city') ?? '', min: 1, max: CITY_MAX }),
    page: Number.isInteger(page) && page >= 1 && page <= LAST_PAGE ? page : 1,
  };
}

/** O endereço de uma vista: só o que está ligado, e a 1ª página sem o número. */
export function writeView({ q, status, hasPayout, city, page }: ReferrersView): URLSearchParams {
  const search = new URLSearchParams();
  if (q) search.set('q', q);
  if (status) search.set('status', status);
  if (hasPayout) search.set('hasPayout', 'true');
  if (city) search.set('city', city);
  if (page > 1) search.set('page', String(page));
  return search;
}

export const isFiltering = ({ q, status, hasPayout, city }: ReferrersView) =>
  Boolean(q ?? status ?? hasPayout ?? city);

export function listParams({
  q,
  status,
  hasPayout,
  city,
  page,
}: ReferrersView): AdminReferrersReadControllerListV1Params {
  return {
    // Os vendedores ficam fora no lançamento (decisões 114 e 230, D17).
    kind: Kind.planner,
    page,
    ...(q && { q }),
    ...(status && { status }),
    ...(hasPayout && { hasPayout: HasPayout.true }),
    ...(city && { city }),
  };
}
