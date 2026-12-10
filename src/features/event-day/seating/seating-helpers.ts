import type { TFunction } from 'i18next';
import type {
  AssignSeatsResponse,
  SeatingAttentionResponse,
  SeatingGuestResponse,
  SeatingTableResponse,
  SkippedSeatResponse,
  SkippedSeatResponseReason,
} from '../../../shared/api/generated/model';

/** Limite máximo de mesas por casamento (MM RN03). */
export const MAX_SEATING_TABLES = 100;

/** Limite de pessoas por pedido em lote (POST …/seating/assignments). */
export const MAX_ASSIGN_BATCH = 200;

/** Limites do formulário da mesa (MM RN03). */
export const TABLE_NAME_MAX_LENGTH = 40;
export const TABLE_SEATS_MIN = 1;
export const TABLE_SEATS_MAX = 50;

/** Normaliza texto para busca sem diferenciar acento nem maiúscula. */
export function normalizeQuery({ value }: { value: string }): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/** Nome de exibição de um convidado ou vaga de acompanhante sem nome. */
export function guestDisplayName({
  name,
  t,
}: {
  name: string | null;
  t: TFunction<'eventDay'>;
}): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed : t('seating.guest.companion');
}

export interface UnseatedPartyGroup {
  partyId: string;
  partyName: string;
  guests: SeatingGuestResponse[];
}

/**
 * Agrupa os convidados sem mesa por grupo, preservando a ordem da API, e aplica a busca por
 * nome do convidado ou do grupo (Pena 22; 460 #3: só busca, sem filtro de resposta).
 */
export function groupUnseatedGuests({
  guests,
  query,
  t,
}: {
  guests: readonly SeatingGuestResponse[];
  query: string;
  t: TFunction<'eventDay'>;
}): UnseatedPartyGroup[] {
  const needle = normalizeQuery({ value: query });
  const groups = new Map<string, UnseatedPartyGroup>();
  for (const guest of guests) {
    if (guest.tableId !== null) continue;
    if (needle) {
      const guestMatch = normalizeQuery({
        value: guestDisplayName({ name: guest.name, t }),
      }).includes(needle);
      const partyMatch = normalizeQuery({ value: guest.partyName }).includes(needle);
      if (!guestMatch && !partyMatch) continue;
    }
    const existing = groups.get(guest.partyId);
    if (existing) {
      existing.guests.push(guest);
    } else {
      groups.set(guest.partyId, {
        partyId: guest.partyId,
        partyName: guest.partyName,
        guests: [guest],
      });
    }
  }
  return [...groups.values()];
}

/** Filtra mesas pela busca: casa nome da mesa, nome de convidado sentado ou grupo sentado. */
export function filterTables({
  tables,
  guestsByTable,
  query,
  t,
}: {
  tables: readonly SeatingTableResponse[];
  guestsByTable: ReadonlyMap<string, readonly SeatingGuestResponse[]>;
  query: string;
  t: TFunction<'eventDay'>;
}): SeatingTableResponse[] {
  const needle = normalizeQuery({ value: query });
  if (!needle) return [...tables];
  return tables.filter((table) => {
    if (normalizeQuery({ value: table.name }).includes(needle)) return true;
    const seated = guestsByTable.get(table.id) ?? [];
    return seated.some(
      (guest) =>
        normalizeQuery({ value: guestDisplayName({ name: guest.name, t }) }).includes(needle) ||
        normalizeQuery({ value: guest.partyName }).includes(needle),
    );
  });
}

/** Quantas pessoas únicas (incluindo quem está em Precisa de atenção) estão sentadas na mesa. */
export function countPeopleInTable({
  tableId,
  guests,
  attention,
}: {
  tableId: string;
  guests: readonly SeatingGuestResponse[];
  attention: readonly SeatingAttentionResponse[];
}): number {
  const ids = new Set<string>();
  for (const guest of guests) {
    if (guest.tableId === tableId) ids.add(guest.guestId);
  }
  for (const item of attention) {
    if (item.tableId === tableId) ids.add(item.guestId);
  }
  return ids.size;
}

/**
 * Quantos lugares a escolha de uma mesa passará a ocupar (MM RN06: bebês não contam, nem quem já
 * está sentado nesta mesma mesa).
 */
export function projectedTableOccupancy({
  table,
  movingGuests,
}: {
  table: SeatingTableResponse;
  movingGuests: readonly Pick<SeatingGuestResponse, 'tableId' | 'ageGroup'>[];
}): number {
  const added = movingGuests.filter(
    (guest) => guest.tableId !== table.id && guest.ageGroup !== 'baby',
  ).length;
  return table.occupied + added;
}

export type TableFieldErrors = {
  name?: 'empty' | 'tooLong';
  seats?: 'range';
};

/** Validação local do formulário Nova mesa / Editar mesa (MM RN03; Pena 15). */
export function validateTableForm({
  name,
  seatsText,
}: {
  name: string;
  seatsText: string;
}): { ok: true; name: string; seats: number } | { ok: false; errors: TableFieldErrors } {
  const errors: TableFieldErrors = {};
  const trimmed = name.trim();
  if (!trimmed) {
    errors.name = 'empty';
  } else if (trimmed.length > TABLE_NAME_MAX_LENGTH) {
    errors.name = 'tooLong';
  }
  const parsed = /^\d+$/.test(seatsText.trim()) ? Number(seatsText.trim()) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < TABLE_SEATS_MIN || parsed > TABLE_SEATS_MAX) {
    errors.seats = 'range';
  }
  if (errors.name || errors.seats) return { ok: false, errors };
  return { ok: true, name: trimmed, seats: parsed };
}

const SKIPPED_ORDER: readonly SkippedSeatResponseReason[] = ['declined', 'trashed', 'not_found'];

/** Texto do resumo de quem ficou de fora no sentar em lote (Pena 20). */
export function formatSkippedSummary({
  skipped,
  t,
}: {
  skipped: readonly SkippedSeatResponse[];
  t: TFunction<'eventDay'>;
}): string | null {
  if (skipped.length === 0) return null;
  const counts = new Map<SkippedSeatResponseReason, number>();
  for (const item of skipped) {
    counts.set(item.reason, (counts.get(item.reason) ?? 0) + 1);
  }
  const present = SKIPPED_ORDER.filter((reason) => (counts.get(reason) ?? 0) > 0);
  const [onlyReason] = present;
  if (present.length === 1 && onlyReason) {
    return t(`seating.toasts.skippedSingle.${onlyReason}`, { count: counts.get(onlyReason) ?? 0 });
  }
  const parts = present.map((reason) =>
    t(`seating.toasts.skippedPart.${reason}`, { count: counts.get(reason) ?? 0 }),
  );
  const joined =
    parts.length === 2
      ? `${parts[0]}${t('seating.toasts.listAnd')}${parts[1]}`
      : `${parts.slice(0, -1).join(t('seating.toasts.listComma'))}${t('seating.toasts.listAnd')}${parts[parts.length - 1]}`;
  return t('seating.toasts.skippedMixed', { total: skipped.length, parts: joined });
}

/** Texto final do Toast do lote (`POST …/seating/assignments`, Pena 18 e 20). */
export function formatBatchSeatToast({
  result,
  tableName,
  t,
}: {
  result: AssignSeatsResponse;
  tableName: string | null;
  t: TFunction<'eventDay'>;
}): string {
  const skippedText = formatSkippedSummary({ skipped: result.skipped, t });
  const seatedCount = result.seated.length;
  if (tableName === null) {
    const unseatedText = t('seating.toasts.unseatedMany', { count: seatedCount });
    return skippedText
      ? t('seating.toasts.batchWithSkipped', { seated: unseatedText, skipped: skippedText })
      : unseatedText;
  }
  if (seatedCount === 0 && skippedText) {
    return t('seating.toasts.batchNone', { table: tableName, skipped: skippedText });
  }
  const seatedText = t('seating.toasts.seatedMany', { count: seatedCount, table: tableName });
  return skippedText
    ? t('seating.toasts.batchWithSkipped', { seated: seatedText, skipped: skippedText })
    : seatedText;
}
