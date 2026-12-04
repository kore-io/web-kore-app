import { isDay } from '../weddings/weddings-params';
import { isLogAction } from './log-actions';

/*
 * Os filtros e a página do Log ficam no endereço
 * (`?action=&userId=&actorKind=&weddingId=&from=&to=&page=`), como em Casamentos. O que não é
 * válido é ignorado, e não vai à API.
 */

const LAST_PAGE = 10_000;
const DAY_MS = 86_400_000;

const isUuid = (value: string) =>
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value);

export interface LogView {
  action?: string | undefined;
  /** Quem agiu: uma pessoa ou o sistema ("Kore (automático)"), nunca os dois (415(3)). */
  userId?: string | undefined;
  system?: boolean | undefined;
  weddingId?: string | undefined;
  /** O período, em dias de Brasília (415(5)). */
  from?: string | undefined;
  to?: string | undefined;
  page: number;
}

export function readLogView(search: URLSearchParams): LogView {
  const action = search.get('action') ?? '';
  const userId = search.get('userId') ?? '';
  const weddingId = search.get('weddingId') ?? '';
  const from = search.get('from') ?? '';
  const to = search.get('to') ?? '';
  const page = Number(search.get('page') ?? '1');
  const system = search.get('actorKind') === 'system';
  return {
    action: isLogAction(action) ? action : undefined,
    userId: !system && isUuid(userId) ? userId : undefined,
    system: system || undefined,
    weddingId: isUuid(weddingId) ? weddingId : undefined,
    from: isDay(from) ? from : undefined,
    to: isDay(to) ? to : undefined,
    page: Number.isInteger(page) && page >= 1 && page <= LAST_PAGE ? page : 1,
  };
}

export function writeLogView({
  action,
  userId,
  system,
  weddingId,
  from,
  to,
  page,
}: LogView): URLSearchParams {
  const search = new URLSearchParams();
  if (action) search.set('action', action);
  if (system) search.set('actorKind', 'system');
  else if (userId) search.set('userId', userId);
  if (weddingId) search.set('weddingId', weddingId);
  if (from) search.set('from', from);
  if (to) search.set('to', to);
  if (page > 1) search.set('page', String(page));
  return search;
}

export const isFilteringLog = ({ action, userId, system, weddingId, from, to }: LogView) =>
  Boolean(action ?? userId ?? system ?? weddingId ?? from ?? to);

// Brasília não tem horário de verão desde 2019, antes de o Kore existir.
const startOfDay = (day: string) => new Date(`${day}T00:00:00.000-03:00`);
const endOfDay = (day: string) => new Date(`${day}T23:59:59.999-03:00`);

/** O "De" depois do "Até": o período não existe, e o pedido não sai (426(3)). Iguais, vale. */
export const isPeriodInverted = ({ from, to }: Pick<LogView, 'from' | 'to'>) =>
  Boolean(from && to && from > to);

/**
 * O período que vai à API: dias de Brasília inteiros. Sem datas, a API dá os últimos 30
 * dias; só com o "Até", os 30 dias que terminam nele (415(5)).
 */
export function logPeriod({ from, to }: Pick<LogView, 'from' | 'to'>) {
  const end = to ? endOfDay(to) : undefined;
  // Os 30 dias contam o próprio "Até" e começam à meia-noite (426(3)).
  const start = from ? startOfDay(from) : to && new Date(startOfDay(to).getTime() - 29 * DAY_MS);
  return {
    ...(start && { from: start.toISOString() }),
    ...(end && { to: end.toISOString() }),
  };
}
